/**
 * Process-bound Chat evidence, parsed in World. Another host is read with
 * individual commands; World's own computer is read with Bun's file calls
 * (`localProcessFiles`), so polling its agents starts no program. Both keep
 * the same 3000 ms deadline per read.
 */
import { constants } from "node:fs";
import { open, readdir, readlink, stat } from "node:fs/promises";
import { systemScheduler, type Scheduler } from "../service/clock";
import { posix } from "node:path";
import type { HostShell } from "../host-access/host";
import {
  HostUnavailableError,
  hostReach,
  onlyMissing,
} from "../host-access/host";
import { NOT_WHOLE } from "../host-access/remembered";
import { statArgv } from "../host-access/stat";
import {
  folderPaths,
  folderVariables,
  hostPaths,
  type FolderContext,
  type HarnessFolder,
} from "./harness-folders";
import { harnessEntry } from "../../../shared/harnessRegistry";
import { processRecord } from "./claude-process-session";
import {
  PROCESS_TRANSCRIPT_LIMIT,
  processTranscriptSession,
} from "./process-transcript";

/** @internal PID validation is shared by the evidence regression cases. */
export function processId(pid: number): number {
  if (!Number.isSafeInteger(pid) || pid <= 1)
    throw new Error("Expected a process ID.");
  return pid;
}

/**
 * The same facts the commands print, read on World's own computer: no
 * `cat`, `head`, `find`, `stat`, `readlink` or `realpath` per agent poll.
 */
export type ProcessFiles = {
  /** Up to `limit` bytes of a file as text; null when it cannot be read. */
  read(file: string, limit: number): Promise<string | null>;
  /** `/proc/<pid>/fd/<n>` links; null without a readable `/proc`. */
  descriptors(pid: number): Promise<string[] | null>;
  /** Whether a link's target is a regular file (`stat -L`). */
  regular(file: string): Promise<boolean>;
  /** A link's own text (`readlink`); null when it cannot be read. */
  link(file: string): Promise<string | null>;
  /** The harness's configuration folders, found as `hostPaths` finds them. */
  paths(id: string, ctx: FolderContext): string[];
};

/** @internal The deadline each evidence read had as a command, kept for file calls. */
export const PROCESS_FILE_TIMEOUT_MS = 3000;

/**
 * @internal Exported for the stalled-read regression case.
 * Each call answers "cannot read" once `timeoutMs` passes, as a command that
 * timed out did, so a stalled file never leaves a poll in flight.
 */
export function boundedProcessFiles(
  files: ProcessFiles,
  scheduler: Scheduler,
  timeoutMs = PROCESS_FILE_TIMEOUT_MS,
): ProcessFiles {
  const bounded = <T>(work: Promise<T>, fallback: T) =>
    new Promise<T>((resolve) => {
      const timer = scheduler.schedule(() => resolve(fallback), timeoutMs);
      work.then(
        (value) => {
          timer.cancel();
          resolve(value);
        },
        () => {
          timer.cancel();
          resolve(fallback);
        },
      );
    });
  return {
    read: (file, limit) => bounded(files.read(file, limit), null),
    descriptors: (pid) => bounded(files.descriptors(pid), null),
    regular: (file) => bounded(files.regular(file), false),
    link: (file) => bounded(files.link(file), null),
    paths: (id, ctx) => files.paths(id, ctx),
  };
}

/** Opening never waits for a FIFO's writer; only regular files are read. */
const OPEN_FLAGS =
  constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOCTTY;

const ownComputerFiles: ProcessFiles = {
  async read(file, limit) {
    try {
      const handle = await open(file, OPEN_FLAGS);
      try {
        // A FIFO, socket or device could block a read: `head` timed out there.
        if (!(await handle.stat()).isFile()) return null;
        const buffer = Buffer.alloc(limit);
        let size = 0;
        // Short reads are normal for /proc files: read until end or limit.
        while (size < limit) {
          const { bytesRead } = await handle.read(buffer, size, limit - size);
          if (!bytesRead) break;
          size += bytesRead;
        }
        return buffer.toString("utf8", 0, size);
      } finally {
        await handle.close();
      }
    } catch {
      return null;
    }
  },
  async descriptors(pid) {
    const directory = `/proc/${pid}/fd`;
    try {
      return (await readdir(directory, { withFileTypes: true }))
        .filter((entry) => entry.isSymbolicLink())
        .map((entry) => posix.join(directory, entry.name));
    } catch {
      return null;
    }
  },
  async regular(file) {
    try {
      return (await stat(file)).isFile();
    } catch {
      return false;
    }
  },
  async link(file) {
    try {
      return await readlink(file);
    } catch {
      return null;
    }
  },
  paths: (id, ctx) => folderPaths(id, ctx),
};

export const localProcessFiles = boundedProcessFiles(
  ownComputerFiles,
  systemScheduler,
);

/** Hosts (one shell per connection generation) found to have no `/proc`. */
const withoutProc = new WeakSet<HostShell>();

export function processFileEvidence(shell: HostShell, files?: ProcessFiles) {
  // A command refused over SSH (255) or ended before it finished on the
  // host (-1) says nothing about the process: the host could not be read,
  // and the caller says so (as for a command that could not run at all).
  const exec = async (argv: string[]) => {
    let reply: Awaited<ReturnType<HostShell["exec"]>>;
    try {
      reply = await shell.exec(argv, PROCESS_FILE_TIMEOUT_MS);
    } catch (error) {
      // An SSH command that could not run: the host, not the process.
      if (error instanceof HostUnavailableError || !(error instanceof Error))
        throw error;
      throw new HostUnavailableError(error.message);
    }
    if (reply.code === NOT_WHOLE)
      throw new HostUnavailableError("This host's command did not finish");
    if (reply.code === 255 && shell.route === "command")
      throw new HostUnavailableError("This host could not be reached");
    return reply;
  };
  const head = async (file: string, limit: number) => {
    if (files) return (await files.read(file, limit)) ?? "";
    if (shell.readText) {
      const text = await shell.readText(file, 3000);
      return typeof text === "string" ? text.slice(0, limit) : "";
    }
    const reply = await exec(["head", "-c", String(limit), "--", file]);
    return reply.code === 0 ? reply.stdout.toString("utf8") : "";
  };
  // `missing`: the host's `cat` answered that the file does not exist.
  const procStat = async (
    pid: number,
  ): Promise<{ text: string | null; missing: boolean }> => {
    if (files)
      return {
        text: await files.read(`/proc/${pid}/stat`, 4096),
        missing: false,
      };
    // A host whose `cat` said the file is missing and whose `ps` then
    // answered has no `/proc`: asking it again on every poll only queues a
    // command that fails. Any other failing `cat` says nothing about `/proc`.
    if (withoutProc.has(shell)) return { text: null, missing: false };
    const linux = await exec(["cat", "--", `/proc/${pid}/stat`]);
    return linux.code === 0
      ? { text: linux.stdout.toString("utf8"), missing: false }
      : { text: null, missing: linux.code === 1 && onlyMissing(linux.stderr) };
  };
  const start = async (pid: number) => {
    const { text, missing } = await procStat(pid);
    if (text !== null)
      return text.slice(text.lastIndexOf(")") + 2).split(" ")[19] ?? "";
    // Without /proc this computer is not Linux: no program would find more.
    if (files && process.platform === "linux") return "";
    const mac = await exec([
      "env",
      "TZ=UTC",
      "ps",
      "-o",
      "lstart=",
      "-p",
      String(pid),
    ]);
    if (mac.code !== 0) return "";
    if (missing) withoutProc.add(shell);
    return mac.stdout.toString("utf8").trim();
  };
  const listDescriptors = async (pid: number) => {
    if (files) return files.descriptors(pid);
    const listing = await exec([
      "find",
      `/proc/${pid}/fd`,
      "-mindepth",
      "1",
      "-maxdepth",
      "1",
      "-type",
      "l",
      "-print0",
    ]);
    if (listing.code !== 0) return null;
    return listing.stdout.toString("utf8").split("\0").filter(Boolean);
  };
  const regularReader = async () => {
    if (files) return files.regular;
    const reach = await hostReach(shell);
    const dialect = reach.stat;
    if (!dialect) return null;
    return async (file: string) => {
      const info = await exec([
        "stat",
        "-L",
        ...statArgv(dialect, [file]).slice(1),
      ]);
      return (
        info.code === 0 &&
        (parseInt(info.stdout.toString("utf8").split(" ")[0]!, 16) &
          0o170000) ===
          0o100000
      );
    };
  };
  const linkText = async (file: string) => {
    if (files) return files.link(file);
    const link = await exec(["readlink", "--", file]);
    return link.code === 0
      ? link.stdout.toString("utf8").replace(/\n$/, "")
      : null;
  };
  const kind = processRecord.kind;
  const configs = async () => {
    const env = await shell.variables(
      ["HOME", ...folderVariables([kind])],
      3000,
    );
    if (!env.HOME?.startsWith("/")) return [];
    if (files) return files.paths(kind, { env, home: env.HOME });
    return hostPaths(shell, kind, { env, home: env.HOME });
  };
  return {
    start,
    async nativeFolder(
      id: string,
      pid: number,
      before: string,
      folders: HarnessFolder[],
    ) {
      const parts = harnessEntry(id).folders?.parts;
      if (!parts) return null;
      if (id === kind && parts.processRecord) {
        const matches = [];
        for (const folder of folders) {
          const record = await head(
            posix.join(
              folder.path,
              parts.processRecord.replace("<pid>", String(pid)),
            ),
            processRecord.limit + 1,
          );
          if (processRecord.parse(pid, [before, before, record].join("\n")))
            matches.push(folder);
        }
        return matches.length === 1 ? matches[0] : null;
      }
      if (id !== "codex") return null;
      const held = processTranscriptSession(id, await this.transcript(pid));
      if (held?.kind !== "path") return null;
      const matches = folders.filter((folder) =>
        parts.sessions?.some((part) =>
          held.value.startsWith(posix.join(folder.path, part) + "/"),
        ),
      );
      return matches.length === 1 ? matches[0] : null;
    },
    async claudeRecord(pid: number): Promise<string> {
      processId(pid);
      if (shell.windows) return "";
      const roots = await configs();
      const before = await start(pid);

      let last = "";
      const part = harnessEntry(kind).folders!.parts.processRecord!.replace(
        "<pid>",
        String(pid),
      );
      for (const root of roots) {
        const record = await head(
          posix.join(root, part),
          processRecord.limit + 1,
        );
        const output = [before, await start(pid), record].join("\n");
        last = output;
        if (processRecord.parse(pid, output)) return output;
      }
      return last;
    },
    async transcript(pid: number): Promise<Buffer> {
      processId(pid);
      if (shell.windows) return Buffer.alloc(0);
      const before = await start(pid);
      if (!before) return Buffer.alloc(0);
      const root = (await configs()).join("\0c");
      const names = await listDescriptors(pid);
      let descriptors = "";
      if (names) {
        if (names.length > 512) return Buffer.alloc(0);
        const regular = await regularReader();
        if (!regular) return Buffer.alloc(0);
        for (const file of names) {
          const flags = /^flags:\s*([0-7]+)$/m.exec(
            await head(`/proc/${pid}/fdinfo/${posix.basename(file)}`, 4096),
          )?.[1];
          if (!flags || ![1, 2].includes(parseInt(flags, 8) & 3)) continue;
          if (!(await regular(file))) continue;
          const target = await linkText(file);
          if (target === null) continue;
          descriptors += `f${posix.basename(file)}\0au\0tREG\0n${target}\0`;
          if (/^rollout-.*\.jsonl$/.test(posix.basename(target))) {
            const first = (await head(target, 4096)).split("\n")[0] ?? "";
            descriptors +=
              first.includes('"thread_source":"subagent"') ||
              first.includes('"source":{"subagent":')
                ? "hs\0"
                : "hm\0";
          }
          if (Buffer.byteLength(descriptors) > PROCESS_TRANSCRIPT_LIMIT)
            return Buffer.alloc(0);
        }
      } else {
        const lsof = await exec([
          "lsof",
          "-nP",
          "-a",
          "-p",
          String(pid),
          "-F0fatn",
        ]);
        if (lsof.code !== 0 || lsof.stdout.length > PROCESS_TRANSCRIPT_LIMIT)
          return Buffer.alloc(0);
        descriptors = lsof.stdout.toString("utf8");
      }
      return Buffer.from(
        `${before}\0c${root}\0${descriptors}s${await start(pid)}\0`,
      );
    },
  };
}
