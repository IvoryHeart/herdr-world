// World's Office: every host is a building, every room a carpet, every agent
// someone at a desk. A desk opens as a live terminal beside the floor. It
// only reads World, and keeps nothing except which desks are open, which is
// part of this layout.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clock } from "./clock.js";
import { C, shade, span } from "./colours.js";
import {
  besideOffice,
  closeDesk,
  leftWindow,
  occupant,
  openDesk,
  openRoom,
  opened,
  seating,
} from "./desks.js";
import { LS, harness, town } from "./facts.js";
import {
  Measured,
  S,
  across,
  art,
  at,
  framed,
  person,
  pixel,
  settingsLink,
} from "./kit.js";

const VISITOR = 84;
const COUNTER = 250;
const LOUNGE = 200;
const CELL = 140;

/** The street beside a building and its walls, left and right together. */
const OUTSIDE = 36;
/** Where reception's carpet begins, right of the counter. */
const CARPET_LEFT = 232;
/** The carpet's border and padding, and room for the "+N" of the rest. */
const CARPET_FRAME = 26;
const CARPET_MORE = 36;

/**
 * Where reception's carpet begins and how wide it may be on a floor this
 * wide, so it ends inside it, and how many of `queued` visitors stand on it;
 * the rest are "+N". On a narrow floor it moves left over the counter, so
 * someone still shows.
 */
export function carpetFor(width, queued) {
  const one = CARPET_FRAME + VISITOR + (queued > 1 ? CARPET_MORE : 0);
  const left = Math.max(
    14,
    Math.min(CARPET_LEFT, width - 14 - (queued ? one : 240)),
  );
  const room = Math.max(0, width - left - 14);
  const fit = (space) => Math.max(0, Math.floor(space / VISITOR));
  const all = fit(room - CARPET_FRAME);
  const shown = queued <= all ? queued : fit(room - CARPET_FRAME - CARPET_MORE);
  return { left, room, shown };
}

export const MOODS = {
  blocked: { bubble: "b-blocked", colour: "#ffb45c", word: "blocked" },
  ask: { bubble: "b-ask", colour: "#8fb0ea", word: "has a question" },
  done: { bubble: "b-done", colour: C.working, word: "finished" },
  working: { bubble: "b-typing1", colour: "#8fd0f2", word: "working" },
  unknown: { bubble: null, colour: C.dim, word: "not known" },
  idle: { bubble: null, colour: C.dim, word: "idle" },
};

export const tip = (agent) =>
  [
    `${agent.name} · ${MOODS[agent.mood]?.word ?? (agent.asks ? "terminal with a question" : "terminal")}`,
    agent.doing,
    "Click to open its terminal",
  ]
    .filter(Boolean)
    .join("\n");

export class Office extends Measured {
  feeds() {
    return [LS];
  }

  render() {
    const open = opened();
    const seat = seating();
    this.isOpen = (agent) => open.has(seat(agent));
    this.beside = besideOffice();
    const page = this.measured(v_flex()).size_full().bg("#4a7d3b");
    return framed(page, { needs: [LS], feeds: [LS] }, () =>
      v_flex()
        .id("street")
        .size_full()
        .overflow_y_scrollbar()
        .p(14)
        .gap(18)
        .child(
          h_flex()
            .flex_none()
            .w_full()
            .justify_end()
            .child(settingsLink("hosts")),
        )
        .children(town().hosts.map((host) => this.building(host))),
    );
  }

  building(host) {
    const theme = host.theme;
    const people = host.rooms.reduce((sum, one) => sum + one.agents.length, 0);
    return v_flex()
      .flex_none()
      .w_full()
      .border(4)
      .border_color(C.outline)
      .rounded(3)
      .shadow_md()
      .overflow_hidden()
      .bg(theme.floor)
      .child(
        h_flex()
          .flex_none()
          .h(34)
          .px(14)
          .gap(10)
          .items_center()
          // Dark enough for the words on it, whichever colour was chosen.
          .bg(shade(theme.roof, -0.25))
          .border_b(4)
          .border_color(shade(theme.roof, -0.5))
          .child(
            div()
              .text_size(15)
              .font_semibold()
              .text_color(C.cream)
              .child(host.name),
          )
          .child(
            div()
              .text_size(12)
              .text_color(C.text)
              .child(
                host.live
                  ? `${people} ${people === 1 ? "agent" : "agents"} in ${host.rooms.length} ${host.rooms.length === 1 ? "room" : "rooms"}${host.away ? `; ${host.away} not reachable, as World last saw them` : ""}`
                  : "not reachable; this is what World last saw",
              ),
          ),
      )
      .child(this.reception(host, theme))
      .child(
        div()
          .relative()
          .w_full()
          .overflow_hidden()
          .child(
            v_flex()
              .absolute()
              .left(0)
              .top(0)
              .children(
                Array.from({ length: 6 }, () => across("planks", 780, 480, 2)),
              ),
          )
          .child(
            h_flex()
              .w_full()
              .flex_wrap()
              .items_start()
              .p(14)
              .gap(14)
              .children(host.rooms.map((room) => this.room(room, host.live))),
          ),
      )
      .when(!host.live, (el) => el.opacity(0.6));
  }

  /** The back wall, the counter and everyone who came to see you. */
  reception(host, theme) {
    // Who fits on the carpet; the rest are a number at its end.
    const width = this.width - OUTSIDE;
    const room = width - COUNTER - 80;
    const carpet = carpetFor(width, host.queue.length);
    const shown = host.queue.slice(0, carpet.shown);
    const more = host.queue.length - shown.length;
    const lounge = room - Math.max(3, shown.length) * VISITOR > LOUNGE;
    return div()
      .relative()
      .flex_none()
      .w_full()
      .h(176)
      .overflow_hidden()
      .child(at(across("tiles", 640, 96), 0, 64))
      .child(at(across("wall", 648, 32), 0, 0).bg(theme.wall))
      .child(at(pixel("plant", 16, 24), 14, 70))
      .child(at(pixel("counter", 82, 32), 52, 84))
      .child(at(pixel("cactus", 7, 9, 1.5), 186, 76))
      .when(lounge, (el) =>
        el.child(
          h_flex()
            .absolute()
            .right(18)
            .top(76)
            .gap(10)
            .items_end()
            .child(pixel("sofa", 50, 23))
            .child(pixel("cooler", 14, 28))
            .child(pixel("coffee", 16, 26)),
        ),
      )
      .child(
        h_flex()
          .absolute()
          .left(carpet.left)
          .top(78)
          .h(90)
          .min_w(Math.min(240, carpet.room))
          .max_w(carpet.room)
          .overflow_hidden()
          .px(10)
          .gap(2)
          .bg("#b44a3f")
          .border(3)
          .border_color("#8a2f2f")
          .when(!shown.length, (el) =>
            el
              .items_center()
              .justify_center()
              .text_size(12)
              .text_color("#f6cfc4")
              .child("Nobody is waiting here."),
          )
          .children(shown.map((entry) => this.visitor(entry)))
          .when(more > 0, (el) =>
            el.child(
              div()
                .self_center()
                .px(6)
                .text_size(13)
                .font_semibold()
                .text_color(C.cream)
                .child(`+${more}`),
            ),
          ),
      );
  }

  visitor({ kind, at: since, agent }) {
    const mood = kind === "blocked" ? "blocked" : "done";
    return v_flex()
      .id(`wait-${agent.key}`)
      .w(VISITOR - 2)
      .flex_none()
      .items_center()
      .cursor_pointer()
      .rounded(4)
      .hover((s) => s.bg("#00000026"))
      .tooltip(
        `${tip(agent)}${since ? `\nWaiting ${span(clock.now() - since)}` : ""}`,
      )
      .on_click((_event, cx) => openDesk(agent, cx))
      .child(
        div()
          .relative()
          .w(60)
          .h(66)
          .child(at(person(agent, "stand"), 12, 26))
          .child(at(pixel(MOODS[mood].bubble, 13, 14, S), 34, 0)),
      )
      .child(
        div()
          .max_w(80)
          .truncate()
          .text_size(11)
          .text_color(C.cream)
          .child(agent.name),
      );
  }

  room(room, live = true) {
    const carpet = room.carpet ?? shade(room.colour, -0.38);
    const columns = Math.min(Math.max(room.agents.length, 2), 12);
    const urgent = room.needs;
    return (
      v_flex()
        .flex_none()
        .max_w_full()
        .w(columns * CELL + 36)
        .bg(carpet)
        .border(6)
        .border_color(shade(carpet, -0.3))
        .rounded(2)
        .shadow_sm()
        .child(
          v_flex()
            .m(4)
            .p(6)
            .gap(4)
            .border(2)
            .border_color(shade(carpet, 0.26))
            .child(
              h_flex()
                .id(`room-${room.key}`)
                .self_start()
                .max_w_full()
                .px(10)
                .py(4)
                .gap(8)
                .items_center()
                .rounded(2)
                .bg("#5a3d28")
                .border(2)
                .border_color("#2a1c12")
                .cursor_pointer()
                .hover((s) => s.bg("#7a5536"))
                .tooltip(
                  this.beside ? "Open this room's desks" : "Go to this room",
                )
                .on_click((_event, cx) => openRoom(room, cx))
                .child(
                  div()
                    .truncate()
                    .text_size(12)
                    .font_semibold()
                    .text_color(C.cream)
                    .child(room.name),
                )
                .when(urgent > 0, (el) =>
                  el.child(
                    div()
                      .flex_none()
                      .text_size(12)
                      .font_semibold()
                      .text_color(C.gold)
                      .child(`!${urgent}`),
                  ),
                )
                .when(!room.current, (el) =>
                  el.child(
                    div()
                      .flex_none()
                      .text_size(11)
                      .text_color(C.dim)
                      .child("not reachable"),
                  ),
                ),
            )
            .when(room.agents.length > 0, (el) =>
              el.child(
                h_flex()
                  .w_full()
                  .flex_wrap()
                  .children(room.agents.map((agent) => this.desk(agent))),
              ),
            )
            .when(room.shells.length > 0, (el) =>
              el.child(
                h_flex()
                  .w_full()
                  .flex_wrap()
                  .gap(6)
                  .pt(2)
                  .children(room.shells.map((one) => this.shell(one, carpet))),
              ),
            ),
        )
        // A room World cannot reach while its building answers: as last seen.
        .when(live && !room.current, (el) => el.opacity(0.6))
    );
  }

  /** A desk: its chair, its person, the table and the laptop on it. */
  desk(agent) {
    const mood = MOODS[agent.mood];
    const away = agent.mood === "idle" || agent.mood === "unknown";
    const middle = CELL / 2;
    return (
      div()
        .id(`desk-${agent.key}`)
        .relative()
        .flex_none()
        .w(CELL)
        .h(158)
        .rounded(4)
        .cursor_pointer()
        .hover((s) => s.bg("#ffffff18"))
        .tooltip(tip(agent))
        .on_click((_event, cx) => openDesk(agent, cx))
        .child(at(pixel("chair", 16, 13), middle - 16, 32))
        .child(
          at(div(), middle - 14, 24)
            .when(away, (el) => el.opacity(0.75))
            .child(person(agent, "sit")),
        )
        .child(
          at(svg(art("desk")), middle - 38, 54)
            .w(76)
            .h(68)
            .text_color(shade(agent.colour, 0.08)),
        )
        .child(at(pixel("desk-line", 38, 34), middle - 38, 54))
        .when(agent.mood === "working", (el) =>
          el.child(
            at(div(), middle - 22, 56)
              .w(44)
              .h(26)
              .rounded(8)
              .bg("#bfe6ff55"),
          ),
        )
        .child(at(pixel("laptop", 16, 9), middle - 16, 60))
        // The lid's logo, lit in World's colour for the harness.
        .when(!away, (el) =>
          el.child(
            at(div(), middle - 2, 66)
              .size(4)
              .bg(harness(agent.harness).colour),
          ),
        )
        .when(agent.mood === "done", (el) =>
          el.child(at(pixel("papers", 13, 11), middle + 10, 80)),
        )
        .when(agent.mood === "idle", (el) =>
          el.child(at(pixel("mug", 5, 6), middle + 20, 62)),
        )
        .when(Boolean(mood.bubble), (el) =>
          el.child(at(pixel(mood.bubble, 13, 14), middle + 14, 2)),
        )
        .child(
          v_flex()
            .absolute()
            .left(6)
            .right(6)
            .top(112)
            .items_center()
            .child(
              div()
                .max_w_full()
                .px(7)
                .py(2)
                .rounded(3)
                .truncate()
                .bg(this.isOpen(agent) ? C.gold : "#17120eee")
                .border(1)
                .border_color(agent.colour)
                .text_size(12)
                .text_color(this.isOpen(agent) ? C.ink : C.cream)
                .child(agent.name),
            )
            .when(Boolean(agent.doing), (el) =>
              el.child(
                div()
                  .max_w_full()
                  .pt(2)
                  .truncate()
                  .text_size(11)
                  .text_color("#ffffffcc")
                  .child(agent.doing),
              ),
            ),
        )
    );
  }

  shell(one, carpet) {
    return (
      h_flex()
        .id(`shell-${one.key}`)
        .max_w(180)
        .h(26)
        .px(7)
        .gap(6)
        .items_center()
        .rounded(3)
        .bg(shade(carpet, -0.35))
        .border(1)
        .border_color(this.isOpen(one) ? C.gold : shade(carpet, -0.35))
        .cursor_pointer()
        .hover((s) => s.bg(shade(carpet, -0.15)))
        .tooltip(tip(one))
        .on_click((_event, cx) => openDesk(one, cx))
        .child(pixel("laptop-shell", 16, 9, 1).flex_none())
        .child(
          div()
            .min_w(0)
            .truncate()
            .text_size(11)
            .text_color("#ffffffcc")
            .child(one.name || "terminal"),
        )
        // A question asked from this plain terminal waits in the Post office.
        .when(one.asks, (el) =>
          el.child(pixel(MOODS.ask.bubble, 13, 14, 1).flex_none()),
        )
    );
  }
}

/** The name plate over an open desk. */
export class Plate {
  always = true;

  constructor({ terminal, overlay }) {
    this.terminal = terminal ?? null;
    /** Set when the desk is a window of its own. */
    this.overlay = overlay ?? null;
  }

  async close() {
    if (this.overlay) await leftWindow(this.terminal, this.overlay);
  }

  feeds() {
    return [];
  }

  render() {
    const all = (town()?.hosts ?? []).flatMap((host) =>
      host.rooms.flatMap((room) => [...room.agents, ...room.shells]),
    );
    const { here, agent } = occupant(this.terminal, all);
    const mood = MOODS[agent?.mood];
    const small = (id, label, hint, click) =>
      div()
        .id(id)
        .flex_none()
        .px(8)
        .py(4)
        .rounded(3)
        .cursor_pointer()
        .text_size(12)
        .text_color(C.dim)
        .hover((s) => s.bg(C.woodDark).text_color(C.cream))
        .tooltip(hint)
        .on_click((_event, cx) => click(cx))
        .child(label);
    return h_flex()
      .size_full()
      .px(10)
      .gap(8)
      .items_center()
      .bg(C.wood)
      .border_b(3)
      .border_color(agent?.colour ?? C.woodLight)
      .when(Boolean(agent?.harness), (el) =>
        el.child(
          div()
            .relative()
            .flex_none()
            .w(28)
            .h(32)
            .overflow_hidden()
            .child(at(person(agent, "stand"), 0, 4)),
        ),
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
              .text_color(C.cream)
              .child(agent?.name ?? this.terminal ?? ""),
          )
          .child(
            div()
              .truncate()
              .text_size(11)
              .text_color(C.dim)
              .child(
                agent
                  ? [agent.room, agent.doing].filter(Boolean).join(" · ")
                  : here
                    ? town()
                      ? "World does not list this terminal"
                      : "World is not answering, so it names nobody here"
                    : "This terminal has ended",
              ),
          ),
      )
      .when(Boolean(mood), (el) =>
        el.child(
          div()
            .flex_none()
            .text_size(12)
            .text_color(mood.colour)
            .child(mood.word),
        ),
      )
      .child(
        small(
          "close",
          "Close",
          "Put this desk away. The agent keeps running.",
          () => closeDesk(this.terminal, this.overlay),
        ),
      );
  }
}
