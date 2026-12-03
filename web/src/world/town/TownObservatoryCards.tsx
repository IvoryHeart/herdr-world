import { type CSSProperties, type ReactNode, useContext } from "react";
import { harnessColour } from "../../../../shared/harnessLabels";
import type { WorldUsageAnalytics } from "../../../../shared/usageAnalytics";
import {
  usageCostText,
  usageCount,
  usageDuration,
  usageFlagText,
  usageHarnessName,
  usageMetricText,
  usageRoleLabel,
  usageRunList,
  usageTime,
  type UsageRunRow,
} from "../../../../shared/usageDerived";
import { usageReadsTokens } from "../../../../shared/usageHarnesses";
import type { OfficeAgent } from "../officeProjectionTypes";
import { usageRunCard } from "../usage/usageOpener";
import { TownInPlaceContext } from "./TownInPlaceLayer";
import { townLimitSourceName, townSeenAge } from "./townLimits";
import {
  townHours,
  townWeekValue,
  townWorkLabel,
  type TownLimitHarness,
  type TownLimitsHall,
  type TownWeekMeasure,
  type TownWeekNames,
  type TownWeekRow,
} from "./townObservatoryInsideModel";

/**
 * The observatory's cards (change town-observatory-inside, v2): a harness's
 * limits, its agents at work, an Other harnesses row, the harnesses used and
 * not used, a run, a day's or a row's runs and the Table of every run. They
 * word the one usage read; they derive and write nothing.
 */

const harnessStyle = (harness: string) =>
  ({ "--harness": harnessColour(harness) }) as CSSProperties;

/** A run's title: its work and harness, "Started by hand" without a branch. */
export function townRunTitle(row: UsageRunRow) {
  const { run } = row;
  const work =
    run.item.key === "none" ? usageRoleLabel(run.role) : run.item.label;
  return `${work} · ${usageHarnessName(run.harness)}${run.live ? " · running" : ""}`;
}

/** Opens a run's card from a list; the run card takes the focus. */
function useOpenRun() {
  const controller = useContext(TownInPlaceContext);
  return (key: string) => controller?.showCard(usageRunCard(key));
}

function RunButton({ row, names }: { row: UsageRunRow; names: TownWeekNames }) {
  const open = useOpenRun();
  const tokens = row.total_tokens.value;
  return (
    <button
      type="button"
      className="town-week-run-open"
      data-run={row.key}
      onClick={() => open(row.key)}
    >
      <i className="town-week-dot" style={harnessStyle(row.run.harness)} />
      {usageTime(row.run.first_at)} · {townRunTitle(row)}
      {names.agent(row.identity) ? ` · ${names.agent(row.identity)}` : ""}
      {tokens === null ? "" : ` · ${usageCount(tokens)} tokens`}
      {row.run.flags.length
        ? ` · ${row.run.flags.map(usageFlagText).join("; ")}`
        : ""}
    </button>
  );
}

/** Runs by key, newest first, each opening its card. */
export function RunsCard({
  runKeys,
  rowOf,
  names,
  lead,
  count = runKeys.length,
}: {
  runKeys: readonly string[];
  rowOf: ReadonlyMap<string, UsageRunRow>;
  names: TownWeekNames;
  lead?: ReactNode;
  /** How many runs there are; the read may list fewer. */
  count?: number;
}) {
  const unlisted = (rows: number) => Math.max(count, runKeys.length) - rows;
  const rows = runKeys
    .map((key) => rowOf.get(key))
    .filter((row): row is UsageRunRow => !!row)
    .sort((a, b) => b.run.first_at - a.run.first_at);
  return (
    <div className="town-week-card">
      {lead ? <p>{lead}</p> : null}
      {rows.length ? (
        <ul className="town-week-card-list">
          {rows.map((row) => (
            <li key={row.key}>
              <RunButton row={row} names={names} />
            </li>
          ))}
        </ul>
      ) : (
        <p>No run listed.</p>
      )}
      {unlisted(rows.length) > 0 ? (
        <p>
          {unlisted(rows.length)} more run
          {unlisted(rows.length) === 1 ? " is" : "s are"} not listed here.
        </p>
      ) : null}
    </div>
  );
}

/** A row of What used the most: its total, its harnesses and its runs. */
export function GroupCard({
  row,
  measure,
  rowOf,
  names,
}: {
  row: TownWeekRow;
  measure: TownWeekMeasure;
  rowOf: ReadonlyMap<string, UsageRunRow>;
  names: TownWeekNames;
}) {
  return (
    <RunsCard
      runKeys={row.runKeys}
      rowOf={rowOf}
      names={names}
      count={row.runs}
      lead={`${townWeekValue(row.value, measure)} ${measure === "tokens" ? "tokens" : "at work"} · ${row.runs} run${row.runs === 1 ? "" : "s"}`}
    />
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </>
  );
}

export function RunCard({
  row,
  names,
  data,
}: {
  row: UsageRunRow;
  names: TownWeekNames;
  data: WorldUsageAnalytics;
}) {
  const { run } = row;
  const tokens = usageReadsTokens(run.harness) && run.source !== "world";
  const project = row.identity?.project_id
    ? (data.projects.find((p) => p.id === row.identity!.project_id)?.label ??
      "Earlier project")
    : "No project";
  return (
    <dl className="town-week-card town-week-facts">
      <Fact name="Work">
        {townWorkLabel(run.item)}
        {run.round ? ` · fixer round ${run.round}` : ""}
      </Fact>
      <Fact name="Role">{usageRoleLabel(run.role)}</Fact>
      <Fact name="Agent">{names.agent(row.identity) ?? "Earlier agent"}</Fact>
      <Fact name="Harness">
        <i className="town-week-dot" style={harnessStyle(run.harness)} />
        {usageHarnessName(run.harness)}
      </Fact>
      <Fact name="Project">{project}</Fact>
      <Fact name="Room">{names.room(row.identity) ?? "No room"}</Fact>
      <Fact name="When">
        {usageTime(run.first_at)}
        {run.live ? " · running now" : ` – ${usageTime(run.last_at)}`}
      </Fact>
      <Fact name="Tokens">
        {tokens
          ? usageMetricText(row.total_tokens, usageCount)
          : "not read for this harness"}
      </Fact>
      <Fact name="Calls">{run.calls === null ? "unknown" : run.calls}</Fact>
      <Fact name="Context">
        {run.context_percent === null
          ? "unknown"
          : `${run.context_percent}% full`}
      </Fact>
      <Fact name="Cost">{usageCostText(row)}</Fact>
      <Fact name="At work">
        {usageMetricText(row.active_ms, usageDuration)}
      </Fact>
      <Fact name="Flags">
        {run.flags.length ? run.flags.map(usageFlagText).join("; ") : "none"}
      </Fact>
    </dl>
  );
}

/** The agents at work in front of a board, each with its current run. */
export function AtWorkCard({
  agents,
  runOf,
}: {
  agents: readonly OfficeAgent[];
  runOf(agent: OfficeAgent): UsageRunRow | null;
}) {
  const controller = useContext(TownInPlaceContext);
  if (!agents.length) return <p>No agent at work.</p>;
  return (
    <ul className="town-week-card town-week-card-list">
      {agents.map((agent) => {
        const row = runOf(agent);
        const line = `${agent.displayLabel} · ${usageHarnessName(agent.harness ?? "")}${
          row
            ? ` · ${townWorkLabel(row.run.item)} · ${usageCount(row.total_tokens.value)} tokens`
            : " · no run read yet"
        }`;
        return (
          <li key={agent.key}>
            {/* The same card as its figure: its current run. */}
            <button
              type="button"
              onClick={() => controller?.showCard(`agent:${agent.key}`)}
            >
              {line}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A harness's limits: each host's reading and its agents at work. */
export function BudgetCard({
  harness: h,
  data,
  now,
  runOf,
}: {
  harness: TownLimitHarness<OfficeAgent>;
  data: WorldUsageAnalytics;
  now: number;
  runOf(agent: OfficeAgent): UsageRunRow | null;
}) {
  const seen = data.limits
    .filter((l) => l.harness === h.harness && l.observed_at !== null)
    .sort((a, b) => b.observed_at! - a.observed_at!)[0];
  const hosts = [...new Set(h.hosts.map((p) => p.connection_id))];
  return (
    <div className="town-week-card" style={harnessStyle(h.harness)}>
      {h.windows.map((w) => (
        <p key={w.label}>
          <b>{w.name}</b>:{" "}
          {w.cell.kind === "reached" ? "limit reached" : `${w.used}% used`} ·{" "}
          {w.reset} · <span data-tone={w.verdict.tone}>{w.verdict.text}</span>
        </p>
      ))}
      {h.missing ? <p>{h.missing}.</p> : null}
      {seen ? (
        <p>
          Seen {townSeenAge(seen.observed_at!, now)}
          {seen.source ? ` · ${townLimitSourceName(seen.source)}` : ""}
          {h.stale ? " · out of date" : ""}
        </p>
      ) : null}
      <h4>Each host</h4>
      <ul className="town-week-card-list">
        {hosts.map((host, i) => (
          <li key={host}>
            Host {i + 1}:{" "}
            {h.hosts
              .filter((p) => p.connection_id === host)
              .map(
                (p) =>
                  `${p.window_minutes === 300 ? "5 h" : p.window_minutes === 10080 ? "week" : "limit"} ${
                    p.used_percent === null ? "reached" : `${p.used_percent}%`
                  }`,
              )
              .join(" · ")}
          </li>
        ))}
      </ul>
      <h4>At work now</h4>
      <AtWorkCard agents={h.agents} runOf={runOf} />
    </div>
  );
}

/** An Other harnesses row: its limits, or why it has none, and its week. */
export function OtherHarnessCard({
  harness: h,
  runOf,
}: {
  harness: TownLimitHarness<OfficeAgent>;
  runOf(agent: OfficeAgent): UsageRunRow | null;
}) {
  return (
    <div className="town-week-card" style={harnessStyle(h.harness)}>
      {h.kind === "limits" ? (
        h.windows.map((w) => (
          <p key={w.label}>
            <b>{w.name}</b>:{" "}
            {w.cell.kind === "reached" ? "limit reached" : `${w.used}% used`} ·{" "}
            {w.reset} · <span data-tone={w.verdict.tone}>{w.verdict.text}</span>
          </p>
        ))
      ) : (
        <p>{h.why}</p>
      )}
      <h4>This week</h4>
      <p>
        {h.week
          ? `${h.week.tokens.value === null ? "Tokens not read" : `${townWeekValue(h.week.tokens.value, "tokens")} tokens`} · ${
              h.week.time.value === null
                ? "time at work unknown"
                : `${townHours(h.week.time.value)} at work`
            } · ${h.week.runs} run${h.week.runs === 1 ? "" : "s"}`
          : "No runs this week."}
      </p>
      <h4>At work now</h4>
      <AtWorkCard agents={h.agents} runOf={runOf} />
    </div>
  );
}

/** The harnesses used this week and the supported ones not used. */
export function NotUsedCard({ hall }: { hall: TownLimitsHall<unknown> }) {
  const controller = useContext(TownInPlaceContext);
  const full = new Set(hall.full.map((h) => h.harness));
  const shown = [...hall.full, ...(hall.other ?? [])];
  return (
    <div className="town-week-card">
      <h4>Used this week or at work</h4>
      <ul className="town-week-card-list">
        {shown.map((h) => (
          <li key={h.harness}>
            {/* A full board's limits card, or its Other harnesses row's card. */}
            <button
              type="button"
              onClick={() =>
                controller?.showCard(
                  full.has(h.harness)
                    ? `limits:${h.harness}`
                    : `other:${h.harness}`,
                )
              }
            >
              <i className="town-week-dot" style={harnessStyle(h.harness)} />
              {h.name}
              {h.agents.length ? ` · ${h.agents.length} at work` : ""}
              {h.week ? ` · ${h.week.runs} runs` : ""}
            </button>
          </li>
        ))}
      </ul>
      <h4>Not used this week</h4>
      <p>
        {hall.unused.length
          ? hall.unused.map((h) => usageHarnessName(h)).join(", ")
          : "Every harness was used."}
      </p>
    </div>
  );
}

/** Every run this week, by day, newest first; each opens its card. */
export function TableCard({
  data,
  names,
}: {
  data: WorldUsageAnalytics;
  names: TownWeekNames;
}) {
  const rows = usageRunList(data.rows);
  const rowOf = new Map(rows.map((row) => [row.key, row]));
  const days = [...(data.runs?.week.days ?? [])].reverse();
  return (
    <div className="town-week-card town-week-table">
      {days.map((day) => {
        const list = day.runs
          .map((key) => rowOf.get(key))
          .filter((row): row is UsageRunRow => !!row);
        if (!list.length) return null;
        return (
          <section key={day.day}>
            <h4>
              {day.day} · {list.length} run{list.length === 1 ? "" : "s"}
            </h4>
            <ul className="town-week-card-list">
              {list.map((row) => (
                <li key={row.key}>
                  <RunButton row={row} names={names} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {rows.length ? null : <p>No runs this week.</p>}
    </div>
  );
}
