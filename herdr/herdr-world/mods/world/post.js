// World's Post office: what waits for you. Agents that are blocked and every
// question World counts (from an agent, a plain terminal or nowhere here) are
// letters, finished agents are parcels to look over. Questions are read and
// answered in World; here is who asks, and since when.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clock } from "./clock.js";
import { C, plural, span } from "./colours.js";
import { openDesk } from "./desks.js";
import { LS, town } from "./facts.js";
import { counter, floor, hall, heading, person, pixel, quiet } from "./kit.js";
import { MOODS, tip } from "./office.js";
import { openInWorld } from "./world.js";

export class Post {
  feeds() {
    return [LS];
  }

  render() {
    return hall(
      {
        name: "POST OFFICE",
        place: "post",
        wall: ["band-post", 368, 40],
        ground: "#2a1f1b",
        needs: [LS],
        feeds: this.feeds(),
      },
      () => {
        const { letters, parcels, needsYou } = town();
        return v_flex()
          .size_full()
          .child(
            counter(
              div()
                .flex_1()
                .text_size(13)
                .child(
                  `${plural(needsYou, "thing")} for you. Open a letter to go to who asks.`,
                ),
            ),
          )
          .child(
            div()
              .flex_1()
              .min_h(0)
              .child(
                floor("post-floor", [
                  heading("Letters", "what cannot go on without you"),
                  this.shelf(letters, "Nothing is waiting for an answer."),
                  heading("Parcels", "finished, not looked over yet"),
                  this.shelf(parcels, "Nothing finished is waiting."),
                ]),
              ),
          );
      },
    );
  }

  shelf(items, nothing) {
    if (!items.length) return quiet(nothing);
    return h_flex()
      .flex_none()
      .w_full()
      .flex_wrap()
      .gap(10)
      .children(items.map((one) => this.letter(one)));
  }

  letter({ kind, agent, at: since, askId }) {
    const mood = MOODS[kind] ?? MOODS.idle;
    // A question World placed on no terminal here opens at itself in World.
    const nowhere = !agent;
    const who = agent ?? {
      name: "A question for you",
      doing: "asked from no terminal here",
      room: "",
      host: "",
    };
    return h_flex()
      .id(`letter-${askId || agent.key}`)
      .flex_none()
      .w(330)
      .h(74)
      .px(10)
      .gap(10)
      .items_center()
      .rounded(2)
      .bg(C.paper)
      .border(2)
      .border_color(kind === "done" ? "#b98a5b" : "#b44a3f")
      .shadow_sm()
      .cursor_pointer()
      .hover((s) => s.bg(C.cream))
      .tooltip(nowhere ? "Click to answer it in World" : tip(agent))
      .on_click((_event, cx) =>
        nowhere ? openInWorld(["question", askId], cx) : openDesk(agent, cx),
      )
      .child(
        agent?.mood === "shell" || nowhere
          ? pixel("laptop-shell", 16, 9).flex_none()
          : person(agent, "stand", 20),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            div()
              .truncate()
              .text_size(13)
              .font_semibold()
              .text_color(C.ink)
              .child(who.name),
          )
          .child(
            div()
              .truncate()
              .text_size(12)
              .text_color(C.inkDim)
              .child(who.doing || who.room),
          )
          .child(
            div()
              .truncate()
              .text_size(11)
              .text_color(C.inkDim)
              .child(
                [who.room, who.host, since ? span(clock.now() - since) : null]
                  .filter(Boolean)
                  .join(" · "),
              ),
          ),
      )
      .child(
        v_flex()
          .flex_none()
          .items_center()
          .gap(2)
          .when(Boolean(mood.bubble), (el) =>
            el.child(pixel(mood.bubble, 13, 14)),
          ),
      );
  }
}
