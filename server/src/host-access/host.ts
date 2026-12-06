/**
 * How World reaches another host's files without anything installed there
 * (towns-per-host design D3): no Python, Bun, Node or script World ships.
 *
 * - herdr-core: hc's `file.read` and `file.write`, and `machine.exec` with
 *   an argv, never a shell line.
 * - Herdr TUI only: Herdr has no file API, so one plain standard command
 *   per fact over the connection's SSH, every argument quoted, never a
 *   multi-line script.
 *
 * World's own computer never comes here: its readers use Bun's own file
 * calls. Each host is reached only through its own connection (and
 * generation); there is no fallback from one route to another.
 */
import { CoreRpcError, CoreUnsupportedError } from "../herdr-core/errors";
import type { CoreHostFileMethod } from "../herdr-core/client";
import { shQuote } from "../utils/process-utils";
import { dialectProbes, parseStatLines, type StatDialect } from "./stat";

type HostOutput = { code: number; stdout: Buffer; stderr: string };
export const NOT_TEXT = Symbol("not_text");

/** A failure that says nothing about the host's files. */
export class HostUnavailableError extends Error {
  constructor(
    message: string,
    /** What fixes it, when World knows: "update hc". */
    readonly fix?: string,
  ) {
    super(message);
    this.name = "HostUnavailableError";
  }
}

/** One host's programs and files, through the runtime that reaches it. */
export type HostShell = {
  route: "core" | "command";
  checkRead?(): void;
  checkWrite?(action: string): void;
  windows: boolean;
  /**
   * A program by argv in the C locale, its output as bytes. 127: the host
   * does not have it. Input goes to its stdin; without input stdin is
   * closed (empty).
   */
  exec(argv: string[], timeoutMs: number, input?: Buffer): Promise<HostOutput>;
  /**
   * A file's exact text through hc's `file.read` (herdr-core only): null
   * when there is none, "not_text" when it is not UTF-8.
   */
  readText?(
    path: string,
    timeoutMs: number,
  ): Promise<string | null | typeof NOT_TEXT>;
  /** A file's whole content through hc's `file.write` (herdr-core only). */
  writeBytes?(path: string, data: Buffer, timeoutMs: number): Promise<void>;
  /**
   * Values of environment variables as the host's login shell sees them;
   * unset and empty are both undefined.
   */
  variables(
    names: readonly string[],
    timeoutMs: number,
  ): Promise<Record<string, string | undefined>>;
};

type CoreFiles = {
  hostMethods?(): readonly string[];
  hostFiles(
    method: CoreHostFileMethod,
    params: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<unknown>;
};

/**
 * The capability gate (task 1.3): a herdr-core host without a method World
 * needs, or one that answers `needs_update`, is unavailable until hc is
 * updated there. World never falls back to SSH for it.
 */
function coreGate(error: unknown): HostUnavailableError {
  if (
    error instanceof CoreUnsupportedError ||
    (error instanceof CoreRpcError && error.kind === "needs_update")
  )
    return new HostUnavailableError(
      "This host's herdr-core is too old for this; update hc there",
      "update hc",
    );
  return new HostUnavailableError("This host's herdr-core did not answer");
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * One `printenv` per name, the same on every route and login shell (sh,
 * bash, zsh or fish): it exits 1 for an unset name.
 */
async function printenv(
  exec: HostShell["exec"],
  names: readonly string[],
  timeoutMs: number,
) {
  const values: Record<string, string | undefined> = {};
  await Promise.all(
    names.map(async (name) => {
      if (!NAME.test(name)) throw new Error("Invalid variable name");
      const result = await exec(["printenv", name], timeoutMs);
      if (result.code === 1) return;
      if (result.code !== 0)
        throw new HostUnavailableError("This host's environment is unreadable");
      values[name] =
        result.stdout.toString("utf8").replace(/\n$/, "") || undefined;
    }),
  );
  return values;
}

/** A herdr-core host: `machine.exec` (argv), `file.read`, `file.write`. */
export function coreHostShell(core: CoreFiles, windows = false): HostShell {
  const exec: HostShell["exec"] = async (argv, timeoutMs, input) => {
    let reply: Record<string, unknown>;
    try {
      reply = record(
        await core.hostFiles(
          "machine.exec",
          {
            argv,
            env: { LC_ALL: "C" },
            ...(input ? { input: input.toString("base64") } : {}),
            timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
          },
          timeoutMs + 5_000,
        ),
      );
    } catch (error) {
      // A program the host does not have is an answer, not a failure.
      if (error instanceof CoreRpcError && error.kind === "spawn_failed")
        return { code: 127, stdout: Buffer.alloc(0), stderr: "" };
      throw coreGate(error);
    }
    // Output cut at core's limit, or ended by its timeout, is never whole.
    const whole =
      typeof reply.code === "number" &&
      reply.timed_out !== true &&
      reply.truncated !== true;
    return {
      code: whole ? (reply.code as number) : -1,
      stdout:
        typeof reply.stdout === "string"
          ? Buffer.from(reply.stdout, "base64")
          : Buffer.alloc(0),
      stderr:
        typeof reply.stderr === "string"
          ? Buffer.from(reply.stderr, "base64").toString("utf8")
          : "",
    };
  };
  return {
    route: "core",
    checkRead() {
      const methods = core.hostMethods?.();
      if (methods && !methods.includes("file.read"))
        throw new HostUnavailableError(
          "This host cannot read files; update hc there",
          "update hc",
        );
    },
    checkWrite(action) {
      const methods = core.hostMethods?.();
      const needed =
        action === "delete"
          ? ["file.read", "machine.exec"]
          : ["file.read", "file.write", "machine.exec"];
      if (methods && needed.some((method) => !methods.includes(method)))
        throw new HostUnavailableError(
          "This host cannot safely change files; update hc there",
          "update hc",
        );
    },
    windows,
    exec,
    async readText(path, timeoutMs) {
      const chunks: string[] = [];
      let offset = 1;
      for (;;) {
        let reply: Record<string, unknown>;
        try {
          reply = record(
            await core.hostFiles(
              "file.read",
              { path, ...(offset > 1 ? { offset } : {}) },
              timeoutMs,
            ),
          );
        } catch (error) {
          if (error instanceof CoreRpcError && error.kind === "not_found")
            return null;
          if (error instanceof CoreRpcError && error.kind === "not_text")
            return NOT_TEXT;
          throw coreGate(error);
        }
        if (typeof reply.text !== "string")
          throw new HostUnavailableError("This host's file could not be read");
        chunks.push(reply.text);
        if (
          typeof reply.lines !== "number" ||
          typeof reply.last !== "number" ||
          reply.last >= reply.lines
        )
          return chunks.join("");
        if (
          !Number.isSafeInteger(reply.last) ||
          reply.last < offset ||
          !reply.text.length
        )
          throw new HostUnavailableError(
            "This host's file read made no progress",
          );
        offset = reply.last + 1;
      }
    },
    async writeBytes(path, data, timeoutMs) {
      try {
        await core.hostFiles(
          "file.write",
          { path, data: data.toString("base64") },
          timeoutMs,
        );
      } catch (error) {
        throw coreGate(error);
      }
    },
    variables: (names, timeoutMs) => printenv(exec, names, timeoutMs),
  };
}

/** Programs that only read: safe for a transport to run twice. */
const READ_ONLY = new Set([
  "cat",
  "find",
  "head",
  "od",
  "printenv",
  "readlink",
  "realpath",
  "stat",
]);

/** The line a Herdr-TUI-only host runs for one program: quoted, C locale. */
const commandLine = (argv: readonly string[], input = false) =>
  ["env LC_ALL=C", ...argv.map(shQuote), ...(input ? [] : ["</dev/null"])].join(
    " ",
  );

/**
 * A Herdr-TUI-only host: `run` executes one line there (over the
 * connection's SSH; in tests a container's `sh -c`). Every line is one
 * plain command with quoted arguments.
 */
export function commandHostShell(options: {
  windows: boolean;
  /** `readOnly`: the command changes nothing, so a transport may rerun it. */
  run(
    line: string,
    timeoutMs: number,
    input: Buffer | undefined,
    readOnly: boolean,
  ): Promise<{ code: number; stdout: Buffer | string; stderr?: string }>;
}): HostShell {
  const run = async (
    line: string,
    timeoutMs: number,
    input: Buffer | undefined,
    readOnly: boolean,
  ) => {
    const result = await options.run(line, timeoutMs, input, readOnly);
    return {
      code: result.code,
      stdout: Buffer.isBuffer(result.stdout)
        ? result.stdout
        : Buffer.from(result.stdout, "utf8"),
      stderr: result.stderr ?? "",
    };
  };
  const exec: HostShell["exec"] = (argv, timeoutMs, input) =>
    run(
      commandLine(argv, input !== undefined),
      timeoutMs,
      input,
      READ_ONLY.has(argv[0] ?? ""),
    );
  return {
    route: "command",
    windows: options.windows,
    exec,
    variables: (names, timeoutMs) => printenv(exec, names, timeoutMs),
  };
}

const MISSING = /: (?:No such file or directory|Not a directory)$/;
/**
 * Whether a failed command's errors (C locale) only name missing paths: an
 * absent file or folder, never an unreadable one.
 */
export const onlyMissing = (stderr: string) => {
  const lines = stderr.split("\n").filter((line) => line.trim());
  return lines.length > 0 && lines.every((line) => MISSING.test(line.trim()));
};

/** What a host can do, learned once per connection generation (task 1.2). */
export type HostReach = {
  route: HostShell["route"];
  windows: boolean;
  /** `stat`'s dialect; null where neither answers (a Windows host). */
  stat: StatDialect | null;
  /** `realpath`, or `readlink -f` where there is none (older macOS). */
  realpath: string[] | null;
};

const PROBE_MS = 10_000;
const reached = new WeakMap<HostShell, Promise<HostReach>>();

/**
 * Probes a host's reach once: the shell object lives exactly as long as
 * its connection generation, so a new generation probes again. Failures
 * are retained too: an unavailable host is not repeatedly probed.
 */
export function hostReach(shell: HostShell): Promise<HostReach> {
  let reach = reached.get(shell);
  if (!reach) {
    reach = probe(shell);
    reached.set(shell, reach);
  }
  return reach;
}

async function probe(shell: HostShell): Promise<HostReach> {
  shell.checkRead?.();
  const reach: HostReach = {
    route: shell.route,
    windows: shell.windows,
    stat: null,
    realpath: null,
  };
  if (shell.windows) return reach;
  for (const [dialect, argv] of dialectProbes) {
    const result = await shell.exec(argv, PROBE_MS);
    if (
      result.code === 0 &&
      parseStatLines(result.stdout.toString("utf8")).entries.has("/")
    ) {
      reach.stat = dialect;
      break;
    }
  }
  for (const tool of [["realpath"], ["readlink", "-f"]])
    if ((await shell.exec([...tool, "--", "/"], PROBE_MS)).code === 0) {
      reach.realpath = tool;
      break;
    }
  return reach;
}

/** The reach a host needs for its files, or why it is unavailable. */
export async function unixReach(shell: HostShell) {
  const reach = await hostReach(shell);
  if (reach.windows)
    throw new HostUnavailableError(
      "Folders on a Windows host need herdr-core's file listing, which is not out yet",
    );
  if (!reach.stat || !reach.realpath)
    throw new HostUnavailableError(
      "This host has no standard stat or realpath command",
    );
  return reach as HostReach & { stat: StatDialect; realpath: string[] };
}
