// World's Observatory: how much of each harness's limits is used, whether the
// pace lasts to the reset, and who is at work. The verdicts are World's.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clock } from "./clock.js";
import { C, list, plural, span } from "./colours.js";
import { LS, harness, hostKey, hostName, onePerHost } from "./facts.js";
import { feed } from "./feeds.js";
import { counter, dot, floor, gauge, hall, heading, quiet } from "./kit.js";

export const usage = (window, by) =>
  feed(
    ["usage", "--window", window, "--group-by", by, "--json"],
    120_000,
    (reply) => Array.isArray(reply.result?.rows),
  );
const USAGE = usage("7d", "project");
const TONES = { good: "#5fcf7a", bad: "#ef7a6a", unknown: "#9fb0dc" };

const length = (minutes) =>
  minutes === null
    ? "Limit"
    : minutes >= 1440
      ? `${plural(Math.round(minutes / 1440), "day")}`
      : `${plural(Math.round(minutes / 60), "hour")}`;

/** A harness's setup: each configuration folder has limits of its own. */
const setup = (one) => `${one.harness}/${one.folder?.key ?? ""}`;

/** World's limits, one board for each setup of a harness on each host. */
export function boards(result) {
  const paces = list(result.paces);
  return list(result.limits).map((limit) => ({
    connection: limit.connection_id,
    harness: limit.harness,
    folder: limit.folder,
    stale: limit.state === "stale",
    note: limit.needs_sign_in
      ? "needs signing in"
      : limit.state === "available" || limit.state === "stale"
        ? ""
        : limit.reason || "not read",
    windows: paces.filter(
      (one) =>
        one.connection_id === limit.connection_id &&
        setup(one) === setup(limit),
    ),
  }));
}

const called = (one) =>
  [harness(one.harness).name, one.folder?.label].filter(Boolean).join(" · ");

export class Observatory {
  feeds() {
    return [LS, USAGE];
  }

  render() {
    return hall(
      {
        name: "OBSERVATORY",
        place: "observatory",
        wall: ["band-observatory", 368, 40],
        ground: "#10162c",
        needs: [USAGE],
        feeds: this.feeds(),
      },
      ({ result }) => {
        const every = boards(result);
        const all = [...new Set(every.map(setup))].flatMap((id) => {
          const rows = every.filter((one) => setup(one) === id);
          const each = (some) =>
            onePerHost("observatory", some, (one) => one.connection);
          const read = each(rows.filter((one) => one.windows.length));
          // A runtime with no reading never hides its host's other one.
          const hosts = new Set(read.map((one) => hostKey(one.connection)));
          return [
            ...read,
            ...each(rows.filter((one) => !hosts.has(hostKey(one.connection)))),
          ];
        });
        const read = all.filter((one) => one.windows.length);
        const unread = all.filter((one) => !one.windows.length);
        const work = Object.entries(result.at_work ?? {}).filter(
          ([, count]) => count > 0,
        );
        return v_flex()
          .size_full()
          .child(
            counter(
              div().text_size(13).child("At work now"),
              ...work.map(([id, count]) =>
                h_flex()
                  .gap(6)
                  .items_center()
                  .text_size(13)
                  .child(dot(harness(id).colour))
                  .child(`${harness(id).name} ${count}`),
              ),
              work.length ? null : quiet("Nobody"),
            ),
          )
          .child(
            div()
              .flex_1()
              .min_h(0)
              .child(
                floor("observatory-floor", [
                  heading(
                    "Limits",
                    "the light mark is where even use would be now",
                  ),
                  read.length
                    ? h_flex()
                        .flex_none()
                        .w_full()
                        .flex_wrap()
                        .items_start()
                        .gap(14)
                        .children(read.map((one) => this.board(one)))
                    : quiet("World has read no limits yet."),
                  unread.length
                    ? quiet(
                        `Not read: ${unread
                          .map(
                            (one) =>
                              `${called(one)} on ${hostName(one.connection)}${one.note ? ` (${one.note})` : ""}`,
                          )
                          .join(", ")}`,
                      )
                    : null,
                ]),
              ),
          );
      },
    );
  }

  board(one) {
    const { colour } = harness(one.harness);
    return v_flex()
      .id(`board-${one.connection}-${setup(one)}`)
      .flex_none()
      .w(330)
      .p(14)
      .gap(12)
      .rounded(4)
      .bg("#1a2344")
      .border(2)
      .border_color("#c9973a")
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(dot(colour, 12))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_size(14)
              .font_semibold()
              .text_color(C.cream)
              .child(called(one)),
          )
          .child(
            div()
              .text_size(12)
              .text_color(C.dim)
              .child(hostName(one.connection)),
          ),
      )
      .children(
        one.windows.map((window) =>
          v_flex()
            .gap(5)
            .child(
              h_flex()
                .w_full()
                .text_size(12)
                .child(
                  div()
                    .flex_1()
                    .child(length(window.window_minutes ?? null)),
                )
                .child(
                  window.used_percent === null
                    ? "not known"
                    : `${Math.round(window.used_percent)}% used`,
                ),
            )
            .child(
              gauge(
                window.used_percent,
                TONES[window.tone] ?? TONES.unknown,
                window.even_percent,
                298,
              ),
            )
            .child(
              h_flex()
                .w_full()
                .gap(8)
                .text_size(12)
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .truncate()
                    .text_color(TONES[window.tone] ?? TONES.unknown)
                    .child(one.stale ? "Out of date" : (window.text ?? "")),
                )
                .when(window.resets_at > clock.now(), (el) =>
                  el.child(
                    div()
                      .flex_none()
                      .text_color(C.dim)
                      .child(
                        `resets in ${span(window.resets_at - clock.now())}`,
                      ),
                  ),
                ),
            ),
        ),
      );
  }
}
