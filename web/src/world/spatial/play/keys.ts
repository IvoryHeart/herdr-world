import { useEffect, useRef } from "react";
import { pageKeyHeld } from "../../../pageKeys";
import { getShortcutSnapshot } from "../../../shortcutPreferences";
import {
  keyBelongsToTarget,
  keyboardIsOwned,
  keyTakenByViewSearch,
} from "../../viewSearchShortcut";
import { type SpatialAction, spatialActionFor } from "./actions";

/**
 * An open building's own panels: part of the map, not a dialog over it, so
 * the view's keys go on working from them.
 */
const PLACE_PANEL =
  ".town-in-place-hall, .town-in-place-card, .town-in-place-sheet";

/**
 * What keeps every key while the focus is in it: a menu, a list, or an
 * agent's question, whose digits answer it.
 */
const KEY_OWNERS =
  '[role="menu"], [role="listbox"], .agent-chat-ask, .agent-chat-prompt';

/**
 * Whether a key belongs to something other than the map: typing (a field, a
 * terminal, the composer), a menu, list or agent's question with the focus,
 * a dialog, or a chat's question that answers keys typed on the page.
 * @internal
 */
export function spatialKeyIgnored(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return true;
  if (keyTakenByViewSearch(event)) return true;
  if (keyBelongsToTarget(event.target) || keyboardIsOwned()) return true;
  if (pageKeyHeld(event)) return true;
  if (!(event.target instanceof Element)) return false;
  if (event.target.closest(KEY_OWNERS)) return true;
  const dialog = event.target.closest('[role="dialog"]');
  return dialog !== null && !dialog.matches(PLACE_PANEL);
}

/**
 * The spatial view's keys, on the whole page while the view is shown: they
 * work as soon as it loads, wherever the focus is, but never while typing,
 * in a terminal, a menu or a dialog, or while an agent's question takes them.
 */
export function useSpatialKeys(actions: readonly SpatialAction[]) {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (spatialKeyIgnored(event)) return;
      const { bindings } = getShortcutSnapshot().preset;
      const action = spatialActionFor(event, latest.current, bindings);
      if (!action) return;
      event.preventDefault();
      action.run();
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
}
