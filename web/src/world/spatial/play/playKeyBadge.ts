/**
 * A key as the small label a held Alt puts on a view's buttons
 * (`data-play-key`, play.css): Shift and the arrows as their signs, so two
 * buttons side by side never write over each other.
 */

import { formatShortcut, type ShortcutId } from "../../../shortcutBindings";
import { useShortcutPreferences } from "../../../shortcutPreferences";

const SIGNS: Record<string, string> = {
  Shift: "⇧",
  Left: "←",
  Right: "→",
  Up: "↑",
  Down: "↓",
};

/** @internal "Shift+Left" as "⇧←"; other keys as they are written. */
export function playKeyBadge(text: string) {
  const signs = text.split("+").map((part) => SIGNS[part] ?? part);
  return signs.every((part) => part.length === 1) ? signs.join("") : text;
}

/** The label of the key a button really has; none when it was taken off. */
export function usePlayKeyBadge() {
  const { preset, platform } = useShortcutPreferences();
  return (id: ShortcutId) => {
    const binding = preset.bindings[id][0];
    return binding
      ? playKeyBadge(formatShortcut(binding, platform))
      : undefined;
  };
}
