import type { Scheduler } from "../service/clock";

/**
 * How long a host read waits for facts read per agent (turn times, session
 * activity) before it publishes the ones it already knows. Where a desk is
 * never waits for every agent's transcript.
 */
const LATE_FACT_WAIT_MS = 100;

/** The work's value, or undefined when it takes longer than a host read waits. */
export function inTime<T>(
  scheduler: Scheduler | undefined,
  work: Promise<T>,
): Promise<T | undefined> {
  if (!scheduler) return work;
  return new Promise((resolve, reject) => {
    const timer = scheduler.schedule(
      () => resolve(undefined),
      LATE_FACT_WAIT_MS,
    );
    work.then(resolve, reject).finally(() => timer.cancel());
  });
}

type HostFacts<Fact> = {
  generation: number;
  known: Map<string, Fact>;
  /** Ends when no pass is running or asked for. */
  running: Promise<void> | null;
  /** The newest list asked for while a pass ran. */
  next: (() => Promise<void>) | null;
  /** A read went out without waiting for the pass under way. */
  late: boolean;
  complete: boolean;
};

/**
 * Per-agent facts beside a host's lists. Each host read asks for a fresh
 * pass, one at a time per host, and takes what is known once it has waited
 * long enough; a pass that ends later and changed something tells `late`, so
 * the host is read again. A host's first read waits for the whole pass.
 * Only the agents listed last are kept.
 */
export class LateFacts<Fact> {
  private readonly hosts = new Map<string, HostFacts<Fact>>();
  constructor(
    private readonly deps: {
      /** Without one every read waits for its pass. */
      scheduler?: Scheduler;
      late?(connectionId: string): void;
    },
  ) {}

  async read(
    connectionId: string,
    generation: number,
    /** Undefined leaves what was known. */
    wanted: ReadonlyMap<string, () => Promise<Fact | undefined>>,
    /** Passes at once within a host. */
    workers: number,
  ): Promise<ReadonlyMap<string, Fact>> {
    let host = this.hosts.get(connectionId);
    if (!host || host.generation !== generation)
      this.hosts.set(
        connectionId,
        (host = {
          generation,
          known: new Map(),
          running: null,
          next: null,
          late: false,
          complete: false,
        }),
      );
    const state = host;
    const pass = async () => {
      let changed = false;
      const queue = [...wanted];
      await Promise.all(
        Array.from({ length: Math.min(workers, queue.length) }, async () => {
          for (let item = queue.shift(); item; item = queue.shift()) {
            const fact = await item[1]();
            if (fact === undefined) continue;
            changed ||=
              JSON.stringify(state.known.get(item[0])) !== JSON.stringify(fact);
            state.known.set(item[0], fact);
          }
        }),
      );
      for (const key of state.known.keys())
        if (!wanted.has(key)) state.known.delete(key);
      state.complete = true;
      if (changed && state.late && this.hosts.get(connectionId) === state)
        this.deps.late?.(connectionId);
    };
    if (state.running) state.next = pass;
    else
      state.running = (async () => {
        for (let run: typeof state.next = pass; run; run = state.next) {
          state.next = null;
          await run();
        }
      })().finally(() => {
        state.running = null;
        state.late = false;
      });
    const done = state.running.then(() => true);
    if (!state.complete) await done;
    else if (!(await inTime(this.deps.scheduler, done))) state.late = true;
    return state.known;
  }
}
