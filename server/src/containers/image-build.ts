/**
 * Building the pair-box image on this computer's engine (openspec
 * share-world, D11), only when a person asks: one build at a time, from the
 * recipe World carries (`image-recipe.ts`), in a World temporary folder that
 * is always removed, bounded by time, and cancelled by asking the engine's
 * command to end. Only the end of what it prints is kept, for the person to
 * read when a build fails.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import type { ContainerEngineId } from "../../../shared/containerEngine";
import { imageBuildArgv, writeRecipe } from "./image-recipe";

const BUILD_TIMEOUT_MS = 30 * 60_000;
const MAX_TAIL_CHARACTERS = 16 * 1024;
const MAX_TAIL_LINES = 20;
const MAX_LINE = 300;

/** How a build's command ended: its exit code, or that its time ran out. */
type BuildEnd = { code: number | null; timedOut: boolean };

/** Runs one fixed argv, telling what it prints as it comes; `signal` asks it to end. */
export type BuildProcess = (
  argv: readonly string[],
  options: {
    timeoutMs: number;
    signal: AbortSignal;
    printed(text: string): void;
  },
) => Promise<BuildEnd>;

export type ImageBuildResult = {
  status: "built" | "failed" | "cancelled";
  /** One plain sentence for a build that didn't finish. */
  reason?: string;
  /** The last lines the build printed, when it failed. */
  output: string[];
};

/** The native port. An engine ends a build cleanly on SIGTERM. */
export const spawnBuildProcess: BuildProcess = async (argv, options) => {
  const proc = Bun.spawn([...argv], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    // Plain lines from Docker's builder; Podman prints them anyway.
    env: { ...process.env, BUILDKIT_PROGRESS: "plain" },
    timeout: options.timeoutMs,
    signal: options.signal,
    killSignal: "SIGTERM",
  });
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder();
    for await (const chunk of stream)
      options.printed(decoder.decode(chunk, { stream: true }));
  };
  const [code] = await Promise.all([
    proc.exited,
    read(proc.stdout),
    read(proc.stderr),
  ]);
  return {
    code: proc.signalCode === null ? code : null,
    timedOut: proc.signalCode !== null && !options.signal.aborted,
  };
};

/** The last lines of `text` without terminal codes or control characters. */
function lastLines(text: string): string[] {
  return Bun.stripANSI(text)
    .split(/\r?\n|\r/)
    .map((line) => line.replace(/\p{C}/gu, " ").trim().slice(0, MAX_LINE))
    .filter(Boolean)
    .slice(-MAX_TAIL_LINES);
}

export function createImageBuild(ports: {
  process: BuildProcess;
  tempRoot: string;
  /** The image's name. */
  tag: string;
}) {
  let current: {
    engine: ContainerEngineId;
    stop: AbortController;
    ended: Promise<ImageBuildResult>;
  } | null = null;

  async function run(
    engine: ContainerEngineId,
    signal: AbortSignal,
  ): Promise<ImageBuildResult> {
    const context = await mkdtemp(join(ports.tempRoot, "herdr-world-image-"));
    let tail = "";
    const failed = (reason: string): ImageBuildResult => ({
      status: "failed",
      reason,
      output: lastLines(tail),
    });
    try {
      await writeRecipe(context);
      const end = await ports.process(
        imageBuildArgv(engine, context, ports.tag),
        {
          timeoutMs: BUILD_TIMEOUT_MS,
          signal,
          printed(text) {
            tail = `${tail}${text}`.slice(-MAX_TAIL_CHARACTERS);
          },
        },
      );
      if (end.code === 0) return { status: "built", output: [] };
      if (signal.aborted) return { status: "cancelled", output: [] };
      return failed(
        end.timedOut
          ? "The build took longer than 30 minutes and was ended."
          : "The build stopped with an error; its last lines say why.",
      );
    } catch {
      return signal.aborted
        ? { status: "cancelled", output: [] }
        : failed("World couldn't run the build.");
    } finally {
      await rm(context, { recursive: true, force: true });
    }
  }

  return {
    /** The engine a build is running on now, or null. */
    running: (): ContainerEngineId | null => current?.engine ?? null,
    /** Builds the image; null when a build is already running. */
    start(engine: ContainerEngineId): Promise<ImageBuildResult> | null {
      if (current) return null;
      const stop = new AbortController();
      const ended = run(engine, stop.signal).finally(() => {
        current = null;
      });
      current = { engine, stop, ended };
      return ended;
    },
    /** Asks the running build to end and waits until it has; false when none runs. */
    async cancel(): Promise<boolean> {
      if (!current) return false;
      const { stop, ended } = current;
      stop.abort();
      await ended;
      return true;
    },
  };
}

export type ImageBuild = ReturnType<typeof createImageBuild>;
