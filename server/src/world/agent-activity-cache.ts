import {
  activityFromList,
  enrichActivityList,
  type AgentActivityEntry,
} from "../../../shared/agentActivity";
import type { Clock } from "../service/ports";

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
const keyOf = (owner: ActivityOwner) =>
  `${owner.connection_id}\0${owner.connection_generation}`;

/**
 * Cache session stats, not live agent status, for five seconds; World's host
 * reads and the agent list share pending stats.
 */
export class AgentActivityCache {
  private readonly readings = new Map<string, Reading>();
  constructor(private readonly deps: { clock: Clock }) {}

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
  ): Promise<T> {
    if (!isCurrent()) return (await read()) as T;
    const key = keyOf(owner);
    let state = this.readings.get(key);
    if (!state) this.readings.set(key, (state = { epoch: 0 }));
    if (state.cached && this.deps.clock.monotonic() - state.cached.at < 5000)
      return enrichActivityList(raw, state.cached.entries);
    if (state.pending && state.pending.epoch !== state.epoch) {
      // A previous hold's work must drain before a replacement reading starts.
      await state.pending.promise.catch(() => {});
      return this.enrich(owner, raw, read, isCurrent);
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
    return enrichActivityList(raw, await state.pending.promise);
  }
}
