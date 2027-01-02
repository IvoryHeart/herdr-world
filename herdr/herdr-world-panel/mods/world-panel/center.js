// World's City hall: what the town used, by room, project or agent. Every
// figure is World's; what it could not measure says so and is never a zero.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { C, list, many } from "./colours.js";
import { openDesk, openRoom } from "./desks.js";
import { LS, hostName, town } from "./facts.js";
import { chip, counter, floor, gauge, hall, heading, quiet } from "./kit.js";
import { usage } from "./observatory.js";
import { got } from "./feeds.js";

const WINDOWS = { today: "Today", "7d": "7 days" };
const GROUPS = { room: "Rooms", project: "Projects", agent: "Agents" };
const FEEDS = Object.fromEntries(
  Object.keys(WINDOWS).map((window) => [
    window,
    Object.fromEntries(
      Object.keys(GROUPS).map((by) => [by, usage(window, by)]),
    ),
  ]),
);
const ROWS = 40;

const unknown = "not known";
export const tokens = (value) => {
  if (value === null || value === undefined) return unknown;
  if (value < 1000) return String(value);
  if (value < 1_000_000) return `${(value / 1000).toFixed(1)} k`;
  if (value < 1_000_000_000) return `${(value / 1_000_000).toFixed(1)} M`;
  return `${(value / 1_000_000_000).toFixed(2)} B`;
};
export const hours = (ms) => {
  if (ms === null || ms === undefined) return unknown;
  const minutes = Math.round(ms / 60_000);
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
/** A figure World measured only in part reads "at least". */
const said = (figure, show) =>
  figure?.value === null || figure?.value === undefined
    ? unknown
    : `${figure.coverage === "partial" ? "at least " : ""}${show(figure.value)}`;

export class Center {
  window = "today";
  by = "room";

  feeds() {
    return [LS, FEEDS[this.window][this.by]];
  }

  /** The name World gives this row's room, project or agent. */
  name(row, projects) {
    if (this.by === "project")
      return projects.find((one) => one.id === row.identity?.project_id)?.label;
    return (this.by === "room" ? this.room(row) : this.agent(row))?.name;
  }

  /**
   * Who or what of today's town the row is about. A row of an earlier run of
   * its runtime is nobody's: the same id may be another's now.
   */
  now(row, all, isIt) {
    const { connection_id: connection, connection_generation: generation } =
      row.identity ?? {};
    return list(all).find(
      (one) =>
        one.connection === connection &&
        one.generation === generation &&
        isIt(one),
    );
  }
  agent(row) {
    return this.now(
      row,
      town()?.people,
      (one) => one.pane === row.identity.pane_id,
    );
  }
  room(row) {
    return this.now(
      row,
      town()?.hosts.flatMap((host) => host.rooms),
      (one) => one.id === row.identity.workspace_id,
    );
  }

  /** A row about an agent, or a room of them, leads to their terminals. */
  open(row, cx) {
    if (this.by === "agent") openDesk(this.agent(row), cx);
    if (this.by === "room") openRoom(this.room(row), cx);
  }

  render() {
    const now = FEEDS[this.window][this.by];
    const pick = (field, choices) =>
      Object.entries(choices).map(([id, label]) =>
        chip(`${field}-${id}`, label, this[field] === id, (cx) => {
          this[field] = id;
          cx.notify();
        }),
      );
    const known = Boolean(got(now).reply);
    return hall(
      {
        name: "CITY HALL",
        place: "center",
        wall: ["band-center", 368, 40],
        ground: "#231d1a",
        needs: known || got(LS).problem ? [now] : [LS],
        feeds: this.feeds(),
      },
      () => {
        const result = got(now).reply?.result;
        return v_flex()
          .size_full()
          .child(
            counter(
              ...pick("window", WINDOWS),
              div().w(1).h(18).bg("#4a3d33"),
              ...pick("by", GROUPS),
            ),
          )
          .child(
            div()
              .flex_1()
              .min_h(0)
              .child(
                floor(
                  "center-floor",
                  result ? this.accounts(result) : [quiet("Adding it up…")],
                ),
              ),
          );
      },
    );
  }

  accounts(result) {
    const { total } = result;
    const cost = total.reported_cost_usd?.value ?? null;
    const estimate = total.estimated_cost_usd?.value ?? null;
    const money = (value) => `$${value.toFixed(2)}`;
    const named = list(result.rows)
      .map((row) => ({ row, name: this.name(row, list(result.projects)) }))
      .filter(
        ({ row, name }) =>
          name && (row.total_tokens?.value || row.active_ms?.value),
      )
      .sort(
        (a, b) =>
          (b.row.total_tokens?.value ?? 0) - (a.row.total_tokens?.value ?? 0) ||
          (b.row.active_ms?.value ?? 0) - (a.row.active_ms?.value ?? 0),
      );
    const shown = new Set(named.slice(0, ROWS).map((one) => one.row));
    const rest = list(result.rows)
      .filter((row) => !shown.has(row))
      .reduce((sum, row) => sum + (row.total_tokens?.value ?? 0), 0);
    const most = Math.max(
      1,
      ...named.map(({ row }) => row.total_tokens?.value ?? 0),
    );
    return [
      h_flex()
        .flex_none()
        .w_full()
        .flex_wrap()
        .gap(10)
        .children(
          [
            ["Tokens", said(total.total_tokens, tokens)],
            ["Time at work", said(total.active_ms, hours)],
            ["Waiting on you", said(total.waiting_on_you_ms, hours)],
            ["Pull requests opened", said(total.prs_opened, many)],
            ["Pull requests merged", said(total.prs_merged, many)],
            cost !== null
              ? ["Cost", money(cost)]
              : estimate !== null
                ? ["Cost, estimated", money(estimate)]
                : null,
          ]
            .filter(Boolean)
            .map(([label, value]) =>
              v_flex()
                .flex_none()
                .min_w(150)
                .px(14)
                .py(10)
                .rounded(3)
                .bg(C.paper)
                .border(2)
                .border_color("#9a8a6c")
                .child(div().text_size(12).text_color(C.inkDim).child(label))
                .child(
                  div()
                    .text_size(18)
                    .font_semibold()
                    .text_color(C.ink)
                    .child(value),
                ),
            ),
        ),
      heading(GROUPS[this.by], "by tokens used"),
      named.length ? null : quiet("World has nothing for this window yet."),
      ...named.slice(0, ROWS).map((one) => this.row(one, most)),
      rest
        ? quiet(
            `${tokens(rest)} more tokens went to ${GROUPS[this.by].toLowerCase()} not listed here, such as ones since closed.`,
          )
        : null,
    ];
  }

  row({ row, name }, most) {
    const used = row.total_tokens?.value ?? null;
    const cell = (width, words) =>
      div()
        .flex_none()
        .w(width)
        .truncate()
        .text_size(12)
        .text_color(C.dim)
        .child(words);
    return h_flex()
      .id(`row-${row.key}`)
      .flex_none()
      .w_full()
      .when(this.by !== "project", (el) =>
        el
          .cursor_pointer()
          .rounded(3)
          .hover((s) => s.bg(C.woodDark))
          .tooltip("Click to open its terminal")
          .on_click((_event, cx) => this.open(row, cx)),
      )
      .gap(12)
      .items_center()
      .child(
        div().flex_1().min_w(0).max_w(300).truncate().text_size(13).child(name),
      )
      .child(cell(90, hostName(row.identity?.connection_id)))
      .child(gauge(((used ?? 0) / most) * 100, C.brass))
      .child(cell(130, said(row.total_tokens, tokens)))
      .child(cell(150, said(row.active_ms, hours)));
  }
}
