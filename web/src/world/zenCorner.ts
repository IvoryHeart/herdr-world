/**
 * The phone's floating Zen controls (WorldViewPicker.tsx: the views button
 * and the Needs you counter beside it) stand in the bottom-left corner over
 * every view. Board's controls (board/BoardControls.tsx) read them here, as
 * they read the bin's dock (bin/binDock.ts), so they leave them room instead
 * of sitting under them.
 */

type Part = "views" | "extra";
const parts = new Map<Part, HTMLElement>();
const listeners = new Set<() => void>();

const part = (key: Part) => (element: HTMLElement | null) => {
  if ((parts.get(key) ?? null) === element) return;
  if (element) parts.set(key, element);
  else parts.delete(key);
  listeners.forEach((listener) => listener());
};

/** The views button's ref. */
export const setZenViewsCorner = part("views");
/** The ref of the counter beside it. */
export const setZenExtraCorner = part("extra");

/** The corner's elements while shown. */
export const zenCorner = (): HTMLElement[] => [...parts.values()];

/** Called as a part appears or goes; returns the unsubscribe. */
export function onZenCorner(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
