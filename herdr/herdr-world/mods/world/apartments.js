// World's Apartments: agents that have finished and moved out of their desks,
// newest first. World resumes one of them; this only shows who lives here.
import { div, svg } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { clock } from "./clock.js";
import { C, COLOURS, list, many, plural, span } from "./colours.js";
import { LS, harness } from "./facts.js";
import { feed, source, state } from "./feeds.js";
import {
  art,
  at,
  counter,
  dot,
  floor,
  hall,
  link,
  person,
  pixel,
  quiet,
} from "./kit.js";
import { button, openInWorld, world } from "./world.js";

const valid = (reply) => Array.isArray(reply.result?.residents);
const RESIDENTS = feed(["apartments", "--json"], 60_000, valid);
const PAGE = 48;
const BLANKETS = Object.values(COLOURS);

export class Apartments {
  constructor() {
    this.words = "";
    this.answer = null;
    this.from = source();
    this.shown = PAGE;
    this.search = InputState.new({
      placeholder: "Find an agent, room or work",
    });
    this.search.on("change", (_event, cx) => this.look(cx));
  }

  feeds() {
    return [LS, RESIDENTS];
  }

  /** Another World is asked the same words again, not shown the last answer. */
  tick(cx) {
    if (this.from === source()) return;
    this.from = source();
    this.words = "";
    this.answer = null;
    this.look(cx);
  }

  /** World searches everyone who lives here, not only those on screen. */
  look(cx) {
    const words = this.search.value().trim();
    if (words === this.words) return;
    this.words = words;
    this.answer = null;
    this.shown = PAGE;
    cx.notify();
    if (!words || state.example) return;
    cx.spawn(async (cx) => {
      await cx.sleep(400);
      const from = source();
      if (this.words !== words || this.from !== from) return;
      const { reply } = await world(
        ["apartments", "--search", words, "--json"],
        valid,
      );
      if (this.words !== words || this.from !== source()) return;
      this.answer = reply?.result ?? { residents: [], found: 0, failed: true };
      cx.notify();
    });
  }

  render() {
    return hall(
      {
        name: "APARTMENTS",
        place: "apartments",
        wall: ["band-apartments", 368, 40],
        ground: "#2b211a",
        needs: [RESIDENTS],
        feeds: this.feeds(),
      },
      ({ result }) => {
        const { counts } = result;
        const mine = this.from === source();
        const found = this.words ? mine && this.answer : result;
        const people = list(found?.residents);
        return v_flex()
          .size_full()
          .child(
            counter(
              div()
                .w(260)
                .flex_none()
                .px(10)
                .py(5)
                .rounded(6)
                .bg("#0f0c0a")
                .border(1)
                .border_color(C.brass)
                .text_size(13)
                .child(Input.new(this.search).w_full()),
              counts &&
                div()
                  .text_size(13)
                  .child(`${plural(counts.total, "resident")}`),
              ...list(counts?.harnesses).map((one) =>
                h_flex()
                  .gap(5)
                  .items_center()
                  .text_size(12)
                  .text_color(C.dim)
                  .child(dot(one.harness ? harness(one.harness).colour : C.dim))
                  .child(
                    `${one.harness ? harness(one.harness).name : "Other"} ${many(one.total)}`,
                  ),
              ),
              div().flex_1(),
              button("resume", "Resume one in World", (cx) => {
                if (!state.example) openInWorld(["view", "town"], cx);
              }),
            ),
          )
          .child(
            div()
              .flex_1()
              .min_h(0)
              .child(
                floor("apartments-floor", [
                  !found ? quiet("Asking the concierge…") : null,
                  found?.failed ? quiet("World could not search.") : null,
                  found && !found.failed && !people.length
                    ? quiet(
                        this.words
                          ? "Nobody by those words lives here."
                          : "Nobody has moved in yet.",
                      )
                    : null,
                  h_flex()
                    .flex_none()
                    .w_full()
                    .flex_wrap()
                    .gap(10)
                    .children(
                      people.slice(0, this.shown).map((one) => this.flat(one)),
                    ),
                  people.length > this.shown
                    ? link("more", `Show ${PAGE} more`, (cx) => {
                        this.shown += PAGE;
                        cx.notify();
                      })
                    : found && found.found > people.length
                      ? quiet(
                          `${many(found.found - people.length)} older ones are in World. Search finds them.`,
                        )
                      : null,
                ]),
              ),
          );
      },
    );
  }

  /** One flat: its sleeper under a blanket, and what they did last. */
  flat(one) {
    const who = {
      look: one.look,
      identity: one.look_seed,
    };
    const blanket = BLANKETS[one.name.length % BLANKETS.length];
    return h_flex()
      .id(`flat-${one.id}`)
      .flex_none()
      .w(330)
      .h(78)
      .px(10)
      .gap(12)
      .items_center()
      .rounded(3)
      .bg("#d9b27c")
      .border(2)
      .border_color("#8a5a34")
      .tooltip(one.summary || one.name)
      .child(
        div()
          .relative()
          .flex_none()
          .w(68)
          .h(56)
          .child(at(pixel("bed", 34, 16), 0, 24))
          .child(at(person(who, "sit", 14), 2, 10))
          .child(
            at(svg(art("blanket")), 0, 24)
              .w(68)
              .h(32)
              .text_color(blanket),
          ),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            h_flex()
              .gap(6)
              .items_center()
              .child(dot(harness(one.harness).colour, 8))
              .child(
                div()
                  .min_w(0)
                  .truncate()
                  .text_size(13)
                  .font_semibold()
                  .text_color(C.ink)
                  .child(one.name),
              ),
          )
          .child(
            div()
              .truncate()
              .text_size(12)
              .text_color(C.inkDim)
              .child(one.summary || "left no summary"),
          )
          .child(
            div()
              .truncate()
              .text_size(11)
              .text_color(C.inkDim)
              .child(
                [
                  one.room,
                  one.connection_label,
                  `${span(clock.now() - one.moved_out_at)} ago`,
                ]
                  .filter(Boolean)
                  .join(" · "),
              ),
          ),
      );
  }
}
