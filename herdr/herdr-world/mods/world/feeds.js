// What World last answered, read once for every block of this window. Only the
// building on show reads, and a linked machine is asked half as often.
import { layout, window } from "herdr";
import { demoReply } from "./demo.js";
import { node } from "./tree.js";
import { dropped, site, world } from "./world.js";

/** A read whose block went away never ends; after this long, start another. */
const GIVE_UP_MS = 45_000;
/** A window nobody can see asks again only when an answer is this old. */
const HIDDEN_MS = 5 * 60_000;
const LOADING = { kind: "loading", detail: "" };

export const state = { example: false, revision: 0 };
const held = new Map();

/** One World command read again every `every` ms while something shows it. */
export const feed = (args, every, valid) => ({ args, every, valid });

export function changed() {
  state.revision += 1;
}

/** The feed's record: its last good `reply`, what is wrong, and how old. */
export function got({ args }) {
  const key = args.join("\n");
  if (!held.has(key))
    held.set(key, {
      reply: state.example ? demoReply(args, Date.now()) : null,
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

/** Another World is chosen: what the last one said is not its answer. */
export function forget() {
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
  for (const one of feeds) {
    const record = got(one);
    if (now) record.nextAt = 0;
    if (Date.now() < record.nextAt) continue;
    const rests = record.whole && Date.now() - record.readAt < HIDDEN_MS;
    if (hidden && !now && rests) continue;
    if (Date.now() - record.busySince < GIVE_UP_MS) continue;
    record.busySince = Date.now();
    cx.spawn(async (cx) => {
      let every = one.every;
      try {
        const { reply, problem } = await world(one.args, one.valid);
        if (reply) {
          Object.assign(record, { reply, problem: null, late: false });
          record.readAt = Date.now();
          // World answers at once while it is still reading its own source.
          record.whole = !one.soon?.(reply);
          if (!record.whole) every = Math.min(every, 6_000);
        } else if (record.reply && !record.late && problem.kind === "stopped") {
          // One missed answer keeps the building on screen, marked as old.
          record.late = true;
        } else Object.assign(record, { reply: null, problem, late: false });
      } finally {
        record.busySince = 0;
        record.nextAt = Date.now() + every * (site.found?.on ? 2 : 1);
        changed();
        cx.notify();
      }
    });
  }
}

let shown = "town";
let lookedAt = 0;
/** The building on show. */
export function showing() {
  if (Date.now() - lookedAt > 400) {
    lookedAt = Date.now();
    shown = node(layout(), "buildings")?.active ?? shown;
  }
  return shown;
}
export function show(place) {
  shown = place;
  lookedAt = Date.now();
}
