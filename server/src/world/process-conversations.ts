/**
 * The conversation an agent's own process names (world-agent-identity
 * 2.2–2.3), on either runtime. World finds the terminal's foreground process
 * (a Herdr TUI pane through `pane.process_info`, a herdr-core terminal from
 * its own listing's foreground leader) and reads that process's own records
 * on the agent's host, locally or over SSH: Claude's `sessions/<pid>.json`
 * and the writable files it holds, Codex's main thread lock and rollout
 * (process-transcript.ts), each fenced by the process start time. The
 * process's own record comes before Herdr's harness report, which stands
 * when the process names nothing; herdr-core reports none. Chat reads the
 * same records for core terminals (herdr-core/agent-sessions.ts).
 *
 * A read happens when a listing shows the terminal changed (agent, status or
 * report) and otherwise at most every 5 s per terminal, on World's clock. A
 * read that names something new re-observes the connection's last listing.
 * Nothing is written to the runtime.
 */
import { reportedSessionId } from "../agent/harness-session-id";
import { normalizeAgentName } from "../agent/chat-harnesses";
import type { AgentSessionFileAccess } from "../agent/session-file-access";
import { processSession } from "../herdr-core/history";
import { harnessName, harnessOfArgv } from "../herdr-core/harness";
import type {
  WorldAgentEntry,
  WorldConnectionSnapshot,
} from "./snapshot-types";

type Row = Record<string, unknown>;

/** What a terminal's process says about its conversation. */
export type ProcessClaim =
  | {
      /** `empty`: the harness has saved no turn yet (a Codex lock alone). */
      state: "known" | "empty";
      session: { kind: "id" | "path"; value: string };
    }
  | { state: "unknown"; reason: string };

/** Re-read a terminal's process at most this often unless it changed. */
const PROCESS_READ_INTERVAL_MS = 5000;
/** Harnesses whose process records World reads. */
const READ = new Set(["claude", "codex"]);

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/**
 * Read one TUI pane's foreground process and its records. Never writes:
 * `pane.process_info` is a read, and the host reads are bounded and
 * fenced (session-file-access.ts).
 */
export async function readTuiProcessClaim(
  call: (method: string, params: Row) => Promise<unknown>,
  files: AgentSessionFileAccess | undefined,
  paneId: string,
  harness: string,
): Promise<ProcessClaim> {
  if (!READ.has(harness))
    return {
      state: "unknown",
      reason: `${harness} keeps no process record World reads`,
    };
  if (!files) return { state: "unknown", reason: "the host cannot be read" };
  let info: unknown;
  try {
    info = await call("pane.process_info", { pane_id: paneId });
  } catch {
    return { state: "unknown", reason: "the runtime did not list the process" };
  }
  const listed = (info as { process_info?: { foreground_processes?: unknown } })
    ?.process_info?.foreground_processes;
  const foreground = (Array.isArray(listed) ? listed : []).filter(
    (item): item is { pid: number; name: string } =>
      !!item &&
      typeof item === "object" &&
      Number.isSafeInteger((item as Row).pid) &&
      Number((item as Row).pid) > 1 &&
      harnessName((item as Row).name) === harness,
  );
  if (!foreground.length)
    return { state: "unknown", reason: `no ${harness} process in front` };
  if (foreground.length > 1)
    return {
      state: "unknown",
      reason: `several ${harness} processes in front`,
    };
  const session = await processSession(harness, foreground[0], files).catch(
    () => undefined,
  );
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

/** What a herdr-core terminal's listing says runs in its foreground. */
type CoreSeat = {
  foreground?: unknown;
  occupancy?: number | null;
  /** The terminal runs on another machine core reaches: never read here. */
  remote?: boolean;
};

/**
 * Read one herdr-core terminal's foreground process records, the reads
 * Chat makes for it (herdr-core/history.ts). Core lists each terminal's
 * foreground leader (pid, name, argv) itself, so nothing is asked of the
 * runtime; `seat` re-reads that listing, and a read the terminal outlived
 * (another program, or another occupant, in front by the time it lands)
 * names nothing. A harness inside a wrapper (`bash run.sh`) is not in
 * front: World tells why, as for a TUI pane.
 */
export async function readCoreProcessClaim(
  seat: () => CoreSeat | undefined,
  files: AgentSessionFileAccess | undefined,
  harness: string,
): Promise<ProcessClaim> {
  if (!READ.has(harness))
    return {
      state: "unknown",
      reason: `${harness} keeps no process record World reads`,
    };
  if (!files) return { state: "unknown", reason: "the host cannot be read" };
  const before = seat();
  if (before?.remote)
    return { state: "unknown", reason: "the terminal runs on another machine" };
  const foreground = before?.foreground as
    | { pid?: unknown; name?: unknown; argv?: unknown }
    | undefined;
  if (
    !foreground ||
    typeof foreground.pid !== "number" ||
    !Number.isSafeInteger(foreground.pid) ||
    foreground.pid <= 1 ||
    (harnessOfArgv(foreground.argv) ?? harnessName(foreground.name)) !== harness
  )
    return { state: "unknown", reason: `no ${harness} process in front` };
  const session = await processSession(harness, foreground, files).catch(
    () => undefined,
  );
  // The program, not its working folder: a `cd` mid-read is the same one.
  const identity = (value: CoreSeat | undefined) => {
    const { pid, name, argv } = (value?.foreground ?? {}) as Record<
      string,
      unknown
    >;
    return JSON.stringify([pid, name, argv, value?.occupancy ?? null]);
  };
  if (identity(seat()) !== identity(before))
    return {
      state: "unknown",
      reason: "the terminal changed while World read it",
    };
  return claimOf(harness, session);
}

type Entry = {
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
  /** The connection's read, if the connection is a current one. */
  reader(
    connectionId: string,
    generation: number,
  ): ((paneId: string, harness: string) => Promise<ProcessClaim>) | null;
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
    const read = deps.reader(connectionId, generation);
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
    for (const pane of panes) {
      const terminal = text(pane.terminal_id);
      const paneId = text(pane.pane_id);
      const agent = text(pane.agent);
      if (!terminal || !paneId || !agent) continue;
      const harness = normalizeAgentName(agent);
      // Other harnesses keep no process record: their report stands.
      if (!READ.has(harness)) continue;
      const token = JSON.stringify([
        paneId,
        harness,
        pane.agent_status ?? null,
        pane.agent_session ?? null,
        // A core terminal's program (its foreground included): a new one
        // reads again at once.
        pane.core_recipient ?? null,
      ]);
      const entry: Entry = previous?.get(key(terminal)) ?? {
        at: Number.NEGATIVE_INFINITY,
        token,
        claim: null,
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
      const done: Promise<void> = read(paneId, harness)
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
    claim(connectionId: string, terminalId: string): ProcessClaim | null {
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
  if (!claim || claim.state === "unknown") return null;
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
 * the agent binds neither until they agree.
 */
export function withProcessSessions(
  panes: readonly Row[],
  claims: ReadonlyMap<string, ProcessClaim>,
): Row[] {
  if (!claims.size) return [...panes];
  return panes.map((pane) => {
    const claim = claims.get(String(pane.terminal_id));
    if (!claim || claim.state === "unknown") return pane;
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
    if (
      claim &&
      claim.state !== "unknown" &&
      reportedSessionId(agent.harness, claim.session) === id
    )
      return with_({ state: claim.state, source: "process" });
    if (reportedSessionId(agent.harness, report) === id)
      return with_({ source: text(report!.source) ?? "runtime" });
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
