import { useSyncExternalStore } from "react";
import { worldRuntimeStore } from "./runtimeStore";
import { townScaleRuntime } from "./scale/sceneRuntime";
import { NO_NEEDS_YOU, type WorldNeedsYou } from "./worldNeedsYou";

let standIn: WorldNeedsYou | null = null;
const standInListeners = new Set<() => void>();

/**
 * @internal A fixture that renders views without a service states what World
 * published (testing/needsYouFixture.ts); null returns to the replica.
 */
export function publishNeedsYouForFixture(value: WorldNeedsYou | null) {
  standIn = value;
  for (const listener of standInListeners) listener();
}

/**
 * The replica's published set now, for a handler that reads it once; while
 * the preview scene shows, its own set (scale/previewScene.ts).
 */
export const publishedNeedsYou = (): WorldNeedsYou =>
  standIn ??
  townScaleRuntime()?.needsYou ??
  worldRuntimeStore.get().needsYou ??
  NO_NEEDS_YOU;
const published = publishedNeedsYou;

function subscribe(listener: () => void) {
  standInListeners.add(listener);
  const stop = worldRuntimeStore.subscribe(listener);
  // The preview's set changes with its own agents and questions.
  const stopScene = townScaleRuntime()?.subscribe(listener);
  return () => {
    standInListeners.delete(listener);
    stop();
    stopScene?.();
  };
}

/**
 * Who needs you, as World published it under the replica's revision
 * (`needs_you`, shared/needsYou.ts). The replica keeps the object while it
 * is unchanged, so a revision that changes nothing here re-renders no view
 * that reads it.
 */
export function useWorldNeedsYou(): WorldNeedsYou {
  return useSyncExternalStore(subscribe, published, published);
}
