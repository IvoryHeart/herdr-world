// The street sign over the town: every building, World's counts, and which
// computer's World this is.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, window } from "herdr";
import { C } from "./colours.js";
import { clearEnded } from "./desks.js";
import { LS, readCores, town } from "./facts.js";
import { changed, pull, showing, state } from "./feeds.js";
import { Measured, art, pixel } from "./kit.js";
import { nextWorld, openInWorld, otherWorlds, site } from "./world.js";

export const PLACES = [
  ["town", "Town"],
  ["office", "Office"],
  ["post", "Post office"],
  ["warehouse", "Warehouse"],
  ["shipyard", "Shipyard"],
  ["library", "Library"],
  ["university", "University"],
  ["observatory", "Observatory"],
  ["apartments", "Apartments"],
  ["center", "City hall"],
];
/** Below this the counts lose their words, and then the tabs scroll. */
const WIDE = 1500;

export class Sign extends Measured {
  always = true;

  feeds() {
    return [LS];
  }

  tick(cx) {
    readCores(cx);
    clearEnded();
  }

  /** The building on show. */
  shown() {
    return showing();
  }

  render() {
    const frame = window();
    // macOS draws its window buttons over the sign's left end.
    const lights = frame?.platform === "macos" && !frame.fullscreen;
    return this.measured(h_flex())
      .size_full()
      .pl(lights ? 82 : 14)
      .pr(14)
      .gap(6)
      .items_center()
      .bg(C.woodDark)
      .border_b(3)
      .border_color(C.outline)
      .child(this.mark())
      .child(this.tabs())
      .children(this.counts())
      .children(this.ways())
      .when(Boolean(frame?.buttons), (el) =>
        el
          .child(
            this.small("minimize", "–", "Minimize", () =>
              run("window.minimize"),
            ),
          )
          .child(
            this.small("maximize", "□", "Maximize", () =>
              run("window.maximize"),
            ),
          )
          .child(this.small("close", "×", "Close", () => run("window.close"))),
      );
  }

  mark() {
    return svg(art("mark")).size(24).flex_none().text_color(C.gold);
  }

  tabs() {
    return h_flex()
      .id("places")
      .flex_1()
      .min_w(0)
      .gap(4)
      .overflow_x_scroll()
      .children(PLACES.map(([id, label]) => this.tab(id, label)));
  }

  /** World's own counts, once it has said them. */
  counts() {
    const view = town();
    if (!view) return [];
    const wide = this.width >= WIDE;
    return [
      this.count("b-blocked", view.needsYou, wide && "for you", "post"),
      this.count("b-typing1", view.working, wide && "working", "office"),
      this.count("b-done", view.finished, wide && "finished", "post"),
    ];
  }

  /** The ways out: to another computer's World, and to the browser. */
  ways() {
    if (state.example || !site.found) return [];
    const browser = this.small(
      "browser",
      this.width >= WIDE ? "Open in browser" : "Browser",
      "Open World's Town in your browser",
      (cx) => openInWorld(["view", "town"], cx),
    );
    if (!otherWorlds()) return [browser];
    const where = site.found.on ? `on ${site.found.on}` : "on this computer";
    const which = this.small(
      "which",
      where,
      `World ${where}. Click for the next computer that has World.`,
      (cx) =>
        cx.spawn(async (cx) => {
          if (!(await nextWorld())) return;
          changed();
          pull(cx, [LS], true);
          cx.notify();
        }),
    )
      // A long name gives way: its hint has the whole of it.
      .flex_shrink_1()
      .min_w(0)
      .truncate();
    return [which, browser];
  }

  tab(id, label) {
    const on = this.shown() === id;
    return h_flex()
      .id(`go-${id}`)
      .flex_none()
      .h(30)
      .px(10)
      .items_center()
      .rounded(4)
      .cursor_pointer()
      .border(2)
      .border_color(C.outline)
      .bg(on ? C.gold : C.wood)
      .text_color(on ? "#2a1a04" : C.text)
      .text_size(12)
      .font_semibold()
      .when(!on, (el) => el.hover((s) => s.bg(C.woodLight)))
      .on_click((_event, cx) => {
        this.go(id);
        cx.notify();
      })
      .child(label);
  }

  count(icon, number, words, place) {
    const names = {
      "b-blocked": "for you",
      "b-typing1": "working",
      "b-done": "finished",
    };
    return h_flex()
      .id(`count-${icon}`)
      .flex_none()
      .gap(5)
      .px(5)
      .py(4)
      .rounded(4)
      .items_center()
      .cursor_pointer()
      .hover((s) => s.bg(C.wood))
      .tooltip(`${number} ${names[icon]}`)
      .on_click((_event, cx) => {
        this.go(place);
        cx.notify();
      })
      .child(pixel(icon, 13, 14, 1.5))
      .child(
        div()
          .text_size(12)
          .text_color(C.text)
          .child(words ? `${number} ${words}` : String(number)),
      );
  }

  small(id, label, hint, click) {
    return div()
      .id(id)
      .flex_none()
      .px(8)
      .py(6)
      .rounded(4)
      .cursor_pointer()
      .text_size(12)
      .text_color(C.dim)
      .hover((s) => s.bg(C.wood).text_color(C.text))
      .tooltip(hint)
      .on_click((_event, cx) => click(cx))
      .child(label);
  }
}
