/**
 * Host facts that change rarely (the login shell's variables, the harness
 * folders under the home folder), remembered per connection generation for
 * a short time. World polls every agent's process every few seconds; without
 * this each poll re-read the same facts with several commands, and on a
 * remote host those commands queued behind each other until Chat's own reads
 * timed out. Concurrent readers share one read. A failed or incomplete read
 * is never kept, so the next reader asks the host again.
 */
import { systemClock, type Clock } from "../service/clock";

/** @internal How long a remembered host fact stands before the next read asks again. */
export const HOST_FACT_MS = 60_000;
/**
 * The exit code every herdr-core command port gives a reply that is not
 * whole: cut at core's output limit or ended by its time on the host.
 */
export const NOT_WHOLE = -1;
/** Facts per owner; past this the oldest is forgotten first. */
const MAX_FACTS = 256;

type Kept = { at: number; value: Promise<unknown> };
const facts = new WeakMap<object, Map<string, Kept>>();

/**
 * `owner` is the object that lives exactly as long as its connection
 * generation (a `HostShell`), so a new generation reads afresh. `read`
 * returns the value and whether it may be kept (false: an answer that a
 * failed command made incomplete).
 */
export function rememberHostFact<T>(
  owner: object,
  key: string,
  read: () => Promise<{ value: T; keep: boolean }>,
  clock: Clock = systemClock,
): Promise<T> {
  let kept = facts.get(owner);
  if (!kept) facts.set(owner, (kept = new Map()));
  const now = clock.monotonic();
  const known = kept.get(key);
  if (known && now - known.at < HOST_FACT_MS) return known.value as Promise<T>;
  const table = kept;
  const entry: Kept = {
    at: now,
    value: read().then(({ value, keep }) => {
      if (!keep && table.get(key) === entry) table.delete(key);
      return value;
    }),
  };
  entry.value.catch(() => {
    if (table.get(key) === entry) table.delete(key);
  });
  table.delete(key);
  table.set(key, entry);
  if (table.size > MAX_FACTS) table.delete(table.keys().next().value!);
  return entry.value as Promise<T>;
}
