import { harnessEntry } from "../../../shared/harnessRegistry";
import { tmuxClientForeground } from "../tmux/foreground";
import { withAgentFolders } from "../agent/harness-folders";
/**
 * The conversation an agent's own process names (world-agent-identity
 * 2.2–2.3). Conversations belong to the harness, not the runtime: a runtime
 * says only which processes run in front of a terminal (`Front`; a Herdr TUI
 * pane through `pane.process_info`, a herdr-core terminal through its own
 * listing's foreground leader, both wired in service/world-agents.ts). One
 * reader, the same for every runtime, then reads that process's own records
 * on the agent's host, locally or over SSH (agent/process-session.ts):
 * Claude's `sessions/<pid>.json` and the writable files it holds, Codex's
 * main thread lock and rollout (process-transcript.ts), each fenced by the
 * process start time. The process's own record comes before Herdr's harness
 * report, which stands when the process names nothing. The process's launch
 * arguments (`--resume <id>`, `codex resume <id>`) are the weakest claim, for
 * any runtime: taken only when neither the record nor the runtime's report
 * names a conversation, and never a disagreement (a `/clear` moves on).
 * Weaker still, for Grok, Antigravity, Pi and Muse, is the agent's folder
 * (agent/directory-session.ts): the newest session its harness saved there,
 * taken only when nothing else names one, and never while another agent of
 * the same harness on the connection works in that folder.
 *
 * Chat, History and Details read only what World publishes from these
 * (agent/published-conversation.ts), never a runtime's report or a process
 * read of their own.
 *
 * A read happens when a listing shows the terminal changed (agent, status or
 * report) and otherwise at most every 5 s per terminal, on World's clock. A
 * read that names something new re-observes the connection's last listing.
 * Nothing is written to the runtime.
 */
import { reportedSessionId } from "../agent/harness-session-id";
import { normalizeAgentName } from "../agent/chat-harnesses";
import {
  LAUNCH_SESSION_HARNESSES,
  launchSession,
  processSession,
  type FrontProcess,
} from "../agent/process-session";
import type { AgentSessionFileAccess } from "../agent/session-file-access";
import {
  DIRECTORY_SESSION_HARNESSES,
  DIRECTORY_SOURCE,
  directorySession,
} from "../agent/directory-session";
import { harnessName, harnessOfArgv } from "../herdr-core/harness";
import type {
  WorldAgentEntry,
  WorldConnectionSnapshot,
} from "./snapshot-types";

type Row = Record<string, unknown>;

/** What a terminal's process says about its conversation. */
export type ProcessClaim = (
  | {
      /** `empty`: the harness has saved no turn yet (a Codex lock alone). */
      state: "known" | "empty";
      session: { kind: "id" | "path"; value: string };
      /**
       * `launch`: only the process's launch arguments name it; `directory`:
       * only the agent's folder suggests it.
       */
      source?: "launch" | typeof DIRECTORY_SOURCE;
    }
  | { state: "unknown"; reason: string }
) & { harness_folder?: string; foreground?: { pid: number; name: string } };

/**
 * What a runtime says runs in front of one terminal: the only part of a
 * conversation read that differs by runtime. `unchanged`, when the runtime
 * can tell, says whether the same program is still in front once the host
 * read lands; a read the terminal outlived names nothing. `unknown` is why
 * the runtime's answer cannot be read here.
 */
export type Front =
  | { processes: readonly FrontProcess[]; unchanged?: () => boolean }
  | { unknown: string };

/** Re-read a terminal's process at most this often unless it changed. */
const PROCESS_READ_INTERVAL_MS = 5000;
/** Harnesses whose process records World reads. */
const RECORDS = new Set(["claude", "codex"]);
/** Harnesses whose process World reads: its records or launch arguments. */
const PROCESS = new Set([...RECORDS, ...LAUNCH_SESSION_HARNESSES]);
/** Harnesses World reads a claim for: their process or their folder. */
const READ = new Set([...PROCESS, ...DIRECTORY_SESSION_HARNESSES]);

/**
 * The folder an agent works in, and whether another agent of the same
 * harness on its connection works there too (then the folder cannot say
 * whose session is whose).
 */
export type AgentFolder = { path: string; shared: boolean };

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/**
 * Read the harness process in front of one terminal and its records, on any
 * runtime, and when they name nothing, the agent's folder. Never writes:
 * `front` is a read of the runtime's listing, and the host reads are
 * bounded and fenced (session-file-access.ts). A harness inside a wrapper
 * (`bash run.sh`) is not in front: World tells why.
 */
export async function readProcessClaim(
  front: () => Promise<Front>,
  files: AgentSessionFileAccess | undefined,
  harness: string,
  folder?: AgentFolder,
  terminal?: string,
): Promise<ProcessClaim> {
  let key: string | null = null;
  let stillCurrent = () => true;
  const reader = files?.processFolders;
  const cache = files?.folderCache;
  const observe =
    terminal && reader && cache
      ? async (pid: number, unchanged: () => boolean) => {
          stillCurrent = unchanged;
          key = await cache.observe(
            reader,
            terminal,
            harnessEntry(harness).id,
            pid,
            unchanged,
          );
          return key;
        }
      : undefined;
  let foreground: ProcessClaim["foreground"];
  const claim = await readFront(
    async () => {
      const seen = await front();
      if ("processes" in seen)
        foreground = tmuxClientForeground(seen.processes);
      return seen;
    },
    files,
    harness,
    observe,
  );
  const result = await withAgentFolders(cache, key ?? undefined, () =>
    withDirectory(claim, files, harness, folder),
  );
  return {
    ...result,
    ...(key && stillCurrent() ? { harness_folder: key } : {}),
    ...(foreground ? { foreground } : {}),
  };
}
async function withDirectory(
  claim: ProcessClaim,
  files: AgentSessionFileAccess | undefined,
  harness: string,
  folder?: AgentFolder,
): Promise<ProcessClaim> {
  if (
    claim.state !== "unknown" ||
    !DIRECTORY_SESSION_HARNESSES.has(harness) ||
    !folder?.path
  )
    return claim;
  if (folder.shared)
    return {
      state: "unknown",
      reason: `several ${harness} agents work in this folder`,
    };
  if (!files) return { state: "unknown", reason: "the host cannot be read" };
  const session = await directorySession(harness, folder.path, files).catch(
    () => undefined,
  );
  return session
    ? { state: "known", session, source: DIRECTORY_SOURCE }
    : {
        state: "unknown",
        reason: `${harness} saved no session for this agent's folder`,
      };
}

async function readFront(
  front: () => Promise<Front>,
  files: AgentSessionFileAccess | undefined,
  harness: string,
  observe?: (pid: number, unchanged: () => boolean) => Promise<string | null>,
): Promise<ProcessClaim> {
  if (!PROCESS.has(harness) && !observe)
    return {
      state: "unknown",
      reason: `${harness} keeps no process record World reads`,
    };
  let seen: Front;
  try {
    seen = await front();
  } catch {
    return { state: "unknown", reason: "the runtime did not list the process" };
  }
  if ("unknown" in seen) return { state: "unknown", reason: seen.unknown };
  const foreground = seen.processes.filter(
    (item) =>
      typeof item?.pid === "number" &&
      Number.isSafeInteger(item.pid) &&
      item.pid > 1 &&
      (harnessOfArgv(item.argv) ?? harnessName(item.name)) ===
        harnessEntry(harness).id,
  );
  if (!foreground.length)
    return { state: "unknown", reason: `no ${harness} process in front` };
  if (foreground.length > 1)
    return {
      state: "unknown",
      reason: `several ${harness} processes in front`,
    };
  const process = foreground[0]!;
  const preferred = await observe?.(
    process.pid as number,
    seen.unchanged ?? (() => true),
  );
  const session =
    RECORDS.has(harness) && files
      ? await withAgentFolders(files.folderCache, preferred ?? undefined, () =>
          processSession(harness, process, files),
        ).catch(() => undefined)
      : undefined;
  if (seen.unchanged && !seen.unchanged())
    return {
      state: "unknown",
      reason: "the terminal changed while World read it",
    };
  // The record names nothing: the launch arguments may. A Codex process
  // that holds several threads or none stays unknown (claimOf).
  const launched = session ? undefined : launchSession(harness, process.argv);
  if (launched) return { state: "known", session: launched, source: "launch" };
  if (!RECORDS.has(harness))
    return {
      state: "unknown",
      reason: `${harness} keeps no process record World reads`,
    };
  if (!files) return { state: "unknown", reason: "the host cannot be read" };
  return claimOf(harness, session);
}

/** A process read's answer as a claim. */
function claimOf(
  harness: string,
  session: Awaited<ReturnType<typeof processSession>>,
): ProcessClaim {
  if (!session)
    return {
      state: "unknown",
      reason:
        harness === "codex"
          ? "the process could not be read"
          : "the process names no conversation",
    };
  // Codex holds every thread it took; several, or none in the TUI itself (a
  // shared app-server), stay unknown.
  if (session.kind === "unknown")
    return { state: "unknown", reason: session.reason };
  return {
    state: harness === "codex" && session.kind === "id" ? "empty" : "known",
    session,
  };
}

type Entry = {
  identity: string;
  at: number;
  /** The terminal's listing when this was read; a change reads again. */
  token: string;
  claim: ProcessClaim | null;
  reading: boolean;
};

/**
 * Process claims per (connection, generation, terminal), read on the
 * listing's schedule. `claims` is synchronous: it returns what was read and
 * starts the reads that are due.
 */
export function createProcessConversations(deps: {
  now(): number;
  observeFolders?: boolean;
  /** The connection's read, if the connection is a current one. */
  reader(
    connectionId: string,
    generation: number,
    terminals: Set<string>,
  ):
    | ((
        paneId: string,
        harness: string,
        folder?: AgentFolder,
        terminal?: string,
      ) => Promise<ProcessClaim>)
    | null;
  isCurrent(connectionId: string, generation: number): boolean;
  /** A read named something new for this connection. */
  changed(connectionId: string, generation: number): void;
}) {
  const entries = new Map<string, Map<string, Entry>>();
  /** Reads still running, each until its claim is kept or dropped. */
  const running = new Set<Promise<void>>();

  const claims = (
    connectionId: string,
    generation: number,
    panes: readonly Row[],
  ): Map<string, ProcessClaim> => {
    const read = deps.reader(
      connectionId,
      generation,
      new Set(
        panes.flatMap((p) =>
          text(p.agent) && text(p.terminal_id) ? [String(p.terminal_id)] : [],
        ),
      ),
    );
    const found = new Map<string, ProcessClaim>();
    if (!read) {
      entries.delete(connectionId);
      return found;
    }
    const key = (terminal: string) => `${generation}\u0000${terminal}`;
    const previous = entries.get(connectionId);
    const current = new Map<string, Entry>();
    entries.set(connectionId, current);
    const now = deps.now();
    const folderOf = (pane: Row) =>
      text(pane.foreground_cwd) ?? text(pane.cwd) ?? "";
    /** Agents per harness and folder: a shared folder names no one's session. */
    const inFolder = new Map<string, number>();
    const folderKey = (pane: Row) =>
      JSON.stringify([
        normalizeAgentName(String(pane.agent ?? "")),
        folderOf(pane),
      ]);
    for (const pane of panes)
      if (text(pane.agent) && folderOf(pane))
        inFolder.set(folderKey(pane), (inFolder.get(folderKey(pane)) ?? 0) + 1);
    for (const pane of panes) {
      const terminal = text(pane.terminal_id);
      const paneId = text(pane.pane_id);
      const agent = text(pane.agent);
      if (!terminal || !paneId || !agent) continue;
      const harness = normalizeAgentName(agent);
      // Other harnesses keep no process record, and launch arguments and
      // folders are read only while the runtime reports nothing: its report
      // stands.
      if (
        (!READ.has(harness) || (!RECORDS.has(harness) && pane.agent_session)) &&
        !(
          deps.observeFolders &&
          harnessEntry(harness).folders?.home.variables.length
        )
      )
        continue;
      const folder: AgentFolder | undefined = DIRECTORY_SESSION_HARNESSES.has(
        harness,
      )
        ? {
            path: folderOf(pane),
            shared: (inFolder.get(folderKey(pane)) ?? 0) > 1,
          }
        : undefined;
      const token = JSON.stringify([
        paneId,
        harness,
        folder ?? null,
        pane.agent_status ?? null,
        pane.agent_session ?? null,
        // A core terminal's program (its foreground included): a new one
        // reads again at once.
        pane.core_recipient ?? null,
      ]);
      const identity = JSON.stringify([
        paneId,
        harness,
        pane.core_recipient ?? null,
      ]);
      const old = previous?.get(key(terminal));
      const entry: Entry =
        old?.token === token
          ? old
          : {
              at: Number.NEGATIVE_INFINITY,
              token,
              identity,
              claim: old?.identity === identity ? old.claim : null,
              reading: false,
            };
      current.set(key(terminal), entry);
      if (entry.claim) found.set(terminal, entry.claim);
      if (
        entry.reading ||
        (entry.token === token && now - entry.at < PROCESS_READ_INTERVAL_MS)
      )
        continue;
      entry.reading = true;
      entry.token = token;
      entry.at = now;
      const done: Promise<void> = read(paneId, harness, folder, terminal)
        .catch(
          (): ProcessClaim => ({
            state: "unknown",
            reason: "the host cannot be read",
          }),
        )
        .then((claim) => {
          entry.reading = false;
          if (
            !deps.isCurrent(connectionId, generation) ||
            entries.get(connectionId)?.get(key(terminal)) !== entry
          )
            return;
          const before = JSON.stringify(entry.claim);
          entry.claim = claim;
          if (JSON.stringify(claim) !== before)
            deps.changed(connectionId, generation);
        })
        .finally(() => running.delete(done));
      running.add(done);
    }
    return found;
  };

  return {
    claims,
    /** Every read started so far has landed. */
    async settled() {
      while (running.size) await Promise.all(running);
    },
    /** The newest claim for a seat, for the published conversation. */
    claim(
      connectionId: string,
      terminalId: string,
      generation?: number,
    ): ProcessClaim | null {
      if (generation !== undefined)
        return (
          entries.get(connectionId)?.get(generation + "\u0000" + terminalId)
            ?.claim ?? null
        );
      for (const [key, entry] of entries.get(connectionId) ?? [])
        if (key.endsWith(`\u0000${terminalId}`)) return entry.claim;
      return null;
    },
  };
}

/**
 * The two conversations when Herdr's report and the process record name
 * different ones (world-agent-identity "Sources disagree"), else null.
 */
function disagreement(
  harness: string,
  pane: Row,
  claim: ProcessClaim | null | undefined,
) {
  // Launch arguments and folders are weaker than the runtime's report.
  if (!claim || claim.state === "unknown" || claim.source) return null;
  const report = pane.agent_session as Row | undefined;
  const reported = reportedSessionId(harness, report);
  const claimed = reportedSessionId(harness, claim.session);
  return reported && claimed && reported !== claimed
    ? [
        {
          source: text(report!.source) ?? "runtime",
          item: `${harness}/${reported}`,
        },
        { source: "process", item: `${harness}/${claimed}` },
      ]
    : null;
}

/**
 * A listing with each terminal's process conversation as its session report,
 * source `process`, in place of Herdr's: the process's own record comes first.
 * When the two name different conversations the terminal reports none, so
 * the agent binds neither until they agree. Launch arguments (source
 * `launch`) and the agent's folder (source `directory`) stand only where the
 * runtime reports nothing.
 */
export function withProcessSessions(
  panes: readonly Row[],
  claims: ReadonlyMap<string, ProcessClaim>,
): Row[] {
  if (!claims.size) return [...panes];
  return panes.map((pane) => {
    const claim = claims.get(String(pane.terminal_id));
    if (!claim || claim.state === "unknown") return pane;
    if (claim.source)
      return pane.agent_session
        ? pane
        : {
            ...pane,
            agent_session: { ...claim.session, source: claim.source },
          };
    if (
      disagreement(normalizeAgentName(String(pane.agent ?? "")), pane, claim)
    ) {
      const rest = { ...pane };
      delete rest.agent_session;
      return rest;
    }
    return { ...pane, agent_session: { ...claim.session, source: "process" } };
  });
}

/**
 * An agent's published conversation with its source, or its reason when
 * World cannot tell. A live agent's conversation its process names with no
 * saved turn is `empty`.
 */
export function publishedConversation(
  agent: WorldAgentEntry,
  connections: readonly WorldConnectionSnapshot[],
  claimOf: (seat: NonNullable<WorldAgentEntry["seat"]>) => ProcessClaim | null,
): WorldAgentEntry {
  const { conversation } = agent;
  const seat = agent.state === "live" ? agent.seat : null;
  if (conversation.state === "conflict" || (!seat && conversation.item))
    return agent;
  const pane = seat
    ? connections
        .find((each) => each.connection_id === seat.connection_id)
        ?.snapshot?.panes.find((row) => row.terminal_id === seat.terminal_id)
    : undefined;
  const claim = seat ? claimOf(seat) : null;
  const with_ = (fields: Partial<WorldAgentEntry["conversation"]>) => ({
    ...agent,
    conversation: { ...conversation, ...fields },
  });
  // Herdr and the process name different conversations: both are shown,
  // and nothing (an offer, a confirmation) acts on either until they agree.
  const sources = pane ? disagreement(agent.harness, pane, claim) : null;
  if (sources) {
    const rest = { ...agent };
    delete rest.offer;
    return {
      ...rest,
      conversation: {
        state: "conflict",
        item: null,
        reason: "Herdr and the agent's process name different conversations",
        sources,
      },
    };
  }
  if (conversation.item) {
    const id = conversation.item.slice(agent.harness.length + 1);
    const report = pane?.agent_session as Row | undefined;
    const claimed =
      claim &&
      claim.state !== "unknown" &&
      reportedSessionId(agent.harness, claim.session) === id
        ? claim
        : null;
    if (claimed && !claimed.source)
      return with_({ state: claimed.state, source: "process" });
    if (reportedSessionId(agent.harness, report) === id)
      return with_({ source: text(report!.source) ?? "runtime" });
    if (claimed) return with_({ state: claimed.state, source: claimed.source });
    // The process was read and names no single current conversation (a
    // Codex process keeps every thread it took): the recorded one is the
    // last known, not the current one, so it is not shown as live while the
    // record catches up with the read (the next observation clears it).
    if (claim?.state === "unknown")
      return with_({ state: "unknown", item: null, reason: claim.reason });
    return agent;
  }
  return with_({
    reason: !seat
      ? agent.state === "away"
        ? "no terminal runs it now"
        : "World cannot tell which terminal runs it"
      : claim?.state === "unknown"
        ? claim.reason
        : "the runtime names no conversation",
  });
}
