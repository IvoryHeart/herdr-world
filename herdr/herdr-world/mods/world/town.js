// The town: every building World has, as its Town draws it and where World's
// own plan puts it (`ls`), with what is going on inside on its sign. A click
// opens a building in place: it grows on its plot, its street neighbours slide
// aside and the streets below slide down (play/ground.js), and closing puts
// everything back. Keys, the action card and Needs you follow Town's shared
// rules (shared/, written into play/rules/).
import { div, svg } from "gpui-kit";
import { InputState, h_flex, v_flex } from "gpui-base";
import { layout, nextCommand, run, settings } from "herdr";
import { clock } from "./clock.js";
import { C, list, many, plural, shade } from "./colours.js";
import { goTo } from "./desks.js";
import { LS, town, townPlan } from "./facts.js";
import { feed, got, showing } from "./feeds.js";
import {
  Measured,
  NARROW,
  art,
  at,
  dot,
  framed,
  pixel,
  searchBox,
  settingsLink,
} from "./kit.js";
import { openDesks } from "./office-model.js";
import { Nested } from "./pieces/view.js";
import { DRAWER } from "./pieces/needs.js";
import {
  act,
  back,
  current,
  openIt,
  step,
  visit,
  waiting,
} from "./play/act.js";
import {
  EDGE,
  ROAD as ROAD_H,
  SIGN,
  SKY,
  layOut,
  openingOf,
  placeAll,
  plotWidth,
} from "./play/ground.js";
import { actionOf } from "./play/keys.js";
import { follow, forever, memory, select, told } from "./play/memory.js";
import { dragging, mover } from "./play/move.js";
import { closePlace, lotOf, openPlace, yourOffice } from "./play/places.js";
import { FLOORS, keepScrolls, streetOf } from "./play/scrolls.js";
import { lanes, PULLS, piers, SHIPYARD, shipOf } from "./shipyard.js";
import { sailing } from "./warehouse-model.js";

export const WEATHER = feed(["weather", "--json"], 600_000, (reply) =>
  Boolean(reply.weather),
);
const PLANTS = ["tree0", "shrub", "pine", "tree1"];
const ROAD = "#8f8a7d";
const SEA = "#2f6f9f";
/** Repositories whose newest ship lies off the town. */
const MOORED = 4;
const SKIES = {
  day: { sky: "#8fc7ea", grass: "#5c9a48", cloud: "#ffffffdd" },
  dusk: { sky: "#e2a27c", grass: "#4d7f45", cloud: "#ffe2c8cc" },
  night: { sky: "#1b2547", grass: "#2f5a3a", cloud: "#6b7aa0aa" },
};
const WORDS = {
  clear: "Clear",
  cloudy: "Cloudy",
  rain: "Rain",
  snow: "Snow",
  fog: "Fog",
  storm: "Storm",
  wind: "Windy",
};

/** The weather World has, and this computer's clock for the light. */
export function skyNow(weather, hour) {
  const now = weather?.state === "available" ? weather.current : null;
  const dusk = hour >= 18 && hour < 20;
  const day = now ? now.isDay : hour >= 7 && hour < 20;
  return {
    light: day ? (dusk ? "dusk" : "day") : "night",
    condition: now?.condition ?? "clear",
    words: now
      ? `${WORDS[now.condition] ?? ""} ${Math.round(now.temperatureC)}°`.trim()
      : "",
  };
}

/** A place's count on each host, as World's own buildings show it. */
export function perHost(machines, place) {
  const counts = machines.flatMap((host) =>
    list(host.sections)
      .filter((one) => one.place === place && one.count !== null)
      .map((one) => ({ host: host.name, count: one.count })),
  );
  if (counts.length === 1) return many(counts[0].count);
  return counts.map((one) => `${one.host} ${many(one.count)}`).join(", ");
}

/** The smallest the town is drawn to keep its longest row on one street. */
const SMALLEST = 0.75;

/**
 * World's plan with this window's buildings on it: each row's streets, as many
 * plots to a street as `width` holds, and the places along the edge. The whole
 * town is drawn a little smaller when that keeps every row whole. `lots`
 * has the buildings of each place World names; one it does not know, or that
 * has none, takes no room. Without a plan they all share one row.
 */
export function streets(plan, lots, width) {
  const of = (places) => list(places).flatMap((place) => lots[place] ?? []);
  const rows = plan?.rows ?? [{ places: Object.keys(lots) }];
  const total = (all, by) =>
    all.reduce((sum, one) => sum + plotWidth(one, by), 0);
  const longest = Math.max(
    1,
    ...rows.map((row) => total([...of(row.places), ...of(row.right)], 1)),
  );
  const fit = Math.min(1, width / longest);
  const scale = fit < SMALLEST ? 1 : fit;
  return {
    scale,
    edge: of(plan?.edge),
    streets: rows.flatMap((row) => {
      const right = of(row.right);
      // What stands at the right end stands on the row's first street.
      const lines = [{ middle: [], right }];
      for (const lot of of(row.places)) {
        const last = lines.at(-1);
        const room =
          width - total(last.right, scale) - total(last.middle, scale);
        if (last.middle.length && plotWidth(lot, scale) > room)
          lines.push({ middle: [lot], right: [] });
        else last.middle.push(lot);
      }
      return lines.filter((one) => one.middle.length + one.right.length);
    }),
  };
}

/** How long opening and closing a building slides, in ms. */
export const SLIDE = 260;
/** How soon the Town takes the keyboard again after asking for it. */
const KEYS_AGAIN_MS = 100;
/** The open building's name, over what it holds. */
const HEADER = 36;
/** At most this many found things are listed under Find. */
const FOUND = 6;
/** A Town narrower than this keeps Needs you folded until asked. */
const DRAWER_ROOM = 900;

export class Town extends Measured {
  first = 1400;
  /** The window's height until the app has told it. */
  tall = 800;

  /**
   * `open` is for pictures and tests only: the building the first look opens
   * instead of your agents' Office, or `false` for the closed street.
   */
  constructor({ open } = {}) {
    super();
    this.opens = open;
    // The open building's inside: one nested view, made in `init`, that
    // shows whichever building is open.
    this.inside = new Nested("inside");
    this.insideKey = null;
    this.sliding = false;
    this.card = new Nested("card");
    this.drawer = new Nested("needs");
  }

  feeds() {
    return [LS, WEATHER, PULLS, SHIPYARD, ...lanes()];
  }

  /** Made once per copy, outside drawing: focus, Find, and its nested pieces. */
  init(cx) {
    this.handle = cx.focus_handle();
    this.refocused = memory.refocus;
    this.find = InputState.new({
      placeholder: "Find an agent, room or building",
      value: memory.search,
    });
    this.find.on("change", (_event, cx) => {
      memory.search = this.find.value();
      cx.notify();
    });
    this.find.on("submit", (_event, cx) => {
      const first = this.found()[0];
      if (first) this.choose(first);
      cx.notify();
    });
    this.find.on("blur", () => {
      memory.searching = false;
    });
    // Its nested views are made here, in its own call, and live as long as it.
    this.inside.make(cx);
    this.card.make(cx);
    this.drawer.make(cx);
    // Each building's floor keeps its place across Herdr's own layout and
    // back. World's facts outlive this copy, so the Offices known now are the
    // ones a person scrolled before leaving.
    keepScrolls([
      ...FLOORS,
      ...(town()?.hosts ?? []).map((host) => streetOf(host.key)),
    ]);
    follow(cx, (cx) => this.heard(cx));
    this.heard(cx);
    // The app gives the keyboard to this copy with "focus" (`pane.go`).
    forever(cx, async () => {
      if ((await nextCommand()) === "focus") this.handle.focus();
    });
    if (memory.away) {
      // Back from Herdr's own layout: a terminal has one size everywhere, so
      // the dock's newest gets the keyboard once, and is drawn here again.
      memory.away = false;
      const last = openDesks(layout()).at(-1);
      if (last) run("pane.focus", { terminal: last });
    }
    if (memory.searching) this.find.focus();
    // A docked terminal's Close takes the keyboard back as its block goes,
    // after the Town has taken it: the Town takes it once more, in its own call.
    cx.timer.every(KEYS_AGAIN_MS, () => {
      if (!this.wantsKeys) return;
      this.wantsKeys = false;
      this.takeKeys();
    });
  }

  /** The keyboard comes here while the Town is on show and Find is closed. */
  takeKeys() {
    if (showing() === "town" && !memory.searching) this.handle.focus();
  }

  /** The first look opens the Office with your agents in it. */
  tick() {
    const hosts = town()?.hosts;
    if (!hosts) return;
    // An Office World tells of after this copy started (the first reply comes
    // after `init`, say) gets its kept handle here, in its own call, before it
    // is first drawn and scrolled.
    keepScrolls(
      hosts
        .map((host) => streetOf(host.key))
        .filter((id) => !memory.floors[id]),
    );
    if (memory.started) return;
    memory.started = true;
    const first = this.opens === undefined ? yourOffice() : this.opens;
    const office = first ? lotOf(first) : null;
    if (office && memory.open === null) {
      memory.open = office;
      told();
    }
  }

  /** The window's memory changed: the open building, the keyboard, the card. */
  heard(cx) {
    if (memory.refocus !== this.refocused) {
      this.refocused = memory.refocus;
      this.wantsKeys = true;
      this.takeKeys();
    }
    if (memory.open !== this.insideKey) {
      this.insideKey = memory.open;
      this.slideNow(cx);
    }
  }

  /** Everything slides while a building opens or closes; desks are drawn simply. */
  slideNow(cx) {
    this.sliding = true;
    memory.moving = true;
    this.slides = (this.slides ?? 0) + 1;
    const mine = this.slides;
    cx.timer.after(SLIDE + 40, (cx) => {
      if (mine !== this.slides) return;
      this.sliding = false;
      memory.moving = false;
      cx.notify();
    });
  }

  render() {
    const sky = skyNow(
      got(WEATHER).reply?.weather,
      new Date(clock.now()).getHours(),
    );
    const light = SKIES[sky.light];
    const page = dragging(v_flex().id("town-page").size_full().bg(light.grass));
    if (this.handle)
      page
        .track_focus(this.handle)
        .on_key_down((event, cx) => this.key(event, cx))
        .on_mouse_down("left", () => {
          if (!memory.searching) this.handle.focus();
        });
    return framed(page, { needs: [LS], feeds: this.feeds() }, () =>
      this.ground(sky, light),
    );
  }

  key(event, cx) {
    // Keys from a text field inside the Town (Find, or a building's own
    // search) reach it too: while anything but the Town has the keyboard, its
    // letters are typed there, and Escape only gives the keyboard back.
    const typing = !this.handle.is_focused();
    const id = actionOf(event, typing);
    if (!id) return;
    cx.stop_propagation();
    if (id === "play.back" && typing && !memory.searching) {
      this.handle.focus();
      return;
    }
    if (id === "town.next") step(1);
    else if (id === "town.previous") step(-1);
    else if (id === "play.back") {
      back();
      if (!memory.searching) this.handle.focus();
    } else if (id === "play.find") {
      memory.searching = true;
      this.find.focus();
    } else if (id === "play.open") openIt(current(), cx);
    else act(id.slice("play.".length), cx);
    cx.notify();
  }

  ground(sky, light) {
    // Out by itself when someone waits and the Town is wide enough to spare
    // it. The streets keep left of it, so it covers no building.
    const drawer =
      waiting().length > 0 && (memory.drawer ?? this.width >= DRAWER_ROOM);
    const over = mover();
    const width = this.width - (drawer ? DRAWER : 0);
    const view = { width, height: this.tall };
    const narrow = width < NARROW;
    const whole = townPlan();
    const edged = !narrow && list(whole?.edge).length > 0;
    // A narrow town has no right side: what stands there joins its row, and
    // the edge is a last street.
    const plan =
      whole && narrow
        ? {
            rows: [...list(whole.rows), { places: whole.edge }].map((row) => ({
              places: [...list(row.places), ...list(row.right)],
            })),
          }
        : whole;
    const laid = streets(plan, this.lots(town()), width - (edged ? EDGE : 0));
    const map = layOut(laid, width);
    const placed =
      memory.open && map.lots.find((one) => one.lot.key === memory.open);
    const opening = placed ? openingOf(placed, view, narrow) : null;
    const now = placeAll(map, opening, view, memory.scroll.town ?? 0);
    const slide = (el) =>
      this.sliding
        ? el
            .transition("left", SLIDE)
            .transition("top", SLIDE)
            .transition("width", SLIDE)
            .transition("height", SLIDE)
        : el;
    const box = (el, one, h) =>
      slide(
        at(el, one.x, one.y)
          .w(one.w)
          .h(h ?? one.h),
      );
    return (
      div()
        .id("town")
        .relative()
        .size_full()
        .overflow_hidden()
        .on_size_change((size, cx) => {
          const zoom = settings()?.zoom || 1;
          if (
            Math.abs(size.width - this.told) < 8 &&
            Math.abs(size.height / zoom - this.tall) < 8
          )
            return;
          this.told = size.width;
          this.tall = size.height / zoom;
          cx.notify();
        })
        .on_scroll_wheel((event, cx) => {
          if (opening) return;
          const most = Math.max(0, map.height - view.height);
          const next = Math.max(
            0,
            Math.min(most, (memory.scroll.town ?? 0) - event.delta.y),
          );
          if (next === memory.scroll.town) return;
          memory.scroll.town = next;
          cx.notify();
        })
        // Open grass only clears the selection.
        .on_click(() => select(null))
        .child(box(this.sky(sky, light, now.sky.w).id("sky"), now.sky, SKY))
        .children(
          now.greens.map((one, k) =>
            box(
              this.green(one.row, k).id(`green-${k}`),
              { ...one, y: one.y - SIGN - 64 },
              64,
            ),
          ),
        )
        .children(
          now.roads.map((one) =>
            box(this.road().id(`road-${one.row}`), one, ROAD_H),
          ),
        )
        .when(Boolean(now.sea), (el) =>
          el.child(box(this.sea(map.harbour - SKY).id("sea"), now.sea)),
        )
        .children(
          now.lots.map((one) =>
            box(
              this.lot(one.lot, typeof one.row === "number" ? laid.scale : 1),
              one,
            ),
          ),
        )
        .when(Boolean(now.open), (el) =>
          el.child(box(this.opened(placed.lot), now.open)),
        )
        .when(memory.searching || memory.search !== "", (el) =>
          el.child(this.finder()),
        )
        .when(drawer, (el) =>
          el.child(
            div()
              .absolute()
              .right(0)
              .top(0)
              .bottom(0)
              .w(DRAWER)
              .child(this.drawer.entity ?? div()),
          ),
        )
        .when(waiting().length > 0, (el) => el.child(this.drawerTab(drawer)))
        .child(
          h_flex()
            .absolute()
            .left(0)
            .right(drawer ? DRAWER : 0)
            .bottom(12)
            .justify_center()
            .child(this.card.entity ?? div()),
        )
        // Moving a desk: its list of rooms, its question, or a lifted desk's line.
        .when(Boolean(over), (el) => el.child(over))
    );
  }

  /** A building open in place: its name on top, what it holds below. */
  opened(one) {
    const { key, name, picture, roof } = one;
    const [house, w, h] = picture;
    return v_flex()
      .id(`lot-${key}`)
      .rounded(6)
      .overflow_hidden()
      .border(3)
      .border_color(roof ? shade(roof, -0.3) : C.outline)
      .bg("#17120e")
      .shadow_lg()
      .on_click((_event, cx) => cx.stop_propagation())
      .child(
        h_flex()
          .id(`close-${key}`)
          .flex_none()
          .h(HEADER)
          .px(12)
          .gap(10)
          .items_center()
          .cursor_pointer()
          .bg(roof ? shade(roof, -0.25) : C.woodDark)
          .hover((s) => s.bg(C.wood))
          .tooltip("Close it (Esc)")
          .on_click((_event, cx) => {
            cx.stop_propagation();
            select(null);
            closePlace();
          })
          .child(
            div().text_size(14).font_semibold().text_color(C.cream).child(name),
          )
          .when(one.needs > 0, (el) => el.child(this.needs(one.needs)))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(12)
              .text_color(C.paperDim)
              .child(one.line ?? ""),
          )
          .child(div().text_size(12).text_color(C.dim).child("Esc closes")),
      )
      .child(
        div()
          .flex_1()
          .min_h(0)
          .w_full()
          // While it grows, only its picture: the inside comes when it stands.
          .child(
            this.sliding || !this.insideKey
              ? v_flex()
                  .size_full()
                  .items_center()
                  .justify_center()
                  .child(pixel(house, w, h, 1))
              : this.inside.entity,
          ),
      );
  }

  /** Who and what Find knows by what was typed: agents, rooms, then buildings. */
  found() {
    const words = memory.search.trim().toLowerCase();
    const view = town();
    if (!words || !view) return [];
    const has = (name) =>
      String(name ?? "")
        .toLowerCase()
        .includes(words);
    const lots = this.lots(view);
    return [
      ...view.people
        .filter((one) => has(one.name))
        .map((agent) => ({ agent, name: agent.name })),
      ...view.hosts.flatMap((host) =>
        host.rooms
          .filter((room) => has(room.name))
          .map((room) => ({ room, host, name: room.name })),
      ),
      ...[
        ...lots.hosts,
        ...Object.values(lots).filter((one) => !Array.isArray(one)),
      ]
        .filter((one) => has(one.name))
        .map((lot) => ({ lot, name: lot.name })),
    ].slice(0, FOUND);
  }

  choose(one) {
    if (one.agent) visit(one.agent);
    else if (one.room) {
      openPlace(`office-${one.host.key}`);
      select({
        kind: "room",
        key: one.room.key,
        connectionId: one.room.connection,
        generation: one.room.generation,
      });
    } else openPlace(one.lot.key);
    memory.searching = false;
    this.handle.focus();
  }

  finder() {
    const found = this.found();
    return v_flex()
      .id("find")
      .absolute()
      .left(12)
      .top(12)
      .w(300)
      .p(8)
      .gap(4)
      .rounded(6)
      .bg("#211a15f2")
      .border(2)
      .border_color(C.outline)
      .on_click((_event, cx) => cx.stop_propagation())
      .child(searchBox(this.find, 282))
      .children(
        found.map((one, k) =>
          h_flex()
            .id(`found-${k}`)
            .px(6)
            .py(3)
            .gap(6)
            .rounded(3)
            .cursor_pointer()
            .hover((s) => s.bg(C.wood))
            .on_click((_event, cx) => {
              this.choose(one);
              cx.notify();
            })
            .child(
              div()
                .text_size(11)
                .text_color(C.dim)
                .child(one.agent ? "agent" : one.room ? "room" : "building"),
            )
            .child(
              div()
                .truncate()
                .text_size(12)
                .text_color(C.cream)
                .child(one.name),
            ),
        ),
      )
      .when(!found.length && memory.search.trim() !== "", (el) =>
        el.child(
          div()
            .px(6)
            .text_size(12)
            .text_color(C.dim)
            .child("Nothing by that name."),
        ),
      );
  }

  /** The drawer's fold: Needs you shows or hides. */
  drawerTab(open) {
    return div()
      .id("needs-fold")
      .absolute()
      .right(open ? DRAWER : 0)
      .top(SKY + 8)
      .px(6)
      .py(8)
      .rounded_l(6)
      .cursor_pointer()
      .bg(C.blocked)
      .text_size(12)
      .font_semibold()
      .text_color(C.ink)
      .tooltip(open ? "Hide Needs you" : "Show who needs you")
      .on_click((_event, cx) => {
        cx.stop_propagation();
        memory.drawer = !open;
        told();
      })
      .child(open ? "›" : `!${waiting().length}`);
  }

  sky({ light, condition, words }, { sky, cloud }, width) {
    const clouds = { clear: 1, wind: 2, cloudy: 5 }[condition] ?? 4;
    const puff = (x, y) =>
      at(div(), x, y)
        .w(92)
        .h(22)
        .child(at(div(), 0, 10).w(92).h(12).rounded(6).bg(cloud))
        .child(at(div(), 20, 2).w(44).h(16).rounded(8).bg(cloud));
    const wide = Math.max(1900, width);
    const box = div().overflow_hidden().bg(sky);
    if (light === "night")
      for (let k = 0; k < 40; k += 1)
        box.child(
          at(div(), (k * 397) % wide, (k * 53) % 58)
            .w(2)
            .h(2)
            .bg("#fff6d8bb"),
        );
    for (let k = 0; k < clouds; k += 1)
      box.child(puff(230 + k * 290, 8 + ((k * 17) % 30)));
    if (["rain", "storm", "snow"].includes(condition))
      for (let k = 0; k < 90; k += 1)
        box.child(
          at(div(), (k * 211) % wide, 26 + ((k * 37) % 48))
            .w(2)
            .h(condition === "snow" ? 2 : 8)
            .bg(condition === "snow" ? "#ffffffdd" : "#dbe9ff99"),
        );
    return box
      .child(settingsLink("town").absolute().right(14).top(24))
      .child(at(dot(light === "night" ? "#f4ecd6" : "#ffd166", 34), 40, 14))
      .when(Boolean(words), (el) =>
        el.child(
          at(div(), 88, 22)
            .text_size(13)
            .font_semibold()
            .text_color(light === "night" ? C.cream : C.ink)
            .child(words),
        ),
      );
  }

  /** The buildings of each place in World's plan, with their signs. */
  lots(view) {
    const { hosts, machines } = view;
    const need = (place) =>
      machines
        .flatMap((host) => host.sections)
        .filter((one) => one.place === place)
        .reduce((sum, one) => sum + (one.needs_you ?? 0), 0);
    const pulls = got(PULLS).reply?.result;
    const open = list(pulls?.projects).reduce((sum, one) => sum + one.open, 0);
    const place = (id, name, line, picture, needs = need(id)) => ({
      id,
      key: id,
      name,
      line,
      picture,
      needs,
    });
    const harbour = piers();
    const projects = sailing(got(SHIPYARD).reply, harbour);
    return {
      hosts: hosts.map((host) => {
        const people = host.rooms.flatMap((room) => room.agents);
        return {
          id: "office",
          key: `office-${host.key}`,
          name: host.name,
          line: host.live
            ? `${plural(people.length, "agent")} in ${plural(host.rooms.length, "room")}${host.away ? `, ${host.away} not reachable` : ""}`
            : "not reachable",
          picture: [`house-office${host.theme.number}`, 200, 104],
          roof: host.theme.roof,
          needs: host.needs,
          dim: !host.live,
        };
      }),
      post: place(
        "post",
        "Post office",
        `${many(view.needsYou)} for you, ${many(view.finished)} finished`,
        ["house-post", 192, 96],
        view.needsYou,
      ),
      center: place("center", "City hall", "what the town used", [
        "house-center",
        224,
        240,
      ]),
      university: place(
        "university",
        "University",
        `ready to hire: ${perHost(machines, "university") || "none read"}`,
        ["house-university", 256, 192],
      ),
      library: place("library", "Library", "what your agents read", [
        "house-library",
        192,
        96,
      ]),
      observatory: place("observatory", "Observatory", "limits and pace", [
        "house-observatory",
        160,
        192,
      ]),
      apartments: place(
        "apartments",
        "Apartments",
        `finished: ${perHost(machines, "apartments") || "none read"}`,
        ["house-apartments", 128, 96],
      ),
      warehouse: place(
        "warehouse",
        "Warehouse",
        open || (pulls?.github?.state === "connected" && !pulls.refreshing)
          ? plural(open, "open pull request")
          : "pull requests",
        ["house-warehouse", 192, 96],
        0,
      ),
      shipyard: place(
        "shipyard",
        "Shipyard",
        // The harbour of World's own Town counts the projects with a release.
        projects,
        ["house-shipyard", 176, 96],
        0,
      ),
    };
  }

  /** The trees and shrubs between plots. */
  green(row, k) {
    return h_flex()
      .overflow_hidden()
      .justify_around()
      .children(
        PLANTS.map((_, n) =>
          pixel(PLANTS[(Number(row) + k + n) % 4], 48, 64, 1),
        ),
      );
  }

  road() {
    return div()
      .overflow_hidden()
      .bg(ROAD)
      .border_t(3)
      .border_color("#b7b09c")
      .child(
        h_flex()
          .absolute()
          .left(8)
          .top(9)
          .gap(18)
          .children(
            Array.from({ length: 80 }, () =>
              div().flex_none().w(20).h(3).bg("#e9dfb8"),
            ),
          ),
      );
  }

  /** The town's right edge: a promenade and open water; ships moor under its places. */
  sea(harbour) {
    const moored = piers()
      .filter((one) => one.ships.length)
      .slice(0, MOORED);
    return div()
      .overflow_hidden()
      .bg(SEA)
      .border_l(10)
      .border_color("#b7b09c")
      .children(
        Array.from({ length: 34 }, (_, n) =>
          at(div(), (n * 83) % 190, 20 + n * 41)
            .w(12 + ((n * 7) % 14))
            .h(2)
            .bg("#7fb3d966"),
        ),
      )
      .child(
        v_flex()
          .absolute()
          .left(0)
          .right(0)
          .top(harbour)
          .children(
            moored.map((one) =>
              v_flex()
                .id(`moored-${one.repo}`)
                .flex_none()
                .w_full()
                .py(8)
                .items_center()
                .cursor_pointer()
                .hover((s) => s.bg("#ffffff14"))
                .tooltip(
                  `${one.repo}\n${one.old ? "GitHub out of date" : one.health}`,
                )
                .on_click((_event, cx) => {
                  cx.stop_propagation();
                  goTo("shipyard");
                })
                .child(shipOf(one.ships[0]))
                .child(
                  div()
                    .max_w(190)
                    .truncate()
                    .px(6)
                    .bg(SEA)
                    .text_size(12)
                    .font_semibold()
                    .text_color(C.cream)
                    .child(`${one.repo.split("/").at(-1)} ${one.ships[0].tag}`),
                ),
            ),
          ),
      );
  }

  /** How many in a building need you. */
  needs(count) {
    return div()
      .px(6)
      .rounded(8)
      .bg(C.blocked)
      .text_size(11)
      .font_semibold()
      .text_color(C.ink)
      .child(`!${count}`);
  }

  /** A building on its plot, over its sign. */
  lot(one, scale) {
    const { key, name, line, picture, needs, dim, roof } = one;
    const [house, w, h] = picture;
    const width = plotWidth(one, scale);
    return v_flex()
      .id(`lot-${key}`)
      .flex_none()
      .w(width)
      .justify_end()
      .items_center()
      .cursor_pointer()
      .hover((s) => s.bg("#ffffff14"))
      .tooltip(`Open ${name}`)
      .on_click((_event, cx) => {
        cx.stop_propagation();
        openPlace(key);
      })
      .child(
        div()
          .relative()
          .flex_none()
          .w(w * scale)
          .h(h * scale)
          .when(Boolean(dim), (el) => el.opacity(0.55))
          // An office's roof, in the colour World gives its host.
          .when(Boolean(roof), (el) =>
            el.child(
              svg(art("house-office-roof"))
                .absolute()
                .left(0)
                .top(0)
                .w(w * scale)
                .h(h * scale)
                .text_color(roof),
            ),
          )
          .child(at(pixel(house, w, h, scale), 0, 0)),
      )
      .child(
        v_flex()
          .h(SIGN)
          .pt(6)
          .items_center()
          .child(
            v_flex()
              .max_w(width - 8)
              .px(10)
              .py(5)
              .items_center()
              .rounded(3)
              .bg("#5a3d28")
              .border(2)
              .border_color(roof ? shade(roof, 0.1) : "#2a1c12")
              .child(
                h_flex()
                  .gap(8)
                  .items_center()
                  .child(
                    div()
                      .text_size(14)
                      .font_semibold()
                      .text_color(C.cream)
                      .child(name),
                  )
                  .when(needs > 0, (el) => el.child(this.needs(needs))),
              )
              .child(
                div()
                  .max_w_full()
                  .text_center()
                  .max_h(34)
                  .overflow_hidden()
                  .text_size(12)
                  .text_color(C.paperDim)
                  .child(line),
              ),
          ),
      );
  }
}
