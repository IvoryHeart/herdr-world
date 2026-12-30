import {
  harnessColour,
  harnessName,
} from "../../../../../shared/harnessLabels";
import type {
  UsagePace,
  WorldUsageAnalytics,
} from "../../../../../shared/usageAnalytics";
import {
  usageEvenPercent,
  usagePaceAt,
} from "../../../../../shared/usageDerived";
import { usageReader } from "../../../../../shared/usageHarnesses";
import type { UsageReadState } from "../../usage/usageStore";
import {
  townFuelGauges,
  townFuelNotes,
  townResetTime,
  type TownFuelWindow,
} from "../limits";

/**
 * Town's observatory (#1029): where the crew's subscription budget is
 * watched. Its sign shows each harness's 5-hour and weekly windows, used and
 * when each resets; its windows light for the agents at work on each
 * harness; it opens the Usage screens. It reads only `world.usage.analytics`
 * (the run read the Usage screens share) and World's published count of
 * agents at work (shared/agentStatus.ts `publishedAtWork`), and keeps
 * their honesty rules: no reading is "no reading", a stale one says so, a
 * refusal shows as "limit" with its reset, never as a level.
 *
 * Pure: the read model, shared by every view that shows the observatory
 * (world-view design D6); Town's geometry is townObservatoryLot.ts.
 */

/** The windows' lights: one per agent at work, by harness. */
export type TownObservatoryLights = { harness: string; count: number }[];

/** One window of one harness on the sign. */
export type TownObservatoryCell =
  | {
      kind: "used";
      label: string;
      used: number;
      low: boolean;
      resetsAt: number | null;
    }
  | { kind: "reached"; label: string; resetsAt: number | null }
  | { kind: "none"; label: string };

type TownObservatoryDial = {
  /** Its harness and configuration folder: one dial each. */
  key: string;
  harness: string;
  name: string;
  /** Its one colour (shared/harnessLabels.ts): the at-work badge's. */
  colour: string;
  /** The 5 h window, then the week, each as read or "none". */
  cells: TownObservatoryCell[];
  stale: boolean;
  /**
   * The one reading its cells show: its host's connection and generation
   * and when it was seen; null without one.
   */
  reading: {
    connectionId: string;
    generation: number;
    observedAt: number;
  } | null;
  /** Agents at work on this harness now. */
  atWork: number;
  /** Why it keeps no readable limits, when it does not. */
  note: string | null;
  /** The service says its login must sign in again (`needs_sign_in`). */
  signIn: boolean;
};

export type TownObservatory =
  /** No read yet. */
  | { status: "loading" }
  /** The read failed or is too old to show. */
  | { status: "failed"; atWork: TownObservatoryLights }
  | {
      status: "ready";
      dials: TownObservatoryDial[];
      atWork: TownObservatoryLights;
    };

/** The sign's columns: the windows the mandate names, in this order. */
const WINDOWS = [
  { minutes: 300, label: "5 h" },
  { minutes: 10080, label: "week" },
] as const;

/**
 * The agents at work World published, by harness (shared/agentStatus.ts):
 * what lights the windows and stands at the open boards, never a count of
 * Town's own.
 */
export function townObservatoryAtWork(
  atWork: Readonly<Record<string, number>> | undefined,
): ReadonlyMap<string, number> {
  return new Map(Object.entries(atWork ?? {}).filter(([, count]) => count > 0));
}

/** One light per agent at work, by harness, in harness order. */
function lights(atWork: ReadonlyMap<string, number>): TownObservatoryLights {
  return [...atWork.keys()]
    .sort()
    .map((harness) => ({ harness, count: atWork.get(harness) ?? 0 }))
    .filter((light) => light.count > 0);
}

function cell(
  window: TownFuelWindow | undefined,
  label: string,
): TownObservatoryCell {
  if (!window) return { kind: "none", label };
  if (window.reached)
    return { kind: "reached", label, resetsAt: window.resetsAt };
  return {
    kind: "used",
    label,
    used: window.used,
    low: window.low,
    resetsAt: window.resetsAt,
  };
}

/**
 * The observatory as the read has it now, with the agents at work World
 * published (`townObservatoryAtWork`).
 */
export function townObservatory(
  state: UsageReadState,
  published: ReadonlyMap<string, number>,
  now: number,
): TownObservatory {
  if (state.status === "idle" || state.status === "loading")
    return { status: "loading" };
  if (state.status === "failed")
    return { status: "failed", atWork: lights(published) };
  return townObservatoryFrom(state.data, published, now);
}

/** @internal A ready read's sign, for tests; views read `townObservatory`. */
export function townObservatoryFrom(
  data: WorldUsageAnalytics,
  published: ReadonlyMap<string, number>,
  now: number,
): TownObservatory {
  const atWork = lights(published);
  const gauges = townFuelGauges(data.limits, now);
  const notes = townFuelNotes(data.limits, gauges);
  const dials: TownObservatoryDial[] = gauges.map((gauge) => {
    const reached = gauge.windows.find((w) => w.reached);
    return {
      key: dialKey(gauge),
      harness: gauge.harness,
      name: gauge.name,
      colour: harnessColour(gauge.harness),
      cells: WINDOWS.map(({ label }) =>
        cell(
          reached && (reached.label === label || reached.label === "limit")
            ? reached
            : gauge.windows.find((w) => w.label === label && !w.reached),
          label,
        ),
      ),
      stale: gauge.stale,
      reading: {
        connectionId: gauge.connectionId,
        generation: gauge.connectionGeneration,
        observedAt: gauge.observedAt,
      },
      atWork: atWork.find((l) => l.harness === gauge.harness)?.count ?? 0,
      note: null,
      signIn: gauge.signIn !== null,
    };
  });
  // A harness at work with no reading, or one that keeps none, still shows.
  const named = new Set(dials.map((d) => d.harness));
  for (const note of notes)
    if (!named.has(note.harness)) {
      named.add(note.harness);
      dials.push(
        noReading(note.harness, atWork, note.reason, note.kind === "sign-in"),
      );
    }
  for (const light of atWork)
    if (!named.has(light.harness))
      dials.push(noReading(light.harness, atWork, null, false));
  return { status: "ready", dials, atWork };
}

/** A harness's limits are one dial per configuration folder (#1865). */
const dialKey = (of: Pick<UsagePace, "harness" | "folder">) =>
  of.folder ? `${of.harness}/${of.folder.key}` : of.harness;

function noReading(
  harness: string,
  atWork: TownObservatoryLights,
  note: string | null,
  signIn: boolean,
): TownObservatoryDial {
  return {
    key: harness,
    harness,
    name: harnessName(harness),
    colour: harnessColour(harness),
    cells: WINDOWS.map(({ label }) => ({ kind: "none", label })),
    stale: false,
    reading: null,
    atWork: atWork.find((l) => l.harness === harness)?.count ?? 0,
    note,
    signIn,
  };
}

/** "40% · 17:20", "limit · Tue 14:00", "no reading". */
export function townObservatoryCellText(cell: TownObservatoryCell) {
  const reset =
    "resetsAt" in cell && cell.resetsAt !== null
      ? townResetTime(cell.resetsAt)
      : null;
  switch (cell.kind) {
    case "used":
      return reset ? `${cell.used}% · ${reset}` : `${cell.used}%`;
    case "reached":
      return reset ? `limit · ${reset}` : "limit";
    case "none":
      return "no reading";
  }
}

/** A cell in words for names: "5 h 40% used, resets Tue 14:00". */
export function townObservatoryCellSpoken(cell: TownObservatoryCell) {
  const reset =
    "resetsAt" in cell && cell.resetsAt !== null
      ? `, resets ${townResetTime(cell.resetsAt)}`
      : "";
  switch (cell.kind) {
    case "used":
      return `${cell.label} ${cell.used}% used${reset}`;
    case "reached":
      return `${cell.label} limit reached${reset}`;
    case "none":
      return `${cell.label} no reading`;
  }
}

/**
 * The sign in short, as the prototype's Observatory label: the 5-hour
 * window nearest its limit, "5 h 39% used" or "5 h limit"; null with no
 * reading.
 */
export function townObservatoryShort(observatory: TownObservatory) {
  if (observatory.status !== "ready") return null;
  let best: { text: string; used: number } | null = null;
  for (const dial of observatory.dials) {
    const cell = dial.cells[0];
    if (!cell || cell.kind === "none") continue;
    const used = cell.kind === "reached" ? 101 : cell.used;
    if (!best || used > best.used)
      best = {
        used,
        text:
          cell.kind === "reached"
            ? `${cell.label} limit`
            : `${cell.label} ${cell.used}% used`,
      };
  }
  return best?.text ?? null;
}

/** The whole sign in words, for the button's name. */
export function townObservatorySpoken(observatory: TownObservatory) {
  if (observatory.status === "loading") return "reading usage";
  if (observatory.status === "failed") return "usage unavailable";
  if (!observatory.dials.length) return "no budget reading yet";
  return observatory.dials
    .map((dial) => {
      const work = dial.atWork ? `, ${dial.atWork} at work` : "";
      const old = dial.stale ? ", out of date" : "";
      return `${dial.name}${work}: ${dial.cells
        .map(townObservatoryCellSpoken)
        .join(", ")}${old}`;
    })
    .join("; ");
}

/** Below this share left a ring turns red, as on the sign (townLimits.ts). */
const LOW_LEFT = 15;

/** One ring of a gauge: the 5-hour window inside, the week outside. */
export type TownDomeRing = {
  label: "5 h" | "week";
  cell: TownObservatoryCell;
  /** Its pace as it stands now; null without a reading. */
  pace: UsagePace | null;
  /** Where even use would be now, 0–100; null when unknown. */
  even: number | null;
  /** How the ring is coloured. */
  tone: "normal" | "early" | "low" | "reached" | "none";
};

export type TownDomeGauge = {
  /** Its harness and configuration folder: one dial each. */
  key: string;
  harness: string;
  name: string;
  /** No reading of either window: a covered gauge. */
  covered: boolean;
  /** Why a covered gauge has no reading, in words. */
  why: string | null;
  /** The service says its login must sign in again (`needs_sign_in`). */
  signIn: boolean;
  /** Its reading is out of date: dimmed, pace unknown. */
  stale: boolean;
  rings: [TownDomeRing, TownDomeRing];
  atWork: number;
  /** Every host's paces of this harness, for its budget card. */
  hosts: UsagePace[];
};

/** Why a covered gauge has no reading. */
function townDomeCoveredWhy(harness: string, note: string | null) {
  if (note) return note;
  return usageReader(harness).limits
    ? "No reading seen on this host yet."
    : `World has no limits reader for ${harnessName(harness)}.`;
}

function townDomeRing(
  label: "5 h" | "week",
  cell: TownObservatoryCell,
  dial: TownObservatoryDial,
  paces: readonly UsagePace[],
  now: number,
): TownDomeRing {
  const minutes = label === "5 h" ? 300 : 10080;
  // The pace of the very reading the cell shows: the same host connection,
  // generation, observation and window, never another host's.
  const reading = dial.reading;
  const raw =
    reading && cell.kind !== "none"
      ? (paces.find(
          (p) =>
            p.connection_id === reading.connectionId &&
            p.connection_generation === reading.generation &&
            p.observed_at === reading.observedAt &&
            (cell.kind === "reached"
              ? p.used_percent === null &&
                (p.window_minutes === minutes || p.window_minutes === null)
              : p.used_percent !== null && p.window_minutes === minutes),
        ) ?? null)
      : null;
  const pace = raw ? usagePaceAt(raw, now) : null;
  const even =
    pace && !dial.stale && pace.verdict !== "unknown"
      ? usageEvenPercent(minutes, pace.resets_at, now)
      : null;
  let tone: TownDomeRing["tone"] = "normal";
  if (cell.kind === "none") tone = "none";
  else if (cell.kind === "reached") tone = "reached";
  else if (100 - cell.used < LOW_LEFT) tone = "low";
  else if (pace?.verdict === "early") tone = "early";
  return { label, cell, pace, even, tone };
}

/**
 * Each harness's limit readings, with agents at work or a reading: the
 * Observatory's gauges (Town's limit boards, the World view's dome).
 */
export function townDomeGauges(
  data: WorldUsageAnalytics,
  working: ReadonlyMap<string, number>,
  now: number,
): TownDomeGauge[] {
  const observatory = townObservatoryFrom(data, working, now);
  if (observatory.status !== "ready") return [];
  return observatory.dials.map((dial: TownObservatoryDial) => {
    const hosts = data.paces.filter(
      (p) =>
        p.harness === dial.harness &&
        (!dial.reading || dialKey(p) === dial.key),
    );
    const covered = dial.cells.every((c) => c.kind === "none");
    return {
      key: dial.key,
      harness: dial.harness,
      name: dial.name,
      covered,
      why: covered ? townDomeCoveredWhy(dial.harness, dial.note) : null,
      signIn: dial.signIn,
      stale: dial.stale,
      rings: [
        townDomeRing("5 h", dial.cells[0]!, dial, hosts, now),
        townDomeRing("week", dial.cells[1]!, dial, hosts, now),
      ],
      atWork: dial.atWork,
      hosts,
    };
  });
}
