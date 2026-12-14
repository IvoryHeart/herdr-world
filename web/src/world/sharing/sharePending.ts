import { useSyncExternalStore } from "react";
import { worldRuntimeStore } from "../runtimeStore";
import type { ShareReplica } from "./shareReplica";

/**
 * Share changes this browser has sent and World has not yet published: one
 * shared store per kind of change (tasks, drivers) for every view in the
 * browser, so each view of a task or terminal shows the same "Offering…"
 * until the publication carries the result. It holds only what is pending,
 * never a value of the thing itself.
 */
type PendingMap = ReadonlyMap<string, string>;

/** Where World's publications arrive (the browser replica). */
export type PublishedShares = {
  get(): ShareReplica;
  subscribe(listener: () => void): () => unknown;
};

/** The key a change is pending under: a container's task or terminal. */
export const pendingKey = (connectionId: string, id: string | null) =>
  JSON.stringify([connectionId, id]);

/**
 * A pending store for the changes whose result arrives in the replica's
 * `slice`: a stored change clears when the next publication of that slice
 * comes in, which is what carries it.
 */
export function createSharePending(slice: keyof ShareReplica) {
  let pending: PendingMap = new Map();
  const listeners = new Set<() => void>();
  const set = (next: PendingMap) => {
    pending = next;
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    /**
     * What is pending now, by key.
     * @internal Tests read it without rendering.
     */
    read: (): PendingMap => pending,
    /** What is pending now, by key, in words such as "Offering…". */
    use: (): PendingMap =>
      useSyncExternalStore(
        subscribe,
        () => pending,
        () => pending,
      ),
    /**
     * Mark a change pending. `release` clears it at once (the service
     * refused it or did not answer); `published` clears it when the next
     * publication of the slice arrives.
     */
    hold(
      key: string,
      words: string,
      source: PublishedShares = worldRuntimeStore,
    ) {
      const published = () => source.get()[slice];
      const base = published();
      set(new Map(pending).set(key, words));
      const clear = () => {
        if (!pending.has(key)) return;
        const next = new Map(pending);
        next.delete(key);
        set(next);
      };
      return {
        release: clear,
        published: () => {
          if (published() !== base) return clear();
          const off = source.subscribe(() => {
            if (published() === base) return;
            off();
            clear();
          });
        },
      };
    },
  };
}
