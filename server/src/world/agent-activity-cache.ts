import {
  activityFromList,
  activityIdentity,
  activityKey,
  enrichActivityList,
  type AgentActivityEntry,
} from "../../../shared/agentActivity";
import type { Clock, Scheduler } from "../service/ports";
import { inTime } from "./late-facts";

/** The host generation an activity reading belongs to. */
export type ActivityOwner = {
  connection_id: string;
  connection_generation: number;
};

type Reading = {
  epoch: number;
  cached?: { entries: AgentActivityEntry[]; at: number };
  pending?: { epoch: number; promise: Promise<AgentActivityEntry[]> };
};
/** Sessions whose maximum one host keeps: the snapshot's agent bound. */
const MAX_SESSIONS_PER_HOST = 4_096;
const keyOf = (owner: ActivityOwner) =>
  `${owner.connection_id}\0${owner.connection_generation}`;

/**
 * Cache session stats, not live agent status, for five seconds; World's host
 * reads and the agent list share pending stats.
 *
 * World publishes each agent session's maximum activity: a later reading
 * that reports older activity for the exact same session (pane, terminal,
 * agent and session), such as an unavailable or reset stats reading or a
 * reconnected runtime, never moves it back. The maximum is kept per host
 * connection (across its runtime generations, bounded per host), so every
 * view, browser and the CLI show the same value; a service restart starts
 * from its first reading.
 */
export class AgentActivityCache {
  private readonly readings = new Map<string, Reading>();
  private readonly maxima = new Map<string, Map<string, AgentActivityEntry>>();
  constructor(private readonly deps: { clock: Clock }) {}

  /** The listed agents with each session's maximum activity. */
  private withMaximum<T>(connectionId: string, result: T): T {
    if (
      !result ||
      typeof result !== "object" ||
      !("agents" in result) ||
      !Array.isArray(result.agents)
    )
      return result;
    const maxima = this.maxima.get(connectionId) ?? new Map();
    const read = new Map(
      activityFromList(result).map((entry) => [activityKey(entry), entry]),
    );
    const listed: AgentActivityEntry[] = [];
    for (const agent of result.agents) {
      const identity = activityIdentity(agent);
      if (!identity) continue;
      const key = activityKey(identity);
      const now = read.get(key);
      const before = maxima.get(key);
      const kept =
        before && (!now || before.last_activity_at > now.last_activity_at)
          ? before
          : now;
      if (!kept) continue;
      // Most recently listed last, so the bound drops the longest unlisted.
      maxima.delete(key);
      maxima.set(key, kept);
      listed.push(kept);
    }
    for (const key of maxima.keys()) {
      if (maxima.size <= MAX_SESSIONS_PER_HOST) break;
      maxima.delete(key);
    }
    if (maxima.size) this.maxima.set(connectionId, maxima);
    return enrichActivityList(result, listed);
  }

  /** Forget every generation of a host but the given one. */
  retain(connectionId: string, generation: number): void {
    for (const key of this.readings.keys()) {
      const [id, kept] = key.split("\0");
      if (id === connectionId && Number(kept) !== generation)
        this.clear({ connection_id: id, connection_generation: Number(kept) });
    }
  }

  clear(owner: ActivityOwner): void {
    const key = keyOf(owner),
      state = this.readings.get(key);
    if (!state) return;
    state.epoch++;
    state.cached = undefined;
    if (!state.pending) this.readings.delete(key);
  }

  async enrich<T>(
    owner: ActivityOwner,
    raw: T,
    read: () => Promise<unknown>,
    isCurrent: () => boolean,
    /** Take the last reading when a new one takes longer than a host read waits. */
    scheduler?: Scheduler,
  ): Promise<T> {
    if (!isCurrent()) return (await read()) as T;
    const enriched = await this.enrichReading(
      owner,
      raw,
      read,
      isCurrent,
      scheduler,
    );
    return isCurrent()
      ? this.withMaximum(owner.connection_id, enriched)
      : enriched;
  }

  private async enrichReading<T>(
    owner: ActivityOwner,
    raw: T,
    read: () => Promise<unknown>,
    isCurrent: () => boolean,
    scheduler?: Scheduler,
  ): Promise<T> {
    const key = keyOf(owner);
    let state = this.readings.get(key);
    if (!state) this.readings.set(key, (state = { epoch: 0 }));
    if (state.cached && this.deps.clock.monotonic() - state.cached.at < 5000)
      return enrichActivityList(raw, state.cached.entries);
    if (state.pending && state.pending.epoch !== state.epoch) {
      // A previous hold's work must drain before a replacement reading starts.
      await state.pending.promise.catch(() => {});
      return this.enrichReading(owner, raw, read, isCurrent, scheduler);
    }
    if (!state.pending) {
      const epoch = state.epoch;
      const reading = state;
      const promise = read()
        .then((result) => {
          const entries = activityFromList(result);
          if (reading.epoch === epoch && isCurrent())
            reading.cached = { entries, at: this.deps.clock.monotonic() };
          return entries;
        })
        .finally(() => {
          reading.pending = undefined;
          if (!reading.cached && this.readings.get(key) === reading)
            this.readings.delete(key);
        });
      state.pending = { epoch, promise };
    }
    const last = state.cached?.entries;
    const entries = last
      ? ((await inTime(scheduler, state.pending.promise)) ?? last)
      : await state.pending.promise;
    return enrichActivityList(raw, entries);
  }
}
