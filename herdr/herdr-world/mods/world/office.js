// World's Office: every host is a building, every room a carpet, every agent
// someone at a desk. A click selects a desk or room for the action card; a
// second click opens a desk as a live terminal in the dock, and a desk dragged
// onto another room moves there through World's move command (play/move.js).
// It only reads World, and keeps nothing except which desks are open, which is
// part of this layout. The app draws without a GPU, so at most DESKS desks are drawn in
// full, ROOM_DESKS to a room, those that need you first; the rest are "+N".
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clock } from "./clock.js";
import { C, shade, span } from "./colours.js";
import {
  closeDesk,
  occupant,
  openDesk,
  openRoom,
  opened,
  seatingNow,
} from "./desks.js";
import { LS, harness, town } from "./facts.js";
import {
  Measured,
  S,
  across,
  art,
  at,
  drawing,
  frameOf,
  framed,
  person,
  pixel,
  settingsLink,
} from "./kit.js";
import { Seats } from "./pieces/seats.js";
import { agentRef, roomRef } from "./play/act.js";
import { memory, select, selected } from "./play/memory.js";
import {
  dragging,
  dropState,
  hoverRoom,
  lift,
  lifted,
  mover,
} from "./play/move.js";
import { scrolled, streetOf } from "./play/scrolls.js";
import { sameRef } from "./play/selection.js";

const VISITOR = 84;
const COUNTER = 250;
const LOUNGE = 200;
const CELL = 140;
/** The most desks drawn in full on one screen, and in one room. */
export const DESKS = 60;
export const ROOM_DESKS = 12;
/** The moods that need you, drawn before everyone else. */
const NEEDING = new Set(["blocked", "ask"]);

/**
 * The desks each room draws, those that need you first, and how many more it
 * has: no more than `perRoom` in a room and `most` in all.
 */
export function seated(rooms, most = DESKS, perRoom = ROOM_DESKS) {
  let left = most;
  return rooms.map((room) => {
    const needing = room.agents.filter((one) => NEEDING.has(one.mood));
    const rest = room.agents.filter((one) => !NEEDING.has(one.mood));
    const shown = [...needing, ...rest].slice(
      0,
      Math.max(0, Math.min(perRoom, left)),
    );
    left -= shown.length;
    return { room, shown, more: room.agents.length - shown.length };
  });
}

/** One click selects, a second opens. */
const twice = (event) => (event?.click_count ?? 1) >= 2;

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
    "Click selects it; click again to open its terminal",
    agent.mood === "shell" ? null : "Drag it onto another room to move it",
  ]
    .filter(Boolean)
    .join("\n");

/** Selects an agent; a second click opens its desk. */
export function pickAgent(agent, event, cx) {
  cx.stop_propagation();
  if (twice(event)) openDesk(agent, cx);
  else select(agentRef(agent));
}

/**
 * A desk: its chair, its person, the table and the laptop on it. The agent
 * piece draws it, alone or in the Office; `picked` frames it in gold and
 * `open` lights its name while its terminal is in the dock.
 */
export function deskOf(agent, { picked = false, open = false } = {}) {
  const mood = MOODS[agent.mood];
  const away = agent.mood === "idle" || agent.mood === "unknown";
  const middle = CELL / 2;
  const cell = div()
    .id(`desk-${agent.key}`)
    .relative()
    .flex_none()
    .w(CELL)
    .h(158)
    .rounded(4)
    .border(2)
    .border_color(picked ? C.gold : "#00000000")
    .cursor_pointer()
    .hover((s) => s.bg("#ffffff18"))
    .tooltip(tip(agent))
    .on_mouse_down("left", (event) => lift(agent, event))
    .on_click((event, cx) => pickAgent(agent, event, cx))
    // Lifted, it stays faint where it was until World moves it.
    .when(lifted(agent), (el) => el.opacity(0.4).border_color(C.gold));
  // While something slides, a desk is only its person and their state.
  if (memory.moving)
    return cell
      .child(at(div(), middle - 14, 24).child(person(agent, "sit")))
      .when(Boolean(mood.bubble), (el) =>
        el.child(at(pixel(mood.bubble, 13, 14), middle + 14, 2)),
      );
  return (
    cell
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
              .bg(open ? C.gold : "#17120eee")
              .border(1)
              .border_color(agent.colour)
              .text_size(12)
              .text_color(open ? C.ink : C.cream)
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

/**
 * A piece standing alone in its block draws a move's list of rooms and its
 * question over itself; nested in the Town, the Town draws them once.
 */
export function withMover(page) {
  if (drawing.nested) return page;
  const over = mover();
  return over ? page.relative().child(over) : page;
}

export class Office extends Measured {
  /** The selection draws a gold frame round its desk or room. */
  follows = true;

  /** `host`: only that building, as when it opens in place in the Town. */
  /** `inside`: open in the Town, whose header already names the building. */
  constructor({ host, inside } = {}) {
    super();
    this.host = host ?? null;
    this.inside = inside === true;
    this.seats = new Seats();
  }

  /** In its own call: a nested agent piece for each desk it draws. */
  tick(cx) {
    if (!town()) return;
    this.seats.keep(
      cx,
      seated(this.hosts().flatMap((host) => host.rooms)).flatMap((seat) =>
        seat.shown.map((agent) => agent.key),
      ),
    );
  }

  /**
   * What the Office itself draws: its frame, buildings, rooms and reception,
   * with each desk that has a piece of its own only by its key.
   */
  shape() {
    const ownDesk = (agent) =>
      this.seats.entity(agent.key) ? agent.key : agent;
    return JSON.stringify([
      frameOf([LS]),
      town() &&
        this.hosts().map((host) => ({
          ...host,
          rooms: host.rooms.map((room) => ({
            ...room,
            agents: room.agents.map(ownDesk),
          })),
        })),
    ]);
  }

  feeds() {
    return [LS];
  }

  /** The buildings shown: one when it opens in place, else all. */
  hosts() {
    const all = town().hosts;
    if (!this.host) return all;
    return all.filter((one) => one.key === this.host);
  }

  /** Which desks are in the dock now, as this drawing shows them. */
  looking() {
    const open = opened();
    const seat = seatingNow();
    this.isOpen = (agent) => open.has(seat(agent));
  }

  render() {
    this.looking();
    const page = dragging(this.measured(v_flex()).size_full().bg("#4a7d3b"));
    return withMover(
      framed(page, { needs: [LS], feeds: [LS] }, () =>
        scrolled(
          v_flex().id(streetOf(this.host)).size_full().overflow_y_scrollbar(),
          streetOf(this.host),
        )
          .p(14)
          .gap(18)
          .child(
            h_flex()
              .flex_none()
              .w_full()
              .justify_end()
              .child(settingsLink("hosts")),
          )
          .children(this.buildings()),
      ),
    );
  }

  /** Every building, its rooms seated within the screen's desks. */
  buildings() {
    const hosts = this.hosts();
    const all = seated(hosts.flatMap((host) => host.rooms));
    let k = 0;
    return hosts.map((host) =>
      this.building(
        host,
        host.rooms.map(() => all[k++]),
      ),
    );
  }

  building(host, seats) {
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
      .when(!this.inside, (el) =>
        el.child(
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
              .children(seats.map((seat) => this.room(seat, host.live))),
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
      .on_click((event, cx) => pickAgent(agent, event, cx))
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

  /** Whether the selection is this agent or room. */
  chosen(ref) {
    const now = selected();
    return Boolean(now && ref && sameRef(now, ref));
  }

  room({ room, shown, more }, live = true) {
    const carpet = room.carpet ?? shade(room.colour, -0.38);
    const columns = Math.min(
      Math.max(shown.length + (more ? 1 : 0), 2),
      ROOM_DESKS,
    );
    const urgent = room.needs;
    const picked = this.chosen(roomRef(room));
    // While a desk is lifted, each room it can go to is edged, the one under
    // it in gold.
    const drop = dropState(room);
    return (
      v_flex()
        .id(`carpet-${room.key}`)
        .flex_none()
        .max_w_full()
        .w(columns * CELL + 36)
        .bg(carpet)
        .border(6)
        .border_color(
          drop === "over"
            ? C.gold
            : drop === "can"
              ? shade(carpet, 0.35)
              : shade(carpet, -0.3),
        )
        .on_hover((hovered) => hoverRoom(room, hovered))
        .on_mouse_move(() => hoverRoom(room, true))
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
                .border_color(picked ? C.gold : "#2a1c12")
                .cursor_pointer()
                .hover((s) => s.bg("#7a5536"))
                .tooltip(
                  "Click selects this room; click again to open its desks",
                )
                .on_click((event, cx) => {
                  cx.stop_propagation();
                  if (twice(event)) openRoom(room, cx);
                  else select(roomRef(room));
                })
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
                  .children(shown.map((agent) => this.desk(agent)))
                  .when(more > 0, (el) =>
                    el.child(
                      v_flex()
                        .id(`more-${room.key}`)
                        .flex_none()
                        .w(CELL / 2)
                        .h(158)
                        .items_center()
                        .justify_center()
                        .tooltip(
                          `${more} more in this room. World's page shows every desk.`,
                        )
                        .text_size(15)
                        .font_semibold()
                        .text_color(C.cream)
                        .child(`+${more}`),
                    ),
                  ),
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

  /**
   * A desk is a nested agent piece once the Office's own call made one, so
   * news about one agent redraws that desk alone; until then it is drawn here.
   */
  desk(agent) {
    return (
      this.seats.entity(agent.key) ??
      deskOf(agent, {
        picked: this.chosen(agentRef(agent)),
        open: this.isOpen(agent),
      })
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

  constructor({ terminal }) {
    this.terminal = terminal ?? null;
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
          () => closeDesk(this.terminal),
        ),
      );
  }
}
