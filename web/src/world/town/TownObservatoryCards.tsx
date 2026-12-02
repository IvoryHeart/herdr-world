import { type CSSProperties, type ReactNode, useContext } from "react";
import type { UsageRunRole } from "../../../../shared/usage";
import type {
  UsageAnalyticsMetrics,
  WorldUsageAnalytics,
} from "../../../../shared/usageAnalytics";
import {
  USAGE_WORK,
  USAGE_WORK_LABEL,
  usageCostText,
  usageCount,
  usageDuration,
  usageFlagText,
  usageHarnessName,
  usageMetricText,
  usagePaceText,
  usageReachText,
  usageRoleLabel,
  usageRunList,
  usageTime,
  type UsageRunRow,
} from "../../../../shared/usageDerived";
import {
  usageReader,
  usageReadsTokens,
} from "../../../../shared/usageHarnesses";
import type { OfficeAgent } from "../officeProjectionTypes";
import { usageRunCard } from "../usage/usageOpener";
import { TownInPlaceContext } from "./TownInPlaceLayer";
import { townLimitSourceName, townResetTime, townSeenAge } from "./townLimits";
import {
  TOWN_SKY_GROUP_LABEL,
  skyCount,
  townStarTitle,
  type TownConstellation,
  type TownDomeGauge,
  type TownDomeRing,
  type TownSky,
  type TownSkyNames,
} from "./townObservatoryInsideModel";
import { townDomeHarnessColour } from "./townObservatoryInsidePaint";

/**
 * The observatory's cards (change town-observatory-inside): a gauge's
 * budget, a run, a constellation, the Table, By role and What World can
 * read. They word the one usage read; they derive and write nothing.
 */

/** A role's star colour; the By role card shows the same as its legend. */
const ROLE_COLOUR: Record<UsageRunRole | "none", string> = {
  worker: "#ffd166",
  fixer: "#ff9f5a",
  reviewer: "#7fd3ff",
  checker: "#8ee6b0",
  scout: "#d7a6ff",
  none: "#b8bcc8",
};
export const townStarColour = (role: UsageRunRole | null) =>
  ROLE_COLOUR[role ?? "none"];
export const WORK_COLOUR = {
  building: "#ffb347",
  checking: "#7fd3ff",
  other: "#9aa0b4",
} as const;

/** A ring's used cell in words. */
export function cellText(ring: TownDomeRing) {
  const { cell } = ring;
  // A reading without this window (Codex can report its week alone).
  if (cell.kind === "none") return "not reported";
  const reset =
    cell.resetsAt === null ? "" : ` · resets ${townResetTime(cell.resetsAt)}`;
  return cell.kind === "reached"
    ? `limit reached${reset}`
    : `${cell.used}% used${reset}`;
}

function Bar({ ring }: { ring: TownDomeRing }) {
  const { cell } = ring;
  const used =
    cell.kind === "used" ? cell.used : cell.kind === "reached" ? 100 : 0;
  return (
    <div className="town-dome-bar" data-tone={ring.tone}>
      {cell.kind === "none" ? null : <i style={{ width: `${used}%` }} />}
      {ring.even === null ? null : (
        <b style={{ left: `${ring.even}%` }} title="Even use now" />
      )}
    </div>
  );
}

export function BudgetCard({
  gauge,
  data,
  now,
  agents,
  runOf,
}: {
  gauge: TownDomeGauge;
  data: WorldUsageAnalytics;
  now: number;
  agents: readonly OfficeAgent[];
  runOf(agent: OfficeAgent): UsageRunRow | null;
}) {
  const seen = data.limits
    .filter((l) => l.harness === gauge.harness && l.observed_at !== null)
    .sort((a, b) => b.observed_at! - a.observed_at!)[0];
  const hosts = [...new Set(gauge.hosts.map((p) => p.connection_id))];
  return (
    <div
      className="town-dome-card"
      style={
        {
          "--harness": townDomeHarnessColour(gauge.harness),
        } as CSSProperties
      }
    >
      {gauge.covered ? (
        <p>
          <strong>No reading.</strong> {gauge.why}
        </p>
      ) : (
        gauge.rings.map((ring) => (
          <section key={ring.label}>
            <h4>
              <span>{ring.label}</span>
              <span>
                {ring.cell.kind === "none"
                  ? "no reading"
                  : ring.cell.kind === "reached"
                    ? "limit reached"
                    : `${ring.cell.used}% used`}
              </span>
            </h4>
            <Bar ring={ring} />
            {ring.cell.kind === "none" || ring.cell.resetsAt === null ? null : (
              <p className="town-dome-resets">
                Resets {townResetTime(ring.cell.resetsAt)}
              </p>
            )}
            <p data-tone={ring.tone}>
              {gauge.stale
                ? "Out of date: pace unknown"
                : ring.pace
                  ? usagePaceText(ring.pace, now)
                  : "Pace unknown"}
            </p>
          </section>
        ))
      )}
      {seen ? (
        <p className="town-dome-seen">
          Seen {townSeenAge(seen.observed_at!, now)}
          {seen.source ? ` · ${townLimitSourceName(seen.source)}` : ""}
          {gauge.stale ? " · out of date" : ""}
        </p>
      ) : null}
      {hosts.length > 1 ? (
        <>
          <h4>Each host</h4>
          <ul>
            {hosts.map((host, i) => (
              <li key={host}>
                Host {i + 1}:{" "}
                {gauge.hosts
                  .filter((p) => p.connection_id === host)
                  .map(
                    (p) =>
                      `${p.window_minutes === 300 ? "5 h" : p.window_minutes === 10080 ? "week" : "limit"} ${
                        p.used_percent === null
                          ? "reached"
                          : `${p.used_percent}%`
                      }`,
                  )
                  .join(" · ")}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h4>At work now</h4>
      {agents.length ? (
        <ul>
          {agents.map((agent) => {
            const row = runOf(agent);
            return (
              <li key={agent.key}>
                {agent.displayLabel}
                {row
                  ? ` · ${row.run.item.label} · ${usageCount(row.total_tokens.value)} tokens${
                      row.run.context_percent === null
                        ? ""
                        : ` · context ${row.run.context_percent}%`
                    }`
                  : " · no run read yet"}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>No agent at work on {gauge.name} in Town.</p>
      )}
    </div>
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
  names: TownSkyNames;
  data: WorldUsageAnalytics;
}) {
  const { run } = row;
  const tokens = usageReadsTokens(run.harness) && run.source !== "world";
  const project = row.identity?.project_id
    ? (data.projects.find((p) => p.id === row.identity!.project_id)?.label ??
      "Earlier project")
    : "No project";
  return (
    <dl className="town-chart-card">
      <Fact name="Item">
        {run.item.key === "none" ? "No branch" : run.item.label}
        {run.round ? ` · fixer round ${run.round}` : ""}
      </Fact>
      <Fact name="Role">
        <i
          className="town-chart-dot"
          style={{ background: townStarColour(run.role) }}
        />
        {usageRoleLabel(run.role)}
      </Fact>
      <Fact name="Agent">{names.agent(row.identity) ?? "Earlier agent"}</Fact>
      <Fact name="Harness">{usageHarnessName(run.harness)}</Fact>
      <Fact name="Project">{project}</Fact>
      <Fact name="When">
        {usageTime(run.first_at)}
        {run.live ? " · running now" : ` – ${usageTime(run.last_at)}`}
      </Fact>
      <Fact name="Tokens">
        {tokens
          ? usageMetricText(row.total_tokens, usageCount)
          : "not available for this harness"}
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

function metricsFacts(metrics: UsageAnalyticsMetrics) {
  return (
    <>
      <Fact name="At work">
        {usageMetricText(metrics.active_ms, usageDuration)}
      </Fact>
      <Fact name="Waiting on you">
        {usageMetricText(metrics.waiting_on_you_ms, usageDuration)}
      </Fact>
      <Fact name="Tokens">
        {usageMetricText(metrics.total_tokens, usageCount)}
      </Fact>
      <Fact name="Cost">{usageCostText(metrics)}</Fact>
      <Fact name="Pull requests">
        {usageMetricText(metrics.prs_opened, String)} opened ·{" "}
        {usageMetricText(metrics.prs_merged, String)} merged
      </Fact>
    </>
  );
}

export function GroupCard({ group }: { group: TownConstellation }) {
  const heaviest = [...group.stars]
    .filter((star) => star.row.total_tokens.value !== null)
    .sort((a, b) => b.row.total_tokens.value! - a.row.total_tokens.value!)
    .slice(0, 3);
  return (
    <div className="town-chart-card">
      <dl>
        <Fact name="Runs">{group.stars.length}</Fact>
        {metricsFacts(group.metrics)}
      </dl>
      {heaviest.length ? (
        <>
          <h4>Heaviest runs</h4>
          <ul>
            {heaviest.map((star) => (
              <li key={star.key}>
                {townStarTitle(star)} ·{" "}
                {usageCount(star.row.total_tokens.value)} tokens
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

export function TableCard({
  sky,
  data,
}: {
  sky: TownSky;
  data: WorldUsageAnalytics;
}) {
  const items = (data.runs?.by_item ?? []).slice(0, 5);
  const controller = useContext(TownInPlaceContext);
  // Every run opens its card from here, so a run whose star is out of the
  // Tab order is still one key press away; focus lands on its star.
  const open = (key: string) => {
    const id = usageRunCard(key);
    controller?.showCard(id);
    const star = Array.from(
      controller?.stage?.querySelectorAll<HTMLElement>("[data-control]") ?? [],
    ).find((element) => element.dataset.control === id);
    star?.focus({ preventScroll: true });
  };
  return (
    <div className="town-chart-card town-chart-table">
      <table>
        <caption>
          Every run shown as stars, by{" "}
          {TOWN_SKY_GROUP_LABEL[sky.group].toLowerCase()}
        </caption>
        <thead>
          <tr>
            <th scope="col">Run</th>
            <th scope="col">Tokens</th>
            <th scope="col">Cost</th>
          </tr>
        </thead>
        {sky.constellations.map((c) => (
          <tbody key={c.key}>
            <tr className="town-chart-table-group">
              <th scope="rowgroup">
                {c.label} · {c.stars.length} run
                {c.stars.length === 1 ? "" : "s"}
              </th>
              <td>{skyCount(c.metrics.total_tokens.value)}</td>
              <td>{usageCostText(c.metrics)}</td>
            </tr>
            {c.stars.map((star) => (
              <tr key={star.key} data-run={star.key}>
                <th scope="row">
                  <button
                    type="button"
                    className="town-chart-run-open"
                    onClick={() => open(star.key)}
                  >
                    {usageTime(star.row.run.first_at)} · {townStarTitle(star)}
                    {star.row.run.flags.length
                      ? ` · ${star.row.run.flags.map(usageFlagText).join("; ")}`
                      : ""}
                    {star.live ? " · running" : ""}
                  </button>
                </th>
                <td>
                  {star.hollow
                    ? "not available"
                    : usageCount(star.row.total_tokens.value)}
                </td>
                <td>{usageCostText(star.row)}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      {items.length ? (
        <>
          <h4>Top items by tokens</h4>
          <ul>
            {items.map((item) => (
              <li key={item.item.key}>
                {item.item.label} · {usageCount(item.tokens)} tokens ·{" "}
                {item.runs} run{item.runs === 1 ? "" : "s"}
                {item.fixer_rounds > 1
                  ? ` · ${item.fixer_rounds} fixer rounds`
                  : ""}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

export function RolesCard({ data }: { data: WorldUsageAnalytics }) {
  const roles = data.runs?.by_role ?? [];
  return (
    <div className="town-chart-card">
      <table>
        <thead>
          <tr>
            <th scope="col">Role</th>
            <th scope="col">Runs</th>
            <th scope="col">Tokens</th>
            <th scope="col">Typical run</th>
            <th scope="col">Typical calls</th>
          </tr>
        </thead>
        <tbody>
          {roles.map((role) => (
            <tr key={role.role ?? "none"}>
              <th scope="row">
                <i
                  className="town-chart-dot"
                  style={{ background: townStarColour(role.role) }}
                />
                {usageRoleLabel(role.role)}
              </th>
              <td>{role.runs}</td>
              <td>{usageCount(role.tokens)}</td>
              <td>{usageCount(role.per_run)}</td>
              <td>{usageCount(role.calls_per_run)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {roles.length ? null : <p>No runs this week.</p>}
      <h4>Runs at once</h4>
      <ul className="town-chart-legend">
        {USAGE_WORK.map((work) => (
          <li key={work}>
            <i
              className="town-chart-dot"
              style={{ background: WORK_COLOUR[work] }}
            />
            {USAGE_WORK_LABEL[work]}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReadCard({ data }: { data: WorldUsageAnalytics }) {
  const harnesses = [
    ...new Set([
      ...usageRunList(data.rows).map((row) => row.run.harness),
      ...data.limits.map((limit) => limit.harness),
    ]),
  ].sort();
  return (
    <ul className="town-chart-card town-chart-read">
      {harnesses.map((harness) => (
        <li key={harness}>
          <strong>{usageHarnessName(harness)}</strong>{" "}
          {usageReadsTokens(harness)
            ? "tokens, calls and cost from its session logs; time at work and waiting from World."
            : "tokens and cost not available: it keeps no log World reads. World measures its time at work and waiting, and its runs."}{" "}
          {usageReader(harness).limits
            ? "Limits from its own records."
            : "No limits reader: its gauge stays covered."}
        </li>
      ))}
      {(data.runs?.reach ?? []).map((reach) => (
        <li key={`reach:${reach.harness}`}>
          {usageReachText(reach, usageTime)}
        </li>
      ))}
      {harnesses.length ? null : <li>No harness at work this week.</li>}
      <li>
        <strong>Pull requests</strong>{" "}
        {data.coverage.pull_requests === "partial"
          ? "from GitHub, for work World linked to an agent."
          : "unknown: GitHub is not connected or could not be read."}
      </li>
    </ul>
  );
}
