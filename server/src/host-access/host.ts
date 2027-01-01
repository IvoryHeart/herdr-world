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
import {
  CoreRpcError,
  CoreUnavailableError,
  CoreUnsupportedError,
} from "../herdr-core/errors";
import type { CoreHostFileMethod } from "../herdr-core/client";
import {
  systemClock,
  systemScheduler,
  type Clock,
  type Scheduler,
} from "../service/clock";
import { shQuote } from "../utils/process-utils";
import { NOT_WHOLE, rememberHostFact } from "./remembered";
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
  clock?: Clock;
  scheduler?: Scheduler;
  onFailure?(message: string): void;
  hostMethods?(): readonly string[];
  hostFiles(
    method: CoreHostFileMethod,
    params: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<unknown>;
};

// hc refuses the command before spawning it. Other "unavailable" replies
// give no such guarantee and can contain private paths or command text.
const execFull = (error: unknown) =>
  error instanceof CoreRpcError &&
  error.kind === "unavailable" &&
  /^\d{1,6} execs are running already$/.test(error.message);

class CoreBusyError extends HostUnavailableError {}
const EXEC_BACKOFF_MS = [100, 250];

/**
 * The capability gate (task 1.3): a herdr-core host without a method World
 * needs, or one that answers `needs_update`, is unavailable until hc is
 * updated there. World never falls back to SSH for it.
 */
function coreGate(
  method: CoreHostFileMethod,
  error: unknown,
): HostUnavailableError {
  if (
    error instanceof CoreUnsupportedError ||
    (error instanceof CoreRpcError && error.kind === "needs_update")
  )
    return new HostUnavailableError(
      "This host's herdr-core is too old for this; update hc there",
      "update hc",
    );
  const operation = `This host's herdr-core ${method}`;
  if (error instanceof CoreRpcError) {
    if (method === "machine.exec" && execFull(error))
      return new CoreBusyError(`${operation} (unavailable): ${error.message}`);
    const kind =
      error.kind && /^[a-z][a-z0-9_]{0,47}$/.test(error.kind)
        ? error.kind
        : `RPC ${error.code}`;
    return new HostUnavailableError(`${operation} failed (${kind})`);
  }
  if (error instanceof CoreUnavailableError)
    return new HostUnavailableError(
      error.message === `timeout: ${method}`
        ? `${operation} timed out`
        : `${operation} lost its connection`,
    );
  return new HostUnavailableError(`${operation} failed`);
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
  parallel = names.length || 1,
  owner?: HostShell,
  clock?: Clock,
) {
  const one = async (name: string) => {
    const result = await exec(["printenv", name], timeoutMs);
    if (result.code === 1) return undefined;
    if (result.code !== 0)
      throw new HostUnavailableError("This host's environment is unreadable");
    return result.stdout.toString("utf8").replace(/\n$/, "") || undefined;
  };
  const values: Record<string, string | undefined> = {};
  for (let at = 0; at < names.length; at += parallel)
    await Promise.all(
      names.slice(at, at + parallel).map(async (name) => {
        if (!NAME.test(name)) throw new Error("Invalid variable name");
        // The login shell's variables change rarely: every agent poll on
        // this connection generation shares one read per name for a while.
        const value = owner
          ? await rememberHostFact(
              owner,
              `printenv\u0000${name}`,
              async () => ({ value: await one(name), keep: true }),
              clock,
            )
          : await one(name);
        if (value !== undefined) values[name] = value;
      }),
    );
  return values;
}

/** A herdr-core host: `machine.exec` (argv), `file.read`, `file.write`. */
export function coreHostShell(core: CoreFiles, windows = false): HostShell {
  const failure = (method: CoreHostFileMethod, error: unknown) => {
    const reason = coreGate(method, error);
    core.onFailure?.(reason.message);
    return reason;
  };
  const clock = core.clock ?? systemClock;
  const scheduler = core.scheduler ?? systemScheduler;
  const exec: HostShell["exec"] = async (argv, timeoutMs, input) => {
    let reply: Record<string, unknown>;
    // Other readers (including other Worlds) share hc's exec slots. Only
    // retry an explicit capacity refusal for a read, within its original bound.
    const readOnly = !input && READ_ONLY.has(argv[0] ?? "");
    const deadline = clock.monotonic() + timeoutMs;
    let remaining = timeoutMs;
    for (let attempt = 0; ; attempt++) {
      try {
        reply = record(
          await core.hostFiles(
            "machine.exec",
            {
              argv,
              env: { LC_ALL: "C" },
              ...(input ? { input: input.toString("base64") } : {}),
              timeout: Math.max(1, Math.ceil(remaining / 1000)),
            },
            remaining + 5_000,
          ),
        );
        break;
      } catch (error) {
        // A program the host does not have is an answer, not a failure.
        if (error instanceof CoreRpcError && error.kind === "spawn_failed")
          return { code: 127, stdout: Buffer.alloc(0), stderr: "" };
        const delay = EXEC_BACKOFF_MS[attempt];
        if (
          !readOnly ||
          !delay ||
          !execFull(error) ||
          clock.monotonic() + delay >= deadline
        )
          throw failure("machine.exec", error);
        await new Promise<void>((resolve) =>
          scheduler.schedule(resolve, delay),
        );
        remaining = Math.ceil(deadline - clock.monotonic());
        if (remaining <= 0) throw failure("machine.exec", error);
      }
    }
    // Output cut at core's limit, or ended by its timeout, is never whole.
    const whole =
      typeof reply.code === "number" &&
      reply.timed_out !== true &&
      reply.truncated !== true;
    return {
      code: whole ? (reply.code as number) : NOT_WHOLE,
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
  const shell: HostShell = {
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
          throw failure("file.read", error);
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
        throw failure("file.write", error);
      }
    },
    // Leave room for simultaneous Library, harness and session reads.
    variables: (names, timeoutMs) =>
      printenv(exec, names, timeoutMs, 4, shell, clock),
  };
  return shell;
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
  const shell: HostShell = {
    route: "command",
    windows: options.windows,
    exec,
    variables: (names, timeoutMs) =>
      printenv(exec, names, timeoutMs, undefined, shell),
  };
  return shell;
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
 * its connection generation, so a new generation probes again. A full
 * command pool says nothing about capability, so let the next read probe.
 */
export function hostReach(shell: HostShell): Promise<HostReach> {
  let reach = reached.get(shell);
  if (!reach) {
    reach = probe(shell).catch((error: unknown) => {
      if (error instanceof CoreBusyError) reached.delete(shell);
      throw error;
    });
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
