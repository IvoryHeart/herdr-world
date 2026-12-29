// Herdr World as a town in this window. Each block of the layout is one place,
// named by its `role` prop; everything shown is World's own answer.
import { View, div } from "gpui-kit";
import { checking, props } from "herdr";
import { Apartments } from "./apartments.js";
import { Center } from "./center.js";
import { pull, reloaded, setExample, showing, state } from "./feeds.js";
import { Library } from "./library.js";
import { Observatory } from "./observatory.js";
import { Office, Plate } from "./office.js";
import { Post } from "./post.js";
import { Shipyard } from "./shipyard.js";
import { Sign } from "./sign.js";
import { Town } from "./town.js";
import { University } from "./university.js";
import { Warehouse } from "./warehouse.js";

const TICK_MS = 500;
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
  town: Town,
  office: Office,
  post: Post,
  warehouse: Warehouse,
  shipyard: Shipyard,
  library: Library,
  university: University,
  observatory: Observatory,
  apartments: Apartments,
  center: Center,
  sign: Sign,
  plate: Plate,
  empty: Empty,
};

export default class World extends View {
  init(_props, cx) {
    const given = props() ?? {};
    const role = PLACES[given.role] ? given.role : "town";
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
    this.seen = -1;
    this.shown = null;
    this.tick(cx, role);
    cx.timer.every(TICK_MS, (cx) => this.tick(cx, role));
  }

  tick(cx, role) {
    const place = this.place;
    const shown = showing();
    const here = place.always || shown === role;
    if (here) pull(cx, place.feeds());
    place.tick?.(cx);
    if (this.seen === state.revision && this.shown === shown) return;
    this.seen = state.revision;
    this.shown = shown;
    if (here) cx.notify();
  }

  render() {
    return this.places
      ? div().children(this.places.map((place) => place.render()))
      : this.place.render();
  }
}
