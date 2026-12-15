/**
 * Building the pair-box image on this computer's engine (openspec
 * share-world, D11), only when a person asks: one build at a time, from the
 * recipe World carries (`image-recipe.ts`), in a World temporary folder that
 * is always removed, bounded by time, and cancelled by asking the engine's
 * command to end. Only the end of what it prints is kept, for the person to
 * read when a build fails.
 *
 * Ending is bounded too (R2-C11): a command that ignores SIGTERM is killed
 * after `BUILD_GRACE_MS`, and one whose output a leftover child still holds
 * open is let go after `BUILD_DRAIN_MS` more. Either way the slot and the
 * build folder are released, so neither Cancel nor World's shutdown waits on
 * a builder that won't end.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import type { ContainerEngineId } from "../../../shared/containerEngine";
import type { Scheduler } from "../service/clock";
import { imageBuildArgv, writeRecipe } from "./image-recipe";

const BUILD_TIMEOUT_MS = 30 * 60_000;
/** @internal How long a build asked to end has before it is killed. */
export const BUILD_GRACE_MS = 10_000;
/** @internal How long after the kill World still waits for the build's output to close. */
export const BUILD_DRAIN_MS = 5_000;
const MAX_TAIL_CHARACTERS = 16 * 1024;
const MAX_TAIL_LINES = 20;
const MAX_LINE = 300;

/** How a build's command ended: its exit code, or that its time ran out. */
type BuildEnd = { code: number | null; timedOut: boolean };

/**
 * Runs one fixed argv, telling what it prints as it comes; `signal` asks it
 * to end (SIGTERM), `force` kills it and stops reading what it prints.
 */
export type BuildProcess = (
  argv: readonly string[],
  options: {
    timeoutMs: number;
    signal: AbortSignal;
    force?: AbortSignal;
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
  const readers = [proc.stdout.getReader(), proc.stderr.getReader()];
  options.force?.addEventListener(
    "abort",
    () => {
      proc.kill("SIGKILL");
      // A child that inherited the output keeps it open: stop reading it.
      for (const reader of readers) void reader.cancel().catch(() => {});
    },
    { once: true },
  );
  const read = async (reader: ReadableStreamDefaultReader<Uint8Array>) => {
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        options.printed(decoder.decode(value, { stream: true }));
      }
    } catch {
      // Cancelled by `force`: what it printed so far is kept.
    }
  };
  const [code] = await Promise.all([proc.exited, ...readers.map(read)]);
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
  /** Bounds the build's time and its ending; without it only the process's own timeout does. */
  scheduler?: Scheduler;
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
    const ending = boundedEnd(signal);
    try {
      await writeRecipe(context);
      const end = await Promise.race([
        ports.process(imageBuildArgv(engine, context, ports.tag), {
          timeoutMs: BUILD_TIMEOUT_MS,
          signal: ending.term,
          force: ending.force,
          printed(text) {
            tail = `${tail}${text}`.slice(-MAX_TAIL_CHARACTERS);
          },
        }),
        ending.abandoned,
      ]);
      if (end.code === 0) return { status: "built", output: [] };
      if (signal.aborted) return { status: "cancelled", output: [] };
      return failed(
        end.timedOut || ending.timedOut()
          ? "The build took longer than 30 minutes and was ended."
          : "The build stopped with an error; its last lines say why.",
      );
    } catch {
      return signal.aborted
        ? { status: "cancelled", output: [] }
        : failed("World couldn't run the build.");
    } finally {
      ending.done();
      await rm(context, { recursive: true, force: true });
    }
  }

  /**
   * The build's own time limit and its bounded ending, on the scheduler:
   * at the limit or on cancel it is asked to end (`term`), after the grace
   * killed (`force`), and after the drain World stops waiting (`abandoned`).
   */
  function boundedEnd(cancel: AbortSignal) {
    const term = new AbortController();
    const force = new AbortController();
    const abandon = Promise.withResolvers<BuildEnd>();
    const timers: { cancel(): void }[] = [];
    let timedOut = false;
    const { scheduler } = ports;
    const later = (delayMs: number, then: () => void) => {
      if (!scheduler) return;
      const timer = scheduler.schedule(then, delayMs);
      (timer as { unref?(): void }).unref?.();
      timers.push(timer);
    };
    const end = () => {
      if (term.signal.aborted) return;
      term.abort();
      later(BUILD_GRACE_MS, () => {
        force.abort();
        later(BUILD_DRAIN_MS, () => abandon.resolve({ code: null, timedOut }));
      });
    };
    if (cancel.aborted) end();
    else cancel.addEventListener("abort", end, { once: true });
    later(BUILD_TIMEOUT_MS, () => {
      timedOut = true;
      end();
    });
    return {
      term: term.signal,
      force: force.signal,
      abandoned: abandon.promise,
      timedOut: () => timedOut,
      done() {
        cancel.removeEventListener("abort", end);
        for (const timer of timers) timer.cancel();
      },
    };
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
