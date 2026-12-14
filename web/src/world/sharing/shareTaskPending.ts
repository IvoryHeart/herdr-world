import { useSyncExternalStore } from "react";
import type { WorldShareTasks } from "../../../../shared/shareTasks";
import { worldRuntimeStore } from "../runtimeStore";

/**
 * Share task changes this browser has sent and World has not yet published:
 * one shared store for every list in the browser, so each view of a task
 * shows the same "Offering…" until the publication carries the result. It
 * holds only what is pending, never a value of the task itself.
 */
type PendingMap = ReadonlyMap<string, string>;

/** Where World's publications of `share_tasks` arrive (the browser replica). */
export type PublishedShareTasks = {
  get(): { shareTasks?: WorldShareTasks };
  subscribe(listener: () => void): () => unknown;
};

let pending: PendingMap = new Map();
const listeners = new Set<() => void>();

function set(next: PendingMap) {
  pending = next;
  for (const listener of listeners) listener();
}

/** The key a change is pending under: a task, or `new` for a task being made. */
export const pendingKey = (connectionId: string, taskId: string | null) =>
  JSON.stringify([connectionId, taskId]);

/**
 * What is pending now, by key.
 * @internal Tests read it without rendering.
 */
export const readPendingShareTasks = (): PendingMap => pending;

/** What is pending now, by key, in words such as "Offering…". */
export function usePendingShareTasks(): PendingMap {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => pending,
    () => pending,
  );
}

/**
 * Mark a change pending. `release` clears it at once (the service refused it
 * or did not answer); `published` clears it when the next publication of
 * `share_tasks` arrives, which is what carries a stored change.
 */
export function holdShareTaskPending(
  key: string,
  words: string,
  source: PublishedShareTasks = worldRuntimeStore,
) {
  const published = () => source.get().shareTasks;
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
}
