import { folderVariables } from "../agent/harness-folders";
import { USAGE_TOKEN_HARNESSES } from "../../../shared/usageHarnesses";
/**
 * A remote host's harness logs and logins through its runtime's own API
 * (#1734): the usage collector runs in World and reads the host with plain
 * programs every Unix host has (`find`, `stat`, `dd`, `realpath`,
 * `printenv`, `uname`), so the host needs neither Bun nor Node.
 *
 * - herdr-core: `machine.exec` with an argv (never a shell line), and
 *   `file.read` for a login's text.
 * - Herdr TUI: Herdr has no file API, so one quoted command line per fact
 *   over the connection's SSH (`agent/harness-access.ts`, shared with the
 *   University's harness reads).
 *
 * Only what the collector asks for crosses the connection: entry metadata,
 * the byte ranges of the logs it parses, and a login file read only for its
 * own request's header (account.ts). Nothing here logs or keeps a value.
 */
import type * as Fs from "node:fs/promises";
import { posix } from "node:path";
import { CoreRpcError } from "../herdr-core/errors";
import type { CoreHostFileMethod } from "../herdr-core/client";
import {
  commandHarnessRunner,
  HarnessHostError,
  coreHarnessRunner,
  onlyMissing,
  type HarnessRunner,
} from "../agent/harness-access";
import { shQuote } from "../utils/process-utils";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import { NOT_WHOLE } from "../host-access/remembered";

type HostBytes = { code: number; stdout: Buffer; stderr: string };

/** One remote host's files, through the runtime that owns the connection. */
export type UsageHost = {
  windows: boolean;
  /** A program by argv (C locale), its output as bytes; 127: not there. */
  exec(argv: string[], timeoutMs: number): Promise<HostBytes>;
  /** Text reads (a login file), shared with the University's reads. */
  text: HarnessRunner;
};

type CoreFiles = {
  hostFiles(
    method: CoreHostFileMethod,
    params: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<unknown>;
};

const SPAWN_FAILED = Symbol("spawn failed");

/** A herdr-core host: `machine.exec` for bytes, `file.read` for text. */
export function coreUsageHost(core: CoreFiles, windows = false): UsageHost {
  return {
    windows,
    text: coreHarnessRunner(core, windows),
    async exec(argv, timeoutMs) {
      // A missing program is an answer; any other refusal says nothing
      // about the host's files, and its text (maybe a path) stays here.
      const value = await core
        .hostFiles(
          "machine.exec",
          {
            argv,
            env: { LC_ALL: "C" },
            timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
          },
          timeoutMs + 5_000,
        )
        .catch((error: unknown) => {
          if (error instanceof CoreRpcError && error.kind === "spawn_failed")
            return SPAWN_FAILED;
          throw new Error("Usage host unavailable");
        });
      if (value === SPAWN_FAILED)
        return { code: 127, stdout: Buffer.alloc(0), stderr: "" };
      const reply =
        value && typeof value === "object"
          ? (value as Record<string, unknown>)
          : {};
      // Output cut at core's limit or ended by its timeout is never whole.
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
    },
  };
}

/**
 * A Herdr TUI host: `run` executes one shell line there (over the
 * connection's SSH, `sshUsageHost`) and returns its output as bytes.
 * @internal Tests run it on a local `sh` with only the host's tools.
 */
export function commandUsageHost(options: {
  windows: boolean;
  run(
    line: string,
    timeoutMs: number,
  ): Promise<{ code: number; stdout: Buffer; stderr: string }>;
}): UsageHost {
  const line = (argv: string[]) =>
    ["env LC_ALL=C", ...argv.map(shQuote), "</dev/null"].join(" ");
  return {
    windows: options.windows,
    exec: (argv, timeoutMs) => options.run(line(argv), timeoutMs),
    text: commandHarnessRunner({
      windows: options.windows,
      run: async (command, timeoutMs, input) => {
        if (input !== undefined)
          throw new Error("Usage never writes a host's files");
        const result = await options.run(command, timeoutMs);
        return { ...result, stdout: result.stdout.toString("utf8") };
      },
    }),
  };
}

/**
 * A Herdr TUI connection's remote host, read through that connection's own
 * SSH with plain commands, so the host needs nothing World ships (#1734).
 * None for this computer, which the local Worker reads.
 */
export function sshUsageHost(
  config: { sshHost?: string | null },
  platform: string | null | undefined,
  run: (
    argv: string[],
    timeoutMs: number,
  ) => Promise<{ code: number; stdout: Buffer; stderr: string }>,
): UsageHost | undefined {
  const destination = config.sshHost;
  if (!destination) return undefined;
  return commandUsageHost({
    windows: platform === "windows",
    run: (line, timeoutMs) =>
      run(sshReadCommandArgv(destination, line, [], "usage-host"), timeoutMs),
  });
}

/** What a reader learns about its host once per runtime generation. */
export type UsageHostFacts = {
  home: string;
  env: Record<string, string | undefined>;
  platform: string;
  stat: string[];
  /** `realpath`, or `readlink -f` where there is none (older macOS). */
  realpath: string[];
};

/** Each command's own bound; the collector's 10 s work deadline still rules. */
const COMMAND_MS = 10_000;
/** Bytes fetched per range read (core returns at most 8 MiB). */
const RANGE = 4 << 20;
const BLOCK = 4096;
/** The environment values the collector resolves its roots from. */
const ENV = folderVariables(USAGE_TOKEN_HARNESSES);

/**
 * `sh -c` script, every value a positional argument: path, expected
 * "dev ino", skip and count in 4 KiB blocks, then the `stat` argv that
 * prints an open descriptor's "dev ino" (`stat -L -c|-f '%d %i'`). It opens
 * the path once, refuses a link or any other file than the expected one,
 * and copies the range from that same descriptor.
 * @internal Tests check a host only ever runs this fixed script.
 */
export const READ_VERIFIED = [
  "p=$1 want=$2 skip=$3 count=$4; shift 4",
  '[ -f "$p" ] && [ ! -h "$p" ] || exit 3',
  'exec 3<"$p" || exit 3',
  'got=$("$@" <&3) || exit 3',
  '[ "$got" = "$want" ] || exit 3',
  'exec dd bs=4096 skip="$skip" count="$count" <&3',
].join("\n");

const unreadable = () => new Error("Usage host files unreadable");
const missing = () =>
  Object.assign(new Error("No such file"), { code: "ENOENT" });

/** HOME, the harness folders' variables, the platform and `stat`'s dialect. */
export async function readUsageHostFacts(
  host: UsageHost,
  signal: AbortSignal,
): Promise<UsageHostFacts> {
  const run = (argv: string[]) => {
    signal.throwIfAborted();
    return host.exec(argv, COMMAND_MS);
  };
  const value = async (name: string) => {
    const result = await run(["printenv", name]);
    // printenv exits 1 for an unset name; anything else is a failure.
    if (result.code === 1) return undefined;
    if (result.code !== 0) throw unreadable();
    return result.stdout.toString("utf8").replace(/\n$/, "") || undefined;
  };
  const home = await value("HOME");
  if (!home || !home.startsWith("/")) throw unreadable();
  const env: Record<string, string | undefined> = { HOME: home };
  for (const name of ENV) env[name] = await value(name);
  const uname = await run(["uname", "-s"]);
  const system = uname.code === 0 ? uname.stdout.toString("utf8").trim() : "";
  // GNU and busybox `stat -c`, BSD and macOS `stat -f`: the same five numbers.
  const gnu = ["stat", "-c", "%f %s %Y %d %i %n"];
  const bsd = ["stat", "-f", "%Xp %z %m %d %i %N"];
  let stat: string[] | null = null;
  for (const dialect of [gnu, bsd]) {
    const probe = await run([...dialect, "--", "/"]);
    if (probe.code === 0 && parseStat(probe.stdout.toString("utf8"))) {
      stat = dialect;
      break;
    }
  }
  if (!stat) throw unreadable();
  let realpath: string[] | null = null;
  for (const tool of [["realpath"], ["readlink", "-f"]])
    if ((await run([...tool, "--", "/"])).code === 0) {
      realpath = tool;
      break;
    }
  if (!realpath) throw unreadable();
  return {
    home,
    env,
    platform: system === "Darwin" ? "darwin" : system.toLowerCase(),
    stat,
    realpath,
  };
}

type Entry = {
  kind: "file" | "directory" | "link" | "other";
  size: number;
  mtimeMs: number;
  dev: string;
  ino: string;
};
const STAT_LINE = /^([0-9a-fA-F]+) (\d+) (\d+) (\d+) (\d+) (\/.*)$/;

/** One `stat` line per path; null when any line is not one. */
function parseStat(text: string): Map<string, Entry> | null {
  const entries = new Map<string, Entry>();
  for (const line of text.split("\n")) {
    if (!line) continue;
    const match = STAT_LINE.exec(line);
    if (!match) return null;
    const type = Number.parseInt(match[1]!, 16) & 0o170000;
    entries.set(match[6]!, {
      kind:
        type === 0o100000
          ? "file"
          : type === 0o040000
            ? "directory"
            : type === 0o120000
              ? "link"
              : "other",
      size: Number(match[2]),
      mtimeMs: Number(match[3]) * 1000,
      dev: match[4]!,
      ino: match[5]!,
    });
  }
  return entries;
}

const stats = (entry: Entry) => ({
  isFile: () => entry.kind === "file",
  isDirectory: () => entry.kind === "directory",
  isSymbolicLink: () => entry.kind === "link",
  size: entry.size,
  mtimeMs: entry.mtimeMs,
  dev: entry.dev,
  ino: entry.ino,
});

/** The collector's file port for one read: also `prepare` for its roots. */
export function usageHostFs(
  host: UsageHost,
  facts: UsageHostFacts,
  signal: AbortSignal,
) {
  const run = (argv: string[]) => {
    signal.throwIfAborted();
    return host.exec(argv, COMMAND_MS);
  };
  /** Every entry under a listed root, as `lstat` sees it. */
  const entries = new Map<string, Entry>();
  const children = new Map<string, string[]>();
  /** Roots whose whole tree (to the collector's depth) is in `entries`. */
  const listed: string[] = [];
  const statOf = async (path: string) => {
    const result = await run([...facts.stat, "--", path]);
    if (result.code !== 0) {
      if (onlyMissing(result.stderr)) throw missing();
      throw unreadable();
    }
    const entry = parseStat(result.stdout.toString("utf8"))?.get(path);
    if (!entry) throw unreadable();
    return entry;
  };
  /** `find` without -L never descends a link, so a listing is lstat's view. */
  const list = async (directory: string, depth: number) => {
    const result = await run([
      "find",
      directory,
      ...(depth === 1 ? ["-mindepth", "1"] : []),
      "-maxdepth",
      String(depth),
      "-exec",
      ...facts.stat,
      "{}",
      "+",
    ]);
    if (result.code !== 0) {
      if (onlyMissing(result.stderr)) throw missing();
      throw unreadable();
    }
    const found = parseStat(result.stdout.toString("utf8"));
    if (!found) throw unreadable();
    for (const path of found.keys())
      if (path !== directory && !path.startsWith(`${directory}/`))
        throw unreadable();
    return found;
  };
  const record = (found: Map<string, Entry>) => {
    for (const [path, entry] of found) {
      entries.set(path, entry);
      if (entry.kind === "directory" && !children.has(path))
        children.set(path, []);
    }
    for (const path of found.keys()) {
      const parent = posix.dirname(path);
      if (found.has(parent) || children.has(parent))
        children.get(parent)?.push(posix.basename(path));
    }
  };
  /**
   * A listed path's answer: its entry, `null` when the listing proves it
   * absent, `undefined` when only the host can say (a link on the way).
   */
  const known = (path: string): Entry | null | undefined => {
    const root = listed.find((r) => path === r || path.startsWith(`${r}/`));
    if (!root) return undefined;
    const entry = entries.get(path);
    if (entry) return entry;
    for (
      let parent = posix.dirname(path);
      parent.length >= root.length;
      parent = posix.dirname(parent)
    ) {
      const above = entries.get(parent);
      if (above) return above.kind === "directory" ? null : undefined;
    }
    return undefined;
  };
  const fs = {
    constants: { O_RDONLY: 0, O_NOFOLLOW: 0 },
    /** Lists each resolved root once, to the collector's walk depth. */
    async prepare(roots: string[]) {
      for (const root of [...new Set(roots)]) {
        try {
          record(await list(root, 9));
          listed.push(root);
        } catch (error) {
          // An unreadable entry anywhere: answer this root path by path.
          signal.throwIfAborted();
          if ((error as { code?: string }).code === "ENOENT") continue;
        }
      }
    },
    async realpath(path: string) {
      const entry = known(path);
      if (entry === null) throw missing();
      if (entry && entry.kind !== "link") return path;
      // `find` fails on a missing path; GNU `realpath` alone would not.
      const result = await run([
        "find",
        path,
        "-maxdepth",
        "0",
        "-exec",
        ...facts.realpath,
        "--",
        "{}",
        "+",
      ]);
      if (result.code !== 0) {
        if (onlyMissing(result.stderr)) throw missing();
        throw unreadable();
      }
      const real = result.stdout.toString("utf8").replace(/\n$/, "");
      if (!real.startsWith("/") || real.includes("\n")) throw unreadable();
      return real;
    },
    async lstat(path: string) {
      const entry = known(path);
      if (entry === null) throw missing();
      return stats(entry ?? (await statOf(path)));
    },
    async opendir(directory: string) {
      let names = known(directory) ? children.get(directory) : undefined;
      if (!names) {
        const found = await list(directory, 1);
        record(found);
        names = [...found.keys()].map((path) => posix.basename(path));
      }
      const dirents = names.map((name) => {
        const entry = entries.get(posix.join(directory, name))!;
        return { name, ...stats(entry) };
      });
      return (async function* () {
        yield* dirents;
      })();
    },
    /**
     * A handle bound to one file identity, as O_NOFOLLOW and the collector's
     * verified descriptor are: `stat` asks the host (lstat, so a link that
     * replaced the file fails the collector's check) and fixes the identity
     * the collector verified; every range read then opens the path once on
     * the host and reads it with `dd` only when that open descriptor is the
     * same file (`READ_VERIFIED`), so a swap after the check reads nothing.
     */
    async open(path: string) {
      let size = 0;
      let identity: string | null = null;
      let window: { start: number; bytes: Buffer } | null = null;
      return {
        async stat() {
          const entry = await statOf(path);
          const id = `${entry.dev} ${entry.ino}`;
          // An open descriptor's identity never changes.
          if (identity !== null && identity !== id) throw unreadable();
          if (entry.kind === "file") identity = id;
          size = entry.size;
          return stats(entry);
        },
        async read(
          buffer: Buffer,
          offset: number,
          length: number,
          position: number,
        ) {
          if (identity === null) throw unreadable();
          if (
            !window ||
            position < window.start ||
            position >= window.start + window.bytes.length
          ) {
            // At most RANGE per command (core returns at most 8 MiB); the
            // collector's readAt asks again for the rest.
            const first = Math.floor(position / BLOCK);
            const end = Math.min(
              first * BLOCK + RANGE,
              Math.max(position + length, size),
            );
            const count = Math.ceil(end / BLOCK) - first;
            const result = await run([
              "sh",
              "-c",
              READ_VERIFIED,
              "sh",
              path,
              identity,
              String(first),
              String(count),
              facts.stat[0]!,
              "-L",
              facts.stat[1]!,
              "%d %i",
              // BSD stat with no path checks stdin directly. On macOS
              // /dev/fd/3 can identify the device entry instead of the log.
              ...(facts.stat[1] === "-c" ? ["/dev/fd/3"] : []),
            ]);
            if (result.code !== 0) throw unreadable();
            window = { start: first * BLOCK, bytes: result.stdout };
            if (position >= window.start + window.bytes.length)
              return { bytesRead: 0, buffer };
          }
          const from = position - window.start;
          const bytesRead = window.bytes.copy(
            buffer,
            offset,
            from,
            Math.min(window.bytes.length, from + length),
          );
          return { bytesRead, buffer };
        },
        async close() {
          window = null;
        },
      };
    },
    async readFile(path: string) {
      signal.throwIfAborted();
      // The shared layer's refusal reads like any unreadable host file.
      const text = await host.text
        .read(path, COMMAND_MS)
        .catch((error: unknown) => {
          throw error instanceof HarnessHostError ? unreadable() : error;
        });
      if (text === null) throw missing();
      return text;
    },
  };
  return fs as unknown as typeof Fs & {
    prepare(roots: string[]): Promise<void>;
  };
}
