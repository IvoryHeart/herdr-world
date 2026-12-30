/**
 * Robots: the deterministic programs beside the agents (World 3D game UX,
 * package 5a). An agent thinks; a robot only runs. Two kinds stand on facts:
 *
 * - A **checker** beside a pull request's truck: World's published check
 *   result (`WorkChecks`), so its lamp says what the pull request's card
 *   says. It never moves by itself: "pending" does not prove a job runs.
 * - A **tick**: a program that declared itself to World, with a handler and
 *   a schedule. World publishes none yet; only the preview scene has one
 *   (isles/islesRobotsPreview.ts), in the shape World would publish.
 *
 * Which trip a finished run makes is worked out here (MachineTrips), never
 * in a view's drawing. Pure, but for the trips' page memory.
 */

import type { TownWarehouseParcel } from "../places/warehouse/model";

/* ---------- Checkers ---------- */

type CheckerResult = "pass" | "fail" | "pending" | "unknown";

export type Checker = {
  /** The pull request's work item key: its truck's. */
  item: string;
  result: CheckerResult;
  /** "Checks failed". */
  words: string;
};

const CHECKER_WORDS: Record<CheckerResult, string> = {
  pass: "Checks passed",
  fail: "Checks failed",
  pending: "Checks pending",
  unknown: "Checks unknown",
};

/**
 * The checker beside a pull request: World's check result, unknown under
 * World's unknown mark (its detail is stale, partial or unread); none for a
 * pull request without checks.
 */
export function pullRequestChecker(
  parcel: Pick<TownWarehouseParcel, "key" | "checks" | "unknown">,
): Checker | null {
  if (parcel.checks === "none") return null;
  const result = parcel.unknown ? "unknown" : parcel.checks;
  return { item: parcel.key, result, words: CHECKER_WORDS[result] };
}

/* ---------- Ticks ---------- */

/** How a run ended: all well, it found something, or it failed. */
export type MachineOutcome = "ok" | "found" | "failed";

type MachineState = "running" | "waiting" | "late" | "failed" | "stopped";

/** A declared tick, as World would publish it. */
export type Machine = {
  /** Its terminal's identity: unique. */
  id: string;
  /** Its runtime's generation: a new one starts afresh. */
  generation: number;
  /** Its host is ready and its facts are current. */
  live: boolean;
  name: string;
  /** Its terminal's room key. */
  room: string;
  /** World's word for it; "late" is World's to decide, never a view's. */
  state: MachineState;
  /** The agent it reports to (its World node ID), or null. */
  handler: string | null;
  everyMs: number;
  /** When its next run is due (epoch ms), or null when unknown. */
  nextAt: number | null;
  /** Runs finished since it was declared. */
  runs: number;
  lastRun: { at: number; outcome: MachineOutcome; text: string } | null;
};

/** @internal Exported for its test. How long a robot stands at its handler before it turns back. */
export const MACHINE_PAUSE_MS = 1200;

/**
 * One trip, between two places on the robot's way (0 its home, 1 its
 * handler). A failed run's robot stops on the way and stays there.
 */
type MachineTrip = {
  begin: number;
  /** When it reaches `to`. */
  arrive: number;
  /** When it is home again; `arrive` for one that stops. */
  home: number;
  from: number;
  to: number;
  outcome: MachineOutcome;
  /** The finished runs it carries news of. */
  count: number;
};

/** What stands at its handler: the last trip's news. */
type MachineCup = { outcome: "ok" | "found"; count: number };

type Track = {
  generation: number;
  live: boolean;
  runs: number;
  /** Where it rests between trips. */
  rest: number;
  trip: MachineTrip | null;
  cup: MachineCup | null;
  /** Runs finished while it was out: its next trip's. */
  waiting: { outcome: MachineOutcome; count: number } | null;
};

/** What a robot needs of its way: how long it drives it, and where it stops. */
export type MachineWay = {
  /** The whole way, one way, in ms. */
  ms: number;
  /** The share of the way at which a failed run stops. */
  stop: number;
};

/** A robot now: where it is on its way, what it carries and what it left. */
export type MachinePose = {
  /** 0 at home, 1 at its handler. */
  share: number;
  heading: "out" | "back" | "still";
  carrying: MachineCup | null;
  /** The cup standing at its handler. */
  cup: MachineCup | null;
  /** Stopped by a failed run. */
  stopped: boolean;
};

const HOME: MachinePose = {
  share: 0,
  heading: "still",
  carrying: null,
  cup: null,
  stopped: false,
};

const cupOf = (trip: Pick<MachineTrip, "outcome" | "count">) =>
  trip.outcome === "failed"
    ? null
    : { outcome: trip.outcome, count: trip.count };

/** Two runs' news in one: a failure is the last word; a finding is kept. */
function together(
  before: Track["waiting"],
  outcome: MachineOutcome,
  count: number,
): NonNullable<Track["waiting"]> {
  return {
    count: (before?.count ?? 0) + count,
    outcome:
      outcome === "ok" && before?.outcome === "found" ? "found" : outcome,
  };
}

/**
 * The trips of the ticks shown: one trip for each finished run, and one for
 * those that finish while the robot is out. A run World already had when a
 * tick is first seen, after a reconnect or on a stale host is not news: no
 * trip is ever replayed. A tick with no handler, or no way to it, stays home.
 */
export class MachineTrips {
  private tracks = new Map<string, Track>();

  /**
   * Take the machines at `now` (clock.monotonic()). `wayOf` is a machine's
   * way to its handler, null without one. `still` (calm, reduced motion)
   * drives nowhere: the cup is simply there. Returns whether anything
   * changed.
   */
  update(
    machines: readonly Machine[],
    wayOf: (machine: Machine) => MachineWay | null,
    now: number,
    still: boolean,
  ): boolean {
    let changed = false;
    const next = new Map<string, Track>();
    for (const machine of machines) {
      const was = this.tracks.get(machine.id);
      const way = machine.handler === null ? null : wayOf(machine);
      const stop = way && machine.state === "failed" ? way.stop : 0;
      if (
        !was ||
        !was.live ||
        !machine.live ||
        was.generation !== machine.generation ||
        machine.runs < was.runs
      ) {
        const track: Track = {
          generation: machine.generation,
          live: machine.live,
          runs: machine.runs,
          rest: stop,
          trip: null,
          cup: null,
          waiting: null,
        };
        changed ||= !was || was.rest !== track.rest || !!was.trip || !!was.cup;
        next.set(machine.id, track);
        continue;
      }
      const track: Track = { ...was };
      next.set(machine.id, track);
      const runs = machine.runs - was.runs;
      track.runs = machine.runs;
      if (runs > 0 && machine.lastRun)
        track.waiting = together(track.waiting, machine.lastRun.outcome, runs);
      // A trip that is over leaves its cup, or its robot where it stopped.
      if (track.trip && now >= track.trip.home) {
        track.cup = cupOf(track.trip);
        track.rest = track.trip.outcome === "failed" ? track.trip.to : 0;
        track.trip = null;
        changed = true;
      }
      if (!way) {
        changed ||= !!track.trip || !!track.cup || track.rest !== 0;
        track.trip = null;
        track.waiting = null;
        track.cup = null;
        track.rest = 0;
        continue;
      }
      if (still) {
        if (track.trip || track.waiting) {
          const news = track.waiting ?? track.trip!;
          track.cup = cupOf(news);
          track.rest = news.outcome === "failed" ? way.stop : 0;
          track.trip = null;
          track.waiting = null;
          changed = true;
        }
        continue;
      }
      if (track.trip || !track.waiting) continue;
      const { outcome, count } = track.waiting;
      const from = track.rest;
      const to = outcome === "failed" ? way.stop : 1;
      const arrive = now + Math.abs(to - from) * way.ms;
      track.trip = {
        begin: now,
        arrive,
        home:
          outcome === "failed" ? arrive : arrive + MACHINE_PAUSE_MS + way.ms,
        from,
        to,
        outcome,
        count,
      };
      track.waiting = null;
      changed = true;
    }
    changed ||= next.size !== this.tracks.size;
    this.tracks = next;
    return changed;
  }

  /**
   * The poses as they stand: where a machine's robot is at any later time,
   * until the next update.
   */
  poses(): (id: string, now: number) => MachinePose {
    const tracks = this.tracks;
    return (id, now) => {
      const track = tracks.get(id);
      return track ? machinePose(track, now) : HOME;
    };
  }

  /** When a trip next ends, so the next one can set off; or null. */
  nextChange(now: number): number | null {
    let next: number | null = null;
    for (const { trip } of this.tracks.values())
      if (trip && trip.home > now && (next === null || trip.home < next))
        next = trip.home;
    return next;
  }
}

function machinePose(track: Track, now: number): MachinePose {
  const { trip } = track;
  const stopped = track.rest > 0;
  if (!trip)
    return {
      share: track.rest,
      heading: "still",
      carrying: null,
      cup: track.cup,
      stopped,
    };
  const news = cupOf(trip);
  if (now < trip.arrive) {
    const k = Math.max(0, (now - trip.begin) / (trip.arrive - trip.begin));
    return {
      share: trip.from + (trip.to - trip.from) * k,
      heading: trip.to >= trip.from ? "out" : "back",
      carrying: news,
      cup: track.cup,
      stopped: false,
    };
  }
  if (trip.outcome === "failed")
    return {
      share: trip.to,
      heading: "still",
      carrying: null,
      cup: track.cup,
      stopped: true,
    };
  const turned = trip.arrive + MACHINE_PAUSE_MS;
  const back = trip.home - turned;
  const share =
    now < turned || back <= 0
      ? trip.to
      : Math.max(0, 1 - (now - turned) / back);
  return {
    share: now >= trip.home ? 0 : share,
    heading: now < turned || now >= trip.home ? "still" : "back",
    carrying: null,
    cup: news,
    stopped: false,
  };
}

/* ---------- In words ---------- */

const minutes = (ms: number) => {
  const m = Math.max(1, Math.floor(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`;
};

/** @internal Exported for its test. What its label says beside its name: only what is worth a look, or null. */
export function machineAlert(machine: Machine, now: number): string | null {
  if (machine.state === "late")
    return machine.nextAt === null
      ? "Late"
      : `Late ${minutes(now - machine.nextAt)}`;
  if (machine.state === "failed") return "Failed";
  return null;
}

/** @internal Exported for its test. Its state in words, for its card and its accessible name. */
export function machineWords(machine: Machine, now: number): string {
  const alert = machineAlert(machine, now);
  if (alert) return alert;
  if (machine.state === "stopped") return "Stopped";
  if (machine.state === "running") return "Running";
  return `Every ${minutes(machine.everyMs)}`;
}
