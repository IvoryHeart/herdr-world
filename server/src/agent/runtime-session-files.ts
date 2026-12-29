/** Chat's files through this generation's runtime; every command is one argv. */
import { sessionStatBatch } from "./session-stat-batch";
import { createHash } from "node:crypto";
import { posix as path } from "node:path";
import { hostFacts } from "../host-access/facts";
import { NOT_TEXT, type HostShell } from "../host-access/host";
import { processFileEvidence } from "./process-file-evidence";
import { claudeProcessSession } from "./claude-process-session";
import { processTranscriptSession } from "./process-transcript";
import type { HostFileInfo } from "../host-access/stat";
import type { AgentSessionFileAccess } from "./session-file-access";
import {
  piSessionDirectoryName,
  validateCodexSessionId,
} from "./session-file-access";
import {
  censusName,
  type CensusFile,
  type CensusHarness,
} from "./session-census-files";
import {
  plainTranscriptPath,
  transcriptPaths,
  transcriptText,
  transcriptPrefix,
} from "./session-transcript";
import { findClaudeSuccessor } from "./claude-session-files";
import type { SessionFile } from "./session-types";

const TIMEOUT = 15_000;
const READ_TIMEOUT = 60_000;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PREFIX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{5,12}$/i;
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

export function runtimeSessionFiles(args: {
  shell: HostShell;
  now(): number;
  keptTextBytes?: number;
}): AgentSessionFileAccess &
  Required<
    Pick<
      AgentSessionFileAccess,
      "findClaudeSessionById" | "findClaudeSuccessor" | "findPiSessionForCwd"
    >
  > {
  const { shell } = args;
  const facts = hostFacts(shell);
  const stat = sessionStatBatch(facts.stat);
  const run = async (
    argv: string[],
    timeout = READ_TIMEOUT,
  ): Promise<Buffer> => {
    const reply = await shell.exec(argv, timeout);
    if (reply.code !== 0)
      throw new Error(reply.stderr || `Session read failed (${reply.code})`);
    return reply.stdout;
  };
  const native = async (file: string): Promise<Buffer | null> => {
    if (!shell.readText || file.endsWith(".zst")) return null;
    const text = await shell.readText(file, READ_TIMEOUT);
    if (text === null) throw new Error("Session file no longer exists");
    return text === NOT_TEXT ? null : Buffer.from(text);
  };
  const metadata = (file: string, info: HostFileInfo): SessionFile => ({
    path: file,
    size: info.size,
    mtimeMs: info.modifiedMs,
    identity: info.signature.split(":").slice(0, 2).join(":"),
    changeToken: info.signature,
  });
  const statFile = async (file: string): Promise<SessionFile | null> => {
    for (const candidate of transcriptPaths(file)) {
      if (shell.windows) {
        const text = await shell.readText?.(candidate, TIMEOUT);
        if (text == null) continue;
        if (text === NOT_TEXT)
          throw new Error("This Windows transcript is not readable as text");
        return {
          path: candidate,
          size: Buffer.byteLength(text),
          mtimeMs: 0,
          identity: candidate,
          changeToken: digest(Buffer.from(text)),
        };
      }
      let info = await stat(candidate);
      if (info?.kind === "link") {
        const real = await facts.real(candidate);
        if (!real) continue;
        info = await stat(real);
      }
      if (info?.kind === "file") return metadata(candidate, info);
    }
    return null;
  };
  let environment: Promise<Record<string, string>> | undefined;
  const folders = () =>
    (environment ??= (async () => {
      if (shell.windows)
        throw new Error(
          "Discovering Windows session folders needs herdr-core's file listing (requested upstream)",
        );
      const env = await shell.variables(
        [
          "HOME",
          "CODEX_HOME",
          "CLAUDE_CONFIG_DIR",
          "PI_CODING_AGENT_DIR",
          "PI_CONFIG_DIR",
        ],
        TIMEOUT,
      );
      const home = env.HOME;
      if (!home?.startsWith("/"))
        throw new Error("This host has no home folder");
      const folder = (value: string | undefined, fallback: string) => {
        const raw = value || `${home}/${fallback}`;
        return path.resolve(
          home,
          raw === "~" || raw.startsWith("~/") ? home + raw.slice(1) : raw,
        );
      };
      return {
        claude: folder(env.CLAUDE_CONFIG_DIR, ".claude"),
        codex: folder(env.CODEX_HOME, ".codex"),
        pi: folder(env.PI_CODING_AGENT_DIR, ".pi/agent"),
        omp: path.join(home, env.PI_CONFIG_DIR || ".omp", "agent"),
      };
    })());
  async function found(root: string, options: string[]) {
    return [...(await facts.stat(await facts.paths(root, options))).entries()]
      .filter(([, info]) => info.kind === "file")
      .map(([file, info]) => metadata(file, info));
  }
  async function codex(prefix: string, exact: boolean) {
    const roots = await folders();
    const matches = new Map<string, SessionFile>();
    for (const folder of ["sessions", "archived_sessions"]) {
      const files = await found(`${roots.codex}/${folder}`, [
        "-maxdepth",
        "5",
        "-type",
        "f",
        "(",
        "-name",
        `*-${prefix}${exact ? "" : "*"}.jsonl`,
        "-o",
        "-name",
        `*-${prefix}${exact ? "" : "*"}.jsonl.zst`,
        ")",
      ]);
      for (const file of files) {
        const plain = plainTranscriptPath(file.path);
        if (!matches.has(plain) || file.path === plain)
          matches.set(plain, file);
      }
    }
    return [...matches.values()];
  }
  const kept = new Map<string, { identity: string; bytes: Buffer }>();
  let keptBytes = 0;
  const budget = args.keptTextBytes ?? 32 * 1024 * 1024;
  async function bytes(file: string): Promise<Buffer> {
    // Core owns the text read. No SSH or shell fallback, including needs_update.
    if (shell.readText) {
      const text = await native(file);
      if (text) return text;
    }
    const meta = await statFile(file);
    if (!meta) throw new Error("Session file no longer exists");
    const old = kept.get(file);
    let data: Buffer;
    // Check the entire old prefix, including edits outside the overlap. These
    // are individual standard commands; no script or hash helper is installed.
    if (
      old &&
      old.identity === meta.identity &&
      (meta.size ?? 0) >= old.bytes.length &&
      (await run(["head", "-c", String(old.bytes.length), "--", file])).equals(
        old.bytes,
      )
    ) {
      const overlap = Math.min(4096, old.bytes.length);
      const tail = await run([
        "tail",
        "-c",
        `+${old.bytes.length - overlap + 1}`,
        "--",
        file,
      ]);
      data = tail
        .subarray(0, overlap)
        .equals(old.bytes.subarray(old.bytes.length - overlap))
        ? Buffer.concat([old.bytes, tail.subarray(overlap)])
        : await run(["cat", "--", file]);
    } else data = await run(["cat", "--", file]);
    if (old) {
      keptBytes -= old.bytes.length;
      kept.delete(file);
    }
    if (data.length <= budget) {
      kept.set(file, { identity: meta.identity ?? "", bytes: data });
      keptBytes += data.length;
      while (keptBytes > budget) {
        const first = kept.keys().next().value!;
        keptBytes -= kept.get(first)!.bytes.length;
        kept.delete(first);
      }
    }
    return data;
  }
  const evidence = processFileEvidence(shell);
  const port: AgentSessionFileAccess &
    Required<
      Pick<
        AgentSessionFileAccess,
        "findClaudeSessionById" | "findClaudeSuccessor" | "findPiSessionForCwd"
      >
    > = {
    remote: true,
    statFile,
    async findClaudeSessionForProcess(pid) {
      return claudeProcessSession(pid, await evidence.claudeRecord(pid));
    },
    async findAgentSessionForProcess(agent, pid) {
      return processTranscriptSession(agent, await evidence.transcript(pid));
    },
    async readText(file) {
      const actual = (await statFile(file))?.path ?? file;
      return transcriptText(
        actual,
        new Response(Uint8Array.from(await bytes(actual))).body!,
      );
    },
    async readPrefix(file, limit) {
      const actual = (await statFile(file))?.path ?? file;
      const text = await native(actual);
      const compressed = actual.endsWith(".zst");
      const transfer = compressed
        ? 1024 * 1024
        : Math.max(1, Math.floor(limit));
      const got = text
        ? text.subarray(0, transfer)
        : await run(["head", "-c", String(transfer), "--", actual]);
      try {
        return await transcriptPrefix(
          actual,
          new Response(Uint8Array.from(got)).body!,
          limit,
        );
      } catch (error) {
        if (compressed && got.length === transfer)
          throw new Error(
            "Compressed transcript prefix exceeds the 1 MiB transfer budget.",
            { cause: error },
          );
        throw error;
      }
    },
    async readDownloadBody(file) {
      return Uint8Array.from(await bytes(file)).buffer;
    },
    async readPrefixes(paths, limit) {
      const result = new Map<string, Uint8Array>();
      for (const file of paths)
        try {
          result.set(file, await port.readPrefix(file, limit));
        } catch {
          /* Unreadable files are skipped by the census. */
        }
      return result;
    },
    async clockOffset() {
      const before = args.now();
      const output = (await run(["date", "+%s%N"], TIMEOUT)).toString().trim();
      const after = args.now();
      if (/^\d{19}$/.test(output))
        return {
          offsetMs: Number(output) / 1e6 - (before + after) / 2,
          uncertaintyMs: (after - before) / 2 + 1,
        };
      const seconds = /^(\d{9,11})N?$/.exec(output)?.[1];
      if (!seconds) throw new Error("The host did not report its time");
      return {
        offsetMs: Number(seconds) * 1000 + 500 - (before + after) / 2,
        uncertaintyMs: (after - before) / 2 + 500,
      };
    },
    async findClaudeSessionById(id) {
      if (!UUID.test(id))
        throw new Error("Expected a complete Claude session ID.");
      const roots = await folders();
      const root = await facts.real(`${roots.claude}/projects`);
      if (!root) return null;
      let matches: string[];
      try {
        matches = await facts.paths(root, [
          "-mindepth",
          "2",
          "-maxdepth",
          "2",
          "-type",
          "f",
          "-name",
          `${id}.jsonl`,
        ]);
      } catch (error) {
        throw new Error(
          `Invalid Claude session lookup response: ${String(error)}`,
          { cause: error },
        );
      }
      if (matches.length > 1)
        throw new Error("Multiple transcripts match this Claude session ID.");
      const only = matches[0];
      const prefix = root === "/" ? root : `${root}/`;
      const parts = only?.startsWith(prefix)
        ? only.slice(prefix.length).split("/")
        : [];
      if (
        only &&
        (parts.length !== 2 ||
          !parts[0] ||
          parts[0] === "." ||
          parts[0] === ".." ||
          parts[1] !== `${id}.jsonl`)
      )
        throw new Error("Invalid Claude session lookup path");
      if (!only) return null;
      try {
        const info = (await facts.stat([only])).get(only);
        return info?.kind === "file" ? metadata(only, info) : null;
      } catch (error) {
        throw new Error(
          `Invalid Claude session lookup path: ${String(error)}`,
          { cause: error },
        );
      }
    },
    async findCodexSessionById(id) {
      validateCodexSessionId(id);
      const matches = await codex(id, true);
      if (matches.length > 1)
        throw new Error("Multiple transcripts match this Codex session ID.");
      return matches[0] ?? null;
    },
    async findCodexSessionByPrefix(prefix) {
      if (!PREFIX.test(prefix))
        throw new Error("Expected a Codex session ID prefix.");
      const matches = await codex(prefix, false);
      return matches.length > 1 ? "ambiguous" : (matches[0] ?? null);
    },
    async findPiSessionById(id) {
      if (!/^[\w-]{1,200}$/.test(id))
        throw new Error("Expected a Pi session ID");
      const roots = await folders();
      const matches = await found(`${roots.pi}/sessions`, [
        "-maxdepth",
        "2",
        "-type",
        "f",
        "(",
        "-name",
        `${id}.jsonl`,
        "-o",
        "-name",
        `*_${id}.jsonl`,
        ")",
      ]);
      return matches.sort((a, b) => b.mtimeMs - a.mtimeMs)[0] ?? null;
    },
    async findPiSessionForCwd(cwd) {
      const name = piSessionDirectoryName(cwd);
      if (!name) return null;
      const roots = await folders();
      return (
        (
          await found(`${roots.pi}/sessions/${name}`, [
            "-maxdepth",
            "1",
            "-type",
            "f",
            "-name",
            "*.jsonl",
          ])
        ).sort((a, b) => b.mtimeMs - a.mtimeMs)[0] ?? null
      );
    },
    async findClaudeSuccessor(file, id) {
      return findClaudeSuccessor(port, file, id, async () =>
        (
          await found(path.dirname(file), [
            "-maxdepth",
            "1",
            "-type",
            "f",
            "-name",
            "*.jsonl",
            "-newer",
            file,
          ])
        ).map((one) => one.path),
      );
    },
    async listCensusFiles() {
      const roots = await folders();
      const result: CensusFile[] = [];
      for (const harness of [
        "claude",
        "codex",
        "pi",
        "omp",
      ] as CensusHarness[]) {
        const dirs =
          harness === "codex"
            ? ["sessions", "archived_sessions"]
            : [harness === "claude" ? "projects" : "sessions"];
        for (const dir of dirs)
          for (const file of await found(`${roots[harness]}/${dir}`, [
            "-maxdepth",
            harness === "codex" ? "5" : "2",
            "-type",
            "f",
          ]))
            if (censusName(harness, path.basename(file.path)))
              result.push({
                harness,
                path: file.path,
                mtimeMs: file.mtimeMs,
                size: file.size ?? 0,
              });
      }
      return result;
    },
  };
  return port;
}
