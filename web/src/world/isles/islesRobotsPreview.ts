/**
 * The preview scene's robots (`?scene=world-preview`): one synthetic tick,
 * in the shape World would publish, and the looks to choose from. Played on
 * that page alone; nothing here reaches World.
 *
 * - `&robots=crate|tin|trolley` draws one look; `&robots=all` draws the
 *   three side by side.
 * - The tick, "atlas tick", runs in the storefront room and reports to an
 *   agent in another. Its round is: all well, found something, three quick
 *   runs in one trip, failed, late, and well again.
 * - `&tick=ok|found|burst|failed|late` starts the round there.
 */

import { clock } from "../../clock";
import type { Machine, MachineOutcome } from "../spatial/machines";
import type { IslesAgent } from "./islesModel";
import {
  type IslesRobotLook,
  ISLES_ROBOT_LOOK,
  ISLES_ROBOT_LOOKS,
} from "./islesRobots";

type Step = {
  id: "ok" | "found" | "burst" | "failed" | "late";
  /** How long it stands before the next step. */
  ms: number;
  /** Runs finished as it begins, and how the last of them ended. */
  runs: number;
  outcome: MachineOutcome;
  text: string;
};

const EVERY_MS = 5 * 60_000;
/** Long enough for a trip out and back (islesWalk.ts ISLES_WALK_MAX_MS). */
const TRIP_MS = 22_000;
/** The first step waits for the page to settle. */
const START_MS = 3_000;

const ROUND: readonly Step[] = [
  {
    id: "ok",
    ms: TRIP_MS,
    runs: 1,
    outcome: "ok",
    text: "3 pull requests checked, nothing to do",
  },
  {
    id: "found",
    ms: TRIP_MS,
    runs: 1,
    outcome: "found",
    text: "#44 is ready to merge",
  },
  {
    id: "burst",
    ms: TRIP_MS,
    runs: 3,
    outcome: "ok",
    text: "3 pull requests checked, nothing to do",
  },
  {
    id: "failed",
    ms: 12_000,
    runs: 1,
    outcome: "failed",
    text: "Could not reach the forge",
  },
  {
    id: "late",
    ms: 12_000,
    runs: 0,
    outcome: "failed",
    text: "Could not reach the forge",
  },
];

/** @internal Exported for its test. The tick as step `n` of its round leaves it. */
export function islesPreviewTick(
  n: number,
  start: number,
  now: number,
  agents: readonly Pick<IslesAgent, "key" | "plot">[],
): Machine | null {
  const room = agents[0]?.plot;
  if (room === undefined) return null;
  const handler = agents.find((agent) => agent.plot !== room);
  let runs = 0;
  for (let step = start; step <= n; step++)
    runs += ROUND[step % ROUND.length]!.runs;
  const step = n < start ? null : ROUND[n % ROUND.length]!;
  return {
    id: "preview:atlas-tick",
    generation: 1,
    live: true,
    name: "atlas tick",
    room,
    state: step?.id === "late" || step?.id === "failed" ? step.id : "waiting",
    handler: handler?.key ?? null,
    everyMs: EVERY_MS,
    nextAt: step?.id === "late" ? now - 4 * 60_000 : now + EVERY_MS,
    runs,
    lastRun: step && { at: now, outcome: step.outcome, text: step.text },
  };
}

/** @internal Exported for its test. The look of the nth robot of a kind. */
export function islesPreviewLook(search: string) {
  const asked = new URLSearchParams(search).get("robots");
  if (asked === "all")
    return (n: number) => ISLES_ROBOT_LOOKS[n % ISLES_ROBOT_LOOKS.length]!;
  const look = ISLES_ROBOT_LOOKS.find((one) => one === asked);
  return (): IslesRobotLook => look ?? ISLES_ROBOT_LOOK;
}

export type IslesRobotsPreview = {
  look(n: number): IslesRobotLook;
  machines(agents: readonly IslesAgent[]): readonly Machine[];
};

/** Plays the round, handing each step to `show`; returns how to stop it. */
export function playIslesRobotsPreview(
  search: string,
  show: (preview: IslesRobotsPreview) => void,
) {
  const look = islesPreviewLook(search);
  const asked = new URLSearchParams(search).get("tick");
  const start = Math.max(
    0,
    ROUND.findIndex((step) => step.id === asked),
  );
  let timer: ReturnType<typeof clock.setTimeout>;
  const play = (n: number) => {
    const at = clock.now();
    show({
      look,
      machines: (agents) => {
        const tick = islesPreviewTick(n, start, at, agents);
        return tick ? [tick] : [];
      },
    });
    timer = clock.setTimeout(
      () => play(n + 1),
      n < start ? START_MS : ROUND[n % ROUND.length]!.ms,
    );
  };
  // First as it stood before its first run here, so that run is news.
  play(start - 1);
  return () => clock.clearTimeout(timer);
}
