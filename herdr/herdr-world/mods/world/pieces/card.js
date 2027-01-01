// The action card: the selected thing and its nine actions, always in the
// same places, from the shared table. What this window can't do stays where
// it is, dimmed, and says why; one button opens World's page for the rest.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C } from "../colours.js";
import { person } from "../kit.js";
import { IN_WORLD, act, actionsOf, current, inWorld } from "../play/act.js";
import { keyText } from "../play/keys.js";
import { button } from "../world.js";

const CELL = 84;
const GAP = 4;
/** The card's padding and border on both sides. */
const EDGE = 2 * (10 + 2);

export class Card {
  follows = true;

  feeds() {
    return [];
  }

  render() {
    const chosen = current();
    if (!chosen) return div();
    const actions = actionsOf(chosen);
    const word = chosen.agent ? "Agent" : chosen.room ? "Room" : "Building";
    return v_flex()
      .id("card")
      .max_w(CELL * 9 + GAP * 8 + EDGE)
      .p(10)
      .gap(8)
      .rounded(8)
      .bg("#211a15f2")
      .border(2)
      .border_color(C.outline)
      .shadow_lg()
      .child(
        h_flex()
          .gap(10)
          .items_center()
          .when(Boolean(chosen.agent), (el) =>
            el.child(person(chosen.agent, "stand")),
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(div().text_size(11).text_color(C.dim).child(word))
              .child(
                div()
                  .truncate()
                  .text_size(14)
                  .font_semibold()
                  .text_color(C.cream)
                  .child(chosen.name || "—"),
              ),
          )
          .child(
            button("card-world", "Open in World", (cx) => inWorld(chosen, cx)),
          ),
      )
      .child(
        h_flex()
          .flex_wrap()
          .gap(GAP)
          .children(actions.map((one) => this.action(one))),
      )
      .when(
        actions.some((one) => one.why === IN_WORLD),
        (el) =>
          el.child(
            div()
              .text_size(11)
              .text_color(C.dim)
              .child(`Dimmed: ${IN_WORLD.replace("Do", "do")}.`),
          ),
      );
  }

  action({ id, label, key, why }) {
    const can = !why;
    return v_flex()
      .id(`act-${id}`)
      .flex_none()
      .w(CELL)
      .h(46)
      .px(4)
      .items_center()
      .justify_center()
      .rounded(4)
      .border(1)
      .border_color(can ? C.brass : "#ffffff22")
      .bg(can ? C.wood : "#00000033")
      .opacity(can ? 1 : 0.55)
      .tooltip(why ?? label)
      .when(can, (el) =>
        el
          .cursor_pointer()
          .hover((s) => s.bg(C.woodLight))
          .on_click((_event, cx) => act(id, cx)),
      )
      .child(
        div()
          .truncate()
          .max_w_full()
          .text_size(12)
          .text_color(C.cream)
          .child(label),
      )
      .child(div().text_size(10).text_color(C.dim).child(keyText(key)));
  }
}
