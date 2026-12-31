/**
 * What a key means in a spatial view: the one place that reads the spatial
 * keys (spatial/play/), for Town and the World view alike. It decides only;
 * usePlayKeys.ts listens and the view acts.
 */

import {
  matchesShortcut,
  matchesShortcutAfter,
  SHORTCUT_IDS,
  type ShortcutBindings,
  type ShortcutEvent,
  shortcutFromEvent,
  type ShortcutId,
  shortcutLeader,
} from "../../../shortcutBindings";

/** The keys a spatial view answers here; a building's `[` and `]` are its own. */
const PLAY_IDS = SHORTCUT_IDS.filter((id) =>
  /^(play|go|stage)\.|^town\.(next|previous)$/.test(id),
);

export type PlayKeyMode =
  | "map"
  /** The card shows an answer's choices: digits and Enter are theirs. */
  | "answer"
  /** A letter stands on everything in view: letters are theirs. */
  | "letters";

export type PlayKey =
  | { kind: "shortcut"; id: ShortcutId }
  /** A two-step key's first step (G): the next key finishes it. */
  | { kind: "leader"; leader: string }
  /** The next key after a first step that finishes nothing. */
  | { kind: "lost" }
  | { kind: "choice"; number: number }
  | { kind: "send" }
  | { kind: "letter"; letter: string }
  | { kind: "arrow"; direction: "left" | "right" | "up" | "down" };

/** Keys that keep acting while held: the camera's steps. */
const REPEATS = /^stage\.(turn|zoom)/;

const ARROWS = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
} as const;

/** What `event` means now, or null when it isn't a spatial key. */
export function playKey(
  event: ShortcutEvent & { repeat?: boolean },
  bindings: ShortcutBindings,
  {
    mode,
    leader = null,
  }: {
    mode: PlayKeyMode;
    /** The first step pressed just before, if any. */
    leader?: string | null;
  },
): PlayKey | null {
  const key = shortcutFromEvent(event);
  if (!key) return null;
  // The key that shows the letters puts them away again.
  if (mode === "letters" && matchesShortcut(event, "play.letters", bindings))
    return event.repeat ? null : { kind: "shortcut", id: "play.letters" };
  // They are drawn as capitals: typed with Shift, they are the same letters.
  const letter = mode === "letters" && /^(?:Shift\+)?([A-Z])$/.exec(key)?.[1];
  if (letter)
    return event.repeat
      ? null
      : bindings["play.letters"].includes(letter)
        ? { kind: "shortcut", id: "play.letters" }
        : { kind: "letter", letter };
  if (mode === "answer") {
    const digit = /^(?:Shift\+)?([1-9])$/.exec(key);
    // Never a number of yours while a question is open, Shift or not.
    if (digit)
      return event.repeat ? null : { kind: "choice", number: Number(digit[1]) };
    if (key === "Enter") return event.repeat ? null : { kind: "send" };
  }
  if (leader) {
    const id = PLAY_IDS.find((one) =>
      matchesShortcutAfter(leader, event, one, bindings),
    );
    return id ? { kind: "shortcut", id } : { kind: "lost" };
  }
  const id = PLAY_IDS.find((one) => matchesShortcut(event, one, bindings));
  if (id)
    return event.repeat && !REPEATS.test(id) ? null : { kind: "shortcut", id };
  if (event.repeat) return null;
  if (
    PLAY_IDS.some((one) =>
      bindings[one].some((binding) => shortcutLeader(binding) === key),
    )
  )
    return { kind: "leader", leader: key };
  const arrow = ARROWS[key as keyof typeof ARROWS];
  return arrow ? { kind: "arrow", direction: arrow } : null;
}

/** What `leader` can be followed by: the Go to menu's rows, in catalog order. */
export function playAfter(leader: string, bindings: ShortcutBindings) {
  return PLAY_IDS.flatMap((id) => {
    const binding = bindings[id].find((one) => shortcutLeader(one) === leader);
    return binding ? [{ id, key: binding.split(" ")[1]! }] : [];
  });
}
