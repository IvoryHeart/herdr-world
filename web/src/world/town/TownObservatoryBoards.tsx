import { useContext, type CSSProperties, type ReactNode } from "react";
import {
  usageHarnessName,
  usageReachLine,
  usageTime,
} from "../../../../shared/usageDerived";
import type { WorldUsageAnalytics } from "../../../../shared/usageAnalytics";
import { TownInPlaceContext } from "./TownInPlaceLayer";
import type { TownBox } from "./townInPlace";
import {
  TOWN_OTHER_ROWS,
  TOWN_WEEK_GROUP_LABEL,
  TOWN_WEEK_GROUPS,
  townOtherLine,
  townWeekRange,
  townWeekScale,
  townWeekValue,
  type TownLimitHarness,
  type TownLimitWindow,
  type TownWeekDay,
  type TownWeekGroup,
  type TownWeekMeasure,
  type TownWeekRow,
  type TownWeekSeries,
} from "./townObservatoryInsideModel";

/**
 * The observatory's boards (change town-observatory-inside, v2): the Limits
 * boards, the Other harnesses board and This week, drawn in design pixels
 * into the boxes TownObservatoryInside.tsx places. They word the one usage
 * read and World's agents and rooms; they write nothing.
 */

/** A board's or a window's words, for its accessible name. */
function windowSpoken(w: TownLimitWindow) {
  const used = w.cell.kind === "reached" ? "limit reached" : `${w.used}% used`;
  return `${w.name} ${used}, ${w.reset}, ${w.verdict.text}`;
}
function boardSpoken(h: TownLimitHarness<unknown>) {
  if (h.kind !== "limits") return `${h.name}: ${h.why ?? "no limits reading"}`;
  return `${h.name} limits: ${[...h.windows.map(windowSpoken), h.missing]
    .filter(Boolean)
    .join("; ")}`;
}

/** A box in design pixels drawn into its world box at `scale` world each. */
export function Scaled({
  box,
  scale,
  className,
  children,
  style,
}: {
  box: TownBox;
  scale: number;
  className: string;
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      className={className}
      style={{
        width: (box.x1 - box.x0) / scale,
        height: (box.y1 - box.y0) / scale,
        transform: `scale(${scale})`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export const harnessStyle = (colour: string | null) =>
  ({ "--harness": colour ?? "transparent" }) as CSSProperties;

// ── The boards ─────────────────────────────────────────────────────────

/** Opens one of the open level's cards (a pinned control's). */
function useShowCard() {
  const controller = useContext(TownInPlaceContext);
  return (id: string) => controller?.showCard(id);
}

function LimitBar({ w, small }: { w: TownLimitWindow; small?: boolean }) {
  return (
    <span
      className="town-limit-bar"
      data-tone={w.verdict.tone}
      data-small={small ? "" : undefined}
    >
      <i style={{ width: `${w.used}%` }} />
      {w.even === null ? null : <b style={{ left: `${w.even}%` }} />}
    </span>
  );
}

export function LimitBoard({
  harness: h,
}: {
  harness: TownLimitHarness<unknown>;
}) {
  const show = useShowCard();
  return (
    <>
      <button
        type="button"
        className="town-limit-body"
        aria-label={boardSpoken(h)}
        data-stale={h.stale ? "" : undefined}
        onClick={() => show(`limits:${h.harness}`)}
      >
        <span className="town-limit-plate">
          <i className="town-week-dot" />
          {h.name}
        </span>
        {h.windows.map((w) => (
          <span key={w.label} className="town-limit-window">
            <span className="town-limit-head">
              <span>{w.name}</span>
              {w.cell.kind === "reached" ? (
                <strong data-tone="bad">100%</strong>
              ) : (
                <strong data-tone={w.verdict.tone}>{w.used}%</strong>
              )}
              <small>used</small>
            </span>
            <LimitBar w={w} />
            <span className="town-limit-reset">{w.reset}</span>
            <span className="town-limit-verdict" data-tone={w.verdict.tone}>
              {w.verdict.text}
            </span>
          </span>
        ))}
        {h.missing ? (
          <span className="town-limit-missing">{h.missing}</span>
        ) : null}
      </button>
      <AtWorkButton
        id={`atwork:${h.harness}`}
        count={h.agents.length}
        name={h.name}
      />
    </>
  );
}

function AtWorkButton({
  id,
  count,
  name,
}: {
  id: string;
  count: number;
  name: string;
}) {
  const show = useShowCard();
  return count ? (
    <button
      type="button"
      className="town-limit-atwork"
      aria-label={`${count} at work on ${name}: list them`}
      onClick={() => show(id)}
    >
      {count} at work ›
    </button>
  ) : (
    <span className="town-limit-atwork">none at work</span>
  );
}

export function OtherBoard({
  rows,
  unused,
}: {
  rows: readonly TownLimitHarness<unknown>[];
  unused: readonly string[];
}) {
  const show = useShowCard();
  const shown = rows.slice(0, TOWN_OTHER_ROWS);
  const rest = rows.slice(TOWN_OTHER_ROWS);
  const count = rows.reduce((t, h) => t + h.agents.length, 0);
  const more = [
    rest.length
      ? `+${rest.length} more used this week (${rest.map((h) => h.name).join(", ")})`
      : null,
    unused.length ? `${unused.length} not used this week ›` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <div className="town-limit-body" data-other="">
        <span className="town-limit-plate">Other harnesses</span>
        <span className="town-limit-sub">
          {rows.some((h) => h.kind === "limits")
            ? "Most urgent first, then most at work"
            : "No limits reading · most at work first"}
        </span>
        {shown.map((h) => (
          <button
            key={h.harness}
            type="button"
            className="town-other-row"
            style={harnessStyle(h.colour)}
            aria-label={`${boardSpoken(h)}. ${h.agents.length} at work`}
            onClick={() => show(`other:${h.harness}`)}
          >
            <span className="town-other-name">
              <i className="town-week-dot" />
              {h.name}
              <small>
                {h.agents.length ? `${h.agents.length} at work` : ""}
              </small>
            </span>
            {h.kind === "limits" ? (
              <span className="town-other-limits">
                <span data-tone={h.urgency === 2 ? "unknown" : undefined}>
                  {h.windows.find((w) => w.verdict.tone === "bad")?.verdict
                    .short ??
                    h.windows[0]?.verdict.short ??
                    ""}
                </span>
                {h.windows.map((w) => (
                  <span key={w.label} className="town-other-window">
                    {w.label === "5 h" ? "5 h" : "week"}
                    <LimitBar w={w} small />
                    {w.cell.kind === "reached" ? "100%" : `${w.used}%`}
                  </span>
                ))}
              </span>
            ) : (
              <span className="town-other-line">{townOtherLine(h)}</span>
            )}
          </button>
        ))}
        {more ? (
          <button
            type="button"
            className="town-other-more"
            onClick={() => show("notused")}
          >
            {more}
          </button>
        ) : null}
      </div>
      <AtWorkButton id="atwork:other" count={count} name="other harnesses" />
    </>
  );
}

// ── This week ──────────────────────────────────────────────────────────

export function WeekWaiting({ text }: { text: string | null }) {
  const controller = useContext(TownInPlaceContext);
  return (
    <div className="town-week-waiting">
      <p>{text ?? "Reading usage…"}</p>
      <button type="button" onClick={() => controller?.stepTo(1)}>
        ‹ Back to limits
      </button>
    </div>
  );
}

const ROW_NOUN: Record<TownWeekGroup, string> = {
  work: "a pull request or branch",
  agent: "an agent",
  project: "a project",
  room: "a room",
};

const MEASURE_LABEL: Record<TownWeekMeasure, string> = {
  tokens: "Tokens",
  time: "Time at work",
};

/** A bar of parts in the week's series, as shares of `of`. */
function SplitBar({
  parts,
  series,
  of,
  labelled,
}: {
  parts: readonly { key: string; value: number }[];
  series: readonly TownWeekSeries[];
  of: number;
  labelled?: boolean;
}) {
  return (
    <span className="town-week-split">
      {parts.map((part) => {
        const s = series.find((x) => x.key === part.key);
        const share = of > 0 ? part.value / of : 0;
        return (
          <i
            key={part.key}
            data-other={part.key === "other" ? "" : undefined}
            style={{ ...harnessStyle(s?.colour ?? null), flexGrow: share }}
          >
            {labelled && s && share >= 0.12
              ? `${s.name} · ${Math.round((s.share ?? share) * 100)}%`
              : null}
          </i>
        );
      })}
      {of > 0 ? (
        <i
          className="town-week-split-rest"
          style={{
            flexGrow: Math.max(
              0,
              1 - parts.reduce((t, p) => t + p.value, 0) / of,
            ),
          }}
        />
      ) : null}
    </span>
  );
}

export function WeekBoard({
  data,
  phone,
  measure,
  setMeasure,
  group,
  series,
  total,
  notRead,
  days,
  rows,
  top,
}: {
  data: WorldUsageAnalytics;
  phone: boolean;
  measure: TownWeekMeasure;
  setMeasure(measure: TownWeekMeasure): void;
  group: TownWeekGroup;
  series: readonly TownWeekSeries[];
  total: number | null;
  notRead: readonly string[];
  days: readonly TownWeekDay[];
  rows: readonly TownWeekRow[];
  top: number;
}) {
  const controller = useContext(TownInPlaceContext);
  const show = (id: string) => controller?.showCard(id);
  const runs = data.runs!;
  const week = runs.week;
  const used = week.harnesses.length;
  const tokens = runs.total_tokens.value;
  const reach = usageReachLine(runs.reach, usageTime);
  const max = Math.max(0, ...days.map((d) => d.total.value ?? 0));
  const scale = townWeekScale(max);
  const shown = rows.slice(0, top);
  const rest = rows.slice(top);
  const restValue = rest.some((r) => r.value !== null)
    ? rest.reduce((t, r) => t + (r.value ?? 0), 0)
    : null;
  const first = shown[0]?.value ?? 0;
  const noun =
    group === "work"
      ? "items"
      : `${TOWN_WEEK_GROUP_LABEL[group].toLowerCase()}s`;
  return (
    <div className="town-week" data-phone={phone ? "" : undefined}>
      <header className="town-week-head">
        <h2>This week</h2>
        <span>
          {townWeekRange(week)} · {used} harness{used === 1 ? "" : "es"}
          {tokens === null
            ? ""
            : ` · ${townWeekValue(tokens, "tokens")} tokens`}
        </span>
        <span className="town-week-buttons">
          <button type="button" onClick={() => show("table")}>
            Table of every run
          </button>
          <button type="button" onClick={() => controller?.stepTo(1)}>
            ‹ Back to limits
          </button>
        </span>
      </header>
      <section className="town-week-who">
        <div className="town-week-title">
          <h3>Which harness used it?</h3>
          <span className="town-week-switch" role="group" aria-label="Measure">
            {(["tokens", "time"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={measure === m}
                onClick={() => setMeasure(m)}
              >
                {MEASURE_LABEL[m]}
              </button>
            ))}
          </span>
        </div>
        {total === null ? (
          <p className="town-week-none">
            {measure === "tokens"
              ? "No tokens read this week."
              : "No time at work measured this week."}
          </p>
        ) : (
          <SplitBar
            parts={series.map((s) => ({ key: s.key, value: s.value }))}
            series={series}
            of={total}
            labelled
          />
        )}
        <ul className="town-week-legend">
          {series.map((s) => {
            const text = (
              <>
                <i
                  className="town-week-dot"
                  data-other={s.colour ? undefined : ""}
                />
                {s.name} <b>{townWeekValue(s.value, measure)}</b>
                {s.share === null ? "" : ` · ${Math.round(s.share * 100)}%`}
              </>
            );
            return (
              <li key={s.key} style={harnessStyle(s.colour)}>
                {s.key === "other" ? (
                  <button type="button" onClick={() => show("other-series")}>
                    {text} ›
                  </button>
                ) : (
                  text
                )}
              </li>
            );
          })}
        </ul>
        {notRead.length ? (
          <p className="town-week-unread">
            Tokens not read for{" "}
            {notRead.map((h) => usageHarnessName(h)).join(", ")}: switch to{" "}
            <button type="button" onClick={() => setMeasure("time")}>
              Time at work
            </button>{" "}
            to compare all {used} harnesses used.
          </p>
        ) : null}
      </section>
      <section className="town-week-days">
        <h3>
          {measure === "tokens" ? "Tokens per day" : "Time at work per day"}
        </h3>
        {phone ? null : (
          <p className="town-week-caption">
            Each bar is one day&apos;s{" "}
            {measure === "tokens" ? "tokens" : "time at work"}, split by
            harness.
          </p>
        )}
        <div className="town-week-chart">
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              className="town-week-tick"
              style={{ bottom: `${(tick / scale.top) * 100}%` }}
            >
              <small>{tick ? townWeekValue(tick, measure) : "0"}</small>
            </span>
          ))}
          <span className="town-week-columns">
            {days.map((day) => (
              <button
                key={day.day}
                type="button"
                className="town-week-day"
                data-today={day.today ? "" : undefined}
                aria-label={`${day.label}${day.today ? ", today so far" : ""}: ${townWeekValue(day.total.value, measure)}, ${day.count} run${day.count === 1 ? "" : "s"}`}
                onClick={() => show(`day:${day.day}`)}
              >
                <span
                  className="town-week-stack"
                  style={{
                    height: `${((day.total.value ?? 0) / scale.top) * 100}%`,
                  }}
                >
                  <small>{townWeekValue(day.total.value, measure)}</small>
                  {day.parts.map((part) => (
                    <i
                      key={part.key}
                      data-other={part.key === "other" ? "" : undefined}
                      style={{
                        ...harnessStyle(
                          series.find((s) => s.key === part.key)?.colour ??
                            null,
                        ),
                        flexGrow: part.value,
                      }}
                    />
                  ))}
                </span>
                <span className="town-week-day-label">
                  {phone ? day.short : day.label}
                  {day.today ? <em>today, so far</em> : null}
                </span>
              </button>
            ))}
          </span>
        </div>
      </section>
      <section className="town-week-most">
        <div className="town-week-title">
          <h3>What used the most</h3>
          <span className="town-week-switch" role="group" aria-label="By">
            {TOWN_WEEK_GROUPS.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={group === g}
                onClick={() => controller?.stepTo(2, g === "work" ? null : g)}
              >
                {TOWN_WEEK_GROUP_LABEL[g]}
              </button>
            ))}
          </span>
        </div>
        {phone ? null : (
          <p className="town-week-caption">
            Each row is {ROW_NOUN[group]}, with its{" "}
            {measure === "tokens" ? "tokens" : "time at work"} this week.
          </p>
        )}
        <ol className="town-week-rows">
          {shown.map((row, i) => (
            <li key={row.key}>
              <button
                type="button"
                aria-label={`${i + 1}. ${row.label}: ${townWeekValue(row.value, measure)}, ${row.runs} runs`}
                onClick={() => show(`group:${row.key}`)}
              >
                <span className="town-week-row-head">
                  <span className="town-week-rank">{i + 1}</span>
                  <span className="town-week-row-name">{row.label}</span>
                  <b>{townWeekValue(row.value, measure)}</b>
                  <small>
                    {row.runs} run{row.runs === 1 ? "" : "s"}
                  </small>
                </span>
                <SplitBar parts={row.parts} series={series} of={first} />
              </button>
            </li>
          ))}
        </ol>
        {rest.length ? (
          <p className="town-week-more">
            <span>
              {rest.length} more {noun}
              {restValue === null
                ? ""
                : ` · ${townWeekValue(restValue, measure)}`}
            </span>
            <button type="button" onClick={() => show("all")}>
              Show all ›
            </button>
          </p>
        ) : shown.length ? null : (
          <p className="town-week-none">No runs this week.</p>
        )}
      </section>
      <footer className="town-week-foot">
        {reach ? (
          <span data-tone={reach.complete ? "good" : "bad"}>
            {reach.complete ? "✓ " : ""}
            {reach.text}.
          </span>
        ) : null}{" "}
        Press a bar or a row to see its runs.
      </footer>
    </div>
  );
}

export function AllRowsCard({
  rows,
  measure,
}: {
  rows: readonly TownWeekRow[];
  measure: TownWeekMeasure;
}) {
  const controller = useContext(TownInPlaceContext);
  return (
    <ol className="town-week-card-list">
      {rows.map((row) => (
        <li key={row.key}>
          <button
            type="button"
            onClick={() => controller?.showCard(`group:${row.key}`)}
          >
            {row.label} · {townWeekValue(row.value, measure)} · {row.runs} run
            {row.runs === 1 ? "" : "s"}
          </button>
        </li>
      ))}
    </ol>
  );
}
