// World's Warehouse: a storey for every repository open in World's rooms,
// with the merged work waiting for a release as crates on its shelf and the
// releases already out as ships. It only reads.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, props, window } from "herdr";
import {
  catalogReply,
  floors,
  instances,
  projectReply,
  storey,
} from "./model.js";
import { C, notice, span, strip, world } from "./world.js";
import { demoWarehouse } from "./demo.js";

const POLL_MS = 60_000;
/** World answers "still reading" at once, so look again soon. */
const SOON_MS = 6_000;
/** A read cut off by a layout change never ends; then start another. */
const GIVE_UP_MS = 45_000;
const TICK_MS = 2_000;
const AT_ONCE = 3;
const CRATES = 12;
const SHIPS = 3;
const art = (name) => `mods/world-warehouse/${name}.svg`;
const LAMPS = {
  ready: "#3fae5c",
  failing: "#d4252b",
  waiting: "#e3aa3a",
  unknown: "#9aa0a8",
};

export default class Warehouse extends View {
  init(_props, cx) {
    this.problem = { kind: "loading", detail: "" };
    this.storeys = null;
    this.running = [];
    this.all = {};
    this.example = false;
    this.busySince = 0;
    this.nextAt = 0;
    if (checking() || props()?.example) this.showExample();
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => {
      if (Date.now() >= this.nextAt) this.read(cx);
    });
    this.read(cx);
  }

  read(cx) {
    if (
      Date.now() - this.busySince < GIVE_UP_MS ||
      this.example ||
      window()?.visible === false
    )
      return;
    this.busySince = Date.now();
    cx.spawn(async (cx) => {
      try {
        await this.storeysFrom(cx);
      } finally {
        this.busySince = 0;
        const waiting = this.storeys?.some((one) => one.state === "reading");
        this.nextAt = Date.now() + (waiting ? SOON_MS : POLL_MS);
        cx.notify();
      }
    });
  }

  async storeysFrom(cx) {
    const { reply, problem } = await world(
      ["shipyard", "list", "--json"],
      catalogReply,
    );
    if (this.example) return;
    if (problem) {
      this.storeys = null;
      this.problem = problem;
      return;
    }
    this.running = instances(reply);
    const before = new Map((this.storeys ?? []).map((one) => [one.repo, one]));
    const known = (repo) =>
      before.get(repo) ?? storey({ repo, refreshing: true });
    this.storeys = reply.repositories.map(known);
    this.problem = null;
    cx.notify();
    const queue = [...reply.repositories.entries()];
    const work = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [place, repo] = next;
        const one = await world(
          ["shipyard", "show", repo, "--json"],
          projectReply,
        );
        if (this.example) return;
        const fresh = one.reply
          ? storey(one.reply)
          : storey({ repo, detail: one.problem.detail });
        // A repository being read again keeps what it last showed.
        if (fresh.state !== "reading" || !before.has(repo))
          this.storeys = this.storeys.with(place, fresh);
        cx.notify();
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
  }

  showExample() {
    const { projects, list } = demoWarehouse(Date.now());
    this.example = true;
    this.storeys = projects.map(storey);
    this.running = instances(list);
    this.problem = null;
  }

  // ── Drawing ─────────────────────────────────────────────────────────

  render() {
    const page = v_flex().size_full().bg("#2b2228").text_color(C.text);
    page.child(this.wall());
    if (this.example)
      page.child(
        strip("An example. None of this is yours.", "Close", (cx) => {
          this.example = false;
          this.storeys = null;
          this.running = [];
          this.problem = { kind: "loading", detail: "" };
          this.read(cx);
          cx.notify();
        }),
      );
    if (!this.storeys)
      return page.child(
        div()
          .flex_1()
          .min_h(0)
          .child(
            notice(this.problem, {
              again: (cx) => this.read(cx),
              example: (cx) => {
                this.showExample();
                cx.notify();
              },
            }),
          ),
      );
    const { stocked, bare } = floors(this.storeys);
    return page.child(
      v_flex()
        .id("loading-floor")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(16)
        .gap(16)
        .when(!this.storeys.length, (el) =>
          el.child(
            this.plain("No room in World is open on a GitHub repository."),
          ),
        )
        .children(stocked.map((one) => this.storey(one)))
        .when(bare.length > 0, (el) =>
          el.child(
            this.plain(
              `Nothing stored yet: ${bare.map((one) => one.repo).join(", ")}`,
            ),
          ),
        )
        .when(this.running.length > 0, (el) => el.child(this.dock())),
    );
  }

  plain(words) {
    return div().flex_none().text_size(13).text_color(C.dim).child(words);
  }

  wall() {
    return div()
      .relative()
      .flex_none()
      .w_full()
      .h(132)
      .overflow_hidden()
      .bg("#3b2a1c")
      .border_b(3)
      .border_color(C.outline)
      .child(
        h_flex()
          .absolute()
          .left(0)
          .top(0)
          .children(
            [0, 1, 2].map(() => image(art("wall")).flex_none().w(1380).h(132)),
          ),
      )
      .child(
        h_flex()
          .absolute()
          .left(0)
          .right(0)
          .bottom(16)
          .justify_center()
          .child(
            div()
              .px(18)
              .py(5)
              .bg("#8c3b32")
              .border(2)
              .border_color(C.outline)
              .text_color(C.cream)
              .text_size(15)
              .font_semibold()
              .child("WAREHOUSE"),
          ),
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
                  .children(crates.map((crate) => this.crate(one.repo, crate)))
                  .when(one.crates.length > CRATES, (el) =>
                    el.child(
                      this.link(
                        `more-${one.repo}`,
                        open
                          ? "Show fewer"
                          : `Show ${one.crates.length - CRATES} more`,
                        (cx) => {
                          this.all = { ...this.all, [one.repo]: !open };
                          cx.notify();
                        },
                      ),
                    ),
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
              if (!this.example && one.mainUrl) cx.open_url(one.mainUrl);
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
      .tooltip(`#${one.number} ${one.title}\nOpen on GitHub`)
      .on_click((_event, cx) => {
        if (!this.example) cx.open_url(one.url);
      })
      .child(image(art("crate-ready")).flex_none().w(32).h(26))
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
            div()
              .text_size(11)
              .text_color(C.inkDim)
              .child(`merged ${span(Date.now() - one.mergedAt)} ago`),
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
              if (!this.example) cx.open_url(ship.url);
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
          .child("World running on this computer"),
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
                .when(Boolean(one.url) && !this.example, (el) =>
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

  link(id, label, click) {
    return div()
      .id(id)
      .px(10)
      .py(6)
      .cursor_pointer()
      .text_size(12)
      .text_color(C.gold)
      .hover((s) => s.text_color(C.cream))
      .on_click((_event, cx) => click(cx))
      .child(label);
  }
}
