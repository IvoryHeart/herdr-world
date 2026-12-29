// World's Warehouse: a storey for every repository open in World's rooms, with
// its open pull requests in World's bays, the merged work waiting for a
// release, and the releases already out as ships. It only reads.
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C, span } from "./colours.js";
import { LS } from "./facts.js";
import { feed, got, state } from "./feeds.js";
import { art, floor, hall, link, quiet } from "./kit.js";
import {
  catalogReply,
  floors,
  instances,
  projectReply,
  pullsReply,
  storeys,
} from "./warehouse-model.js";

const SHIPYARD = feed(["shipyard", "list", "--json"], 120_000, catalogReply);
export const PULLS = {
  ...feed(["pulls", "--json"], 60_000, pullsReply),
  soon: (reply) => reply.result.refreshing,
};
const CRATES = 12;
const SHIPS = 3;
const LAMPS = {
  ready: "#3fae5c",
  failing: "#d4252b",
  waiting: "#e3aa3a",
  unknown: "#9aa0a8",
};
const CRATE_ART = {
  ready: "crate-ready",
  failing: "crate-failing",
  draft: "crate-draft",
};
const shows = new Map();
const showOf = (repo) => {
  if (!shows.has(repo))
    shows.set(repo, {
      ...feed(["shipyard", "show", repo, "--json"], 300_000, projectReply),
      soon: (reply) => reply.refreshing && !reply.data,
    });
  return shows.get(repo);
};

export class Warehouse {
  all = {};

  feeds() {
    const repos = got(SHIPYARD).reply?.repositories ?? [];
    return [LS, PULLS, SHIPYARD, ...repos.map(showOf)];
  }

  render() {
    return hall(
      {
        name: "WAREHOUSE",
        wall: ["band-warehouse", 460, 44],
        ground: "#2b2228",
        needs: [PULLS, SHIPYARD],
        feeds: this.feeds(),
      },
      (pulls, yard) => {
        const all = storeys(
          pulls.result,
          yard.repositories.map((repo) => [repo, got(showOf(repo))]),
        );
        const { stocked, bare } = floors(all);
        const { github, refreshing } = pulls.result;
        this.running = instances(yard);
        return floor("loading-floor", [
          github && github.state !== "connected"
            ? quiet(`GitHub: ${github.detail}`)
            : null,
          all.length
            ? null
            : quiet(
                refreshing
                  ? "World is reading GitHub…"
                  : "No room in World is open on a GitHub repository.",
              ),
          ...stocked.map((one) => this.storey(one)),
          bare.length
            ? quiet(
                `Nothing stored yet: ${bare.map((one) => one.repo).join(", ")}`,
              )
            : null,
          this.running.length ? this.dock() : null,
        ]);
      },
    );
  }

  /** The bays with something in them, in World's order. */
  bays(one) {
    return h_flex()
      .w_full()
      .flex_wrap()
      .items_start()
      .gap(12)
      .children(
        one.bays.map((bay) => {
          const key = `${one.repo} ${bay.id}`;
          const open = Boolean(this.all[key]);
          const crates = open ? bay.pulls : bay.pulls.slice(0, CRATES);
          // Small bays share a row; a full one takes its own.
          return v_flex()
            .flex_none()
            .max_w_full()
            .w(crates.length > 3 ? "100%" : crates.length * 296 - 10)
            .gap(6)
            .child(
              div()
                .text_size(12)
                .font_semibold()
                .text_color(C.gold)
                .child(`${bay.label} ${bay.pulls.length}`),
            )
            .child(
              h_flex()
                .w_full()
                .flex_wrap()
                .gap(10)
                .children(
                  crates.map((pull) =>
                    this.crate(one.repo, {
                      ...pull,
                      picture: pull.unknown
                        ? "crate-unknown"
                        : (CRATE_ART[bay.id] ?? "crate-waiting"),
                      note: pull.why,
                    }),
                  ),
                )
                .when(bay.pulls.length > CRATES, (el) =>
                  el.child(this.more(key, bay.pulls.length)),
                ),
            );
        }),
      );
  }

  more(key, count) {
    const open = Boolean(this.all[key]);
    return link(
      `more-${key}`,
      open ? "Show fewer" : `Show ${count - CRATES} more`,
      (cx) => {
        this.all = { ...this.all, [key]: !open };
        cx.notify();
      },
    );
  }

  storey(one) {
    const open = Boolean(this.all[one.repo]);
    const crates = open ? one.crates : one.crates.slice(0, CRATES);
    return v_flex()
      .flex_none()
      .w_full()
      .rounded(3)
      .overflow_hidden()
      .border(3)
      .border_color(C.outline)
      .bg("#4a3524")
      .child(this.signboard(one))
      .child(
        h_flex()
          .w_full()
          .items_stretch()
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .p(14)
              .gap(10)
              .when(one.bays.length > 0, (el) => el.child(this.bays(one)))
              .child(
                div()
                  .text_size(12)
                  .text_color(C.dim)
                  .child(this.shelfNote(one)),
              )
              .child(
                h_flex()
                  .w_full()
                  .flex_wrap()
                  .gap(10)
                  .children(
                    crates.map((crate) =>
                      this.crate(one.repo, {
                        ...crate,
                        picture: "crate-ready",
                        note: `merged ${span(Date.now() - crate.mergedAt)} ago`,
                      }),
                    ),
                  )
                  .when(one.crates.length > CRATES, (el) =>
                    el.child(this.more(one.repo, one.crates.length)),
                  ),
              ),
          )
          .when(one.ships.length > 0, (el) => el.child(this.harbour(one))),
      )
      .child(div().w_full().h(8).flex_none().bg("#9b6a3f"));
  }

  shelfNote(one) {
    if (one.state !== "open" || (one.note && !one.crates.length))
      return one.note;
    if (!one.crates.length)
      return `Everything merged is in ${one.baseline ?? "a release"}.`;
    const count = `${one.crates.length}${one.complete ? "" : " or more"} merged`;
    return `${count} since ${one.baseline ?? "the last release"}, waiting for the next one`;
  }

  signboard(one) {
    return h_flex()
      .flex_none()
      .w_full()
      .px(14)
      .py(8)
      .gap(10)
      .items_center()
      .bg("#6e4a2e")
      .border_b(3)
      .border_color(C.outline)
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(14)
          .font_semibold()
          .text_color(C.cream)
          .child(one.repo),
      )
      .when(Boolean(one.old), (el) =>
        el.child(
          div()
            .flex_none()
            .text_size(12)
            .text_color(C.gold)
            .child("GitHub out of date"),
        ),
      )
      .when(Boolean(one.lamp), (el) =>
        el.child(
          h_flex()
            .id(`main-${one.repo}`)
            .flex_none()
            .gap(6)
            .items_center()
            .cursor_pointer()
            .text_size(12)
            .text_color(C.text)
            .hover((s) => s.text_color(C.gold))
            .tooltip("Open main's checks on GitHub")
            .on_click((_event, cx) => {
              if (!state.example && one.mainUrl) cx.open_url(one.mainUrl);
            })
            .child(
              div()
                .w(10)
                .h(10)
                .rounded(5)
                .border(1)
                .border_color(C.outline)
                .bg(LAMPS[one.lamp]),
            )
            .child(one.health),
        ),
      );
  }

  /** A merged pull request in its crate, with a pasted paper label. */
  crate(repo, one) {
    return h_flex()
      .id(`crate-${repo}-${one.number}`)
      .w(286)
      .h(56)
      .flex_none()
      .items_center()
      .gap(8)
      .pl(6)
      .pr(4)
      .rounded(2)
      .bg("#c8915a")
      .border(2)
      .border_color("#2a1c12")
      .cursor_pointer()
      .hover((s) => s.bg("#dcae7a"))
      .tooltip(`#${one.number} ${one.title}\n${one.note}\nOpen on GitHub`)
      .on_click((_event, cx) => {
        if (!state.example) cx.open_url(one.url);
      })
      .child(image(art(one.picture)).flex_none().w(32).h(26))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .h(44)
          .px(8)
          .justify_center()
          .bg(C.paper)
          .border_b(2)
          .border_color("#d3c49b")
          .child(
            div()
              .truncate()
              .text_size(12)
              .font_semibold()
              .text_color(C.ink)
              .child(`#${one.number} ${one.title}`),
          )
          .child(
            div().truncate().text_size(11).text_color(C.inkDim).child(one.note),
          ),
      );
  }

  /** The releases already out: a ship each, the newest first. */
  harbour(one) {
    return v_flex()
      .flex_none()
      .w(310)
      .p(14)
      .gap(8)
      .bg("#1d3a5c")
      .border_l(3)
      .border_color(C.outline)
      .child(div().text_size(12).text_color("#b9d4ff").child("Shipped"))
      .children(
        one.ships.slice(0, SHIPS).map((ship) =>
          h_flex()
            .id(`ship-${one.repo}-${ship.id}`)
            .gap(10)
            .items_center()
            .rounded(3)
            .cursor_pointer()
            .hover((s) => s.bg("#2a4d77"))
            .tooltip("Open this release on GitHub")
            .on_click((_event, cx) => {
              if (!state.example) cx.open_url(ship.url);
            })
            .child(
              image(art(ship.channel === "stable" ? "ship" : "ship-next"))
                .flex_none()
                .w(68)
                .h(52),
            )
            .child(
              v_flex()
                .min_w(0)
                .child(
                  div()
                    .truncate()
                    .text_size(13)
                    .font_semibold()
                    .text_color(C.cream)
                    .child(ship.tag),
                )
                .child(
                  div()
                    .text_size(11)
                    .text_color("#b9d4ff")
                    .child(
                      `${ship.channel === "stable" ? "" : "pre-release, "}${span(Date.now() - ship.publishedAt)} ago`,
                    ),
                ),
            ),
        ),
      );
  }

  /** World itself, running on this computer. */
  dock() {
    return v_flex()
      .flex_none()
      .gap(8)
      .child(
        div()
          .text_size(13)
          .font_semibold()
          .text_color(C.text)
          .child("World running beside this one"),
      )
      .child(
        h_flex()
          .w_full()
          .flex_wrap()
          .gap(8)
          .children(
            this.running.map((one) =>
              h_flex()
                .id(`instance-${one.id}`)
                .px(12)
                .py(8)
                .gap(8)
                .items_center()
                .rounded(3)
                .bg("#3a3f4a")
                .border(2)
                .border_color(C.outline)
                .text_size(12)
                .when(Boolean(one.url) && !state.example, (el) =>
                  el
                    .cursor_pointer()
                    .hover((s) => s.bg("#4d5362"))
                    .tooltip("Open in your browser")
                    .on_click((_event, cx) => cx.open_url(one.url)),
                )
                .child(
                  div()
                    .w(8)
                    .h(8)
                    .rounded(4)
                    .bg(one.fresh ? LAMPS.ready : LAMPS.unknown),
                )
                .child(
                  div()
                    .font_semibold()
                    .child(
                      one.source ? "from source" : `release ${one.version}`,
                    ),
                )
                .child(
                  div()
                    .text_color(C.dim)
                    .child(
                      one.fresh
                        ? `port ${one.port}, up ${span(Date.now() - one.startedAt)}`
                        : `port ${one.port}, not answering`,
                    ),
                ),
            ),
          ),
      );
  }
}
