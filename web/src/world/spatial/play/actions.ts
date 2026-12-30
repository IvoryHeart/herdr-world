import {
  matchesShortcut,
  type ShortcutBindings,
} from "../../../shortcutBindings";
import type { ShortcutId } from "../../../shortcutBindings";

/**
 * One thing the player can do now, in every spatial view: a key runs it, and
 * a card or a menu can show it. An action that can't run stays in the list
 * and says why, so its button keeps its place.
 */
export type SpatialAction = {
  id: string;
  label: string;
  /** Its key's name in the shortcut editor. */
  shortcut: ShortcutId;
  /** Why it can't run now; null when it can. */
  why: string | null;
  /** Held down, it goes on (a turn, a zoom); others run once a press. */
  repeats?: boolean;
  run(): void;
};

type KeyPress = Parameters<typeof matchesShortcut>[0] & { repeat?: boolean };

/** The action a key press runs: the first bound to it that can run now. */
export function spatialActionFor(
  event: KeyPress,
  actions: readonly SpatialAction[],
  bindings: ShortcutBindings,
) {
  return actions.find(
    (action) =>
      action.why === null &&
      (action.repeats || !event.repeat) &&
      matchesShortcut(event, action.shortcut, bindings),
  );
}
