import {
  harnessColour,
  harnessName,
} from "../../../../../shared/harnessLabels";
import type { WorldUsageAnalytics } from "../../../../../shared/usageAnalytics";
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

export type TownObservatoryDial = {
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

function noReading(
  harness: string,
  atWork: TownObservatoryLights,
  note: string | null,
  signIn: boolean,
): TownObservatoryDial {
  return {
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
