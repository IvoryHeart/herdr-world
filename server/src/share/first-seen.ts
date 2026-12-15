/**
 * How long this World has seen a fact of a shared container unchanged
 * (openspec share-world, tasks 3.4 and 5.1). Worlds on different computers
 * never compare clocks: a time another World wrote into the container is
 * only shown, never subtracted from. Each World instead notes, on its own
 * injected clock, when it first saw a fact, and a later read that still shows
 * the same fact proves it stood that long.
 *
 * The caller picks the clock. Drivers pass elapsed (monotonic) time, so a
 * wall clock set forward never shortens a wait and a suspend only lengthens
 * it; tasks pass wall time, which runs on while a computer sleeps. A clock
 * set back starts the wait again, so a wait only ever gets longer.
 */
export class FirstSeen {
  private readonly at = new Map<string, number>();

  /** Milliseconds since this World first saw `fact`; 0 the first time. */
  age(fact: string, now: number): number {
    const first = this.at.get(fact);
    if (first !== undefined && first <= now) return now - first;
    this.at.set(fact, now);
    return 0;
  }

  /** Forget every fact of `scope` that a newer read no longer shows. */
  retain(scope: string, facts: ReadonlySet<string>): void {
    for (const fact of this.at.keys())
      if (fact.startsWith(scope) && !facts.has(fact)) this.at.delete(fact);
  }
}

/** One name for a fact's parts; the first parts make its scope. */
export const factKey = (...parts: readonly (string | number)[]): string =>
  parts.map((part) => `${JSON.stringify(part)} `).join("");
