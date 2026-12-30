/**
 * "Next time: `T`": after a press on a card button, its key, at most three
 * times per action, so the keys teach themselves and then keep quiet. In
 * this page's memory only.
 */

import type { PlayActionId } from "./playTable";

const TIMES = 3;
const shown = new Map<PlayActionId, number>();

/** Whether to show the key now; counts it as shown. */
export function hintKey(action: PlayActionId) {
  const times = shown.get(action) ?? 0;
  if (times >= TIMES) return false;
  shown.set(action, times + 1);
  return true;
}

/** @internal */
export function resetHintsForTest() {
  shown.clear();
}
