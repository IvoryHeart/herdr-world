// World in one block of the person's own window: the same buildings, one at a
// time, under a small sign of their own to go from one to the next.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C } from "./colours.js";
import { LS } from "./facts.js";
import { at, pixel } from "./kit.js";
import { BUILDINGS } from "./places.js";
import { PLACES, Sign } from "./sign.js";

/** From here on there is room for the buildings' names. */
const NAMED = 1180;
/** Each building's own picture, small enough for ten in a narrow panel. */
const THUMBS = {
  town: ["tree0", 48, 64],
  office: ["house-office0", 200, 104],
  post: ["house-post", 192, 96],
  warehouse: ["house-warehouse", 192, 96],
  shipyard: ["house-shipyard", 176, 96],
  library: ["house-library", 192, 96],
  university: ["house-university", 256, 192],
  observatory: ["house-observatory", 160, 192],
  apartments: ["house-apartments", 128, 96],
  center: ["house-center", 224, 240],
};

export class Panel extends Sign {
  first = 400;

  constructor({ place }) {
    super();
    this.at = Object.hasOwn(BUILDINGS, place) ? place : "office";
    this.inside = {};
  }

  /** The building on show; one left behind is found as it was. */
  get place() {
    this.inside[this.at] ??= Object.assign(new BUILDINGS[this.at]({}), {
      go: (place) => this.go(place),
    });
    return this.inside[this.at];
  }

  shown() {
    return this.at;
  }

  go(place) {
    this.at = place;
  }

  feeds() {
    return [LS, ...this.place.feeds()];
  }

  tick(cx) {
    super.tick(cx);
    this.place.tick?.(cx);
  }

  render() {
    return this.measured(v_flex())
      .size_full()
      .bg(C.woodDark)
      .child(this.width >= NAMED ? this.street() : this.lane())
      .child(div().flex_1().min_h(0).w_full().child(this.place.render()));
  }

  bar() {
    return h_flex()
      .flex_none()
      .w_full()
      .px(10)
      .gap(6)
      .items_center()
      .bg(C.woodDark)
      .border_color(C.outline);
  }

  /** One line, with every building's name. */
  street() {
    return this.bar()
      .h(46)
      .border_b(3)
      .child(this.mark())
      .child(this.tabs())
      .children(this.counts())
      .children(this.ways());
  }

  /** Two lines: the counts, then the buildings as pictures. */
  lane() {
    return v_flex()
      .flex_none()
      .w_full()
      .child(
        this.bar()
          .h(38)
          .child(this.mark())
          .children(this.counts())
          .child(div().flex_1())
          .children(this.ways()),
      )
      .child(
        this.bar()
          .h(42)
          .gap(2)
          .border_b(3)
          .children(PLACES.map(([id, label]) => this.thumb(id, label))),
      );
  }

  thumb(id, label) {
    const on = this.shown() === id;
    const [picture, w, h] = THUMBS[id];
    return (
      h_flex()
        .id(`go-${id}`)
        .relative()
        .flex_1()
        .min_w(0)
        .max_w(56)
        .h(34)
        .items_center()
        .justify_center()
        .overflow_hidden()
        .rounded(4)
        .cursor_pointer()
        .border(2)
        .border_color(on ? C.gold : C.woodDark)
        .bg(on ? C.wood : C.woodDark)
        .hover((s) => s.bg(C.woodLight))
        .tooltip(label)
        .on_click((_event, cx) => {
          this.go(id);
          cx.notify();
        })
        // The town is a tree on its grass; every other place is its building.
        .when(id === "town", (el) =>
          el.child(at(div(), 4, 14).right(4).h(12).rounded(3).bg("#5c9a48")),
        )
        .child(pixel(picture, w, h, Math.min(28 / w, 26 / h)))
    );
  }
}
