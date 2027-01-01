// World's Shipyard: a pier for every repository open in World's rooms that has a
// release, with its releases as ships, main's checks in the lighthouse and what
// waits to sail, then the Worlds running on this computer. It only reads.
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clock } from "./clock.js";
import { C, plural, span } from "./colours.js";
import { goTo } from "./desks.js";
import { feed, got, state } from "./feeds.js";
import { Measured, NARROW, art, dot, floor, hall, quiet } from "./kit.js";
import {
  catalogReply,
  instances,
  lane,
  misses,
  named,
  pipelines,
  projectReply,
  pullsReply,
  unread,
  unreleased,
} from "./warehouse-model.js";

export const SHIPYARD = {
  ...feed(["shipyard", "list", "--json"], 120_000, catalogReply),
  soon: (reply) => reply.releasedPending === true || reply.pending > 0,
};
export const PULLS = {
  ...feed(["pulls", "--json"], 60_000, pullsReply),
  soon: (reply) => reply.result.refreshing,
};
const SHIPS = 5;
const SEA = "#2f6f9f";
const FOAM = "#d6e6ff";
export const LAMPS = {
  ready: "#3fae5c",
  failing: "#d4252b",
  waiting: "#e3aa3a",
  unknown: "#9aa0a8",
};
const shows = new Map();
export const showOf = (repo) => {
  if (!shows.has(repo))
    shows.set(repo, {
      ...feed(["shipyard", "show", repo, "--json"], 300_000, projectReply),
      soon: (reply) => reply.refreshing && !reply.data?.releases?.items?.length,
      few: true,
    });
  return shows.get(repo);
};

/** The pipelines a building shows, each its own read. */
export const lanes = () => {
  const { reply: catalog, readAt } = got(SHIPYARD);
  return pipelines(catalog).map((repo) => {
    const one = showOf(repo);
    const record = got(one);
    // Read before its first release: once more for each newer catalog.
    if (misses(repo, record.reply, catalog) && record.readAt < readAt)
      record.nextAt = 0;
    return one;
  });
};
/** Their repositories in World's order, each with what its read holds. */
export const piers = () =>
  pipelines(got(SHIPYARD).reply).map((repo) =>
    lane(repo, got(showOf(repo)), got(SHIPYARD)),
  );

export const shipOf = (ship) =>
  image(art(ship.channel === "stable" ? "ship" : "ship-next"))
    .flex_none()
    .w(68)
    .h(52);

export class Shipyard extends Measured {
  feeds() {
    return [SHIPYARD, PULLS, ...lanes()];
  }

  render() {
    return hall(
      {
        name: "SHIPYARD",
        place: "shipyard",
        wall: ["band-shipyard", 368, 40],
        ground: SEA,
        needs: [SHIPYARD],
        feeds: this.feeds(),
      },
      (yard) => {
        const all = piers();
        const running = instances(yard);
        const calm = (one) =>
          one.state === "open" && one.idle && !one.ships.length;
        const { github } = got(PULLS).reply?.result ?? {};
        const off = github && github.state !== "connected";
        const empty = [
          ...all.filter(calm).map((one) => one.repo),
          ...unreleased(yard),
        ];
        const quay = floor("harbour", [
          unread(yard) ? quiet(unread(yard)) : null,
          yard.repositories.length || unread(yard)
            ? null
            : quiet("No room in World is open on a GitHub repository."),
          off ? quiet(`GitHub: ${github.detail}`) : null,
          !off &&
          !all.length &&
          yard.repositories.length &&
          !yard.releasedPending
            ? quiet("World lists no release of these repositories now.")
            : null,
          yard.releasedPending
            ? quiet("World is asking GitHub which repositories have releases…")
            : null,
          ...all.filter((one) => !calm(one)).map((one) => this.pier(one)),
          empty.length ? quiet(`No release yet: ${named(empty)}`) : null,
          running.length ? this.dock(running) : null,
        ]);
        return this.measured(div().size_full()).child(quay);
      },
    );
  }

  /** A repository's pier: its board, then its releases, the newest first. */
  pier(one) {
    const box = this.width < NARROW ? v_flex() : h_flex().items_stretch();
    return box
      .flex_none()
      .w_full()
      .rounded(3)
      .overflow_hidden()
      .border(3)
      .border_color(C.outline)
      .bg("#28618d")
      .child(this.board(one))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .justify_end()
          .child(
            h_flex()
              .w_full()
              .flex_wrap()
              .px(14)
              .pt(10)
              .gap(18)
              .items_end()
              .children(
                one.ships.slice(0, SHIPS).map((ship) => this.ship(one, ship)),
              )
              .when(one.ships.length === 0, (el) =>
                el.child(
                  div()
                    .pb(10)
                    .text_size(12)
                    .text_color(FOAM)
                    .child(one.note ?? "No release yet."),
                ),
              ),
          )
          .child(
            div()
              .flex_none()
              .w_full()
              .h(12)
              .bg("#9b6a3f")
              .border_t(2)
              .border_color("#c8915a"),
          ),
      );
  }

  board(one) {
    const waiting = one.crates.length;
    return v_flex()
      .id(`pier-${one.repo}`)
      .flex_none()
      .px(14)
      .py(10)
      .gap(5)
      .bg("#6e4a2e")
      .when(this.width < NARROW, (el) => el.w_full().border_b(3))
      .when(this.width >= NARROW, (el) => el.w(290).border_r(3))
      .border_color(C.outline)
      .child(
        div()
          .w_full()
          .truncate()
          .text_size(14)
          .font_semibold()
          .text_color(C.cream)
          .child(one.repo),
      )
      .when(Boolean(one.old), (el) =>
        el.child(
          div().text_size(12).text_color(C.gold).child("GitHub out of date"),
        ),
      )
      .when(Boolean(one.lamp), (el) =>
        el
          .child(
            h_flex()
              .id(`main-${one.repo}`)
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
              .child(dot(LAMPS[one.lamp], 10))
              .child(one.health),
          )
          .child(
            div()
              .id(`waiting-${one.repo}`)
              .cursor_pointer()
              .text_size(12)
              .text_color(C.text)
              .hover((s) => s.text_color(C.gold))
              .tooltip("See them in the Warehouse")
              .on_click((_event, cx) => {
                goTo("warehouse");
                cx.notify();
              })
              .child(
                waiting
                  ? `${plural(waiting, "crate")}${one.complete ? "" : " or more"} waiting to sail`
                  : (one.note ?? "Nothing waiting to sail"),
              ),
          ),
      );
  }

  ship(one, ship) {
    return v_flex()
      .id(`ship-${one.repo}-${ship.id}`)
      .items_center()
      .px(8)
      .rounded(3)
      .cursor_pointer()
      .hover((s) => s.bg("#1f5078"))
      .tooltip(`${ship.tag}\nOpen this release on GitHub`)
      .on_click((_event, cx) => {
        if (!state.example) cx.open_url(ship.url);
      })
      .child(
        div()
          .max_w(150)
          .truncate()
          .text_size(13)
          .font_semibold()
          .text_color(C.cream)
          .child(ship.tag),
      )
      .child(
        div()
          .text_size(11)
          .text_color(FOAM)
          .child(
            `${ship.channel === "stable" ? "" : "pre-release, "}${span(clock.now() - ship.publishedAt)} ago`,
          ),
      )
      .child(shipOf(ship));
  }

  /** World itself, running on this computer. */
  dock(running) {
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
            running.map((one) =>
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
                        ? `port ${one.port}, up ${span(clock.now() - one.startedAt)}`
                        : `port ${one.port}, not answering`,
                    ),
                ),
            ),
          ),
      );
  }
}
