import { harnessColour } from "../../../../shared/harnessLabels";
import { usagePaceVerdict } from "../../../../shared/usageDerived";
import { townResetTime } from "../places/limits";
import type { TownDomeGauge, TownDomeRing } from "../places/observatory/model";
import type { IslesObservatoryAgent } from "./islesObservatory";

const EARLY = "#f39a2e";
const LOW = "#e5483d";

/** The ring's colour: red when reached or low, orange when early. */
export function ringColour(ring: TownDomeRing, harness: string) {
  if (ring.tone === "reached" || ring.tone === "low") return LOW;
  if (ring.tone === "early") return EARLY;
  return harnessColour(harness);
}

export const used = (ring: TownDomeRing) =>
  ring.cell.kind === "used"
    ? ring.cell.used
    : ring.cell.kind === "reached"
      ? 100
      : 0;

export const reset = (ring: TownDomeRing) =>
  "resetsAt" in ring.cell && ring.cell.resetsAt !== null
    ? townResetTime(ring.cell.resetsAt)
    : null;

/** A gauge's budget card: each window's use, its even-use tick and pace. */
export function BudgetCard({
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
