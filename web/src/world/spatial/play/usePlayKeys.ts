/**
 * The spatial keys on the whole page while a spatial view shows: they work
 * as soon as it loads, wherever the focus is, but never while typing, in a
 * terminal, in a menu or in a dialog. What a key means is playKey.ts's.
 */

import { useEffect, useRef, useState } from "react";
import { clock } from "../../../clock";
import { getShortcutSnapshot } from "../../../shortcutPreferences";
import { keyBelongsToTarget } from "../../viewSearchShortcut";
import { spatialKeyIgnored } from "./keys";
import { type PlayKey, playKey, type PlayKeyMode } from "./playKey";

/** A two-step key's menu shows only to those who pause (KEYS). */
const LEADER_MENU_MS = 400;
/** Alt held this long shows every key. */
const HOLD_ALT_MS = 300;

/** A word goes on this long after its last letter. */
const TYPING_MS = 1_500;

/**
 * Whether a letter carries on a word whose field went away while it was typed
 * (a host reconnected and its window closed): it was never meant for the map.
 * The focus went with the field, so such a letter lands on the page itself.
 * Leaving the field by a press, Tab, Enter, Escape or a shortcut ends the word.
 */
function wordCutShort() {
  let last: { field: Element; at: number } | null = null;
  const text = (event: KeyboardEvent) =>
    event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
  return {
    /** Sees every key first, wherever it goes. */
    see(event: KeyboardEvent) {
      if (/^(Shift|CapsLock)$/.test(event.key)) return false;
      const field = keyBelongsToTarget(event.target);
      const goesOn =
        !field &&
        text(event) &&
        last !== null &&
        !last.field.isConnected &&
        event.target === document.body &&
        event.timeStamp - last.at < TYPING_MS;
      if (goesOn) last = { field: last!.field, at: event.timeStamp };
      else
        last =
          field && (text(event) || event.key === "Backspace")
            ? { field: event.target as Element, at: event.timeStamp }
            : null;
      return goesOn;
    },
    end() {
      last = null;
    },
  };
}

/** Keys a focused control uses itself: they are the map's only from the map. */
const CONTROL_KEYS = /^(Enter|Delete|Backspace|Arrow\w+)$/;
const CONTROLS =
  'button, a[href], summary, [role="button"], [role="tab"], [role="slider"], [role="toolbar"]';
/** Where the map's own targets are: Enter there is still a press on them. */
function controlHasKey(event: KeyboardEvent, map: string) {
  if (!CONTROL_KEYS.test(event.key) || !(event.target instanceof Element))
    return false;
  if (event.target === document.body) return false;
  return !event.target.closest(map) || event.target.closest(CONTROLS) !== null;
}

export function usePlayKeys({
  off,
  mode,
  map,
  onKey,
}: {
  /** The phone layout has buttons, not keys. */
  off: boolean;
  mode: PlayKeyMode;
  /** The view's own root, whose focus is the map's. */
  map: string;
  /** Acts on a key; false leaves it to the page. */
  onKey(
    key: Exclude<PlayKey, { kind: "leader" }>,
    event: KeyboardEvent,
  ): boolean;
}) {
  const latest = useRef({ mode, map, onKey });
  latest.current = { mode, map, onKey };
  const leader = useRef<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const endLeader = () => {
    leader.current = null;
    if (timer.current !== null) clock.clearTimeout(timer.current);
    timer.current = null;
    setMenu(null);
  };
  const end = useRef(endLeader);
  end.current = endLeader;
  useEffect(() => {
    if (off) return;
    const word = wordCutShort();
    let cut = false;
    const see = (event: KeyboardEvent) => {
      cut = word.see(event);
    };
    const keydown = (event: KeyboardEvent) => {
      // A held Shift is part of the next key, not the next key.
      if (/^(Shift|Control|Alt|Meta)$/.test(event.key)) return;
      if (cut || spatialKeyIgnored(event)) return end.current();
      const { mode, map, onKey } = latest.current;
      if (!leader.current && controlHasKey(event, map)) return;
      const key = playKey(event, getShortcutSnapshot().preset.bindings, {
        mode,
        leader: leader.current,
      });
      if (!key) return;
      if (key.kind === "leader") {
        event.preventDefault();
        leader.current = key.leader;
        timer.current = clock.setTimeout(
          () => setMenu(leader.current),
          LEADER_MENU_MS,
        );
        return;
      }
      const pending = leader.current !== null;
      end.current();
      if (key.kind === "lost" ? pending : onKey(key, event))
        event.preventDefault();
    };
    window.addEventListener("keydown", see, true);
    // An Escape that closed a layer is stopped there: its release is not.
    const released = (event: KeyboardEvent) => {
      if (event.key === "Escape") word.end();
    };
    window.addEventListener("keyup", released, true);
    window.addEventListener("pointerdown", word.end, true);
    window.addEventListener("keydown", keydown);
    return () => {
      window.removeEventListener("keydown", see, true);
      window.removeEventListener("keyup", released, true);
      window.removeEventListener("pointerdown", word.end, true);
      window.removeEventListener("keydown", keydown);
      end.current();
    };
  }, [off]);
  return { menu, endLeader };
}

/** Whether Alt is held, alone and long enough, to show the keys on buttons. */
export function useKeysShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let timer: number | null = null;
    let on = false;
    const stop = () => {
      if (timer !== null) clock.clearTimeout(timer);
      timer = null;
      if (on) setShown(false);
      on = false;
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== "Alt" || event.ctrlKey || event.metaKey) return stop();
      if (event.repeat || timer !== null || on) return;
      timer = clock.setTimeout(() => {
        timer = null;
        on = true;
        setShown(true);
      }, HOLD_ALT_MS);
    };
    const keyup = (event: KeyboardEvent) => {
      // Windows would open the browser's menu on the way up.
      if (event.key === "Alt" && on) event.preventDefault();
      stop();
    };
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("keyup", keyup, true);
    window.addEventListener("blur", stop);
    return () => {
      stop();
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("keyup", keyup, true);
      window.removeEventListener("blur", stop);
    };
  }, []);
  return shown;
}
