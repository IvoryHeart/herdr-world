// What World last answered, read once for every block of this window. Only the
// building on show reads, and a linked machine is asked half as often.
import { layout, window } from "herdr";
import { clock } from "./clock.js";
import { demoReply } from "./demo.js";
import { node } from "./tree.js";
import { LOADING, dropped, site, world } from "./world.js";

/** A read whose block went away never ends; after this long, start another. */
const GIVE_UP_MS = 45_000;
/** A window nobody can see asks again only when an answer is this old. */
const HIDDEN_MS = 5 * 60_000;

export const state = { example: false, revision: 0 };
const held = new Map();
let heldTurn = 0;

/** Which World, or the example, everything on show came from. */
export const source = () => (state.example ? "example" : site.turn);

/** Reads marked `few`, one a repository, never run more than this at once. */
const AT_ONCE = 4;

/** One World command read again every `every` ms while something shows it. */
export const feed = (args, every, valid) => ({ args, every, valid });

export function changed() {
  state.revision += 1;
}

/** The feed's record: its last good `reply`, what is wrong, and how old. */
export function got({ args }) {
  if (heldTurn !== site.turn) {
    heldTurn = site.turn;
    held.clear();
    changed();
  }
  const key = args.join("\n");
  if (!held.has(key))
    held.set(key, {
      reply: state.example ? demoReply(args, clock.now()) : null,
      problem: state.example ? null : LOADING,
      late: false,
      readAt: 0,
      nextAt: 0,
      busySince: 0,
    });
  return held.get(key);
}

export function setExample(on) {
  state.example = on;
  held.clear();
  changed();
}

/**
 * The app reloads the mod when its files or the layout change, and drops what
 * the old blocks had asked. What was answered stays; the rest is asked again.
 */
export function reloaded() {
  dropped();
  for (const record of held.values()) {
    if (record.busySince) record.nextAt = 0;
    record.busySince = 0;
  }
}

/** Reads every feed that is due; `now` reads them all. */
export function pull(cx, feeds, now = false) {
  if (state.example) return;
  const hidden = window()?.visible === false;
  const busy = (record) => clock.now() - record.busySince < GIVE_UP_MS;
  let few = [...held.values()].filter((one) => one.few && busy(one)).length;
  for (const one of feeds) {
    const record = got(one);
    if (now) record.nextAt = 0;
    if (clock.now() < record.nextAt) continue;
    const rests = record.whole && clock.now() - record.readAt < HIDDEN_MS;
    if (hidden && !now && rests) continue;
    if (busy(record)) continue;
    if (one.few) {
      // The next look, a moment later, takes those still due.
      if (few >= AT_ONCE) continue;
      few += 1;
      record.few = true;
    }
    record.busySince = clock.now();
    cx.spawn(async (cx) => {
      const { reply, problem } = await world(one.args, one.valid);
      // The example came on, or took its place: this answer is not for it.
      if (state.example) return;
      // The read may have been the one to find another World: it answers there.
      const record = got(one);
      record.busySince = 0;
      let every = one.every;
      if (reply) {
        Object.assign(record, { reply, problem: null, late: false });
        record.readAt = clock.now();
        // World answers at once while it is still reading its own source.
        record.whole = !one.soon?.(reply);
        if (!record.whole) every = Math.min(every, 6_000);
      } else if (problem === LOADING) every = 0;
      else if (record.reply && problem.kind === "stopped") {
        // While World stays stopped, the building stays on screen as it last
        // was, marked as old.
        record.late = true;
      } else Object.assign(record, { reply: null, problem, late: false });
      record.nextAt = clock.now() + every * (site.found?.on ? 2 : 1);
      changed();
      cx.notify();
    });
  }
}

let shown = "town";
let lookedAt = 0;
/**
 * The view on show: Town, Board or Desk. After a restart the app brings back
 * the layout as it was while this code starts afresh, so it is read from the
 * layout, never remembered. A layout from before #1994 names its stack
 * `buildings`.
 */
export function showing() {
  if (clock.now() - lookedAt > 400) {
    lookedAt = clock.now();
    const tree = layout();
    shown = (node(tree, "views") ?? node(tree, "buildings"))?.active ?? shown;
  }
  return shown;
}
export function show(place) {
  shown = place;
  lookedAt = clock.now();
}
