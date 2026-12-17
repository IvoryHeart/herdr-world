import {
  Color,
  CircleGeometry,
  RingGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
} from "three";
import { harnessColour } from "../../../../shared/harnessLabels";
import type { UsageRunsAtOnce } from "../../../../shared/usageAnalytics";
import { usagePaceVerdict } from "../../../../shared/usageDerived";
import { townResetTime } from "../places/limits";
import type { TownDomeGauge, TownDomeRing } from "../places/observatory/model";
import type { ObservatoryGrouping } from "../places/observatory/runGroups";
import type { TownInPlaceLevel, TownInPlaceStep } from "../spatial/inPlace";
import type { TownLook } from "../spatial/look";
import { islesFigure } from "./islesFigure";
import {
  gableGeo,
  type IslesKit,
  islesPrototypeFrame,
  islesPrototypeRect,
  flat,
  lit,
} from "./islesKit";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
  IslesInPlacePlace,
} from "./islesPlaceController";
import { ISLES_GROUND } from "./islesPlaces";
import "./islesCivicInside.css";
import "./islesSkyChart.css";
import {
  ISLES_RUN_ROLES,
  type IslesStarGroup,
  IslesStarGroupsTable,
  type IslesStarsBy,
  islesSkyBoard,
  islesStarCluster,
  islesStarGroups,
} from "./islesSkyBoard";
import {
  islesDrawSkyline,
  islesGaugeX,
  islesSkyline,
  islesSkylineBoard,
  islesSkylineHarness,
} from "./islesSkyline";

/**
 * The Observatory opened in place in the World view (world-view design D6,
 * D7): the prototype's dome and sky chart (docs/design/world-view/
 * prototype.html, the observatory's `build`, `buildGauges`, `buildAgents`
 * and `buildSky`), in its units. Every figure is the usage read's and
 * World's: a gauge per harness from the shared gauges
 * (places/observatory/model.ts `townDomeGauges`: the inner ring the 5-hour
 * window, the outer the week, a white tick where even use would be now, a
 * covered gauge for a harness with no reading, never 0%), the agents World
 * publishes at work standing under their harness's gauge in their looks,
 * and above, the sky chart: one star per run this week, placed by when it
 * started and how many tokens it read.
 */

const P = 0.5;
const FL = 0.27;
const CEIL = 3.35;
const TB = CEIL + 0.12;
const TT = 6.75;
const GY = 2.2;
const GZ = -1.74;
const AX = [-0.8, 0, 0.8] as const;
/** The planetarium: its radius, its stars' span and its disc's plane. */
const R = 11;
const XS = R * 0.76;
// In front of the tower's dome (the prototype hides its tower up here).
const DZ = -0.9;
/** The sky chart stands this far over the hall's roof. */
const LIFT = 0.5;
/** The sky chart's disc, unlit as the prototype's (#070d27 to #1d2c60). */
const SKY = "#111b44";
const WHITE = new Color(0xffffff);
/** At most this many stars, the newest. */
const STARS = 240;

const EARLY = "#f39a2e";
const LOW = "#e5483d";
const ROLE = ISLES_RUN_ROLES;
const NO_ROLE = "#d8dce8";

const gold = lit("#d8a94c");
const creamD = lit("#ddd0b6");
const stone = lit("#efe4cc");
const wood = lit("#7a5135");
const woodD = lit("#5e3c26");
const teal = lit("#6fb8a6");

export type IslesObservatoryAgent = {
  id: string;
  name: string;
  look: TownLook;
};

type IslesObservatoryRun = {
  key: string;
  harness: string;
  role: string | null;
  at: number;
  tokens: number | null;
  live: boolean;
  /** The pull request the run worked on, as World linked it; else null. */
  pr: number | null;
};

export type IslesObservatoryFacts = {
  /** The read's state: a gauge or a star only from a ready read. */
  status: "loading" | "failed" | "ready";
  gauges: readonly TownDomeGauge[];
  /** The agents World publishes at work, by harness, in their looks. */
  agents: ReadonlyMap<string, readonly IslesObservatoryAgent[]>;
  runs: readonly IslesObservatoryRun[];
  /** The week the read covers. */
  window: { from: number; until: number } | null;
  /** The week's tokens, null when none were read. */
  tokens: number | null;
  /** Runs at once over the last 24 hours, per harness; null without a read. */
  atOnce: UsageRunsAtOnce | null;
  /** The week's runs by agent, project and room, as World names them. */
  groups?: Partial<Record<ObservatoryGrouping, readonly IslesStarGroup[]>>;
  now: number;
};

const tok = (n: number | null) =>
  n === null
    ? "not read"
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1)}M`
      : n >= 1e3
        ? `${Math.round(n / 1e3)}k`
        : String(n);

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/** The ring's colour: red when reached or low, orange when early. */
function ringColour(ring: TownDomeRing, harness: string) {
  if (ring.tone === "reached" || ring.tone === "low") return LOW;
  if (ring.tone === "early") return EARLY;
  return harnessColour(harness);
}

const used = (ring: TownDomeRing) =>
  ring.cell.kind === "used"
    ? ring.cell.used
    : ring.cell.kind === "reached"
      ? 100
      : 0;

const reset = (ring: TownDomeRing) =>
  "resetsAt" in ring.cell && ring.cell.resetsAt !== null
    ? townResetTime(ring.cell.resetsAt)
    : null;

/** The gauges on the wall: those read first, then by agents at work. */
function shownGauges(facts: IslesObservatoryFacts) {
  return [...facts.gauges]
    .sort(
      (a, b) =>
        Number(a.covered) - Number(b.covered) ||
        b.atWork - a.atWork ||
        a.harness.localeCompare(b.harness),
    )
    .slice(0, 3);
}

/** An arc from twelve o'clock clockwise to `pct`. */
function arc(
  k: IslesKit,
  r0: number,
  r1: number,
  pct: number,
  colour: string,
  parent: ReturnType<IslesKit["grp"]>,
) {
  if (pct <= 0) return;
  const len = (Math.PI * 2 * clamp(pct, 0, 100)) / 100;
  k.mesh(
    new RingGeometry(r0, r1, 32, 1, Math.PI / 2 - len, len),
    lit(colour),
    0,
    0,
    0.012,
    parent,
  );
}

function gauge(k: IslesKit, g: TownDomeGauge, x: number) {
  const at = k.grp(x, GY, GZ);
  k.box(1.15, 0.22, 0.04, lit("#d9ad55"), 0, 1.0, 0, at);
  if (g.covered) {
    // No reading: a covered gauge, never 0%.
    k.cyl(0.8, 0.88, 0.9, 16, lit("#9a9a96"), 0, -0.45, 0.05, at);
    k.mesh(
      new SphereGeometry(0.8, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      lit("#a3a39e"),
      0,
      0,
      0.05,
      at,
    );
    k.box(1.9, 0.12, 0.5, lit("#8d8d88"), 0, -0.92, 0.1, at);
    return;
  }
  k.mesh(new TorusGeometry(0.82, 0.065, 6, 24), gold, 0, 0, 0.02, at);
  k.mesh(new CircleGeometry(0.8, 28), lit("#16204a"), 0, 0, 0, at);
  for (const [a, b] of [
    [0.45, 0.57],
    [0.62, 0.75],
  ] as const)
    k.mesh(new RingGeometry(a, b, 32), lit("#2a355e"), 0, 0, 0.005, at);
  const [five, week] = g.rings;
  arc(k, 0.45, 0.57, used(five), ringColour(five, g.harness), at);
  arc(k, 0.62, 0.75, used(week), ringColour(week, g.harness), at);
  for (const [ring, r0, r1] of [
    [five, 0.43, 0.59],
    [week, 0.6, 0.77],
  ] as const) {
    if (ring.even === null) continue;
    const a = Math.PI / 2 - (Math.PI * 2 * ring.even) / 100;
    k.box(
      0.035,
      r1 - r0 + 0.04,
      0.01,
      lit("#ffffff"),
      (Math.cos(a) * (r0 + r1)) / 2,
      (Math.sin(a) * (r0 + r1)) / 2,
      0.02,
      at,
    ).rotation.z = a - Math.PI / 2;
  }
  k.box(0.5, 0.6, 0.14, woodD, 0, -1.2, 0.05, at);
}

/** The hall: plank floor, a starry wall over wainscot, stone sides, the tower. */
function hall(k: IslesKit, facts: IslesObservatoryFacts, phone: boolean) {
  // The prototype's plank floor.
  k.planks(9.2, 4.3, 0, FL + 0.04, 0.25, undefined, ["#c9a77a", "#b8966a"]);
  const wallH = CEIL - 1.05;
  k.box(9.2, wallH, 0.1, lit("#18245a"), 0, FL + 0.9 + wallH / 2 - 0.05, -1.95);
  // Stars on the wall.
  let seed = 4051;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 46; i++)
    k.box(
      0.05,
      0.05,
      0.01,
      lit("#fff6dc"),
      -4.4 + rand() * 8.8,
      FL + 1.0 + rand() * (wallH - 0.2),
      -1.89,
    );
  k.box(9.2, 0.9, 0.14, wood, 0, FL + 0.45, -1.9);
  for (let i = 0; i < 9; i++)
    k.box(0.9, 0.6, 0.03, woodD, -4 + i, FL + 0.45, -1.82);
  k.box(9.2, 0.08, 0.2, gold, 0, FL + 0.92, -1.87);
  k.box(9.4, 0.14, 0.3, creamD, 0, CEIL + 0.02, -1.95);
  for (const x of [-4.75, 4.75]) {
    k.box(0.32, CEIL, 4.4, stone, x, FL + CEIL / 2 - 0.15, 0.2);
    k.box(0.44, 0.2, 4.5, creamD, x, CEIL + 0.05, 0.2);
  }
  for (const s of [-1, 1])
    k.mesh(
      gableGeo(3.2, 1.6, 0.75),
      lit("#4f5f86"),
      s * 3.2,
      CEIL + 0.1,
      -2.75,
    );
  for (const x of [-1.55, 1.55])
    k.sphere(0.1, lit("#fff1cf"), x, CEIL - 0.3, -1.8);

  // The tower chamber: brick, a framed constellation, the brass telescope.
  const tower = k.grp(0, TB - 0.12, -2.75);
  const tH = TT - TB;
  k.box(3.4, tH, 0.12, lit("#3a445e"), 0, tH / 2, -0.8, tower);
  for (const x of [-1.62, 1.62])
    k.box(0.22, tH, 1.7, stone, x, tH / 2, 0, tower);
  k.box(3.3, 0.1, 1.7, lit("#c9a77a"), 0, 0.02, 0, tower);
  k.box(3.7, 0.22, 1.9, creamD, 0, tH, 0, tower);
  const dome = k.grp(0, tH + 0.1, 0, tower);
  k.mesh(
    new SphereGeometry(1.62, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    teal,
    0,
    0,
    0,
    dome,
  );
  k.mesh(
    new TorusGeometry(1.66, 0.07, 6, 16),
    gold,
    0,
    0.02,
    0,
    dome,
  ).rotation.x = Math.PI / 2;
  k.box(1.0, 1.25, 0.06, gold, -0.8, 1.95, -0.72, tower);
  k.box(0.88, 1.12, 0.07, lit("#0f1838"), -0.8, 1.95, -0.69, tower);
  for (const [x, y] of [
    [-1.0, 2.35],
    [-0.85, 2.15],
    [-0.65, 2.25],
    [-0.7, 1.8],
    [-0.9, 1.6],
    [-0.6, 1.5],
  ] as const)
    k.box(0.06, 0.06, 0.02, lit("#ffffff"), x, y, -0.65, tower);
  const scope = k.grp(0.55, 0.06, -0.15, tower);
  for (const a of [0, 2.1, 4.2]) {
    const leg = k.cyl(
      0.03,
      0.04,
      0.9,
      5,
      wood,
      Math.cos(a) * 0.22,
      0.42,
      Math.sin(a) * 0.22,
      scope,
    );
    leg.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
  }
  k.box(0.3, 0.14, 0.3, woodD, 0, 0.88, 0, scope);
  const tube = k.grp(0, 0.98, 0, scope);
  tube.rotation.z = 0.42;
  tube.rotation.x = -0.18;
  k.cyl(0.09, 0.13, 2.5, 12, gold, 0, 1.0, 0, tube);
  k.cyl(0.15, 0.15, 0.14, 12, lit("#8a6424"), 0, 2.2, 0, tube);

  // A gauge per harness and its agents at work in front.
  shownGauges(facts).forEach((g, i, all) => {
    const x = islesGaugeX(i, all.length, phone);
    gauge(k, g, x);
    (facts.agents.get(g.harness) ?? [])
      .slice(0, AX.length)
      .forEach((agent, n) =>
        islesFigure(
          k,
          agent.look,
          "stand",
          { x: x + AX[n]!, y: FL, z: -0.95 + (n === 1 ? 0.45 : 0) },
          { scale: 0.72 },
        ),
      );
  });
}

/** The newest runs, as stars. */
const starsOf = (facts: IslesObservatoryFacts) =>
  [...facts.runs].sort((a, b) => b.at - a.at).slice(0, STARS);

/** A run's star: across by when it started, up by the tokens it read. */
function starAt(
  window: { from: number; until: number },
  run: IslesObservatoryRun,
  scale: { lo: number; hi: number },
) {
  const fill =
    run.tokens === null
      ? null
      : clamp(
          (Math.log10(Math.max(1, run.tokens)) - scale.lo) /
            Math.max(0.5, scale.hi - scale.lo),
          0,
          1,
        );
  const x = xAt(window, run.at);
  // Never above the dome's rim at its edges.
  const top = Math.sqrt(R * R - x * x) - 1.0;
  return {
    x,
    y: fill === null ? 2.2 : Math.min(top, 2.7 + fill * 5.2),
    size: fill === null ? 0.07 : 0.07 + fill * 0.13,
    fill,
  };
}

/** The chart's height scale: the week's fewest and most tokens a run read,
 * on a log scale, so weeks of small runs and of large ones both fill it. */
function tokenScale(facts: IslesObservatoryFacts) {
  const logs = starsOf(facts).flatMap((run) =>
    run.tokens === null ? [] : [Math.log10(Math.max(1, run.tokens))],
  );
  return logs.length
    ? { lo: Math.min(...logs), hi: Math.max(...logs) }
    : { lo: 4.2, hi: 6.2 };
}

/** The shown runs of each pull request with more than one, oldest first. */
function chains(facts: IslesObservatoryFacts) {
  const by = new Map<number, IslesObservatoryRun[]>();
  for (const run of starsOf(facts))
    if (run.pr !== null) by.set(run.pr, [...(by.get(run.pr) ?? []), run]);
  return [...by.values()]
    .filter((runs) => runs.length > 1)
    .map((runs) => [...runs].sort((a, b) => a.at - b.at));
}

/**
 * Where each shown run's star stands: by when it began, or (gathered) in
 * its group's constellation, with each shown group's centre.
 */
function starPlaces(facts: IslesObservatoryFacts, by: IslesStarsBy) {
  const groups = by === "day" ? [] : islesStarGroups(facts.groups?.[by] ?? []);
  const shown = new Set(starsOf(facts).map((run) => run.key));
  const cluster = islesStarCluster(groups, shown);
  const scale = tokenScale(facts);
  const place = (run: IslesObservatoryRun) => {
    if (!facts.window) return null;
    const star = starAt(facts.window, run, scale);
    if (by === "day") return star;
    const at = cluster.at.get(run.key);
    return at ? { ...star, ...at } : null;
  };
  return { groups, centres: cluster.centres, place };
}

/** Pull requests labelled on the chart: the ones whose runs read the most. */
const LABELLED = 5;

/** Where a time stands across the chart. */
function xAt(window: { from: number; until: number }, at: number) {
  const span = Math.max(1, window.until - window.from);
  return (
    -XS + ((clamp(at, window.from, window.until) - window.from) / span) * 2 * XS
  );
}

/** The read's days, each from its midnight (or the read's start) to the next. */
function days(window: { from: number; until: number }) {
  const out: { from: number; until: number }[] = [];
  let from = window.from;
  while (from < window.until && out.length < 9) {
    const next = new Date(from);
    next.setHours(24, 0, 0, 0);
    const until = Math.min(window.until, next.getTime());
    out.push({ from, until });
    from = until;
  }
  return out;
}

/** The sky chart, from the upper level's floor. */
function sky(
  k: IslesKit,
  facts: IslesObservatoryFacts,
  harness: string | null,
  by: IslesStarsBy,
) {
  const g = k.grp(0, LIFT, 0);
  k.mesh(new CircleGeometry(R, 48, 0, Math.PI), flat(SKY), 0, 0, DZ, g);
  k.mesh(new TorusGeometry(R, 0.14, 6, 48, Math.PI), gold, 0, 0, DZ, g);
  k.box(2 * R + 0.3, 0.22, 0.3, gold, 0, -0.05, DZ, g);
  k.box(2 * R - 0.4, 0.02, 0.01, lit("#5a6aa0"), 0, 1.62, DZ + 0.01, g);
  let seed = 917;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const speck = new Color();
  for (let i = 0; i < 220; i++) {
    const a = rand() * Math.PI;
    const r = 1.8 + rand() * (R - 2.2);
    speck.set(SKY).lerp(WHITE, 0.15 + rand() * 0.35);
    k.box(
      0.035,
      0.035,
      0.01,
      flat(speck.getHex()),
      Math.cos(a) * r,
      Math.sin(a) * r,
      DZ + 0.01,
      g,
    );
  }
  islesDrawSkyline(k, g, facts.atOnce, harness, XS, DZ + 0.02);
  const window = facts.window;
  if (!window) return;
  // A line at each midnight.
  for (const day of days(window).slice(1)) {
    const x = xAt(window, day.from);
    const h = Math.sqrt(R * R - x * x) - 1.9;
    k.box(0.025, h, 0.01, lit("#3a4a86"), x, 1.62 + h / 2, DZ + 0.01, g);
  }
  // As the prototype's: a faint line joins the runs that worked on one
  // pull request, oldest to newest, while the stars stand by day.
  const scale = tokenScale(facts);
  const { place } = starPlaces(facts, by);
  for (const chain of by === "day" ? chains(facts) : [])
    chain.slice(1).forEach((run, n) => {
      const a = starAt(window, chain[n]!, scale);
      const b = starAt(window, run, scale);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const line = k.box(
        len,
        0.022,
        0.005,
        lit("#8fa2e0"),
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
        DZ + 0.02,
        g,
      );
      line.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
    });
  starsOf(facts).forEach((run, i) => {
    const star = place(run);
    if (!star) return;
    const { x, y, size, fill } = star;
    const z = DZ + 0.03 + i * 0.0005;
    const colour = (run.role && ROLE[run.role]?.[1]) || NO_ROLE;
    if (fill === null) {
      k.mesh(
        new RingGeometry(0.7 * size, size, 12),
        flat("#c8d0e8"),
        x,
        y,
        z,
        g,
      );
      return;
    }
    const shape = new Shape();
    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * Math.PI * 2 + Math.PI / 2;
      const r = (p % 2 ? 0.38 : 1) * size;
      if (p) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    k.mesh(new ShapeGeometry(shape), flat(colour), x, y, z, g);
    if (run.live)
      k.mesh(
        new RingGeometry(1.5 * size, 1.85 * size, 16),
        flat(colour),
        x,
        y,
        z - 0.001,
        g,
      );
  });
}

/** A gauge's budget card: each window's use, its even-use tick and pace. */
function BudgetCard({
  gauge: g,
  agents,
  now,
}: {
  gauge: TownDomeGauge;
  agents: readonly IslesObservatoryAgent[];
  now: number;
}) {
  return (
    <div className="isles-library-card">
      {g.covered ? (
        <p className="isles-library-card-sub">
          {g.why ?? "No reading."} The gauge is covered: it is never shown as
          0%.
        </p>
      ) : (
        g.rings
          .filter((ring) => ring.cell.kind !== "none")
          .map((ring) => {
            const verdict = usagePaceVerdict(ring.pace, now, g.stale);
            const when = reset(ring);
            return (
              <div key={ring.label} className="isles-obs-bar">
                <b>
                  {ring.label} <span>{used(ring)}% used</span>
                </b>
                <div
                  className="isles-obs-track"
                  role="img"
                  aria-label={`${used(ring)}% used${ring.even === null ? "" : `; even use would be ${ring.even}% now`}`}
                >
                  <i
                    style={{
                      width: `${used(ring)}%`,
                      background: ringColour(ring, g.harness),
                    }}
                  />
                  {ring.even === null ? null : (
                    <span style={{ left: `calc(${ring.even}% - 1px)` }} />
                  )}
                </div>
                <small>
                  {when ? `Resets ${when}` : "Reset unknown"}
                  {ring.even === null
                    ? ""
                    : " · the white tick is even use now"}
                </small>
                <small data-tone={verdict.tone}>{verdict.text}</small>
              </div>
            );
          })
      )}
      <h5>At work now</h5>
      {agents.length ? (
        <ul>
          {agents.map((agent) => (
            <li key={agent.id}>{agent.name}</li>
          ))}
        </ul>
      ) : (
        <p className="isles-library-card-sub">
          Nobody is at work on this harness.
        </p>
      )}
      <p className="isles-library-card-sub">
        On the dial the inner ring is the 5-hour window and the outer ring is
        the week.
      </p>
    </div>
  );
}

/** The heaviest runs of the week, for the sky chart's table card. */
function RunsCard({ facts }: { facts: IslesObservatoryFacts }) {
  const heaviest = [...facts.runs]
    .sort((a, b) => (b.tokens ?? -1) - (a.tokens ?? -1))
    .slice(0, 10);
  return (
    <div className="isles-library-card">
      <p className="isles-library-card-sub">
        {facts.runs.length} runs this week · {tok(facts.tokens)} tokens
      </p>
      <ul>
        {heaviest.map((run) => (
          <li key={run.key}>
            {(run.role && ROLE[run.role]?.[0]) || "Run"} · {run.harness} ·{" "}
            {tok(run.tokens)}
            {run.live ? " · running" : ""}
          </li>
        ))}
      </ul>
      <p className="isles-library-card-sub">
        Colours: worker gold, fixer light blue, reviewer pink-red, checker
        white, scout lavender; a hollow star read no tokens.
      </p>
    </div>
  );
}

const day = new Intl.DateTimeFormat("en-GB", { weekday: "short" });
// A phone's days by one letter, so a part day's never crowds (X28).
const dayLetter = new Intl.DateTimeFormat("en-GB", { weekday: "narrow" });

/**
 * The Observatory opened in place at `at` (its floor's centre in world
 * metres; its building's centre `dz` in front of its plot's).
 */
export function islesObservatoryPlace(
  facts: IslesObservatoryFacts,
  at: { x: number; y: number; z: number },
  building: { w: number; h: number; d: number },
  dz: number,
  phone: boolean,
  /**
   * The skyline's chosen harness and how to choose another; how the stars
   * stand (by day unless chosen) and how to choose another layout.
   */
  horizon: {
    chosen: string | null;
    choose(harness: string): void;
    starsBy?: IslesStarsBy;
    chooseStars?(by: IslesStarsBy): void;
  } = {
    chosen: null,
    choose: () => {},
  },
): IslesInPlacePlace {
  const by = horizon.starsBy ?? "day";
  const rect = islesPrototypeRect(at, ISLES_GROUND, dz);
  const skyline = {
    harness: islesSkylineHarness(facts.atOnce, horizon.chosen),
    choose: horizon.choose,
  };
  // The upper level's floor, in the prototype's units over the ground.
  const UP = (at.y + building.h - ISLES_GROUND) / P + LIFT;
  const gauges = shownGauges(facts);
  const reading =
    facts.status === "ready"
      ? null
      : facts.status === "loading"
        ? "Reading usage…"
        : "Usage could not be read.";

  const firstLabels: IslesInPlaceLabel[] = [];
  const firstControls: IslesInPlaceControl[] = [];
  gauges.forEach((g, i) => {
    const x = islesGaugeX(i, gauges.length, phone);
    const agents = facts.agents.get(g.harness) ?? [];
    const card = {
      title: g.name,
      body: <BudgetCard gauge={g} agents={agents} now={facts.now} />,
    };
    firstLabels.push({
      id: `plate:${g.harness}`,
      look: "obs-plate",
      rect: rect(x, GY + 1.0, GZ + 0.1, 1.15, 0.24),
      content: <span>{g.name}</span>,
    });
    const [five, week] = g.rings;
    if (!g.covered)
      firstLabels.push({
        id: `dial:${g.harness}`,
        look: "obs-dial",
        rect: rect(x, GY, GZ + 0.1, 0.9, 0.9),
        content: (
          <span>
            <small>5 h</small>
            <b>{five.cell.kind === "none" ? "–" : `${used(five)}%`}</b>
            <small>
              wk {week.cell.kind === "none" ? "–" : `${used(week)}%`}
            </small>
          </span>
        ),
      });
    const verdict = g.covered
      ? null
      : usagePaceVerdict(five.pace ?? week.pace, facts.now, g.stale);
    firstControls.push({
      id: `budget:${g.harness}`,
      label: `${g.name} budget: ${g.covered ? "no reading" : `5 hours ${used(five)}% used, week ${used(week)}% used`}, ${g.atWork} at work`,
      look: "obs-tag",
      rect: rect(x, 0.2, 2.9, phone ? 2.6 : 2.85, phone ? 0.95 : 1.12),
      card,
      content: (
        <span
          className="isles-obs-tag"
          data-covered={g.covered || undefined}
          style={{ "--c": harnessColour(g.harness) } as React.CSSProperties}
        >
          <b>
            <i />
            {g.name}
            <em>{g.atWork} at work</em>
          </b>
          {g.covered ? (
            <small>limits no reading</small>
          ) : phone ? null : (
            <>
              <small>
                5 h {used(five)}% used
                {reset(five) ? ` · resets ${reset(five)}` : ""}
              </small>
              <small>
                week {used(week)}% used
                {reset(week) ? ` · resets ${reset(week)}` : ""}
              </small>
              {verdict ? (
                <small data-tone={verdict.tone}>{verdict.text}</small>
              ) : null}
            </>
          )}
        </span>
      ),
    });
    agents.slice(0, AX.length).forEach((agent, n) =>
      firstLabels.push({
        id: `agent:${agent.id}`,
        look: "obs-agent",
        rect: rect(
          x + AX[n]!,
          FL + 0.05,
          -0.95 + (n === 1 ? 0.45 : 0) + 0.4,
          1.4,
          0.3,
        ),
        content: (
          <span
            style={{ "--c": harnessColour(g.harness) } as React.CSSProperties}
          >
            {agent.name}
          </span>
        ),
      }),
    );
    if (agents.length > AX.length)
      firstControls.push({
        id: `more:${g.harness}`,
        label: `${agents.length - AX.length} more ${g.name} agents at work`,
        look: "post-more",
        text: `+${agents.length - AX.length} more`,
        rect: rect(x + 1.05, FL + 0.2, -1.0, 1.1, 0.4),
        card,
      });
  });
  if (reading || !gauges.length)
    firstLabels.push({
      id: "note",
      look: "post-none",
      rect: rect(0, GY, GZ + 0.2, 4.2, 0.5),
      content: (
        <span>{reading ?? "No harness has a reading or agents at work."}</span>
      ),
    });
  firstControls.push({
    id: "sky",
    label: `Open the sky chart: ${tok(facts.tokens)} tokens over ${facts.runs.length} runs this week`,
    look: "library-bar",
    text: `▲ Open the sky chart · ${facts.runs.length} runs this week`,
    up: { target: null },
    rect: phone
      ? rect(0, TT + 2.3, -2.75, 3.6, 0.5)
      : rect(3.8, TT + 0.3, -2.75, 3.6, 0.5),
  });

  const secondLabels: IslesInPlaceLabel[] = [];
  if (facts.window && by === "day") {
    const window = facts.window;
    days(window).forEach((d, i) => {
      // Too narrow a part day (the read's first hours) goes unnamed.
      if (d.until - d.from < 4 * 3_600_000) return;
      secondLabels.push({
        id: `day:${i}`,
        look: "obs-sky",
        rect: rect(
          (xAt(window, d.from) + xAt(window, d.until)) / 2,
          UP + 1.3,
          DZ + 0.05,
          2.0,
          0.3,
        ),
        content: <span>{(phone ? dayLetter : day).format(d.from)}</span>,
      });
    });
  }
  // The pull requests that read the most carry "#N · tokens" over their
  // biggest star, as the prototype's chart labels its larger stars.
  if (facts.window && by === "day") {
    const window = facts.window;
    const byPr = new Map<number, IslesObservatoryRun[]>();
    for (const run of starsOf(facts))
      if (run.pr !== null) byPr.set(run.pr, [...(byPr.get(run.pr) ?? []), run]);
    [...byPr.entries()]
      .map(([pr, runs]) => ({
        pr,
        total: runs.reduce((sum, run) => sum + (run.tokens ?? 0), 0),
        top: [...runs].sort((a, b) => (b.tokens ?? 0) - (a.tokens ?? 0))[0]!,
      }))
      .filter((entry) => entry.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, LABELLED)
      .forEach(({ pr, total, top }) => {
        const star = starAt(window, top, tokenScale(facts));
        secondLabels.push({
          id: `pr:${pr}`,
          look: "obs-star",
          rect: rect(
            star.x,
            UP + star.y + star.size + 0.28,
            DZ + 0.05,
            1.9,
            0.3,
          ),
          content: (
            <span>
              #{pr} · {tok(total)}
            </span>
          ),
        });
      });
  }
  const gathered = starPlaces(facts, by);
  const board = islesSkyBoard({
    by,
    gathered,
    choose: horizon.chooseStars ?? (() => {}),
    runs: facts.runs,
    harnesses: [
      ...new Set([
        ...gauges.map((g) => g.harness),
        ...facts.runs.map((run) => run.harness),
      ]),
    ],
    table: {
      title: "This week",
      body: (
        <>
          <RunsCard facts={facts} />
          <IslesStarGroupsTable by={by} groups={gathered.groups} />
        </>
      ),
    },
    phone,
    top: phone ? UP + R + 5.4 : UP + R - 0.25,
    up: UP,
    at: (x, y, w, h) => rect(x, y, DZ + 0.1, w, h),
  });
  secondLabels.push(...board.labels);
  const horizonParts = islesSkylineBoard({
    atOnce: facts.atOnce,
    harness: skyline.harness,
    choose: skyline.choose,
    phone,
    up: UP,
    xs: XS,
    dials: new Map(
      gauges.map((g, i) => [g.harness, islesGaugeX(i, gauges.length, phone)]),
    ),
    dialY: GY,
    at: (x, y, w, h) => rect(x, y, DZ + 0.1, w, h),
  });
  secondLabels.push(...horizonParts.labels);
  const secondControls: IslesInPlaceControl[] = [
    ...horizonParts.controls,
    ...board.controls,
    {
      id: "dome",
      label: "Back to the dome",
      look: "library-bar",
      text: "▼ Back to the dome",
      down: true,
      // A phone's stands a row under its switches, clear of the dials
      // and the hours (X28).
      rect: phone
        ? rect(0, horizonParts.bottom - 2.9, DZ + 0.1, 10.4, 0.5)
        : rect(R * 0.55, UP - 0.9, DZ + 0.1, 3.0, 0.5),
    },
  ];

  const steps = (level: TownInPlaceLevel): readonly TownInPlaceStep[] =>
    level === 2
      ? [
          { label: "The dome", level: 1, target: null },
          { label: "The sky chart", level: 2, target: null },
        ]
      : [{ label: "The dome", level: 1, target: null }];
  return {
    key: "observatory",
    name: "Observatory",
    // The prototype's search field under the path (InPlaceSearch.tsx).
    search: { placeholder: "Search runs: agent, item, project" },
    hasUpper: true,
    steps,
    controls: (level) => (level === 2 ? secondControls : firstControls),
    labels: (level) => (level === 2 ? secondLabels : firstLabels),
    drawing: {
      key: "observatory",
      at,
      size: building,
      rise: (R + LIFT + 0.4) * P,
      upperWidth: 2 * R * P,
      walls: 0xefe6d2,
      civic: true,
      facts: JSON.stringify([
        gauges.map((g) => [
          g.harness,
          g.covered,
          g.rings.map((r) => [used(r), r.even, r.tone]),
        ]),
        [...facts.agents].map(([h, list]) => [
          h,
          list.slice(0, AX.length).map((a) => a.look),
        ]),
        starsOf(facts).map((r) => [r.at, r.tokens, r.role, r.live, r.pr]),
        by,
        gathered.groups.map((group) => [group.key, group.runKeys]),
        facts.window,
        islesSkyline(facts.atOnce, skyline.harness),
      ]),
      inside: [],
      upper: [],
      art: {
        inside: (k) => hall(k, facts, phone),
        upper: (k) => sky(k, facts, skyline.harness, by),
      },
    },
    // Level 1 nearer than the prototype's 25 and aimed higher: World's dome
    // holds fewer harnesses and stands taller.
    frame: (level) =>
      islesPrototypeFrame(
        rect,
        0,
        level === 2 ? UP + (phone ? 1.5 : 4.9) : phone ? 3.5 : 3.75,
        level === 2 ? DZ : -0.6,
        level === 2 ? (phone ? 92 : 31) : phone ? 42 : 23.5,
        phone,
      ),
  };
}
