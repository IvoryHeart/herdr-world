import { useSyncExternalStore } from "react";
import { worldRuntimeStore } from "./runtimeStore";
import type { WorldFinished } from "./worldFinished";

let standIn: WorldFinished | null = null;
const standInListeners = new Set<() => void>();

/**
 * @internal A fixture that renders views without a service states what World
 * published (testing/needsYouFixture.ts); null returns to the replica.
 */
export function publishFinishedForFixture(value: WorldFinished | null) {
  standIn = value;
  for (const listener of standInListeners) listener();
}

/** The finished set World published under the replica's revision, now. */
export const publishedFinished = (): WorldFinished | undefined =>
  standIn ?? worldRuntimeStore.get().finished;
const published = publishedFinished;

function subscribe(listener: () => void) {
  standInListeners.add(listener);
  const stop = worldRuntimeStore.subscribe(listener);
  return () => {
    standInListeners.delete(listener);
    stop();
  };
}

/**
 * The finished agents World published under the replica's revision
 * (`finished`, shared/worldFinished.ts), or undefined when it published none.
 * The replica keeps the object while it is unchanged.
 */
export function useWorldFinished(): WorldFinished | undefined {
  return useSyncExternalStore(subscribe, published, published);
}
