/**
 * How World reaches a host's harness files (agent-university D5, D7, D12):
 * through the runtime's own APIs, never a script World ships, so a host
 * needs neither Bun nor Node. World parses everything it gets back.
 *
 * - herdr-core: core's `file.read` and `file.write`, and `machine.exec` with
 *   an argv (never a shell line) for what no file holds: an environment
 *   value, a folder's listing, Codex's own server list.
 * - Herdr TUI: Herdr has no file API, so on a host World has no herdr-core
 *   connection to, one plain command per fact over the connection's SSH (or
 *   `sh` on this computer), every argument quoted.
 */
import { CoreRpcError } from "../herdr-core/errors";
import type { CoreHostFileMethod } from "../herdr-core/client";
import { shQuote } from "../utils/process-utils";
import { NOT_WHOLE } from "../host-access/remembered";

/** A host's harness files could not be read or written. */
export class HarnessHostError extends Error {}

type HarnessExec = { code: number; stdout: string; stderr: string };

/** One host's harness files, through its runtime. */
export type HarnessRunner = {
  windows: boolean;
  /** A program by argv, no shell, in the C locale; 127: not on the host. */
  exec(
    argv: string[],
    timeoutMs: number,
    options?: { cwd?: string; input?: string },
  ): Promise<HarnessExec>;
  /**
   * A file's text, or null when there is no such file. One that is there
   * but cannot be read (or is too large) throws a HarnessHostError.
   */
  read(file: string, timeoutMs: number): Promise<string | null>;
  /** Writes a file's whole text (the caller sets its mode). */
  write(file: string, content: string, timeoutMs: number): Promise<void>;
};

/** The most World reads of one harness file (core's own limit). */
const READ_LIMIT = 8 << 20;

const MISSING = /: (?:No such file or directory|Not a directory)$/;
/**
 * Whether a failed command's errors (C locale) only name missing paths: an
 * absent file or folder, never an unreadable one.
 */
export const onlyMissing = (stderr: string) => {
  const lines = stderr.split("\n").filter((line) => line.trim());
  return lines.length > 0 && lines.every((line) => MISSING.test(line.trim()));
};

const unreadable = () =>
  new HarnessHostError("World could not read this host's harness files.");
const unwritable = () =>
  new HarnessHostError("World could not write a harness file there.");

type CoreFiles = {
  hostFiles(
    method: CoreHostFileMethod,
    params: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<unknown>;
};

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
const base64Text = (value: unknown) =>
  typeof value === "string"
    ? Buffer.from(value, "base64").toString("utf8")
    : "";

/** A herdr-core host: core's `file.*` and `machine.exec`. */
export function coreHarnessRunner(
  core: CoreFiles,
  windows: boolean,
): HarnessRunner {
  return {
    windows,
    async exec(argv, timeoutMs, options = {}) {
      let reply: Record<string, unknown>;
      try {
        reply = record(
          await core.hostFiles(
            "machine.exec",
            {
              argv,
              env: { LC_ALL: "C" },
              ...(options.cwd ? { cwd: options.cwd } : {}),
              ...(options.input === undefined
                ? {}
                : { input: Buffer.from(options.input).toString("base64") }),
              timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
            },
            timeoutMs + 5_000,
          ),
        );
      } catch (error) {
        // A program (or folder) the host does not have.
        if (error instanceof CoreRpcError && error.kind === "spawn_failed")
          return { code: 127, stdout: "", stderr: "" };
        throw unreadable();
      }
      // Cut or ended early: never parsed as a whole answer.
      const whole =
        typeof reply.code === "number" &&
        reply.timed_out !== true &&
        reply.truncated !== true;
      return {
        code: whole ? (reply.code as number) : NOT_WHOLE,
        stdout: base64Text(reply.stdout),
        stderr: base64Text(reply.stderr),
      };
    },
    async read(file, timeoutMs) {
      let reply: Record<string, unknown>;
      try {
        reply = record(
          await core.hostFiles("file.read", { path: file }, timeoutMs),
        );
      } catch (error) {
        if (error instanceof CoreRpcError && error.kind === "not_found")
          return null;
        throw unreadable();
      }
      // Core gives at most 8 MB: a file cut short is not read.
      if (
        typeof reply.text !== "string" ||
        (typeof reply.last === "number" &&
          typeof reply.lines === "number" &&
          reply.last < reply.lines)
      )
        throw unreadable();
      return reply.text;
    },
    async write(file, content, timeoutMs) {
      try {
        await core.hostFiles(
          "file.write",
          { path: file, data: Buffer.from(content).toString("base64") },
          timeoutMs,
        );
      } catch {
        throw unwritable();
      }
    },
  };
}

/**
 * A Herdr TUI host: one plain command per fact, a line the host's shell
 * runs (the remote shell over SSH, or `sh` here). Every argument is quoted.
 */
export function commandHarnessRunner(options: {
  windows: boolean;
  run(
    line: string,
    timeoutMs: number,
    input?: string,
  ): Promise<{ code: number; stdout: string; stderr?: string }>;
}): HarnessRunner {
  const exec: HarnessRunner["exec"] = async (argv, timeoutMs, extra = {}) => {
    const line = [
      ...(extra.cwd ? [`cd -- ${shQuote(extra.cwd)} &&`] : []),
      "env LC_ALL=C",
      ...argv.map(shQuote),
      ...(extra.input === undefined ? ["</dev/null"] : []),
    ].join(" ");
    const result = await options.run(line, timeoutMs, extra.input);
    return {
      code: result.code,
      stdout: result.stdout,
      stderr: result.stderr ?? "",
    };
  };
  return {
    windows: options.windows,
    exec,
    async read(file, timeoutMs) {
      const result = await exec(
        ["head", "-c", String(READ_LIMIT + 1), "--", file],
        timeoutMs,
      );
      if (result.code !== 0) {
        if (onlyMissing(result.stderr)) return null;
        throw unreadable();
      }
      if (Buffer.byteLength(result.stdout) > READ_LIMIT) throw unreadable();
      return result.stdout;
    },
    async write(file, content, timeoutMs) {
      const result = await exec(["dd", `of=${file}`], timeoutMs, {
        input: content,
      });
      if (result.code !== 0) throw unwritable();
    },
  };
}
