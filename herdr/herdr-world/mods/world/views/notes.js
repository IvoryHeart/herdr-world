// Board and Desk in this window: each a view of its own that keeps its place
// in the stack. What they show comes in a later version; until then World's
// page has them.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { C } from "../colours.js";
import { openInWorld, button } from "../world.js";

class Note {
  feeds() {
    return [];
  }

  render() {
    return v_flex()
      .size_full()
      .items_center()
      .justify_center()
      .gap(10)
      .bg(C.night)
      .child(
        div()
          .text_size(18)
          .font_semibold()
          .text_color(C.cream)
          .child(this.title),
      )
      .child(
        div()
          .max_w(420)
          .text_center()
          .text_size(13)
          .text_color(C.dim)
          .child(
            `${this.title} comes to this window in a later version. World's page has it now.`,
          ),
      )
      .child(
        button(`open-${this.view}`, `Open ${this.title} in World`, (cx) =>
          openInWorld(["view", this.view], cx),
        ),
      );
  }
}

export class Board extends Note {
  title = "Board";
  view = "board";
}

export class Desk extends Note {
  title = "Desk";
  view = "desk";
}
