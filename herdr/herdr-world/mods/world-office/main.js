// World's Office: every host is a building, every room a carpet, every agent
// someone at a desk. A desk opens as a live terminal beside the floor. It
// only reads World, and keeps nothing except which desks are open, which is
// part of this layout.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, hc, layout, props, run, terminals, window } from "herdr";
import {
  DESKS_AT_ONCE,
  lsReply,
  machineNames,
  node,
  office,
  openDesks,
  withDesks,
} from "./model.js";
import { lookFor } from "./look.js";
import { C, notice, openInWorld, shade, span, strip, world } from "./world.js";
import { demoWorld } from "./demo.js";

const POLL_MS = 10_000;
const TICK_MS = 500;
/** A read whose block went away never ends; after this long, start another. */
const GIVE_UP_MS = 45_000;
/** One of Town's pixels is this many of the window's. */
const S = 2;
const VISITOR = 84;
const COUNTER = 250;
const LOUNGE = 200;
const CELL = 140;
const art = (name) => `mods/world-office/${name}.svg`;
const pixel = (name, w, h, scale = S) =>
  image(art(name))
    .w(w * scale)
    .h(h * scale);

/** A floor or wall, repeated across the widest window. */
const across = (name, w, h, times = 3) =>
  h_flex()
    .flex_none()
    .w(w * S * times)
    .children(
      Array.from({ length: times }, () => pixel(name, w, h).flex_none()),
    );

const THEMES = [
  { roof: "#55669a", wall: "#ebe0ca", floor: "#b98a5b" },
  { roof: "#9a5a4c", wall: "#dde3e4", floor: "#a18766" },
  { roof: "#5b7a55", wall: "#e6dccb", floor: "#a98b6a" },
  { roof: "#7a5a92", wall: "#e9e2d4", floor: "#b4875f" },
  { roof: "#a07a3c", wall: "#e3e0d2", floor: "#9c8466" },
  { roof: "#3d7c88", wall: "#ece4cf", floor: "#b08a60" },
];
const MOODS = {
  blocked: { bubble: "b-blocked", colour: C.blocked, word: "blocked" },
  ask: { bubble: "b-ask", colour: "#8fb0ea", word: "has a question" },
  done: { bubble: "b-done", colour: C.working, word: "finished" },
  working: { bubble: "b-typing1", colour: "#8fd0f2", word: "working" },
  unknown: { bubble: null, colour: C.dim, word: "not known" },
  idle: { bubble: null, colour: C.dim, word: "idle" },
};

// ── What every block of this mod shares ───────────────────────────────

/** `ls`, read once for the sign, the floor and every open desk. */
const store = {
  view: null,
  problem: { kind: "loading", detail: "" },
  example: false,
  late: false,
  readAt: 0,
  nextAt: 0,
  busySince: 0,
  revision: 0,
};
const changed = () => {
  store.revision += 1;
};

function showExample() {
  store.example = true;
  store.view = office(demoWorld(Date.now()));
  store.problem = null;
  store.late = false;
  changed();
}

function leaveExample() {
  store.example = false;
  store.view = null;
  store.problem = { kind: "loading", detail: "" };
  store.nextAt = 0;
  changed();
}

function poll(cx, now = false) {
  if (now) store.nextAt = 0;
  if (store.example || Date.now() < store.nextAt) return;
  if (Date.now() - store.busySince < GIVE_UP_MS) return;
  if (window()?.visible === false) return;
  store.busySince = Date.now();
  cx.spawn(async (cx) => {
    try {
      const [{ reply, problem }, machines] = await Promise.all([
        world(["ls", "--json"], lsReply),
        hc(["machine", "ls", "--json"]).catch(() => null),
      ]);
      if (store.example) return;
      if (reply) {
        const names = machines?.code === 0 ? machineNames(machines.stdout) : {};
        store.view = office(reply.result, names);
        store.problem = null;
        store.late = false;
        store.readAt = Date.now();
      } else if (store.view && !store.late && problem.kind === "stopped") {
        // One missed answer keeps the office on screen, marked as old.
        store.late = true;
      } else {
        store.view = null;
        store.late = false;
        store.problem = problem;
      }
    } finally {
      store.busySince = 0;
      store.nextAt = Date.now() + POLL_MS;
      changed();
      cx.notify();
    }
  });
}

// ── Opening desks ─────────────────────────────────────────────────────

const isHere = (terminal) =>
  Boolean(terminal) && terminals().some((one) => one.address === terminal);

function setDesks(list) {
  const next = withDesks(layout(), list);
  if (next) run("layout.set", { layout: next });
}

/** A live terminal beside the floor; a seventh desk takes the oldest's place. */
function openDesk(agent, cx) {
  if (store.example || !agent.current) return;
  if (!isHere(agent.terminal)) {
    openInWorld(
      ["agent", `pane:${agent.pane}`, "--connection", agent.connection],
      cx,
    );
    return;
  }
  const open = openDesks(layout());
  if (!open.includes(agent.terminal))
    setDesks([...open, agent.terminal].slice(-DESKS_AT_ONCE));
  cx.spawn(async (cx) => {
    await cx.sleep(150);
    run("pane.focus", { terminal: agent.terminal });
  });
}

/**
 * Puts away desks whose terminal on this computer has ended. Another
 * machine's may only be out of reach, so those stay.
 */
function clearEnded() {
  if (!terminals().some((one) => !one.address.includes("/"))) return;
  const open = openDesks(layout());
  const left = open.filter((one) => one.includes("/") || isHere(one));
  if (left.length < open.length) setDesks(left);
}

const closeDesk = (terminal) =>
  setDesks(openDesks(layout()).filter((one) => one !== terminal));

function openRoom(room, cx) {
  if (store.example) return;
  const here = (room.agents.length ? room.agents : room.shells)
    .filter((agent) => agent.current && isHere(agent.terminal))
    .map((agent) => agent.terminal);
  if (here.length) setDesks(here.slice(0, DESKS_AT_ONCE));
  else
    openInWorld(
      ["room", `workspace:${room.id}`, "--connection", room.connection],
      cx,
    );
}

// ── Drawing ───────────────────────────────────────────────────────────

const looks = new Map();
const look = (key) => {
  if (!looks.has(key)) looks.set(key, lookFor(key));
  return looks.get(key);
};

/** One person: Town's sprite, tinted with their skin, hair and clothes. */
function person(key, pose, scale = S) {
  const { skin, hair, shirt, pants, style } = look(key);
  const w = 14 * scale;
  const h = 20 * scale;
  const layer = (part, colour) =>
    svg(art(`p-${pose}${style}-${part}`))
      .absolute()
      .left(0)
      .top(0)
      .w(w)
      .h(h)
      .text_color(colour);
  return div()
    .relative()
    .flex_none()
    .w(w)
    .h(h)
    .child(layer("skin", skin))
    .child(layer("shirt", shirt))
    .when(style !== 2, (el) => el.child(layer("hair", hair)))
    .when(pose === "stand", (el) => el.child(layer("pants", pants)))
    .child(
      image(art(`p-${pose}${style}-line`))
        .absolute()
        .left(0)
        .top(0)
        .w(w)
        .h(h),
    );
}

const at = (el, x, y) => el.absolute().left(x).top(y);

const tip = (agent) =>
  [
    `${agent.name} · ${MOODS[agent.mood]?.word ?? "terminal"}`,
    agent.doing,
    agent.terminal
      ? "Click to open this desk's terminal"
      : "Click to open in World",
  ]
    .filter(Boolean)
    .join("\n");

export default class Office extends View {
  init(_props, cx) {
    const given = props() ?? {};
    this.role = given.role ?? "floor";
    this.terminal = given.terminal ?? null;
    this.seen = -1;
    this.active = "office";
    this.width = 1200;
    if (checking() || given.example) showExample();
    if (checking()) return;
    // The sign is always there; the floor only while the Office shows.
    const reads = this.role === "sign" || this.role === "floor";
    if (reads) poll(cx);
    cx.timer.every(TICK_MS, (cx) => {
      if (reads) poll(cx);
      if (this.role === "sign") clearEnded();
      const active = this.role === "sign" ? this.showing() : this.active;
      if (this.seen === store.revision && active === this.active) return;
      this.seen = store.revision;
      this.active = active;
      cx.notify();
    });
  }

  showing() {
    return node(layout(), "buildings")?.active ?? "office";
  }

  render() {
    if (this.role === "sign") return this.sign();
    if (this.role === "plate") return this.plate();
    if (this.role === "empty") return div().size_full();
    return this.floor();
  }

  // The street sign over the three buildings.
  sign() {
    const view = store.view;
    const tab = (id, label) =>
      h_flex()
        .id(`go-${id}`)
        .h(32)
        .px(16)
        .items_center()
        .rounded(4)
        .cursor_pointer()
        .border(2)
        .border_color(C.outline)
        .bg(this.active === id ? C.gold : C.wood)
        .text_color(this.active === id ? "#2a1a04" : C.text)
        .text_size(13)
        .font_semibold()
        .when(this.active !== id, (el) => el.hover((s) => s.bg(C.woodLight)))
        .on_click((_event, cx) => {
          this.active = id;
          run("layout.select", { stack: "buildings", child: id });
          cx.notify();
        })
        .child(label);
    const count = (icon, number, words) =>
      h_flex()
        .gap(6)
        .items_center()
        .child(pixel(icon, 13, 14, 1.5))
        .child(
          div().text_size(12).text_color(C.text).child(`${number} ${words}`),
        );
    return h_flex()
      .size_full()
      .px(16)
      .gap(10)
      .items_center()
      .bg(C.woodDark)
      .border_b(3)
      .border_color(C.outline)
      .child(svg(art("mark")).size(24).flex_none().text_color(C.gold))
      .child(
        div()
          .text_size(16)
          .font_semibold()
          .text_color(C.gold)
          .pr(12)
          .child("World"),
      )
      .child(tab("office", "Office"))
      .child(tab("library", "Library"))
      .child(tab("warehouse", "Warehouse"))
      .child(div().flex_1())
      .when(Boolean(view), (el) =>
        el
          .child(
            count(
              "b-blocked",
              view.needsYou,
              view.needsYou === 1 ? "needs you" : "need you",
            )
              .id("needs-you")
              .px(8)
              .py(5)
              .rounded(4)
              .cursor_pointer()
              .hover((s) => s.bg(C.wood))
              .tooltip("Answer them in World, in your browser")
              .on_click((_event, cx) => {
                if (!store.example) openInWorld(["view", "town"], cx);
              }),
          )
          .child(count("b-typing1", view.working, "working"))
          .child(count("b-done", view.finished, "finished")),
      )
      .when(!store.example, (el) =>
        el.child(
          div()
            .id("browser")
            .ml(6)
            .px(10)
            .py(6)
            .rounded(4)
            .cursor_pointer()
            .text_size(12)
            .text_color(C.dim)
            .hover((s) => s.bg(C.wood).text_color(C.text))
            .tooltip("Open World's Town in your browser")
            .on_click((_event, cx) => openInWorld(["view", "town"], cx))
            .child("Open in browser"),
        ),
      );
  }

  floor() {
    const { view, problem, example, late, readAt } = store;
    this.open = new Set(example ? [] : openDesks(layout()));
    const page = v_flex()
      .size_full()
      .bg("#4a7d3b")
      .on_size_change((size, cx) => {
        if (Math.abs(size.width - this.width) < 20) return;
        this.width = size.width;
        cx.notify();
      });
    if (example)
      page.child(
        strip("An example. None of this is yours.", "Close", (cx) => {
          leaveExample();
          poll(cx, true);
          cx.notify();
        }),
      );
    if (late)
      page.child(
        strip(
          `World stopped answering ${span(Date.now() - readAt)} ago. This is what it last said.`,
        ),
      );
    if (!view)
      return page.child(
        div()
          .flex_1()
          .min_h(0)
          .child(
            notice(problem, {
              again: (cx) => poll(cx, true),
              example: (cx) => {
                showExample();
                cx.notify();
              },
            }),
          ),
      );
    return page.child(
      v_flex()
        .id("street")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(14)
        .gap(18)
        .children(view.hosts.map((host) => this.building(host))),
    );
  }

  building(host) {
    const theme = THEMES[host.theme % THEMES.length];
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
          .bg(theme.roof)
          .border_b(4)
          .border_color(shade(theme.roof, -0.35))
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
              .text_color(shade(theme.roof, 0.7))
              .child(
                host.live
                  ? `${people} ${people === 1 ? "agent" : "agents"} in ${host.rooms.length} ${host.rooms.length === 1 ? "room" : "rooms"}`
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
              .children(host.rooms.map((room) => this.room(room))),
          ),
      )
      .when(!host.live, (el) => el.opacity(0.6));
  }

  /** The back wall, the counter and everyone who came to see you. */
  reception(host, theme) {
    // Who fits on the carpet; the rest are a number at its end.
    const room = this.width - COUNTER - 80;
    const shown = host.queue.slice(0, Math.max(2, Math.floor(room / VISITOR)));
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
          .left(232)
          .top(78)
          .h(90)
          .min_w(Math.min(240, this.width - COUNTER - 40))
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
      .hover((s) => s.bg("#ffffff22"))
      .tooltip(
        `${tip(agent)}${since ? `\nWaiting ${span(Date.now() - since)}` : ""}`,
      )
      .on_click((_event, cx) => openDesk(agent, cx))
      .child(
        div()
          .relative()
          .w(60)
          .h(66)
          .child(at(person(agent.look, "stand"), 12, 26))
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

  room(room) {
    const carpet = room.carpet ?? shade(room.colour, -0.38);
    const columns = Math.min(Math.max(room.agents.length, 2), 12);
    const urgent = room.agents.filter(
      (agent) => agent.mood === "blocked" || agent.mood === "ask",
    ).length;
    return v_flex()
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
              .tooltip("Open this room's desks")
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
      );
  }

  /** A desk: its chair, its person, the table and the laptop on it. */
  desk(agent) {
    const mood = MOODS[agent.mood];
    const away = agent.mood === "idle" || agent.mood === "unknown";
    const laptop = away
      ? "laptop-off"
      : agent.harness === "codex"
        ? "laptop-codex"
        : "laptop";
    const middle = CELL / 2;
    return div()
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
          .child(person(agent.look, "sit")),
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
      .child(at(pixel(laptop, 16, 9), middle - 16, 60))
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
              .bg(this.open.has(agent.terminal) ? C.gold : "#17120eee")
              .border(1)
              .border_color(agent.colour)
              .text_size(12)
              .text_color(this.open.has(agent.terminal) ? C.ink : C.cream)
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
      );
  }

  shell(one, carpet) {
    return h_flex()
      .id(`shell-${one.key}`)
      .max_w(180)
      .h(26)
      .px(7)
      .gap(6)
      .items_center()
      .rounded(3)
      .bg(shade(carpet, -0.35))
      .border(1)
      .border_color(this.open.has(one.terminal) ? C.gold : shade(carpet, -0.35))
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
      );
  }

  // The name plate over an open desk.
  plate() {
    const all = store.view
      ? store.view.hosts.flatMap((host) =>
          host.rooms.flatMap((room) => [...room.agents, ...room.shells]),
        )
      : [];
    const agent = all.find((one) => one.terminal === this.terminal);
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
            .child(at(person(agent.look, "stand"), 0, 4)),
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
                  : isHere(this.terminal)
                    ? "World does not list this terminal"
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
      .when(Boolean(agent?.current), (el) =>
        el.child(
          small("open", "World", "Open in World, in your browser", (cx) =>
            openInWorld(
              ["agent", `pane:${agent.pane}`, "--connection", agent.connection],
              cx,
            ),
          ),
        ),
      )
      .child(
        small(
          "close",
          "Close",
          "Put this desk away. Its terminal keeps running.",
          () => closeDesk(this.terminal),
        ),
      );
  }
}
