// What this window remembers between drawings: the module runs once per
// version of its files and outlives every copy, so switching to Herdr's own
// layout and back finds the selection, the open building, how far each one
// was scrolled and what was typed in Find as they were. None of it is World's:
// it is this window's way of looking, and never goes into Herdr's shared state,
// which is written to disk and redraws every mod on each change.
import { createSelection } from "./selection.js";

export const memory = {
  /** The thing selected, as World names it; every view of the window shares it. */
  selection: createSelection(),
  /** The building open in the Town: a place id or an office's lot key. */
  open: null,
  /** Whether the Town was opened once: the first look opens your agents' Office. */
  started: false,
  /** How far the closed town is scrolled. */
  scroll: {},
  /** Each building floor's scroll handle, which holds how far it is scrolled (`scrolls.js`). */
  floors: {},
  /** What Find holds, and whether it has the keyboard. */
  search: "",
  searching: false,
  /** The window went to Herdr's own layout: on the way back, the dock's terminal gets the keyboard once. */
  away: false,
  /** Something slides: desks are drawn simply until it ends. */
  moving: false,
  /** The last agent `T` sent to the dock, so `T` again goes to its tab. */
  docked: null,
  /** Counts times the view should take the keyboard back (a docked terminal closed, a tab was clicked). */
  refocus: 0,
  /** Whether Needs you is out; it comes out by itself when someone waits. */
  drawer: null,
  /** The desk `M` is moving, pinned as World showed it: the list of rooms is open (`move.js`). */
  picking: null,
  /** The pinned move World refused because it closes a room, asked before it is sent again. */
  asking: null,
  /** A desk pressed, and lifted once the pointer went far enough (`move.js`). */
  drag: null,
};

let waiting = [];

/**
 * Tells every copy of this mod that the memory changed. A copy redraws with
 * its own context when it hears, so one block changing what all of them show
 * never redraws another block from the wrong one.
 */
export function told() {
  const all = waiting;
  waiting = [];
  for (const resolve of all) resolve();
}

/** Resolves the next time anything here changes. */
export const nextChange = () =>
  new Promise((resolve) => {
    waiting.push(resolve);
  });

/**
 * Runs `body` for as long as this copy lives: the app stops it when the
 * build is replaced. Marked `forever` so a test does not wait for its end.
 */
export function forever(cx, body) {
  const loop = async (cx) => {
    for (;;) await body(cx);
  };
  loop.forever = true;
  cx.spawn(loop);
}

/**
 * Redraws this copy each time the memory changes, until its build is replaced.
 * `heard` may run inside another block's call (the one that told), so it only
 * changes props and focus: a nested view made there would be released with
 * that call.
 */
export function follow(cx, heard = () => {}) {
  forever(cx, async (cx) => {
    await nextChange();
    heard(cx);
    cx.notify();
  });
}

/** Selects one thing, or nothing, and tells the window. */
export function select(ref) {
  memory.selection.set(ref ? [ref] : []);
  told();
}

export const selected = () => memory.selection.get()[0] ?? null;
