import { commandHostShell, type HostShell } from "../host-access/host";
import { processFileEvidence } from "./process-file-evidence";
import { runtimeSessionFiles } from "./runtime-session-files";
import { systemClock } from "../service/clock";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import type { SessionFile } from "./session-types";
import { type CensusFile, listLocalCensusFiles } from "./session-census-files";
import {
  processTranscriptSession,
  type ProcessAgentSession,
  type ProcessUnknown,
} from "./process-transcript";
import { claudeProcessSession } from "./claude-process-session";
import { findClaudeSuccessor } from "./claude-session-files";
import {
  plainTranscriptPath,
  transcriptPaths,
  transcriptPrefix,
  transcriptText,
} from "./session-transcript";

type RunBinaryProcessWithTimeout = (
  argv: string[],
  timeoutMs: number,
) => Promise<{ code: number; stdout: Buffer; stderr: string }>;

export type AgentSessionFileAccess = {
  remote: boolean;
  /**
   * The transcript host's clock minus this service's, within
   * `uncertaintyMs`. Absent for this machine, whose clock is ours.
   */
  clockOffset?(): Promise<{ offsetMs: number; uncertaintyMs: number }>;
  statFile(path: string): Promise<SessionFile | null>;
  readText(path: string): Promise<string>;
  readPrefix(path: string, byteLimit: number): Promise<Uint8Array>;
  /**
   * Bytes [start, end) of a plain local transcript as stored, fewer when it
   * is shorter. Lets a growing transcript be read from where the last read
   * stopped (session-tail.ts); absent where only whole reads are possible.
   */
  readRange?(path: string, start: number, end: number): Promise<Uint8Array>;
  readDownloadBody(path: string): Promise<BodyInit>;
  findPiSessionById(id: string): Promise<SessionFile | null>;
  /** Optional host-local discovery for a Herdr-reported Claude UUID. */
  findClaudeSessionById?(id: string): Promise<SessionFile | null>;
  /**
   * The session Claude Code's own record names for the live process `pid`
   * on this host, bound to its start time (claude-process-session.ts).
   * Null when there is no record or it is not that process's.
   */
  findClaudeSessionForProcess?(pid: number): Promise<string | null>;
  /**
   * A unique writable native transcript/debug file held by this live
   * process; for Codex, `unknown` when a complete read names no single
   * current thread. Null when nothing could be read.
   */
  findAgentSessionForProcess?(
    agent: "claude" | "codex",
    pid: number,
  ): Promise<ProcessAgentSession | ProcessUnknown | null>;
  /**
   * The newest Pi session started in a directory: without Herdr's Pi
   * integration, nothing names the pane's session.
   */
  findPiSessionForCwd?(cwd: string): Promise<SessionFile | null>;
  /**
   * The transcript a Claude session went on in: the newest one beside it,
   * written since, whose records name its session (a resume or /clear starts a new
   * file Herdr does not learn about). Null when it is still the latest.
   */
  findClaudeSuccessor?(path: string, id: string): Promise<string | null>;
  findCodexSessionById(id: string): Promise<SessionFile | null>;
  /** Every transcript the host's harnesses keep (session-census-files.ts). */
  listCensusFiles?(): Promise<CensusFile[]>;
  /** The first bytes of several transcripts; unreadable ones are left out. */
  readPrefixes?(
    paths: readonly string[],
    byteLimit: number,
  ): Promise<Map<string, Uint8Array>>;
  /** The one transcript whose ID starts with `prefix`, if exactly one does. */
  findCodexSessionByPrefix(
    prefix: string,
  ): Promise<SessionFile | "ambiguous" | null>;
};

const CODEX_ID_PREFIX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{5,12}$/;

function validateCodexSessionPrefix(prefix: string) {
  if (!CODEX_ID_PREFIX.test(prefix)) {
    throw new Error("Expected a Codex session ID prefix.");
  }
}

export function validateCodexSessionId(id: string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Enter a complete Codex session ID.");
  }
}

export function codexHome() {
  const configured = process.env.CODEX_HOME?.trim();
  if (!configured) return join(homedir(), ".codex");
  if (configured === "~") return homedir();
  return configured.startsWith("~/")
    ? join(homedir(), configured.slice(2))
    : resolve(configured);
}

async function findLocalCodexSessionByPrefix(prefix: string) {
  validateCodexSessionPrefix(prefix);
  const matches = new Set<string>();
  for (const directory of ["sessions", "archived_sessions"]) {
    const root = join(codexHome(), directory);
    try {
      for await (const path of new Bun.Glob(
        `**/*-${prefix}*.jsonl{,.zst}`,
      ).scan({
        cwd: root,
        absolute: true,
        onlyFiles: true,
      })) {
        matches.add(plainTranscriptPath(path));
        if (matches.size > 1) return "ambiguous";
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  const [only] = matches;
  return only ? localSessionFile(only) : null;
}

async function findLocalCodexSession(id: string) {
  validateCodexSessionId(id);
  let found: string | null = null;
  for (const directory of ["sessions", "archived_sessions"]) {
    const root = join(codexHome(), directory);
    try {
      for await (const path of new Bun.Glob("**/*.jsonl{,.zst}").scan({
        cwd: root,
        absolute: true,
        onlyFiles: true,
      })) {
        const plain = plainTranscriptPath(path);
        if (!basename(plain).endsWith(`-${id}.jsonl`)) continue;
        if (found && found !== plain)
          throw new Error("Multiple transcripts match this Codex session ID.");
        found = plain;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return found ? localSessionFile(found) : null;
}

async function localSessionFile(path: string): Promise<SessionFile | null> {
  for (const candidate of transcriptPaths(path)) {
    try {
      const info = await stat(candidate);
      if (!info.isFile()) continue;
      return {
        path: candidate,
        mtimeMs: info.mtimeMs,
        size: info.size,
        identity: `${info.dev}:${info.ino}`,
        changeToken: String(info.ctimeMs),
      };
    } catch {
      // Compression/materialization can replace a transcript representation.
    }
  }
  return null;
}

async function localReadFile(path: string) {
  const file = await localSessionFile(path);
  return Bun.file(file?.path ?? path);
}

/**
 * The directory Pi keeps a working directory's sessions in, under its
 * sessions directory: the path with its slashes as dashes, between "--"
 * (/a/b-c becomes --a-b-c--). Null for a path that would not be safe to
 * name in a shell command.
 */
export function piSessionDirectoryName(cwd: string): string | null {
  if (!cwd.startsWith("/") || /["$`\\\n]/.test(cwd)) return null;
  return `--${cwd.slice(1).replace(/\//g, "-")}--`;
}

function localPiDirectory() {
  const configured = process.env.PI_CODING_AGENT_DIR?.trim();
  if (!configured) return join(homedir(), ".pi", "agent");
  if (configured === "~") return homedir();
  if (configured.startsWith("~/")) return join(homedir(), configured.slice(2));
  return resolve(configured);
}

type CompleteAgentSessionFileAccess = AgentSessionFileAccess &
  Required<
    Pick<
      AgentSessionFileAccess,
      "findClaudeSessionById" | "findClaudeSuccessor" | "findPiSessionForCwd"
    >
  >;

export const localAgentSessionFiles: CompleteAgentSessionFileAccess &
  Required<Pick<AgentSessionFileAccess, "readRange">> = {
  remote: false,
  statFile: localSessionFile,
  async readText(path) {
    const file = await localReadFile(path);
    return transcriptText(file.name!, file.stream());
  },
  async readPrefix(path, byteLimit) {
    const file = await localReadFile(path);
    return transcriptPrefix(file.name!, file.stream(), byteLimit);
  },
  async readRange(path, start, end) {
    return new Uint8Array(
      await Bun.file(path).slice(start, Math.max(start, end)).arrayBuffer(),
    );
  },
  async readDownloadBody(path) {
    return Bun.file(path);
  },
  async findPiSessionById() {
    return null;
  },
  async findPiSessionForCwd(cwd) {
    const name = piSessionDirectoryName(cwd);
    if (!name) return null;
    const directory = join(localPiDirectory(), "sessions", name);
    let newest: SessionFile | null = null;
    try {
      for (const entry of await readdir(directory)) {
        if (!entry.endsWith(".jsonl")) continue;
        const file = await localSessionFile(join(directory, entry));
        if (file && (!newest || file.mtimeMs > newest.mtimeMs)) newest = file;
      }
    } catch {
      return null;
    }
    return newest;
  },
  async findClaudeSessionById() {
    return null;
  },
  async findClaudeSuccessor(path, id) {
    if (process.platform === "win32") return null;
    return findClaudeSuccessor(localAgentSessionFiles, path, id);
  },
  findCodexSessionById: findLocalCodexSession,
  findCodexSessionByPrefix: findLocalCodexSessionByPrefix,
  listCensusFiles: listLocalCensusFiles,
  async readPrefixes(paths, byteLimit) {
    const read = new Map<string, Uint8Array>();
    for (const path of paths) {
      try {
        read.set(
          path,
          await localAgentSessionFiles.readPrefix(path, byteLimit),
        );
      } catch {
        // Gone or unreadable: the census skips it.
      }
    }
    return read;
  },
};

export function createAgentSessionFileAccess(args: {
  sshHost?: string;
  shell?: HostShell;
  now?: () => number;
  runBinaryProcessWithTimeout: RunBinaryProcessWithTimeout;
  shQuote: (value: string) => string;
  /** How many bytes of remote transcripts are kept in all. */
  keptTextBytes?: number;
}): CompleteAgentSessionFileAccess {
  if (!args.sshHost && !args.shell) {
    // Inherit reads dynamically so each runtime keeps the existing local file
    // port, but every continuation command goes through its own runner.
    const local: CompleteAgentSessionFileAccess = Object.create(
      localAgentSessionFiles,
    );
    const localShell: HostShell = {
      route: "command",
      windows: process.platform === "win32",
      exec: (argv, timeoutMs) =>
        args.runBinaryProcessWithTimeout(argv, timeoutMs),
      variables: async (names) =>
        Object.fromEntries(names.map((name) => [name, process.env[name]])),
    };
    const evidence = processFileEvidence(localShell);
    local.findClaudeSessionForProcess = async (pid) =>
      claudeProcessSession(pid, await evidence.claudeRecord(pid));
    local.findAgentSessionForProcess = async (agent, pid) =>
      processTranscriptSession(agent, await evidence.transcript(pid));
    local.findClaudeSuccessor = async (path, id) => {
      if (process.platform === "win32") return null;
      return findClaudeSuccessor(local, path, id, async () => {
        // Keep discovery on this runtime's cancellable runner, without a script.
        const result = await args.runBinaryProcessWithTimeout(
          [
            "find",
            dirname(path),
            "-maxdepth",
            "1",
            "-type",
            "f",
            "-name",
            "*.jsonl",
            "-newer",
            path,
            "-print0",
          ],
          15_000,
        );
        if (result.code !== 0)
          throw new Error(
            result.stderr || "Claude successor discovery failed.",
          );
        if (!result.stdout.length) return [];
        if (result.stdout.length > 1024 * 1024 || result.stdout.at(-1) !== 0)
          throw new Error("Invalid Claude successor discovery response.");
        const paths = result.stdout.toString("utf8").split("\0");
        paths.pop();
        if (new Set(paths).size !== paths.length)
          throw new Error(
            "Claude successor discovery exceeds its bounded scope.",
          );
        return paths;
      });
    };
    return local;
  }
  return runtimeSessionFiles({
    shell:
      args.shell ??
      commandHostShell({
        windows: false,
        run: (line, timeoutMs) =>
          args.runBinaryProcessWithTimeout(
            sshReadCommandArgv(args.sshHost!, line, [], "agent.session.read"),
            timeoutMs,
          ),
      }),
    now: args.now ?? systemClock.now,
    keptTextBytes: args.keptTextBytes,
  });
}
