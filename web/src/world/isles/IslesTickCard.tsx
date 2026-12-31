import "./islesTickCard.css";
import type { MachineOutcome } from "../spatial/machines";
import type { IslesTick } from "./useIslesRobots";

const OUTCOMES: Record<MachineOutcome, string> = {
  ok: "All well",
  found: "Found something",
  failed: "Failed",
};

/**
 * A pressed tick's card: its state, its last run and who it reports to.
 * `handler` is that agent's name, or null.
 */
export function IslesTickCard({
  tick,
  handler,
}: {
  tick: IslesTick;
  handler: string | null;
}) {
  const { lastRun } = tick.machine;
  return (
    <dl className="isles-tick-card">
      <dt>State</dt>
      <dd>{tick.words}</dd>
      <dt>Last run</dt>
      <dd>
        {lastRun
          ? `${OUTCOMES[lastRun.outcome]}: ${lastRun.text}`
          : "Not known yet"}
      </dd>
      <dt>Reports to</dt>
      <dd>{handler ?? "Nobody"}</dd>
    </dl>
  );
}
