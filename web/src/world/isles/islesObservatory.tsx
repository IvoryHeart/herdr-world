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
import type { TownDomeGauge } from "../places/observatory/model";
import type { ObservatoryGrouping } from "../places/observatory/runGroups";
import type { TownInPlaceLevel, TownInPlaceStep } from "../spatial/inPlace";
import {
  OBSERVATORY_SKY,
  observatoryCampus,
  zoneOf,
} from "../spatial/civicCampus";
import type { TownLook } from "../spatial/look";
import type { RoomOpening } from "../spatial/makeRoom";
import { BudgetCard, reset, ringColour, used } from "./IslesBudgetCard";
import {
  ISLES_CAMPUS_FLOOR,
  IslesCampusBuilder,
  type IslesCampusParts,
  islesCampusPlates,
} from "./islesCampus";
import { islesFigure } from "./islesFigure";
import { type IslesKit, flat, lit } from "./islesKit";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
  IslesCampusPlace,
} from "./islesPlaceController";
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
  islesSkyline,
  islesSkylineBoard,
  islesSkylineHarness,
} from "./islesSkyline";

/**
 * The Observatory opened in place in the World view (world-view design D6,
 * D7), on one floor: the sky chart lies on the ground as a round plaza, a
 * gauge per harness stands at the gate (spatial/civicCampus.ts
 * `observatoryCampus`). Every figure is the usage read's and World's: the
 * gauges the shared ones (places/observatory/model.ts `townDomeGauges`: the
 * inner ring the 5-hour window, the outer the week, a white tick where even
 * use would be now, a covered gauge for a harness with no reading, never
 * 0%), the agents World publishes at work standing by their harness's gauge
 * in their looks, and one star per run this week on the chart, placed by
 * when it started and how many tokens it read. The chart's parts are in the
 * prototype's units (its plan's `unit`) from the middle of its horizon.
 */

/** Up to three agents at work stand before a gauge, apart by a share of its
 * pad. */
const AX = [-0.3, 0, 0.3] as const;
/** The plaza: its radius and its stars' span. */
const R = OBSERVATORY_SKY;
const XS = R * 0.76;
/** The chart, unlit as the prototype's (#070d27 to #1d2c60). */
const SKY = "#111b44";
const WHITE = new Color(0xffffff);
/** At most this many stars, the newest. */
const STARS = 240;
/** How much larger a star lies on the ground than on the prototype's wall. */
const STAR = 1.5;

const ROLE = ISLES_RUN_ROLES;
const NO_ROLE = "#d8dce8";

const gold = lit("#d8a94c");
const stone = lit("#efe4cc");
const wood = lit("#7a5135");
const woodD = lit("#5e3c26");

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

/** The gauges on the wall: those read first, then by agents at work. */
function shownGauges(facts: IslesObservatoryFacts) {
  return [...facts.gauges]
    .sort(
      (a, b) =>
        Number(a.covered) - Number(b.covered) ||
        b.atWork - a.atWork ||
        a.harness.localeCompare(b.harness),
    )
    .slice(0, 3)
    .map((g, i, all) => ({
      ...g,
      // A harness has a gauge per folder; its agents stand at its first.
      stands: all.findIndex((one) => one.harness === g.harness) === i,
    }));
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

/** A gauge on its round stone, tilted to be read from the gate. */
function gauge(k: IslesKit, g: TownDomeGauge) {
  k.cyl(1.3, 1.4, 0.5, 20, stone, 0, 0.25, 0);
  k.cyl(1.22, 1.22, 0.04, 20, lit("#ddd0b6"), 0, 0.52, 0);
  if (g.covered) {
    // No reading: a covered gauge, never 0%.
    k.mesh(
      new SphereGeometry(1.05, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      lit("#a3a39e"),
      0,
      0.5,
      0,
    ).scale.y = 0.55;
    k.cyl(1.12, 1.16, 0.1, 18, lit("#8d8d88"), 0, 0.56, 0);
    return;
  }
  k.box(0.9, 0.5, 0.5, woodD, 0, 0.7, -0.45);
  const at = k.grp(0, 0.95, 0);
  at.rotation.x = -Math.PI / 2 + 0.5;
  at.scale.setScalar(1.45);
  k.cyl(0.84, 0.84, 0.1, 24, woodD, 0, 0, -0.06, at).rotation.x = Math.PI / 2;
  k.mesh(new TorusGeometry(0.82, 0.065, 6, 24), gold, 0, 0, 0.02, at);
  k.mesh(new CircleGeometry(0.8, 28), lit("#16204a"), 0, 0, 0, at);
  for (const [a, b] of [
    [0.45, 0.57],
    [0.62, 0.75],
  ] as const)
    k.mesh(new RingGeometry(a, b, 32), lit("#2a355e"), 0, 0, 0.012, at);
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
      0.04,
      at,
    ).rotation.z = a - Math.PI / 2;
  }
}

/** The brass telescope on its tripod, beside the plaza. */
function telescope(k: IslesKit) {
  k.cyl(1.1, 1.2, 0.2, 18, stone, 0, 0.1, 0);
  const scope = k.grp(0, 0.2, 0);
  for (const a of [0, 2.1, 4.2]) {
    const leg = k.cyl(
      0.05,
      0.07,
      1.3,
      5,
      wood,
      Math.cos(a) * 0.34,
      0.62,
      Math.sin(a) * 0.34,
      scope,
    );
    leg.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
  }
  k.box(0.4, 0.2, 0.4, woodD, 0, 1.28, 0, scope);
  const tube = k.grp(0, 1.45, 0, scope);
  tube.rotation.z = -0.75;
  tube.rotation.x = -0.3;
  k.cyl(0.14, 0.2, 2.6, 12, gold, 0, 0.7, 0, tube);
  k.cyl(0.23, 0.23, 0.18, 12, lit("#8a6424"), 0, 1.95, 0, tube);
}

/** Draws the Observatory: the plaza, its telescope and the gauges. */
function drawObservatory(
  plan: ReturnType<typeof observatoryCampus>,
  facts: IslesObservatoryFacts,
  harness: string | null,
  by: IslesStarsBy,
): IslesCampusParts {
  const build = new IslesCampusBuilder();
  const y = ISLES_CAMPUS_FLOOR;
  build.garden(plan.w, plan.d);
  build.hedge(plan.w, plan.d);
  build.walks(plan);
  build.kit(0, 0, plan.horizon, (k) => sky(k, facts, harness, by, plan));
  const plaza = zoneOf(plan, "sky");
  build.kit(
    plaza.x - plaza.w / 2 + 0.7,
    0,
    plaza.z - plaza.d / 2 + 0.7,
    telescope,
  );
  shownGauges(facts).forEach((g) => {
    const pad = zoneOf(plan, g.key);
    build.box(pad.w, y, pad.d, 0xe4d6b8, pad.x, y / 2, pad.z);
    build.kit(pad.x, y, pad.z + GAUGE.dial, (k) => gauge(k, g));
    ((g.stands && facts.agents.get(g.harness)) || [])
      .slice(0, AX.length)
      .forEach((agent, n) =>
        build.kit(pad.x + AX[n]! * pad.w, y, pad.z + GAUGE.agents, (k) =>
          islesFigure(k, agent.look, "stand", { x: 0, y: 0, z: 0 }),
        ),
      );
  });
  return build.parts;
}

/** Where a gauge and its agents stand on their pad, from its middle. */
const GAUGE = { dial: -0.55, agents: 0.85 };

/** The newest runs, as stars. */
const starsOf = (facts: IslesObservatoryFacts) =>
  [...facts.runs].sort((a, b) => b.at - a.at).slice(0, STARS);

type ChartPlan = ReturnType<typeof observatoryCampus>;

/** How far up the chart its days run at `x`: under the disc's rim, and on a
 * desktop under the board at its top. */
const roof = ({ low }: ChartPlan, x: number) =>
  Math.min(low ? 10.6 : R, low + Math.sqrt(R * R - x * x) - 0.3);

/** A desktop's chart is taller over its horizon than the prototype's. */
const stretch = ({ low }: ChartPlan) => (low ? 1.3 : 1);

/** A run's star: across by when it started, up by the tokens it read. */
function starAt(
  window: { from: number; until: number },
  run: IslesObservatoryRun,
  scale: { lo: number; hi: number },
  plan: ChartPlan,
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
  return {
    x,
    y:
      fill === null
        ? 2.2
        : Math.min(roof(plan, x) - 0.7, 2.7 + fill * 5.2 * stretch(plan)),
    size: STAR * (fill === null ? 0.07 : 0.07 + fill * 0.13),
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
function starPlaces(
  facts: IslesObservatoryFacts,
  by: IslesStarsBy,
  plan: ChartPlan,
) {
  const groups = by === "day" ? [] : islesStarGroups(facts.groups?.[by] ?? []);
  const shown = new Set(starsOf(facts).map((run) => run.key));
  const cluster = islesStarCluster(groups, shown);
  const scale = tokenScale(facts);
  const place = (run: IslesObservatoryRun) => {
    if (!facts.window) return null;
    const star = starAt(facts.window, run, scale, plan);
    if (by === "day") return star;
    const at = cluster.at.get(run.key);
    return at ? { ...star, x: at.x, y: at.y * stretch(plan) } : null;
  };
  const centres = cluster.centres.map((centre) => ({
    ...centre,
    top: centre.top + centre.y * (stretch(plan) - 1),
  }));
  return { groups, centres, place };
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

/** The sky chart on the ground, its days running away from the gate. */
function sky(
  k: IslesKit,
  facts: IslesObservatoryFacts,
  harness: string | null,
  by: IslesStarsBy,
  plan: ChartPlan,
) {
  const { low, terrace } = plan;
  // The kit draws at half a metre a unit.
  const ground = k.grp();
  ground.scale.setScalar(plan.unit / 0.5);
  // The plaza's stone, and on a phone the terrace its switches lie on.
  k.cyl(R + 0.35, R + 0.45, 0.24, 48, stone, 0, 0.12, -low, ground);
  if (terrace)
    k.box(2 * R, 0.24, terrace, stone, 0, 0.115, terrace / 2, ground);
  // Laid flat: across stays across, up runs away from the gate.
  const g = k.grp(0, 0.25, 0, ground);
  g.rotation.x = -Math.PI / 2;
  const DZ = 0.01;
  k.mesh(new CircleGeometry(R, 56), flat(SKY), 0, low, DZ, g);
  k.mesh(new TorusGeometry(R, 0.12, 6, 56), gold, 0, low, DZ, g);
  if (terrace) {
    const bottom = 0.3 - terrace;
    k.box(2 * R - 0.3, -bottom, 0.02, flat(SKY), 0, bottom / 2, DZ + 0.01, g);
    k.box(2 * R - 0.3, 0.12, 0.04, gold, 0, bottom, DZ + 0.02, g);
    for (const x of [-R + 0.15, R - 0.15])
      k.box(0.12, -bottom, 0.04, gold, x, bottom / 2, DZ + 0.02, g);
  }
  const across = 2 * Math.sqrt(R * R - low * low) - 0.3;
  k.box(across, 0.05, 0.02, gold, 0, -0.05, DZ + 0.03, g);
  k.box(across, 0.03, 0.01, lit("#5a6aa0"), 0, 1.62, DZ + 0.03, g);
  let seed = 917;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const speck = new Color();
  for (let i = 0; i < 220; i++) {
    const a = rand() * Math.PI * 2;
    const r = 1.8 + rand() * (R - 2.2);
    speck.set(SKY).lerp(WHITE, 0.15 + rand() * 0.35);
    k.box(
      0.035,
      0.035,
      0.01,
      flat(speck.getHex()),
      Math.cos(a) * r,
      low + Math.sin(a) * r,
      DZ + 0.01,
      g,
    );
  }
  islesDrawSkyline(k, g, facts.atOnce, harness, XS, DZ + 0.04);
  const window = facts.window;
  if (!window) return;
  // A line at each midnight.
  for (const day of days(window).slice(1)) {
    const x = xAt(window, day.from);
    const h = roof(plan, x) - 1.62;
    k.box(0.025, h, 0.01, lit("#3a4a86"), x, 1.62 + h / 2, DZ + 0.01, g);
  }
  // As the prototype's: a faint line joins the runs that worked on one
  // pull request, oldest to newest, while the stars stand by day.
  const scale = tokenScale(facts);
  const { place } = starPlaces(facts, by, plan);
  for (const chain of by === "day" ? chains(facts) : [])
    chain.slice(1).forEach((run, n) => {
      const a = starAt(window, chain[n]!, scale, plan);
      const b = starAt(window, run, scale, plan);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const line = k.box(
        len,
        0.022,
        0.005,
        lit("#8fa2e0"),
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
        DZ + 0.04,
        g,
      );
      line.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
    });
  starsOf(facts).forEach((run, i) => {
    const star = place(run);
    if (!star) return;
    const { x, y, size, fill } = star;
    const z = DZ + 0.06 + i * 0.0005;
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

/** The Observatory opened in place from `building` (islesCampusBase). */
export function islesObservatoryPlace(
  facts: IslesObservatoryFacts,
  building: Pick<RoomOpening, "key" | "island" | "base">,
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
): IslesCampusPlace {
  const by = horizon.starsBy ?? "day";
  const skyline = {
    harness: islesSkylineHarness(facts.atOnce, horizon.chosen),
    choose: horizon.choose,
  };
  const gauges = shownGauges(facts);
  const plan = observatoryCampus(
    gauges.map((g) => g.key),
    phone,
  );
  const { opening, plate } = islesCampusPlates(building, plan);
  const plaza = zoneOf(plan, "sky");
  const { unit } = plan;
  /**
   * A plate on the chart: x across, y away from the gate, in its units; a
   * phone's rows under the horizon a finger apart as the ground is seen.
   */
  const chart = (x: number, y: number, w: number, h: number) =>
    plate(
      x * unit,
      0.05,
      plan.horizon - y * unit * (phone && y < 0 ? 1.2 : 1),
      w * unit,
      h * unit,
    );
  const reading =
    facts.status === "ready"
      ? null
      : facts.status === "loading"
        ? "Reading usage…"
        : "Usage could not be read.";

  const firstLabels: IslesInPlaceLabel[] = [];
  const firstControls: IslesInPlaceControl[] = [];
  gauges.forEach((g) => {
    const pad = zoneOf(plan, g.key);
    const agents = facts.agents.get(g.harness) ?? [];
    const card = {
      title: g.name,
      body: <BudgetCard gauge={g} agents={agents} now={facts.now} />,
    };
    const [five, week] = g.rings;
    if (!g.covered)
      firstLabels.push({
        id: `dial:${g.key}`,
        look: "obs-dial",
        rect: plate(pad.x, 0.5, pad.z + GAUGE.dial, 0.9, 0.9),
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
      id: `budget:${g.key}`,
      label: `${g.name} budget: ${g.covered ? "no reading" : `5 hours ${used(five)}% used, week ${used(week)}% used`}, ${g.atWork} at work`,
      look: "obs-tag",
      // Over its dial, at the pad's back.
      rect: plate(
        pad.x,
        phone ? 0.55 : 1.1,
        pad.z - pad.d / 2,
        pad.w + (phone ? -0.1 : 0.12),
        phone ? 0.6 : 1.3,
      ),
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
    const standing = g.stands ? agents : [];
    standing.slice(0, AX.length).forEach((agent, n) =>
      firstLabels.push({
        id: `agent:${agent.id}`,
        look: "obs-agent",
        rect: plate(
          pad.x + AX[n]! * pad.w,
          // The middle one's name a line lower, clear of its neighbours'.
          -0.05,
          pad.z + GAUGE.agents + (n === 1 ? 0.62 : 0.3),
          1,
          0.24,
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
    if (standing.length > AX.length)
      firstControls.push({
        id: `more:${g.key}`,
        label: `${agents.length - AX.length} more ${g.name} agents at work`,
        look: "post-more",
        text: `+${agents.length - AX.length} more`,
        rect: plate(pad.x + pad.w / 2 - 0.5, 0.1, pad.z + 0.1, 0.9, 0.3),
        card,
      });
  });
  if (reading || !gauges.length)
    firstLabels.push({
      id: "note",
      look: "post-none",
      rect: plate(0, 0.2, plan.d / 2 - 1.9, 4.2, 0.5),
      content: (
        <span>{reading ?? "No harness has a reading or agents at work."}</span>
      ),
    });
  firstControls.push({
    id: "sky",
    label: `Open the sky chart: ${tok(facts.tokens)} tokens over ${facts.runs.length} runs this week`,
    look: "library-bar",
    text: `Sky chart · ${facts.runs.length} runs this week`,
    up: { target: null },
    // At the chart's back; on a phone at its front, by the gauges.
    rect: phone
      ? plate(0, 0.05, plaza.z + plaza.d / 2 - 0.45, 5, 0.6)
      : plate(0, 0.35, plaza.z - plaza.d / 2, 4.6, 0.5),
  });

  const secondLabels: IslesInPlaceLabel[] = [];
  if (facts.window && by === "day") {
    const window = facts.window;
    days(window).forEach((d, i) => {
      // Too narrow a part day (the read's first hours) goes unnamed.
      if (d.until - d.from < 4 * 3_600_000) return;
      const [from, until] = [xAt(window, d.from), xAt(window, d.until)];
      secondLabels.push({
        id: `day:${i}`,
        look: "obs-sky",
        // As wide as its day: the read's first and last are part days.
        rect: chart((from + until) / 2, 1.3, Math.min(2, until - from), 0.3),
        content: <span>{(phone ? dayLetter : day).format(d.from)}</span>,
      });
    });
  }
  // The pull requests that read the most carry "#N · tokens" over their
  // biggest star, as the prototype's chart labels its larger stars.
  if (facts.window && by === "day") {
    const window = facts.window;
    const byPr = new Map<number, IslesObservatoryRun[]>();
    // A tag's room, with its padding, in the chart's units; the ground's
    // tilt takes a fifth of a row.
    const [tagW, tagH] = phone ? [6.2, 1.8] : [2.8, 0.85];
    const tags: { x: number; y: number }[] = [];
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
        const star = starAt(window, top, tokenScale(facts), plan);
        // Heaviest first; one that would lie over another stands a row up.
        let y = star.y + star.size + 0.35;
        const covers = (tag: { x: number; y: number }) =>
          Math.abs(tag.x - star.x) < tagW && Math.abs(tag.y - y) < tagH - 1e-6;
        for (let over; (over = tags.find(covers)); ) y = over.y + tagH;
        tags.push({ x: star.x, y });
        secondLabels.push({
          id: `pr:${pr}`,
          look: "obs-star",
          rect: chart(star.x, y, tagW, tagH * 0.8),
          content: (
            <span>
              #{pr} · {tok(total)}
            </span>
          ),
        });
      });
  }
  const gathered = starPlaces(facts, by, plan);
  // Under the horizon: the skyline's switches, then how the stars stand.
  const horizonParts = islesSkylineBoard({
    atOnce: facts.atOnce,
    harness: skyline.harness,
    choose: skyline.choose,
    phone,
    up: 0,
    xs: XS,
    dials: new Map(
      gauges.flatMap((g) =>
        g.stands ? [[g.harness, zoneOf(plan, g.key).x / unit] as const] : [],
      ),
    ),
    dialY: 0.3,
    at: chart,
  });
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
    // Over the chart; on a phone under its switches.
    top: phone ? horizonParts.bottom - 3.4 : plan.low + R - 1.7,
    up: 0,
    at: chart,
  });
  secondLabels.push(...horizonParts.labels, ...board.labels);
  const secondControls: IslesInPlaceControl[] = [
    ...horizonParts.controls,
    ...board.controls,
    {
      id: "gauges",
      label: "Back to the gauges",
      look: "library-bar",
      text: "Back to the gauges",
      down: true,
      rect: phone
        ? chart(0, board.bottom - 1.7, 10.4, 1.6)
        : chart(0, horizonParts.bottom - 1.25, 5, 0.72),
    },
  ];

  const steps = (level: TownInPlaceLevel): readonly TownInPlaceStep[] =>
    level === 2
      ? [
          { label: "Gauges", level: 1, target: null },
          { label: "The sky chart", level: 2, target: null },
        ]
      : [{ label: "Gauges", level: 1, target: null }];
  return {
    key: "observatory",
    name: "Observatory",
    // The prototype's search field under the path (InPlaceSearch.tsx).
    search: { placeholder: "Search runs: agent, item, project" },
    hasUpper: true,
    steps,
    // A phone stands as near at both levels, so its chart reads at both.
    controls: (level) =>
      level === 2
        ? secondControls
        : phone
          ? [...firstControls, ...secondControls.filter((c) => !c.down)]
          : firstControls,
    labels: (level) =>
      level === 2
        ? secondLabels
        : phone
          ? [...firstLabels, ...secondLabels]
          : firstLabels,
    campus: {
      opening,
      facts: JSON.stringify([
        phone,
        gauges.map((g) => [
          g.key,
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
      draw: () => drawObservatory(plan, facts, skyline.harness, by),
    },
    // The chart nearer at its own level; nothing is made or moved for it.
    ground: (level) =>
      level === 2
        ? { x: plaza.x, z: plaza.z, w: plaza.w, d: plaza.d }
        : { x: 0, z: 0, w: plan.w, d: plan.d },
  };
}
