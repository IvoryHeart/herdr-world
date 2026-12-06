import {
  DESK_OBSERVATION_LIMIT,
  deskKey,
  validDeskIdentity,
  type DeskIdentity,
} from "../../../shared/deskState";
import type { WorldAgentStatus } from "../../../shared/agentStatus";
import type { FinishSeen } from "../../../shared/worldFinished";
import type { AgentTurn } from "../storage/agent-turns";
import { admittedAgentPanes } from "./desk-observation";

const BUSY: ReadonlySet<WorldAgentStatus> = new Set(["working", "blocked"]);

type Seen = {
  connectionId: string;
  generation: number;
  terminal: string;
  session: string | null;
  status: WorldAgentStatus;
  /** The program at the address (herdr-core's occupant fingerprint). */
  occupant: string | null;
  /** The same program as any World start reads it (`core_program`). */
  program: string | null;
  finishedAt: number | null;
  /** When a read first showed it blocked, while it stays blocked. */
  blockedAt: number | null;
  /** The finish stop marked reviewed, until the agent works again. */
  reviewed: string | null;
};

/** The review stop of a finish only the service's reads saw. */
const seenStop = (entry: Pick<Seen, "finishedAt" | "occupant">) =>
  `seen:${JSON.stringify([entry.finishedAt, entry.occupant])}`;

/**
 * Where herdr-core agents' turns are saved across a World restart: the
 * `turn` fact of the agent seated in each terminal (storage/agent-turns.ts).
 */
export type TurnStore = {
  /** The turns saved before this start. */
  saved(): readonly AgentTurn[];
  /** Saves one connection's changed turns; the terminals left unseated. */
  save(operation: {
    connection_id: string;
    turns: { terminal_id: string; turn: AgentTurn | null }[];
  }): Promise<string[]>;
};

/**
 * The turn saved for an entry: only a herdr-core one (its program print
 * proves the program across a restart) that a view shows or needs: working,
 * waiting, or finished and not reviewed.
 */
function savedTurn(entry: Seen): AgentTurn | null {
  const { status, program } = entry;
  if (program === null || status === "unknown") return null;
  if (
    !BUSY.has(status) &&
    (entry.finishedAt === null || entry.reviewed === seenStop(entry))
  )
    return null;
  return {
    connection_id: entry.connectionId,
    generation: entry.generation,
    terminal_id: entry.terminal,
    session: entry.session,
    program,
    status,
    finished_at: entry.finishedAt,
    blocked_at: entry.blockedAt,
  };
}

const terminalKey = (connectionId: string, terminal: string) =>
  JSON.stringify([connectionId, terminal]);

/**
 * What the service's own reads saw of each agent (#1694), on both runtimes
 * (Desk's own stops cover Herdr TUI hosts only), keyed by Desk identity, so
 * a new session or connection generation starts afresh:
 *
 * - its turn's end: a fresh read shows it idle after one showed it working
 *   or blocked, or (herdr-core) the first read that shows it done, as a
 *   turn can end between two reads; it is finished until a read shows it
 *   busy again;
 * - when it began waiting: the first read that showed it blocked, for the
 *   agents whose runtime reports no activity time (herdr-core);
 * - the review of a finish Desk has no stop for (herdr-core): the occupant
 *   that finished, at the generation it finished in, until it works again
 *   or another program takes the address.
 *
 * A herdr-core agent's turn outlives its connection generation and a World
 * restart (#1756): it is saved through `store`, and at a new generation it
 * is carried, unpublished, until a read at that generation shows the same
 * program (`core_program`, which, unlike the occupant fingerprint, holds no
 * process-local occupancy token) and session in its terminal, which takes
 * it over; a turn no read of that generation takes over is dropped at the
 * next one. Herdr TUI agents' turns start afresh at each generation, as
 * Desk's own marks keep theirs.
 *
 * Bounded: an agent absent from a read keeps its entry until its
 * connection's generation changes or the oldest entries are dropped past
 * the limit.
 */
export class WorldFinishes {
  private readonly seen = new Map<string, Seen>();
  private readonly generations = new Map<string, number>();
  /** Turns of an earlier generation, by connection and terminal. */
  private readonly carried = new Map<string, Map<string, AgentTurn>>();
  /** The turn last saved for each terminal (`terminalKey`). */
  private readonly saved = new Map<string, string>();
  /** Changes not yet sent, by connection and terminal. */
  private readonly pending = new Map<string, Map<string, AgentTurn | null>>();
  /** The newest change of each terminal still in flight or retried. */
  private readonly latest = new Map<string, number>();
  private sequence = 0;
  private readonly inFlight = new Set<Promise<unknown>>();

  constructor(
    private readonly limit = DESK_OBSERVATION_LIMIT,
    private readonly store?: TurnStore,
  ) {
    for (const turn of store?.saved() ?? []) {
      const carried = this.carried.get(turn.connection_id) ?? new Map();
      carried.set(turn.terminal_id, turn);
      this.carried.set(turn.connection_id, carried);
      this.remember(turn.connection_id, turn.terminal_id, turn);
    }
  }

  observe(
    connectionId: string,
    generation: number,
    panes: readonly Record<string, unknown>[],
    observedAt: number,
    agents: readonly Record<string, unknown>[] = [],
  ) {
    if (this.generations.get(connectionId) !== generation)
      this.carry(connectionId, generation);
    const occupants = new Map<string, string>();
    const programs = new Map<string, string>();
    for (const pane of panes) {
      if (typeof pane.terminal_id !== "string") continue;
      if (
        typeof pane.core_occupant_fingerprint === "string" &&
        pane.core_occupant_fingerprint
      )
        occupants.set(pane.terminal_id, pane.core_occupant_fingerprint);
      if (typeof pane.core_program === "string" && pane.core_program)
        programs.set(pane.terminal_id, pane.core_program);
    }
    for (const { terminalId, session, status } of admittedAgentPanes(
      panes,
      agents,
    )) {
      const identity = {
        connection_id: connectionId,
        connection_generation: generation,
        terminal_id: terminalId,
        agent_session_fingerprint: session,
      };
      if (!validDeskIdentity(identity)) continue;
      const key = deskKey(identity);
      const occupant = occupants.get(terminalId) ?? null;
      const program = programs.get(terminalId) ?? null;
      const known =
        this.seen.get(key) ??
        this.takeOver(
          connectionId,
          generation,
          terminalId,
          session,
          occupant,
          program,
        );
      // Another program at the address starts afresh.
      const before = known?.occupant === occupant ? known : undefined;
      // An unknown status tells nothing: the last known one stands.
      const now = status === "unknown" && before ? before.status : status;
      const finishedAt = BUSY.has(now)
        ? null
        : now === "idle" && before && BUSY.has(before.status)
          ? observedAt
          : // herdr-core: a turn that ended between two reads, or before
            // this generation, is reported done; the first read showing it
            // done is its finish, saved so that a restart, whose first
            // sight reads the same turn idle, keeps it (#1756).
            now === "done" &&
              program !== null &&
              (before?.status !== "done" || before.finishedAt === null)
            ? observedAt
            : (before?.finishedAt ?? null);
      // Re-inserted, so the least recently read entries are dropped first.
      this.seen.delete(key);
      const entry: Seen = {
        connectionId,
        generation,
        terminal: terminalId,
        session,
        status: now,
        occupant,
        program,
        finishedAt,
        blockedAt:
          now === "blocked"
            ? before?.status === "blocked"
              ? (before.blockedAt ?? observedAt)
              : observedAt
            : null,
        reviewed: BUSY.has(now) ? null : (before?.reviewed ?? null),
      };
      this.seen.set(key, entry);
      this.changed(connectionId, terminalId, savedTurn(entry));
    }
    while (this.seen.size > this.limit)
      this.seen.delete(this.seen.keys().next().value!);
    this.flush(connectionId);
  }

  /**
   * A new generation of a connection: its herdr-core turns are carried for
   * a read at this generation to take over, the rest start afresh. The first
   * generation this service reads keeps the turns saved before it started.
   */
  private carry(connectionId: string, generation: number) {
    const first = !this.generations.has(connectionId);
    const carried = first
      ? (this.carried.get(connectionId) ?? new Map<string, AgentTurn>())
      : new Map<string, AgentTurn>();
    if (!first)
      for (const terminal of this.carried.get(connectionId)?.keys() ?? [])
        this.changed(connectionId, terminal, null);
    for (const [key, entry] of this.seen)
      if (entry.connectionId === connectionId) {
        this.seen.delete(key);
        const turn = savedTurn(entry);
        if (turn) carried.set(entry.terminal, turn);
      }
    this.carried.delete(connectionId);
    if (carried.size) this.carried.set(connectionId, carried);
    while (this.carried.size > this.limit)
      this.carried.delete(this.carried.keys().next().value!);
    this.generations.delete(connectionId);
    this.generations.set(connectionId, generation);
    while (this.generations.size > this.limit)
      this.generations.delete(this.generations.keys().next().value!);
  }

  /**
   * A carried turn, when this read shows its program in its terminal: the
   * same program print, never the occupant fingerprint, whose occupancy
   * token a fresh mirror numbers afresh.
   */
  private takeOver(
    connectionId: string,
    generation: number,
    terminal: string,
    session: string | null,
    occupant: string | null,
    program: string | null,
  ): Seen | undefined {
    const carried = this.carried.get(connectionId);
    const turn = carried?.get(terminal);
    if (!turn) return undefined;
    carried!.delete(terminal);
    if (turn.program !== program || turn.session !== session) return undefined;
    return {
      connectionId,
      generation,
      terminal,
      session,
      status: turn.status,
      occupant,
      program,
      finishedAt: turn.finished_at,
      blockedAt: turn.blocked_at,
      reviewed: null,
    };
  }

  private remember(connectionId: string, terminal: string, turn: AgentTurn) {
    const key = terminalKey(connectionId, terminal);
    this.saved.delete(key);
    this.saved.set(key, JSON.stringify(turn));
    while (this.saved.size > this.limit)
      this.saved.delete(this.saved.keys().next().value!);
  }

  /** Queues a terminal's turn to save when it differs from the saved one. */
  private changed(
    connectionId: string,
    terminal: string,
    turn: AgentTurn | null,
  ) {
    if (!this.store) return;
    const key = terminalKey(connectionId, terminal);
    if ((this.saved.get(key) ?? null) === (turn && JSON.stringify(turn)))
      return;
    if (turn) this.remember(connectionId, terminal, turn);
    else this.saved.delete(key);
    const pending = this.pending.get(connectionId) ?? new Map();
    pending.set(terminal, turn);
    this.pending.set(connectionId, pending);
    this.latest.set(key, ++this.sequence);
  }

  /**
   * Sends one connection's queued changes. A turn whose agent World has not
   * seated yet, or a failed write, is sent again with the next read unless
   * a newer change replaced it.
   */
  private flush(connectionId: string) {
    const pending = this.pending.get(connectionId);
    if (!this.store || !pending?.size) return;
    this.pending.delete(connectionId);
    const turns = [...pending].map(([terminal_id, turn]) => ({
      terminal_id,
      turn,
      sequence: this.latest.get(terminalKey(connectionId, terminal_id))!,
    }));
    const settle = (unsent: ReadonlySet<string>) => {
      for (const { terminal_id, turn, sequence } of turns) {
        const key = terminalKey(connectionId, terminal_id);
        if (this.latest.get(key) !== sequence) continue;
        if (!unsent.has(terminal_id)) {
          this.latest.delete(key);
          continue;
        }
        const again = this.pending.get(connectionId) ?? new Map();
        again.set(terminal_id, turn);
        this.pending.set(connectionId, again);
      }
    };
    const task = this.store
      .save({
        connection_id: connectionId,
        turns: turns.map(({ terminal_id, turn }) => ({ terminal_id, turn })),
      })
      .then(
        (unseated) => settle(new Set(unseated)),
        () => settle(new Set(turns.map((turn) => turn.terminal_id))),
      )
      .finally(() => this.inFlight.delete(task));
    this.inFlight.add(task);
  }

  /**
   * Settles once every save sent so far has settled.
   * @internal
   */
  async settled() {
    while (this.inFlight.size) await Promise.all([...this.inFlight]);
  }

  /** The finish the service saw for this identity, and its review stop. */
  readonly finish: FinishSeen = (key) => {
    const entry = this.seen.get(key);
    if (!entry) return null;
    const stop = seenStop(entry);
    return {
      at: entry.finishedAt,
      stop,
      reviewed: entry.reviewed === stop,
    };
  };

  /** When the agent began waiting, as the service's reads saw it. */
  readonly waitingSince = (key: string) =>
    this.seen.get(key)?.blockedAt ?? null;

  /**
   * Marks (or unmarks) the finish `stop` reviewed. Refused unless it names
   * the identity's current finish: the same connection generation, terminal,
   * session and occupant the service last read, not busy since.
   */
  review(identity: DeskIdentity, stop: string, reviewed: boolean) {
    if (!validDeskIdentity(identity)) return false;
    if (
      this.generations.get(identity.connection_id) !==
      identity.connection_generation
    )
      return false;
    const entry = this.seen.get(deskKey(identity));
    if (!entry || BUSY.has(entry.status) || seenStop(entry) !== stop)
      return false;
    entry.reviewed = reviewed ? stop : null;
    this.changed(entry.connectionId, entry.terminal, savedTurn(entry));
    this.flush(entry.connectionId);
    return true;
  }
}
