// The strip over the window: Town, Board and Desk (the views of its one
// stack), Spaces (the person's own Herdr layout), World's counts, and which
// computer's World this is.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, window } from "herdr";
import { C } from "./colours.js";
import { clearEnded } from "./desks.js";
import { LS, readCores, town } from "./facts.js";
import { changed, pull, showing, state } from "./feeds.js";
import { art, pixel } from "./kit.js";
import { step } from "./play/act.js";
import { memory, told } from "./play/memory.js";
import { VIEWS, openPlace, showView, toSpaces } from "./play/places.js";
import { nextWorld, openInWorld, otherWorlds, site } from "./world.js";

/** Spaces is Herdr's own layout: World's window has no copy of it. */
const SPACES_HINT =
  "Your own Herdr layout. The palette's “World: back to World” comes straight back; ctrl-shift-l steps through Herdr's layouts to it.";
/** Below this the counts lose their words, and then the tabs scroll. */
const WIDE = 1500;

export class Sign {
  always = true;
  width = 1200;

  feeds() {
    return [LS];
  }

  tick(cx) {
    readCores(cx);
    clearEnded();
  }

  render() {
    const view = town();
    const wide = this.width >= WIDE;
    const frame = window();
    // macOS draws its window buttons over the sign's left end.
    const lights = frame?.platform === "macos" && !frame.fullscreen;
    return h_flex()
      .size_full()
      .pl(lights ? 82 : 14)
      .pr(14)
      .gap(6)
      .items_center()
      .bg(C.woodDark)
      .border_b(3)
      .border_color(C.outline)
      .on_size_change((size, cx) => {
        if (Math.abs(size.width - this.width) < 20) return;
        this.width = size.width;
        cx.notify();
      })
      .child(svg(art("mark")).size(24).flex_none().text_color(C.gold))
      .child(
        h_flex()
          .id("places")
          .flex_1()
          .min_w(0)
          .gap(4)
          .overflow_x_scroll()
          .children(VIEWS.map(([id, label]) => this.tab(id, label)))
          .child(this.tab("spaces", "Spaces")),
      )
      .when(Boolean(view), (el) =>
        el
          .child(
            this.count("b-blocked", view.needsYou, wide && "for you", () => {
              // Needs you comes out and the oldest waiting is visited.
              memory.drawer = true;
              step(1);
              told();
            }),
          )
          .child(
            this.count("b-typing1", view.working, wide && "working", () =>
              openPlace("office"),
            ),
          )
          .child(
            this.count("b-done", view.finished, wide && "finished", () =>
              openPlace("post"),
            ),
          ),
      )
      .when(Boolean(!state.example && site.found && otherWorlds()), (el) =>
        el.child(
          this.small(
            "which",
            site.found.on ? `on ${site.found.on}` : "on this computer",
            "The computer this World runs on. Click for the next one that has World.",
            (cx) =>
              cx.spawn(async (cx) => {
                if (!(await nextWorld())) return;
                changed();
                pull(cx, [LS], true);
                cx.notify();
              }),
          ),
        ),
      )
      .when(Boolean(!state.example && site.found), (el) =>
        el.child(
          this.small(
            "browser",
            wide ? "Open in browser" : "Browser",
            "Open World's Town in your browser",
            (cx) => openInWorld(["view", "town"], cx),
          ),
        ),
      )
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

  tab(id, label) {
    const on = showing() === id;
    return (
      h_flex()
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
        .when(id === "spaces", (el) => el.tooltip(SPACES_HINT))
        // The strip moves the window; its own controls keep the press.
        .on_mouse_down("left", keep)
        .on_click((_event, cx) => {
          if (id === "spaces") toSpaces();
          else showView(id);
          cx.notify();
        })
        .child(label)
    );
  }

  count(icon, number, words, go) {
    const names = {
      "b-blocked": "for you",
      "b-typing1": "working",
      "b-done": "finished",
    };
    return (
      h_flex()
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
        // The strip moves the window; its own controls keep the press.
        .on_mouse_down("left", keep)
        .on_click((_event, cx) => {
          go();
          cx.notify();
        })
        .child(pixel(icon, 13, 14, 1.5))
        .child(
          div()
            .text_size(12)
            .text_color(C.text)
            .child(words ? `${number} ${words}` : String(number)),
        )
    );
  }

  small(id, label, hint, click) {
    return (
      div()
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
        // The strip moves the window; its own controls keep the press.
        .on_mouse_down("left", keep)
        .on_click((_event, cx) => click(cx))
        .child(label)
    );
  }
}

/** A press on one of the strip's controls is the control's, not the window's. */
function keep(_event, cx) {
  cx.stop_propagation();
}
