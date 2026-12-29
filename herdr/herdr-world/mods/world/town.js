// Town's street: every building World has, as its Town draws it, with what is
// going on inside on its sign. A click goes in.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C, list, many, plural, shade } from "./colours.js";
import { goTo } from "./desks.js";
import { LS, town } from "./facts.js";
import { feed, got } from "./feeds.js";
import { at, dot, framed, pixel } from "./kit.js";
import { PULLS } from "./warehouse.js";

export const WEATHER = feed(["weather", "--json"], 600_000, (reply) =>
  Boolean(reply.weather),
);
const PLANTS = ["tree0", "shrub", "pine", "tree1"];
const ROAD = "#8f8a7d";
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
export function perHost(hosts, place) {
  const counts = hosts.flatMap((host) =>
    list(host.sections)
      .filter((one) => one.place === place && one.count !== null)
      .map((one) => ({ host: host.name, count: one.count })),
  );
  if (counts.length === 1) return many(counts[0].count);
  return counts.map((one) => `${one.host} ${many(one.count)}`).join(", ");
}

export class Town {
  feeds() {
    return [LS, WEATHER, PULLS];
  }

  render() {
    const sky = skyNow(got(WEATHER).reply?.weather, new Date().getHours());
    const light = SKIES[sky.light];
    const page = v_flex().size_full().bg(light.grass);
    return framed(page, { needs: [LS], feeds: this.feeds() }, () =>
      v_flex()
        .id("town")
        .size_full()
        .overflow_y_scrollbar()
        .child(this.sky(sky, light))
        .child(
          h_flex()
            .w_full()
            .flex_wrap()
            .items_end()
            .children(this.lots(town()).map((lot, k) => this.lot(lot, k))),
        ),
    );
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

  /** Every building with its sign, the hosts' offices first. */
  lots(view) {
    const { hosts } = view;
    const need = (place) =>
      hosts
        .flatMap((host) => list(host.sections))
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
    return [
      ...hosts.map((host) => {
        const people = host.rooms.flatMap((room) => room.agents);
        return {
          id: "office",
          key: `office-${host.key}`,
          name: host.name,
          line: host.live
            ? `${plural(people.length, "agent")} in ${plural(host.rooms.length, "room")}`
            : "not reachable",
          picture: [`house-office${host.theme.number}`, 200, 104],
          roof: host.theme.roof,
          needs: host.queue.filter((one) => one.kind === "blocked").length,
          dim: !host.live,
        };
      }),
      place(
        "post",
        "Post office",
        `${many(view.needsYou)} for you, ${many(view.finished)} finished`,
        ["house-post", 192, 96],
        view.needsYou,
      ),
      place(
        "warehouse",
        "Warehouse",
        pulls ? plural(open, "open pull request") : "pull requests",
        ["house-warehouse", 192, 96],
        0,
      ),
      place("library", "Library", "what your agents read", [
        "house-library",
        192,
        96,
      ]),
      place(
        "university",
        "University",
        `ready to hire: ${perHost(hosts, "university") || "none read"}`,
        ["house-university", 256, 192],
      ),
      place("observatory", "Observatory", "limits and pace", [
        "house-observatory",
        160,
        192,
      ]),
      place(
        "apartments",
        "Apartments",
        `finished: ${perHost(hosts, "apartments") || "none read"}`,
        ["house-apartments", 128, 96],
      ),
      place("center", "City hall", "what the town used", [
        "house-center",
        224,
        240,
      ]),
    ];
  }

  /** A building on its plot; the plots' roads join into one street. */
  lot({ id, key, name, line, picture, needs, dim, roof }, k) {
    const [house, w, h] = picture;
    return v_flex()
      .id(`lot-${key}`)
      .flex_grow_1()
      .min_w(Math.max(w + 60, line.length > 34 ? 340 : 0))
      .items_center()
      .cursor_pointer()
      .hover((s) => s.bg("#ffffff14"))
      .tooltip(`Go into ${name}`)
      .on_click((_event, cx) => {
        goTo(id);
        cx.notify();
      })
      .child(
        h_flex()
          .pt(16)
          .items_end()
          .justify_center()
          .child(
            pixel(house, w, h, 1).when(Boolean(dim), (el) => el.opacity(0.55)),
          )
          .child(pixel(PLANTS[k % 4], 48, 64, 1)),
      )
      .child(
        v_flex()
          .mt(6)
          .mb(8)
          .max_w(330)
          .px(12)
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
                    .text_color(C.cream)
                    .child(`!${needs}`),
                ),
              ),
          )
          .child(
            div()
              .max_w_full()
              .truncate()
              .text_size(12)
              .text_color(C.paperDim)
              .child(line),
          ),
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
                Array.from({ length: 40 }, () =>
                  div().flex_none().w(20).h(3).bg("#e9dfb8"),
                ),
              ),
          ),
      );
  }
}
