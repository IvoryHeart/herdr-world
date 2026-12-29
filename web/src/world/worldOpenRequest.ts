import type { WorldOpenTarget } from "../../../shared/worldOpen";

const EVENT = "herdr-world-open-request";

/**
 * Show one part of World from inside a view, as `herdr-world open` does
 * (worldOpen.ts receives it): the target lands where search would open it.
 */
export function requestWorldOpen(target: WorldOpenTarget) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: target }));
}

export function listenForWorldOpenRequests(
  open: (target: WorldOpenTarget) => void,
): () => void {
  const receive = (event: Event) =>
    open((event as CustomEvent<WorldOpenTarget>).detail);
  window.addEventListener(EVENT, receive);
  return () => window.removeEventListener(EVENT, receive);
}
