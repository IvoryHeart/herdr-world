import type { Dirent } from "node:fs";
import { existsSync, statSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, basename, join, resolve } from "node:path";
import {
  describeAntigravitySessionPath,
  findAntigravitySessionById,
} from "./antigravity-session";
import { describeGrokSessionPath, findGrokSessionById } from "./grok-session";
import { findMuseSession } from "./muse-session";
import { normalizeAgentName, SESSION_AGENTS } from "./chat-harnesses";
import { PROCESS_UNKNOWN_FIELD } from "./process-transcript";
import { PUBLISHED_FIELD } from "./published-conversation";
import {
  type AgentSessionFileAccess,
  codexHome,
  localAgentSessionFiles,
} from "./session-file-access";
import type {
  AgentHistoryParams,
  AgentSessionInfo,
  AgentSessionResolved,
  HerdrCall,
  SessionFile,
} from "./session-types";
import {
  integrationInstallCommand,
  isRecord,
  stringValue,
} from "./session-utils";

export { SESSION_AGENTS };

export type AgentSessionResolverContext = {
  pathCache: Map<string, string>;
  /** Codex title ID (or prefix) → the one transcript it resolved to. */
  codexTitles: Map<string, { id: string; path: string }>;
  /** When a Claude transcript was last checked for a successor. */
  successorChecked: Map<string, number>;
  /**
   * Where this machine's Claude transcripts live. Herdr-core history passes
   * the configured directory its process lookup read the record from; the
   * TUI keeps `~/.claude`.
   */
  claudeConfigDir?: string;
};

const DEFAULT_RESOLVER_CONTEXT = createAgentSessionResolverContext();

export function createAgentSessionResolverContext(
  options: { claudeConfigDir?: string } = {},
): AgentSessionResolverContext {
  return {
    ...options,
    pathCache: new Map(),
    codexTitles: new Map(),
    successorChecked: new Map(),
  };
}

function normalizeParams(raw: Record<string, unknown>): AgentHistoryParams {
  return {
    pane_id: stringValue(raw.pane_id),
    workspace_id: stringValue(raw.workspace_id),
    tab_id: stringValue(raw.tab_id),
    agent: stringValue(raw.agent),
  };
}

export function piAgentDirectory() {
  const configured = process.env.PI_CODING_AGENT_DIR?.trim();
  if (!configured) return join(homedir(), ".pi", "agent");
  if (configured === "~") return homedir();
  if (configured.startsWith("~/")) {
    return join(homedir(), configured.slice(2));
  }
  return resolve(configured);
}

async function walkFiles(root: string, match: (path: string) => boolean) {
  const results: string[] = [];
  async function visit(dir: string, depth: number) {
    if (depth > 8 || results.length > 200) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      // Follow links: project folders may link to where sessions are kept.
      // The depth limit ends a loop of links.
      const target = entry.isSymbolicLink()
        ? await stat(path).catch(() => null)
        : entry;
      if (target?.isDirectory()) {
        await visit(path, depth + 1);
      } else if (target?.isFile() && match(path)) {
        results.push(path);
      }
    }
  }
  await visit(root, 0);
  return results;
}

async function resolveCachedSessionPath(
  context: AgentSessionResolverContext,
  cacheKey: string,
  resolvePath: () => Promise<string | null>,
) {
  const cached = context.pathCache.get(cacheKey);
  if (cached && existsSync(cached)) return cached;
  const path = await resolvePath();
  if (path) context.pathCache.set(cacheKey, path);
  return path;
}

/** How often a Claude transcript is checked for one that went on from it. */
const CLAUDE_SUCCESSOR_CHECK_MS = 30_000;

/**
 * A Claude session's transcript: found once by its ID (on the host it runs
 * on), then followed to the transcript it went on in, should a resume or
 * /clear have started one that Herdr still reports under the old ID.
 */
async function findClaudeTranscript(
  id: string,
  files: AgentSessionFileAccess,
  context: AgentSessionResolverContext,
) {
  const key = `claude:${files.remote ? "remote" : "local"}:${id}:successor`;
  // Existence of an old path is not continuing proof of UUID uniqueness.
  const localPath = files.remote ? null : await findClaudeSession(id, context);
  const file = files.remote
    ? ((await files.findClaudeSessionById?.(id)) ?? null)
    : localPath
      ? await files.statFile(localPath)
      : null;
  if (!file) return null;
  const stamp = (value: SessionFile | null) =>
    JSON.stringify(
      value && [
        value.path,
        value.identity,
        value.changeToken,
        value.mtimeMs,
        value.size,
      ],
    );
  const statApproved = async (path: string) => {
    const value = await files.statFile(path);
    if (value && value.path !== path)
      throw new Error("Invalid Claude session lookup path.");
    return value;
  };
  const cached = context.pathCache.get(key);
  let successor = cached ? await statApproved(cached) : null;
  const checked = context.successorChecked.get(key) ?? 0;
  if (
    !context.successorChecked.has(key) ||
    Date.now() - checked >= CLAUDE_SUCCESSOR_CHECK_MS ||
    context.pathCache.get(`${key}:source`) !== stamp(file) ||
    context.pathCache.get(`${key}:stamp`) !== stamp(successor)
  ) {
    const path = files.findClaudeSuccessor
      ? await files.findClaudeSuccessor(file.path, id)
      : null;
    if (path && dirname(path) !== dirname(file.path))
      throw new Error("Invalid Claude successor path.");
    successor = path ? await statApproved(path) : null;
    context.successorChecked.set(key, Date.now());
    context.pathCache.set(`${key}:source`, stamp(file));
    context.pathCache.set(`${key}:stamp`, stamp(successor));
    if (successor) context.pathCache.set(key, successor.path);
    else context.pathCache.delete(key);
  }
  return successor || file;
}

async function findCodexSession(
  id: string,
  files: AgentSessionFileAccess,
  context: AgentSessionResolverContext,
) {
  const key = `codex:${files.remote ? "remote" : codexHome()}:${id}`;
  const cached = context.pathCache.get(key);
  if (cached) {
    const file = await files.statFile(cached);
    if (file) return file;
    context.pathCache.delete(key);
  }
  const file = await files.findCodexSessionById(id);
  if (file) context.pathCache.set(key, file.path);
  return file;
}

const CODEX_TITLE_ID =
  /(?<![0-9a-f-])([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-(?:[0-9a-f]{12}(?![0-9a-f-])|[0-9a-f]{5,11}(?:\.\.\.|\u2026)))/gi;

/**
 * UUID-shaped tokens in a Codex pane title. Codex truncates each title item to
 * 32 characters, so its `thread-id` item shows 29 ID characters and "...":
 * `truncated` marks those. A full UUID may be a thread or, say, a project name.
 */
export function codexIdsFromTitle(title: string) {
  return [...title.matchAll(CODEX_TITLE_ID)].map(([, token]) => {
    const truncated = /(?:\.\.\.|\u2026)$/.test(token);
    return {
      prefix: token.replace(/(?:\.\.\.|\u2026)$/, "").toLowerCase(),
      truncated,
    };
  });
}

type CodexTitleThread =
  | { kind: "none" }
  | { kind: "pending" }
  | { kind: "ambiguous" }
  | { kind: "found"; file: SessionFile; id: string };

/** The thread IDs a Codex title offers, by the rule the resolver uses. */
function codexTitleCandidates(title: string) {
  const ids = codexIdsFromTitle(title);
  // Codex truncates its thread item today, so a truncated ID is the thread;
  // full UUIDs are candidates only when no truncated ID is present.
  const truncated = ids.filter((id) => id.truncated);
  return truncated.length ? truncated : ids;
}

/**
 * The complete thread ID a Codex title binds the pane to, without file
 * access: a full UUID in the title, or a truncated one this context already
 * resolved to exactly one transcript. A prefix that is not yet resolved, or a
 * title naming two threads, binds nothing.
 */
export function codexTitleBinding(
  title: string,
  context: AgentSessionResolverContext,
  /** When given, only these just-searched prefix matches count. */
  verified?: ReadonlyMap<string, string>,
):
  | { kind: "none" }
  | { kind: "unresolved" }
  | { kind: "ambiguous" }
  | { kind: "id"; id: string } {
  const candidates = codexTitleCandidates(title);
  if (candidates.length === 0) return { kind: "none" };
  const distinct = new Map(candidates.map((id) => [id.prefix, id]));
  if (distinct.size > 1) return { kind: "ambiguous" };
  const [only] = distinct.values();
  if (!only!.truncated) return { kind: "id", id: only!.prefix };
  const id = verified
    ? verified.get(only!.prefix)
    : context.codexTitles.get(only!.prefix)?.id;
  return id ? { kind: "id", id } : { kind: "unresolved" };
}

/**
 * Search the transcripts a Codex title names now, ignoring remembered
 * matches: a send must not trust a match made before another transcript
 * with the same prefix appeared. Returns each title prefix that matched
 * exactly one transcript, with its complete ID.
 */
export async function searchCodexTitle(
  title: string,
  files: AgentSessionFileAccess,
  context: AgentSessionResolverContext,
): Promise<Map<string, string>> {
  const thread = await codexThreadFromTitle(title, files, context);
  const verified = new Map<string, string>();
  if (thread.kind !== "found") return verified;
  for (const { prefix } of codexTitleCandidates(title))
    if (thread.id.startsWith(prefix)) verified.set(prefix, thread.id);
  return verified;
}

/**
 * Codex 0.157+ hosts threads in a shared daemon, so hooks cannot say which
 * pane shows which thread. With Thread ID in `tui.terminal_title`, the pane's
 * own front end names its thread. Accept only an ID that matches exactly one
 * transcript. Each read searches again, so a later colliding transcript is
 * never missed, and remembers a unique match. It decides where a message
 * goes (Send), never which conversation Chat reads: that is World's.
 */
async function codexThreadFromTitle(
  title: string,
  files: AgentSessionFileAccess,
  context: AgentSessionResolverContext,
): Promise<CodexTitleThread> {
  const candidates = codexTitleCandidates(title);
  const forget = () => {
    for (const { prefix } of candidates) context.codexTitles.delete(prefix);
  };
  const found = new Map<string, SessionFile>();
  for (const { prefix } of candidates) {
    const file = await files.findCodexSessionByPrefix(prefix);
    if (file === "ambiguous") {
      forget();
      return { kind: "ambiguous" };
    }
    if (file) found.set(file.path, file);
  }
  if (found.size > 1) {
    forget();
    return { kind: "ambiguous" };
  }
  const [file] = found.values();
  if (file) {
    const id = CODEX_FULL_ID.exec(basename(file.path))?.[0]?.toLowerCase();
    if (!id) return { kind: "ambiguous" };
    for (const { prefix } of candidates)
      if (id.startsWith(prefix))
        context.codexTitles.set(prefix, { id, path: file.path });
    return { kind: "found", file, id };
  }
  forget();
  // A thread ID without a transcript is a thread with no messages yet. A bare
  // UUID in another title item lands here too: hiding a report beats showing
  // a stale one.
  return candidates.length ? { kind: "pending" } : { kind: "none" };
}

const CODEX_FULL_ID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\.jsonl(?:\.zst)?$)/i;

async function findClaudeSession(
  id: string,
  context: AgentSessionResolverContext,
) {
  const config = context.claudeConfigDir ?? join(homedir(), ".claude");
  return resolveCachedSessionPath(
    context,
    `claude:${config}:${id}`,
    async () => {
      const root = join(config, "projects");
      const files = await walkFiles(
        root,
        (path) => basename(path) === `${id}.jsonl`,
      );
      return newestFile(files);
    },
  );
}

async function findKimiSession(
  id: string,
  context: AgentSessionResolverContext,
) {
  return resolveCachedSessionPath(context, `kimi:${id}`, async () => {
    const root = join(homedir(), ".kimi-code", "sessions");
    const suffix = join(id, "agents", "main", "wire.jsonl");
    const files = await walkFiles(
      root,
      (path) =>
        path.endsWith(suffix) || path.includes(`/${id}/agents/main/wire.jsonl`),
    );
    return newestFile(files);
  });
}

async function findPiSession(id: string, context: AgentSessionResolverContext) {
  return resolveCachedSessionPath(context, `pi:${id}`, async () => {
    const root = join(piAgentDirectory(), "sessions");
    const files = await walkFiles(root, (path) => {
      const name = basename(path);
      return name === `${id}.jsonl` || name.endsWith(`_${id}.jsonl`);
    });
    return newestFile(files);
  });
}
async function findOmpSession(
  id: string,
  context: AgentSessionResolverContext,
) {
  return resolveCachedSessionPath(context, `omp:${id}`, async () => {
    const configuredRoot = process.env.PI_CONFIG_DIR || ".omp";
    const ompRoot = join(homedir(), configuredRoot);
    const roots = new Set([join(ompRoot, "agent", "sessions")]);
    const xdgDataHome = process.env.XDG_DATA_HOME?.trim();
    if (xdgDataHome) {
      const xdgRoot = resolve(xdgDataHome, "omp");
      roots.add(join(xdgRoot, "sessions"));
      let xdgProfiles: Dirent[];
      try {
        xdgProfiles = await readdir(join(xdgRoot, "profiles"), {
          withFileTypes: true,
        });
      } catch {
        xdgProfiles = [];
      }
      for (const profile of xdgProfiles) {
        if (profile.isDirectory()) {
          roots.add(join(xdgRoot, "profiles", profile.name, "sessions"));
        }
      }
    }
    if (process.env.PI_CODING_AGENT_DIR?.trim()) {
      roots.add(join(piAgentDirectory(), "sessions"));
    }
    const profileRoot = join(ompRoot, "profiles");
    let profiles: Dirent[];
    try {
      profiles = await readdir(profileRoot, { withFileTypes: true });
    } catch {
      profiles = [];
    }
    for (const profile of profiles) {
      if (profile.isDirectory()) {
        roots.add(join(profileRoot, profile.name, "agent", "sessions"));
      }
    }
    const files = (
      await Promise.all(
        [...roots].map((root) =>
          walkFiles(root, (path) => {
            const name = basename(path);
            return name === `${id}.jsonl` || name.endsWith(`_${id}.jsonl`);
          }),
        ),
      )
    ).flat();
    return newestFile(files);
  });
}

function newestFile(paths: string[]) {
  return (
    paths
      .map((path) => {
        try {
          return { path, mtimeMs: statSync(path).mtimeMs };
        } catch {
          return null;
        }
      })
      .filter((file): file is SessionFile => !!file)
      .toSorted((a, b) => b.mtimeMs - a.mtimeMs)[0]?.path ?? null
  );
}

async function sessionFileFor(
  agent: string,
  session: AgentSessionInfo,
  cwd: string,
  files: AgentSessionFileAccess,
  context: AgentSessionResolverContext,
) {
  // The Grok and Antigravity readers only open files on this machine.
  if ((agent === "grok" || agent === "agy") && files.remote) return null;
  if (agent === "grok") {
    const descriptor =
      session.kind === "path"
        ? await describeGrokSessionPath(resolve(session.value))
        : await findGrokSessionById(session.value, cwd);
    return descriptor?.file ?? null;
  }
  if (agent === "agy") {
    const descriptor =
      session.kind === "path"
        ? await describeAntigravitySessionPath(resolve(session.value))
        : await findAntigravitySessionById(session.value, cwd);
    return descriptor?.file ?? null;
  }
  if (session.kind === "path") {
    const path = resolve(session.value);
    return files.statFile(path);
  }
  if (agent === "muse") {
    // A remote ID must never resolve to this machine's unrelated transcript.
    return files.remote ? null : findMuseSession({ id: session.value });
  }
  if (agent === "pi" && files.remote) {
    return files.findPiSessionById(session.value);
  }
  if (agent === "codex") return findCodexSession(session.value, files, context);
  if (agent === "claude")
    return findClaudeTranscript(session.value, files, context);
  let path: string | null = null;
  if (agent === "kimi") path = await findKimiSession(session.value, context);
  if (agent === "pi" || agent === "omp")
    path =
      agent === "omp"
        ? files.remote
          ? null
          : await findOmpSession(session.value, context)
        : await findPiSession(session.value, context);
  if (path) return files.statFile(path);
  return null;
}

function parseAgentInfo(result: unknown) {
  return isRecord(result) && isRecord(result.agent) ? result.agent : null;
}

function parseAgentSession(agentInfo: Record<string, unknown> | null) {
  const raw = agentInfo?.agent_session;
  if (!isRecord(raw)) return null;
  const kind = stringValue(raw.kind).toLowerCase();
  const value = stringValue(raw.value);
  if ((kind !== "id" && kind !== "path") || !value) return null;
  return {
    source: stringValue(raw.source),
    agent: stringValue(raw.agent),
    kind,
    value,
  } satisfies AgentSessionInfo;
}

/** How Chat starts the detail when a Codex process names no current thread. */
export const CODEX_PROCESS_UNKNOWN =
  "World cannot tell which Codex conversation this agent is in";

/**
 * Whether the agent row carries World's publication
 * (agent/published-conversation.ts): its session, or its absence with World's
 * reason, is final. Chat reads that conversation and derives no other one
 * (no Codex title, contradiction or daemon guess), on every runtime.
 */
function publishedByWorld(info: Record<string, unknown> | null) {
  return info?.[PUBLISHED_FIELD] === true;
}

/** Every Codex agent listed, including panes already linked by title. */
async function codexPanes(herdrCall: HerdrCall) {
  const result = await herdrCall("agent.list", {});
  if (!isRecord(result) || !Array.isArray(result.agents)) return null;
  const codex = result.agents.filter(
    (item): item is Record<string, unknown> =>
      isRecord(item) && normalizeAgentName(stringValue(item.agent)) === "codex",
  );
  if (codex.some((item) => !stringValue(item.pane_id))) return null;
  return codex;
}

/** A daemon hook can report its starter pane's ID for another TUI's thread. */
export async function codexReportContradicted(
  paneId: string,
  info: Record<string, unknown>,
  herdrCall: HerdrCall,
) {
  const session = parseAgentSession(info);
  if (!session || codexIdsFromTitle(stringValue(info.terminal_title)).length)
    return false;
  try {
    const panes = await codexPanes(herdrCall);
    if (!panes) return false; // No contradiction has been observed.
    if (!panes.some((pane) => pane.pane_id === paneId)) return true;
    return panes.some(
      (pane) =>
        pane.pane_id !== paneId &&
        (parseAgentSession(pane)?.value === session.value ||
          (session.kind === "id" &&
            codexIdsFromTitle(stringValue(pane.terminal_title)).some((id) =>
              session.value.toLowerCase().startsWith(id.prefix),
            ))),
    );
  } catch {
    return false;
  }
}

export async function resolveAgentSession(
  rawParams: Record<string, unknown>,
  herdrCall: HerdrCall,
  files: AgentSessionFileAccess = localAgentSessionFiles,
  context: AgentSessionResolverContext = DEFAULT_RESOLVER_CONTEXT,
): Promise<AgentSessionResolved> {
  const params = normalizeParams(rawParams);
  if (!params.pane_id) throw new Error("agent session requires pane_id");

  const result = await herdrCall("agent.get", { target: params.pane_id });
  return resolveAgentSessionInfo(
    rawParams,
    parseAgentInfo(result),
    files,
    context,
  );
}

/** Resolve an existing agent snapshot without another Herdr request. */
export async function resolveAgentSessionInfo(
  rawParams: Record<string, unknown>,
  agentInfo: Record<string, unknown> | null,
  files: AgentSessionFileAccess,
  context: AgentSessionResolverContext,
): Promise<AgentSessionResolved> {
  const params = normalizeParams(rawParams);
  if (!params.pane_id) throw new Error("agent session requires pane_id");
  const session = parseAgentSession(agentInfo);
  const agent = normalizeAgentName(
    stringValue(agentInfo?.agent) || session?.agent || params.agent || "",
  );
  if (!SESSION_AGENTS.has(agent)) {
    throw new Error(
      `agent session only supports codex, claude, kimi, grok, pi, omp, muse, and agy`,
    );
  }
  // Native session files follow the agent process, which may have been
  // launched after `cd`. Herdr's `cwd` remains the pane's identity directory.
  const cwd =
    stringValue(agentInfo?.foreground_cwd) || stringValue(agentInfo?.cwd);
  const base = {
    version: 1 as const,
    agent,
    pane_id: params.pane_id,
    workspace_id:
      stringValue(agentInfo?.workspace_id) || params.workspace_id || "",
    tab_id: stringValue(agentInfo?.tab_id) || params.tab_id || "",
  };
  // Chat reads the conversation the row names (World's publication, or
  // the runtime's report on a row World has not published) and finds none
  // itself: a folder search or a Codex title is World's claim to make
  // (world/process-conversations.ts), never Chat's.
  const resolvedSession = session;
  const worldReason = publishedByWorld(agentInfo)
    ? stringValue(agentInfo?.[PROCESS_UNKNOWN_FIELD]) ||
      "World names no conversation"
    : "";
  if (agent === "codex" && worldReason && !resolvedSession)
    // World names no conversation: why (several threads, no thread, an
    // unreadable host, not published yet). A new agent's first publication
    // rereads (conversation watch).
    return {
      ...base,
      status: "missing_session",
      reason: "codex_unlinked",
      detail: `${CODEX_PROCESS_UNKNOWN}: ${worldReason}. If you know its Codex session ID, link it to read the conversation here.`,
      updated_at: new Date(0).toISOString(),
      path: "",
      session: null,
      file: null,
    };
  if (!resolvedSession) {
    const status = stringValue(agentInfo?.agent_status);
    const running =
      agentInfo?.launch_pending !== true &&
      (status === "working" ||
        (["idle", "done"].includes(status) &&
          agentInfo?.interactive_ready === true));
    const starting = !running;
    const label = agent ? agent[0].toUpperCase() + agent.slice(1) : "The agent";
    const startup = starting
      ? status === "blocked"
        ? `${label} is waiting for you in Terminal and has not reported a conversation yet.`
        : `${label} has not reported a conversation yet. Open Terminal to finish startup or check for a question.`
      : null;
    // World's reason (two agents in one folder, none saved there) first.
    const found = (none: string) =>
      worldReason
        ? `World cannot tell which conversation this agent is in: ${worldReason}.`
        : none;
    const detail =
      agent === "muse"
        ? files.remote
          ? "Muse session inspection over SSH requires a Herdr-reported transcript path. Local session discovery is not used for remote panes."
          : cwd
            ? `${found(`No local Muse Code session was found for ${cwd}.`)} Start Muse Code in this directory without --no-session-log, then refresh.`
            : "Herdr did not report a working directory for this Muse Code pane."
        : (agent === "grok" || agent === "agy") && files.remote
          ? "World cannot read this agent's sessions on an SSH host yet."
          : agent === "grok"
            ? cwd
              ? `${found(`No local Grok Build session was found for ${cwd}.`)} Start Grok Build in this directory, then refresh.`
              : "Herdr did not report a working directory for this Grok Build pane."
            : agent === "agy"
              ? cwd
                ? `${found(`No local Antigravity session was found for ${cwd}.`)} Start Antigravity in this directory, then refresh.`
                : "Herdr did not report a working directory for this Antigravity pane."
              : (startup ??
                (agent === "codex"
                  ? "Herdr has not received this pane's Codex session. Install or update the Codex integration on the agent's machine, then start or resume Codex with --no-daemon so its hooks use this pane's environment. For an existing conversation, use /title and add Thread ID to identify it without restarting."
                  : "Herdr has not received an agent session id for this pane. Install the Herdr integration for this agent and start a new agent session."));
    return {
      ...base,
      status: "missing_session",
      reason: agent === "codex" ? "codex_unlinked" : "no_session",
      // Pi without Herdr's integration is read by its folder too: World's
      // reason (two Pi agents in one folder, none saved there) leads, then
      // the startup or integration advice.
      detail: agent === "pi" && worldReason ? `${found("")} ${detail}` : detail,
      command:
        detail === startup || agent === "grok" || agent === "muse"
          ? undefined
          : integrationInstallCommand(agent),
      updated_at: new Date(0).toISOString(),
      path: "",
      session: null,
      file: null,
    };
  }

  const file = await sessionFileFor(
    agent,
    resolvedSession,
    cwd,
    files,
    context,
  );
  if (!file) {
    return {
      ...base,
      status: "missing_file",
      reason: "file_missing",
      detail: `Could not find the ${agent} session transcript for ${resolvedSession.value}.`,
      updated_at: new Date(0).toISOString(),
      path: "",
      session: resolvedSession,
      file: null,
    };
  }
  return {
    ...base,
    status: "ok",
    detail: "",
    updated_at: new Date(file.mtimeMs).toISOString(),
    path: file.path,
    session: resolvedSession,
    file,
  };
}
