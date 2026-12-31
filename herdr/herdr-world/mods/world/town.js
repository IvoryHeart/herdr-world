// The town: every building World has, as its Town draws it and where World's
// own plan puts it (`ls`), with what is going on inside on its sign. A click
// goes in.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clock } from "./clock.js";
import { C, list, many, plural, shade } from "./colours.js";
import { goTo } from "./desks.js";
import { LS, town, townPlan } from "./facts.js";
import { feed, got } from "./feeds.js";
import {
  Measured,
  NARROW,
  art,
  at,
  dot,
  framed,
  pixel,
  settingsLink,
} from "./kit.js";
import { lanes, PULLS, piers, SHIPYARD, shipOf } from "./shipyard.js";
import { sailing } from "./warehouse-model.js";

export const WEATHER = feed(["weather", "--json"], 600_000, (reply) =>
  Boolean(reply.weather),
);
const PLANTS = ["tree0", "shrub", "pine", "tree1"];
const ROAD = "#8f8a7d";
const SEA = "#2f6f9f";
const EDGE = 216;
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

const PLOT = 16;
/** Room for a sign of two lines under its building. */
const SIGN = 84;
/** A plot is as wide as its building, or its sign when that says much. */
const plotWidth = ({ picture, line = "" }, scale) =>
  Math.floor(Math.max(picture[1] + PLOT, line.length > 30 ? 264 : 188) * scale);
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

export class Town extends Measured {
  first = 1400;

  feeds() {
    return [LS, WEATHER, PULLS, SHIPYARD, ...lanes()];
  }

  render() {
    const sky = skyNow(
      got(WEATHER).reply?.weather,
      new Date(clock.now()).getHours(),
    );
    const light = SKIES[sky.light];
    const page = v_flex().size_full().bg(light.grass);
    return framed(page, { needs: [LS], feeds: this.feeds() }, () => {
      const whole = townPlan();
      const edged = this.width >= NARROW && list(whole?.edge).length > 0;
      // A narrow town has no right side: what stands there joins its row, and
      // the edge is a last street.
      const plan =
        whole && this.width < NARROW
          ? {
              rows: [...list(whole.rows), { places: whole.edge }].map(
                (row) => ({
                  places: [...list(row.places), ...list(row.right)],
                }),
              ),
            }
          : whole;
      const {
        streets: lines,
        edge,
        scale,
      } = streets(plan, this.lots(town()), this.width - (edged ? EDGE : 0));
      return this.measured(v_flex().id("town"))
        .size_full()
        .overflow_y_scrollbar()
        .child(this.sky(sky, light))
        .child(
          h_flex()
            .flex_grow_1()
            .flex_shrink_0()
            .w_full()
            .items_stretch()
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .children(lines.map((line, k) => this.street(line, k, scale))),
            )
            .when(edge.length > 0, (el) => el.child(this.sea(edge))),
        );
    });
  }

  sky({ light, condition, words }, { sky, cloud }) {
    const clouds = { clear: 1, wind: 2, cloudy: 5 }[condition] ?? 4;
    const puff = (x, y) =>
      at(div(), x, y)
        .w(92)
        .h(22)
        .child(at(div(), 0, 10).w(92).h(12).rounded(6).bg(cloud))
        .child(at(div(), 20, 2).w(44).h(16).rounded(8).bg(cloud));
    const box = div()
      .relative()
      .flex_none()
      .w_full()
      .h(76)
      .overflow_hidden()
      .bg(sky);
    if (light === "night")
      for (let k = 0; k < 40; k += 1)
        box.child(
          at(div(), (k * 397) % 1900, (k * 53) % 58)
            .w(2)
            .h(2)
            .bg("#fff6d8bb"),
        );
    for (let k = 0; k < clouds; k += 1)
      box.child(puff(230 + k * 290, 8 + ((k * 17) % 30)));
    if (["rain", "storm", "snow"].includes(condition))
      for (let k = 0; k < 90; k += 1)
        box.child(
          at(div(), (k * 211) % 1900, 26 + ((k * 37) % 48))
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

  /** One street: its row's plots in the middle, its right end, and the road. */
  street({ middle, right }, k, scale) {
    const green = (side) =>
      h_flex()
        .flex_1()
        .min_w(0)
        .h(64)
        .mb(SIGN)
        .overflow_hidden()
        .justify_around()
        .children(
          PLANTS.map((_, n) => pixel(PLANTS[(k + n + side) % 4], 48, 64, 1)),
        );
    return v_flex()
      .flex_none()
      .w_full()
      .child(
        h_flex()
          .w_full()
          .pt(16)
          .items_end()
          .child(green(0))
          .children(middle.map((lot) => this.lot(lot, scale)))
          .child(green(1))
          .children(right.map((lot) => this.lot(lot, scale))),
      )
      .child(
        div()
          .relative()
          .w_full()
          .h(26)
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
          ),
      );
  }

  /** The town's right edge: a promenade, then open water with its places. */
  sea(places) {
    const moored = piers()
      .filter((one) => one.ships.length)
      .slice(0, MOORED);
    return v_flex()
      .relative()
      .flex_none()
      .w(EDGE)
      .pt(16)
      .items_center()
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
      .children(places.map((lot) => this.lot(lot, 1)))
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
              goTo("shipyard");
              cx.notify();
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
      );
  }

  /** A building on its plot, over its sign. */
  lot(one, scale) {
    const { id, key, name, line, picture, needs, dim, roof } = one;
    const [house, w, h] = picture;
    const width = plotWidth(one, scale);
    return v_flex()
      .id(`lot-${key}`)
      .flex_none()
      .w(width)
      .items_center()
      .cursor_pointer()
      .hover((s) => s.bg("#ffffff14"))
      .tooltip(`Go into ${name}`)
      .on_click((_event, cx) => {
        goTo(id);
        cx.notify();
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
                  .when(needs > 0, (el) =>
                    el.child(
                      div()
                        .px(6)
                        .rounded(8)
                        .bg(C.blocked)
                        .text_size(11)
                        .font_semibold()
                        .text_color(C.ink)
                        .child(`!${needs}`),
                    ),
                  ),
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
