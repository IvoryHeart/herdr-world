import type { ApartmentResident } from "../../../shared/apartments";
import { apartmentSessionKey } from "../../../shared/apartments";
import {
  APARTMENT_FOUND_BATCH,
  type ApartmentChanges,
  type ApartmentMoveIn,
  type ApartmentOperation,
  type ApartmentWriteResult,
  apartmentSlot,
  listOrder,
} from "./apartments";
import { StorageWriteRejected, type StorageRequest } from "./world-protocol";

export type ApartmentsPort = {
  /** Every resident, oldest first; shared, never to be changed. */
  list(): readonly ApartmentResident[];
  /** One resident; shared, never to be changed. */
  get(id: string): ApartmentResident | undefined;
  /** Residents' sessions (apartmentSessionKey), without copying them. */
  sessionKeys(): ReadonlySet<string>;
  moveIn(resident: ApartmentMoveIn): Promise<ApartmentResident>;
  /**
   * Residents found in harness histories. A session already resident or
   * evicted is skipped; a found one written since is brought up to date.
   */
  found(residents: readonly ApartmentMoveIn[]): Promise<void>;
  /** Adds the last report a resident left; a resident gone since is skipped. */
  report(id: string, lastReport: string): Promise<void>;
  evict(ids: readonly string[]): Promise<void>;
  /**
   * The residents an agent write changed: Apartments reads the agent
   * records, so ending, resuming or observing an agent changes them too.
   */
  take(changes: ApartmentChanges): void;
  /** Tests: the whole list again, as the store reads it. */
  replace(residents: readonly ApartmentResident[]): void;
  /** Called after `take` or `replace` changed the list. */
  onChange(listener: () => void): () => void;
  close(): void;
};

/**
 * The cached port the service reads. A write returns only the residents it
 * changed (ApartmentChanges), which the cache takes slot by slot: no write
 * reads, copies or compares the whole list (#1740). The cached residents are
 * shared, never mutated: a change replaces a slot's object.
 */
export function createApartmentsPort(
  initial: readonly ApartmentResident[],
  request: <T>(operation: StorageRequest) => Promise<T>,
): ApartmentsPort {
  const slots = new Map<string, ApartmentResident>();
  const keys = new Set<string>();
  let listed: readonly ApartmentResident[] | null = null;
  const put = (resident: ApartmentResident) => {
    slots.set(apartmentSlot(resident.id), resident);
    const key = apartmentSessionKey(resident);
    if (key) keys.add(key);
  };
  const remove = (slot: string) => {
    const before = slots.get(slot);
    if (!before) return false;
    slots.delete(slot);
    const key = apartmentSessionKey(before);
    if (key) keys.delete(key);
    return true;
  };
  const reset = (residents: readonly ApartmentResident[]) => {
    slots.clear();
    keys.clear();
    for (const resident of residents) put(resident);
    listed = null;
  };
  reset(initial);
  let closed = false;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  /** Takes a write's changed residents; whether the list changed. */
  const take = (changes: ApartmentChanges) => {
    let changed = false;
    const now = new Map(
      changes.residents.map((resident) => [
        apartmentSlot(resident.id),
        resident,
      ]),
    );
    for (const slot of new Set([...changes.slots, ...now.keys()])) {
      const next = now.get(slot);
      const before = slots.get(slot);
      if (next && before && sameResident(before, next)) continue;
      if (!next && !before) continue;
      remove(slot);
      if (next) put(next);
      changed = true;
    }
    if (changed) listed = null;
    return changed;
  };
  const write = (operation: ApartmentOperation) => {
    const run = async () => {
      if (closed) throw new StorageWriteRejected("World storage is closed");
      const result = await request<ApartmentWriteResult>({
        type: "apartments",
        operation,
      });
      take(result.changes);
      return result;
    };
    const task = queue.then(run, run);
    queue = task.catch(() => undefined);
    return task;
  };
  return {
    list: () => {
      listed ??= listOrder([...slots.values()]);
      return listed;
    },
    sessionKeys: () => keys,
    get: (id) => {
      const found = slots.get(apartmentSlot(id));
      return found?.id === id ? found : undefined;
    },
    async moveIn(resident) {
      // The writer names the row it added: a list diff taken before the
      // queued write would also see a concurrent move-in's row.
      const result = await write({ type: "move-in", resident });
      const added = result.id
        ? result.changes.residents.find((item) => item.id === result.id)
        : undefined;
      if (!added) throw new Error("The resident moved out at once");
      return structuredClone(added);
    },
    async found(found) {
      for (let at = 0; at < found.length; at += APARTMENT_FOUND_BATCH)
        await write({
          type: "found",
          residents: found.slice(at, at + APARTMENT_FOUND_BATCH),
        });
    },
    async report(id, lastReport) {
      await write({ type: "report", id, last_report: lastReport });
    },
    async evict(ids) {
      await write({ type: "evict", ids: [...ids] });
    },
    take(changes) {
      if (closed || !take(changes)) return;
      for (const listener of [...listeners]) listener();
    },
    replace(next) {
      if (closed) return;
      reset(next);
      for (const listener of [...listeners]) listener();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => {
      closed = true;
      listeners.clear();
    },
  };
}

/** One resident's facts compared, without the whole list (#1740). */
const sameResident = (a: ApartmentResident, b: ApartmentResident) =>
  JSON.stringify(a) === JSON.stringify(b);
