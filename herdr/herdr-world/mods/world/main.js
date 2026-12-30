// Herdr World as a town in this window. Each block of World's layout is one
// place, named by its `role` prop. A block without one is the panel: all of
// them in one block, for any other layout. Everything shown is World's answer.
import { View, div } from "gpui-kit";
import { checking, props } from "herdr";
import { goTo } from "./desks.js";
import { pull, reloaded, setExample, showing, state } from "./feeds.js";
import { Plate } from "./office.js";
import { Panel } from "./panel.js";
import { BUILDINGS } from "./places.js";
import { Sign } from "./sign.js";

const TICK_MS = 500;
/** How often one picture that did not finish is tried again. */
const TRIES = 3;
/** The blocks this window has started; one that starts again was reloaded. */
const started = new Set();

class Empty {
  feeds() {
    return [];
  }

  render() {
    return div().size_full();
  }
}

export const PLACES = {
  ...BUILDINGS,
  sign: Sign,
  plate: Plate,
  panel: Panel,
  empty: Empty,
};

export default class World extends View {
  init(_props, cx) {
    const given = props() ?? {};
    const role = PLACES[given.role] ? given.role : "panel";
    if (checking() || given.example) setExample(true);
    if (checking()) {
      // The app's check draws one block; every place is drawn in it.
      this.places = Object.values(PLACES).map((Place) => new Place({}));
      return;
    }
    const block = `${role} ${given.terminal ?? ""}`;
    if (started.has(block)) reloaded();
    started.add(block);
    this.place = new PLACES[role](given);
    this.place.go ??= goTo;
    this.seen = -1;
    this.shown = null;
    this.tick(cx, role);
    cx.timer.every(TICK_MS, (cx) => this.tick(cx, role));
  }

  tick(cx, role) {
    const place = this.place;
    const shown = showing();
    const here = place.always || shown === role;
    place.tick?.(cx);
    if (here) pull(cx, place.feeds());
    const same = this.seen === state.revision && this.shown === shown;
    if (same && !(this.cutOff && this.tries < TRIES)) return;
    this.tries = same ? this.tries + 1 : 0;
    this.seen = state.revision;
    this.shown = shown;
    if (here) cx.notify();
  }

  /** The app calls this once, when the block is gone for good. */
  async close() {
    await this.place?.close?.();
  }

  render() {
    // The app stops a drawing that takes too long, as on a busy computer, and
    // keeps the old picture with clicks that do nothing: the next ticks try
    // again, a few times, rather than wait for news from World.
    this.cutOff = true;
    const drawn = this.places
      ? div().children(this.places.map((place) => place.render()))
      : this.place.render();
    this.cutOff = false;
    return drawn;
  }
}
