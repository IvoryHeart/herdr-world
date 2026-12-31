// Needs you: everyone waiting for you, oldest first. A thin drawer at the
// Town's right, or a piece of its own beside a terminal in Herdr's layout.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clock } from "../clock.js";
import { C, span } from "../colours.js";
import { LS } from "../facts.js";
import { framed, person, pixel } from "../kit.js";
import { MOODS } from "../office.js";
import { visit, waiting } from "../play/act.js";
import { selected } from "../play/memory.js";

export const DRAWER = 228;
const BACK = "#211a15";

export class Needs {
  follows = true;

  feeds() {
    return [LS];
  }

  render() {
    const page = v_flex().size_full().bg(BACK);
    return framed(page, { needs: [LS], feeds: [LS] }, () => {
      const all = waiting();
      return v_flex()
        .id("needs")
        .size_full()
        .overflow_y_scrollbar()
        .p(8)
        .gap(4)
        .child(
          h_flex()
            .px(4)
            .pb(4)
            .gap(6)
            .items_center()
            .child(pixel("b-blocked", 13, 14, 1))
            .child(
              div()
                .text_size(13)
                .font_semibold()
                .text_color(C.cream)
                .child(`Needs you · ${all.length}`),
            ),
        )
        .when(!all.length, (el) =>
          el.child(
            div()
              .px(4)
              .text_size(12)
              .text_color(C.dim)
              .child("Nobody is waiting for you."),
          ),
        )
        .children(all.map((one) => this.row(one)));
    });
  }

  row({ kind, at, agent }) {
    const on = selected()?.key === agent.key;
    const mood = MOODS[kind === "blocked" ? "blocked" : "ask"];
    return h_flex()
      .id(`needs-${agent.key}`)
      .flex_none()
      .gap(8)
      .p(4)
      .items_center()
      .rounded(4)
      .cursor_pointer()
      .border(1)
      .border_color(on ? C.gold : BACK)
      .bg(on ? C.wood : BACK)
      .hover((s) => s.bg(C.woodDark))
      .tooltip(agent.doing || agent.name)
      .on_click((_event, cx) => {
        visit(agent);
        cx.notify();
      })
      .child(
        div().relative().w(28).h(40).flex_none().child(person(agent, "stand")),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            div()
              .truncate()
              .text_size(12)
              .text_color(C.cream)
              .child(agent.name),
          )
          .child(
            div()
              .truncate()
              .text_size(11)
              .text_color(mood.colour)
              .child(`${mood.word}${at ? ` · ${span(clock.now() - at)}` : ""}`),
          ),
      );
  }
}
