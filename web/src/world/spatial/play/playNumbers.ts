/**
 * Your numbers 1–9 (spatial/play/): each starts as the island of that place
 * and becomes what you give it with Shift+number. They live in this page's
 * memory only, shared by Town and the World view.
 */

import type { ShortcutNumber } from "../../../shortcutBindings";
import type { SpatialRef } from "./selection";

export type PlayNumbers = ReadonlyMap<ShortcutNumber, SpatialRef>;

/** What a number stands for now. */
export type PlayNumber =
  | { kind: "selection"; selection: SpatialRef }
  /** The island of that place: nothing was given the number. */
  | { kind: "island"; index: number }
  /** What had the number is gone: it never picks another. */
  | { kind: "empty" };

let numbers: PlayNumbers = new Map();
const listeners = new Set<() => void>();

export const playNumbers = {
  get: () => numbers,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  /** Gives `number` to `selection`; it keeps no other number. */
  assign(number: ShortcutNumber, selection: SpatialRef) {
    const next = new Map(
      [...numbers].filter(
        ([, held]) =>
          held.kind !== selection.kind || held.key !== selection.key,
      ),
    );
    next.set(number, selection);
    numbers = next;
    for (const listener of listeners) listener();
  },
  /** @internal */
  resetForTest() {
    numbers = new Map();
    for (const listener of listeners) listener();
  },
};

/** What `number` stands for, `lives` saying whether a selection still exists. */
export function playNumber(
  number: ShortcutNumber,
  held: PlayNumbers,
  lives: (selection: SpatialRef) => boolean,
): PlayNumber {
  const selection = held.get(number);
  if (!selection) return { kind: "island", index: number - 1 };
  return lives(selection)
    ? { kind: "selection", selection }
    : { kind: "empty" };
}
