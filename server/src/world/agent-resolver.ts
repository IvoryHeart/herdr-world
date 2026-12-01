/**
 * The agent resolver: which World agent each harness occupant of a runtime
 * listing is, under the seat binding's rules (world-agent-identity design §2).
 *
 * Pure: it reads the stored agents and one observation and returns the store
 * changes. The agent store applies them in one transaction of the World
 * store's single writer; live, away and unresolved are derived on each reply
 * (`deriveAgentStates`) and never stored. Continuity comes only from the
 * witnessed terminal in a current, complete listing of the same connection.
 * Names, folders, harness kinds, reused pane IDs and runtime generations never
 * prove it, and an ended agent never returns.
 */

/** A seat: the terminal one agent runs in, on one connection. */
type AgentSeat = {
  binding_id: string;
  connection_id: string;
  terminal_id: string;
};

/** What World keeps of an agent: its ID, observed labels, conversation and seat. */
export type AgentRecord = {
  id: string;
  created_at: number;
  /** The user's End, or a close with no conversation to resume. Final. */
  ended_at: number | null;
  harness: string;
  folder: string | null;
  /** The current conversation item (`<harness>/<conversation ID>`), if known. */
  conversation: string | null;
  /** Null when no terminal runs the agent now: away, or ended. */
  seat: AgentSeat | null;
  /** The name a rename command gave it, if any (world-one-object 5.2). */
  name?: AgentName | null;
  /**
   * Its own colour, look and status text (world-agent-identity 8.2): a key
   * is present once World holds the fact; `null` is "none of its own". They
   * stay with the agent across native moves and a confirmed resume.
   */
  appearance?: AgentAppearance;
  /**
   * A resume World performed (task 9.2): the terminal World started for it
   * and when World's launch result named it. Until a listing read after
   * `since` shows its harness there, the seat waits instead of leaving.
   */
  resume?: AgentResume | null;
  /**
   * An away agent's current conversation entry: the connection it ran on
   * and when World first and last saw it there (task 7.5), so Apartments
   * lists it and Resume agents brings it back on its host.
   */
  away_from?: AgentAwayFrom;
};

type AgentAwayFrom = {
  connection_id: string;
  first_seen: number;
  last_seen: number | null;
};

/** World's own resume result, pending until its harness is witnessed. */
export type AgentResume = { terminal_id: string; since: number };

/** The appearance facts an agent owns; an absent key is one World never held. */
export type AgentAppearance = {
  colour?: string | null;
  look?: string | null;
  status_text?: string | null;
};

/**
 * A World-owned name with its runtime mirror: `mirror` is the runtime's own
 * name for the seat when World last saw them agree (the Herdr tab label, the
 * core `where` caption's tab part). A rename command stores the new name and
 * keeps the old mirror until the runtime shows it, so a read from before the
 * write never reverts it; a mirror that later changes on its own is a rename
 * made in the runtime, and the record follows it.
 */
export type AgentName = { name: string; mirror: string | null };

/**
 * The name World publishes from an agent's record, if any. A stored name
 * that is only the agent's harness ("claude") is not a name a person gave:
 * World reads it as no name, so the tab's or runtime's name shows instead
 * (shared/worldNames.ts). Nothing is rewritten; a later rename replaces it.
 */
export function storedAgentName(
  agent: Pick<AgentRecord, "harness" | "name">,
): string | null {
  const name = agent.name?.name;
  if (!name) return null;
  return name.trim().toLocaleLowerCase() ===
    agent.harness.trim().toLocaleLowerCase()
    ? null
    : name;
}

/** One harness occupant of a listed terminal. */
export type AgentOccupant = {
  terminal_id: string;
  harness: string;
  folder: string | null;
  /** `<harness>/<conversation ID>` from a source naming the process's own conversation. */
  conversation: string | null;
  /** The source that named it, kept with the conversation's history entry. */
  source: string | null;
  /** The runtime's own name for this seat, when it names this agent alone. */
  runtime_name?: string | null;
};

/** One complete native listing of one connection, as it was read. */
export type AgentObservation = {
  connection_id: string;
  generation: number;
  /** Every listed terminal, duplicates kept. */
  terminals: readonly string[];
  occupants: readonly AgentOccupant[];
  /** When the read began (World's clock): it witnesses nothing earlier. */
  read_at?: number;
};

export type AgentChange =
  | {
      type: "create";
      terminal_id: string;
      harness: string;
      folder: string | null;
      conversation: string | null;
    }
  | { type: "folder"; agent: string; folder: string | null }
  | { type: "conversation"; agent: string; conversation: string | null }
  /** World's resume is witnessed: its harness runs in the terminal. */
  | { type: "resumed"; agent: string }
  /** No terminal runs it now; its conversation is known, so it can resume. */
  | { type: "leave"; agent: string }
  /** It left with nothing to resume: final. */
  | { type: "end"; agent: string };

export type AgentState = "live" | "away" | "unresolved" | "ended";

const held = (agent: AgentRecord) => agent.ended_at === null && !!agent.seat;

/**
 * A listing that shows a terminal twice, or an occupant of a terminal it
 * does not list, is ambiguous: nothing attaches, moves or ends.
 */
export function agentObservationAmbiguous(observation: AgentObservation) {
  const listed = new Set(observation.terminals);
  const occupied = new Set(observation.occupants.map((o) => o.terminal_id));
  return (
    listed.size !== observation.terminals.length ||
    occupied.size !== observation.occupants.length ||
    [...occupied].some((terminal) => !listed.has(terminal))
  );
}

/** The occupant that keeps this agent's seat: its terminal, its harness. */
function occupantOf(agent: AgentRecord, observation: AgentObservation) {
  const occupant = observation.occupants.find(
    (o) => o.terminal_id === agent.seat!.terminal_id,
  );
  return occupant && occupant.harness === agent.harness ? occupant : null;
}

/**
 * The store changes one complete observation proves. An ambiguous listing
 * proves nothing. Held agents on this connection stay where their harness
 * still runs, and otherwise leave (away) or end (nothing to resume). Every
 * occupant of a terminal no held agent keeps is a new agent: a conversation
 * that an away agent ran is offered (`agentOffers`), never merged.
 */
export function resolveAgentObservation(
  agents: readonly AgentRecord[],
  observation: AgentObservation,
): AgentChange[] {
  if (agentObservationAmbiguous(observation)) return [];
  const changes: AgentChange[] = [];
  const kept = new Set<string>();
  for (const agent of agents) {
    if (!held(agent) || agent.seat!.connection_id !== observation.connection_id)
      continue;
    const occupant = occupantOf(agent, observation);
    const resuming = resumePending(agent, observation, !!occupant);
    if (resuming === "wait") {
      kept.add(agent.seat!.terminal_id);
      continue;
    }
    if (!occupant) {
      changes.push({
        type: agent.conversation ? "leave" : "end",
        agent: agent.id,
      });
      continue;
    }
    kept.add(occupant.terminal_id);
    if (resuming === "witnessed")
      changes.push({ type: "resumed", agent: agent.id });
    if (occupant.folder !== agent.folder)
      changes.push({
        type: "folder",
        agent: agent.id,
        folder: occupant.folder,
      });
    if (occupant.conversation !== agent.conversation)
      changes.push({
        type: "conversation",
        agent: agent.id,
        conversation: occupant.conversation,
      });
  }
  for (const occupant of observation.occupants)
    if (!kept.has(occupant.terminal_id))
      changes.push({
        type: "create",
        terminal_id: occupant.terminal_id,
        harness: occupant.harness,
        folder: occupant.folder,
        conversation: occupant.conversation,
      });
  return changes;
}

/**
 * How long a resumed seat's terminal may run no harness before the agent
 * leaves again: a harness that never started (a refused session, a missing
 * binary) leaves it away, not held for ever.
 * @internal exported for the store's tests.
 */
export const AGENT_RESUME_START_MS = 120_000;

/**
 * A seat World's resume made (task 9.2) waits for its harness: a listing
 * read before World's launch result cannot show the new terminal, and a
 * terminal whose harness has not started yet runs nothing to witness. It
 * leaves as any seat does once a later listing shows the terminal gone or
 * running another harness, or still none after AGENT_RESUME_START_MS.
 */
function resumePending(
  agent: AgentRecord,
  observation: AgentObservation,
  witnessed: boolean,
): "wait" | "witnessed" | null {
  const resume = agent.resume;
  if (!resume || resume.terminal_id !== agent.seat!.terminal_id) return null;
  if (observation.read_at !== undefined && observation.read_at < resume.since)
    return "wait";
  if (witnessed) return "witnessed";
  const listed = observation.terminals.includes(resume.terminal_id);
  const occupied = observation.occupants.some(
    (each) => each.terminal_id === resume.terminal_id,
  );
  const starting =
    observation.read_at === undefined ||
    observation.read_at - resume.since < AGENT_RESUME_START_MS;
  return listed && !occupied && starting ? "wait" : null;
}

/**
 * Names a runtime changed on its own: a held agent with a stored name whose
 * seat's runtime name now differs from the mirror World last saw agree. The
 * record takes the runtime's name (the source wins). A runtime that reports
 * no name for the seat changes nothing.
 */
export function observedNames(
  agents: readonly AgentRecord[],
  observation: AgentObservation,
): { agent: string; name: AgentName }[] {
  if (agentObservationAmbiguous(observation)) return [];
  const renamed: { agent: string; name: AgentName }[] = [];
  for (const agent of agents) {
    if (
      !held(agent) ||
      !agent.name ||
      agent.seat!.connection_id !== observation.connection_id
    )
      continue;
    const runtime = occupantOf(agent, observation)?.runtime_name;
    if (!runtime || runtime === agent.name.mirror) continue;
    renamed.push({
      agent: agent.id,
      // The runtime's first name for the seat is where it starts, not a
      // rename: World's stays. A later change is the runtime's rename.
      name:
        agent.name.mirror === null
          ? { name: agent.name.name, mirror: runtime }
          : { name: runtime, mirror: runtime },
    });
  }
  return renamed;
}

/** The newest listing World holds for a connection, as a reply sees it. */
export type AgentConnectionView = {
  /** The listing's generation is the connection's current, fresh one. */
  current: boolean;
  /** Terminals listed exactly once, each with its harness occupant if any. */
  occupants: ReadonlyMap<string, string | null>;
};

/**
 * Live, away, unresolved or ended, derived from the stored record and the
 * newest listing of its seat's connection. Without a current listing (World
 * just started, the host is offline, stale or reconnected), or when that
 * listing does not show its harness in its terminal exactly once, a held
 * agent is unresolved: World cannot tell, and nothing changes.
 */
export function deriveAgentState(
  agent: AgentRecord,
  views: ReadonlyMap<string, AgentConnectionView>,
): AgentState {
  if (agent.ended_at !== null) return "ended";
  if (!agent.seat) return "away";
  const view = views.get(agent.seat.connection_id);
  return view?.current &&
    view.occupants.get(agent.seat.terminal_id) === agent.harness
    ? "live"
    : "unresolved";
}

export type ConversationState = "known" | "unknown" | "conflict";

/** A conversation two live agents claim is in conflict for both. */
export function conversationStates(
  agents: readonly AgentRecord[],
  states: ReadonlyMap<string, AgentState>,
): Map<string, ConversationState> {
  const claims = new Map<string, number>();
  for (const agent of agents)
    if (agent.conversation && states.get(agent.id) === "live")
      claims.set(agent.conversation, (claims.get(agent.conversation) ?? 0) + 1);
  return new Map(
    agents.map((agent) => [
      agent.id,
      !agent.conversation
        ? "unknown"
        : states.get(agent.id) === "live" &&
            (claims.get(agent.conversation) ?? 0) > 1
          ? "conflict"
          : "known",
    ]),
  );
}

/**
 * "Same agent as …?": a live agent whose conversation exactly one away agent
 * ran is offered as that agent. Only the user's choice binds it (task 9):
 * World publishes each offer (agent-records.ts) and `same_as` confirms it.
 */
export function agentOffers(
  agents: readonly AgentRecord[],
  states: ReadonlyMap<string, AgentState>,
): Map<string, string> {
  const offers = new Map<string, string>();
  for (const agent of agents) {
    if (states.get(agent.id) !== "live" || !agent.conversation) continue;
    const owners = agents.filter(
      (other) =>
        states.get(other.id) === "away" &&
        other.conversation === agent.conversation,
    );
    if (owners.length === 1) offers.set(agent.id, owners[0]!.id);
  }
  return offers;
}
