/** Process-bound Chat evidence, read with individual commands and parsed in World. */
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
  folderVariables,
  hostPaths,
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

/** Hosts (one shell per connection generation) found to have no `/proc`. */
const withoutProc = new WeakSet<HostShell>();

export function processFileEvidence(shell: HostShell) {
  // A command refused over SSH (255) or ended before it finished on the
  // host (-1) says nothing about the process: the host could not be read,
  // and the caller says so (as for a command that could not run at all).
  const exec = async (argv: string[]) => {
    let reply: Awaited<ReturnType<HostShell["exec"]>>;
    try {
      reply = await shell.exec(argv, 3000);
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
    if (shell.readText) {
      const text = await shell.readText(file, 3000);
      return typeof text === "string" ? text.slice(0, limit) : "";
    }
    const reply = await exec(["head", "-c", String(limit), "--", file]);
    return reply.code === 0 ? reply.stdout.toString("utf8") : "";
  };
  const start = async (pid: number) => {
    // A host whose `cat` said the file is missing and whose `ps` then
    // answered has no `/proc`: asking it again on every poll only queues a
    // command that fails. Any other failing `cat` says nothing about `/proc`.
    let missing = false;
    if (!withoutProc.has(shell)) {
      const linux = await exec(["cat", "--", `/proc/${pid}/stat`]);
      if (linux.code === 0) {
        const text = linux.stdout.toString("utf8");
        return text.slice(text.lastIndexOf(")") + 2).split(" ")[19] ?? "";
      }
      missing = linux.code === 1 && onlyMissing(linux.stderr);
    }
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
  const kind = processRecord.kind;
  const configs = async () => {
    const env = await shell.variables(
      ["HOME", ...folderVariables([kind])],
      3000,
    );
    if (!env.HOME?.startsWith("/")) return [];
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
      let descriptors = "";
      if (listing.code === 0) {
        const names = listing.stdout
          .toString("utf8")
          .split("\0")
          .filter(Boolean);
        if (names.length > 512) return Buffer.alloc(0);
        const reach = await hostReach(shell);
        if (!reach.stat) return Buffer.alloc(0);
        for (const file of names) {
          const flags = /^flags:\s*([0-7]+)$/m.exec(
            await head(`/proc/${pid}/fdinfo/${posix.basename(file)}`, 4096),
          )?.[1];
          if (!flags || ![1, 2].includes(parseInt(flags, 8) & 3)) continue;
          const info = await exec([
            "stat",
            "-L",
            ...statArgv(reach.stat, [file]).slice(1),
          ]);
          if (
            info.code !== 0 ||
            (parseInt(info.stdout.toString("utf8").split(" ")[0]!, 16) &
              0o170000) !==
              0o100000
          )
            continue;
          const link = await exec(["readlink", "--", file]);
          if (link.code !== 0) continue;
          const target = link.stdout.toString("utf8").replace(/\n$/, "");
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
