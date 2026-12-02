import type { CSSProperties } from "react";
import { usagePaceShort } from "../../../../shared/usageDerived";
import type { OfficeAgent } from "../officeProjectionTypes";
import type { TownBox } from "./townInPlace";
import { townFuelClock } from "./townLimits";
import {
  TOWN_DOME_AGENTS,
  type TownDomeGauge,
  type townDomeSpots,
} from "./townObservatoryInsideModel";
import { townDomeHarnessColour } from "./townObservatoryInsidePaint";
import { cellText } from "./TownObservatoryCards";

/**
 * The dome's text (change town-observatory-inside): each gauge's plate,
 * dial and reset over the painted dome, and its tag. It words what
 * `townDomeGauges` read; the place (TownObservatoryInside.tsx) lays it out.
 */

/** A box's place within its origin box, in CSS. */
const at = (b: TownBox, origin: TownBox): CSSProperties => ({
  left: b.x0 - origin.x0,
  top: b.y0 - origin.y0,
  width: b.x1 - b.x0,
  height: b.y1 - b.y0,
});

/**
 * The ring a gauge leads with: its five hours, or its week when the reading
 * has no five-hour window (Codex can report its week alone).
 */
export function leadRing(gauge: TownDomeGauge) {
  const [five, week] = gauge.rings;
  return five.cell.kind === "none" && week.cell.kind !== "none"
    ? { ring: week, label: "week" }
    : { ring: five, label: "5 h" };
}

export function GaugeTag({
  gauge,
  now,
}: {
  gauge: TownDomeGauge;
  now: number;
}) {
  const [five, week] = gauge.rings;
  const lead = leadRing(gauge).ring;
  const pace = gauge.stale
    ? "Out of date: pace unknown"
    : lead.pace
      ? usagePaceShort(lead.pace, now)
      : "Pace unknown";
  return (
    <span
      className="town-dome-tag"
      data-stale={gauge.stale || undefined}
      data-covered={gauge.covered || undefined}
      style={
        { "--harness": townDomeHarnessColour(gauge.harness) } as CSSProperties
      }
    >
      <span className="town-dome-tag-head">
        <b>
          {gauge.name}
          <span className="town-dome-tag-short">
            {" "}
            {gauge.covered
              ? "no reading"
              : lead.cell.kind === "used"
                ? `${lead.cell.used}%`
                : lead.cell.kind === "reached"
                  ? "limit"
                  : "—"}
          </span>
        </b>
        {gauge.atWork ? (
          <span className="town-dome-tag-more">{gauge.atWork} at work</span>
        ) : null}
      </span>
      {gauge.covered ? (
        <>
          <span className="town-dome-tag-more">
            <i>limits</i> no reading
          </span>
          <span className="town-dome-tag-more">{gauge.why}</span>
          <span className="town-dome-tag-short">
            {gauge.atWork} at work · tokens still count
          </span>
        </>
      ) : (
        <>
          <span className="town-dome-tag-more">
            <i>5 h</i> {cellText(five)}
          </span>
          <span className="town-dome-tag-more">
            <i>week</i> {cellText(week)}
          </span>
          <span className="town-dome-tag-pace" data-tone={lead.tone}>
            {pace}
          </span>
        </>
      )}
    </span>
  );
}

export function DomeReadouts({
  wall,
  gauges,
  spots,
  standing,
  waiting,
}: {
  wall: TownBox;
  gauges: readonly TownDomeGauge[];
  spots: ReturnType<typeof townDomeSpots>;
  standing: readonly (readonly OfficeAgent[])[];
  waiting: string | null;
}) {
  const percent = (cell: TownDomeGauge["rings"][number]["cell"]) =>
    cell.kind === "used"
      ? `${cell.used}%`
      : cell.kind === "reached"
        ? "limit"
        : "—";
  return (
    <div className="town-dome-readouts" aria-hidden="true">
      {waiting ? (
        <p className="town-dome-waiting" style={{ top: 130 }}>
          {waiting}
        </p>
      ) : null}
      {gauges.map((gauge, index) => {
        const spot = spots[index]!;
        const size = spot.gauge.x1 - spot.gauge.x0;
        const [five, week] = gauge.rings;
        const lead = leadRing(gauge);
        const more = standing[index]!.length - TOWN_DOME_AGENTS;
        const reset =
          lead.ring === five &&
          five.cell.kind !== "none" &&
          five.cell.resetsAt !== null
            ? // Within five hours, so the time alone is unambiguous.
              townFuelClock(five.cell.resetsAt)
            : null;
        return (
          <div key={gauge.harness} data-stale={gauge.stale || undefined}>
            <span className="town-dome-plate" style={at(spot.plate, wall)}>
              {gauge.name}
            </span>
            {gauge.covered ? (
              <span
                className="town-dome-bell"
                style={at(
                  {
                    ...spot.gauge,
                    y0: spot.gauge.y0 + size * 0.55,
                    y1: spot.gauge.y0 + size * 0.55 + 4,
                  },
                  wall,
                )}
              >
                no reading
              </span>
            ) : (
              <span
                className="town-dome-dial"
                data-tone={lead.ring.tone}
                style={
                  { ...at(spot.gauge, wall), "--size": size } as CSSProperties
                }
              >
                <span>{lead.label}</span>
                <strong>{percent(lead.ring.cell)}</strong>
                <span>
                  {lead.ring === five ? `wk ${percent(week.cell)}` : "no 5 h"}
                </span>
              </span>
            )}
            {!gauge.covered && (reset || gauge.stale) ? (
              <span
                className="town-dome-reset"
                style={
                  {
                    // In the gap at the dial's foot, above the heads of the
                    // agents standing in front of it.
                    left: (spot.gauge.x0 + spot.gauge.x1) / 2 - wall.x0,
                    top: spot.gauge.y0 - wall.y0 + size * 0.74,
                    "--size": size,
                  } as CSSProperties
                }
              >
                {gauge.stale ? "out of date" : `↻ ${reset}`}
              </span>
            ) : null}
            {more > 0 ? (
              <span
                className="town-dome-more"
                style={{
                  left: spot.feet[TOWN_DOME_AGENTS - 1]!.x - wall.x0 + 6,
                  top: spot.feet[0]!.y - wall.y0 - 10,
                }}
              >
                +{more}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
