import { clock } from "../../clock";
import { memo, useContext, useMemo, useState, type CSSProperties } from "react";
import { harnessColour } from "../../../../shared/harnessLabels";
import type { OfficeAgent, OfficeRoom } from "../officeProjectionTypes";
import { useUsageAnalytics } from "../usage/usageStore";
import { TOWN_TILE as T, type TownLayout } from "./townLayout";
import {
  TOWN_OBSERVATORY_WINDOW,
  TOWN_OBSERVATORY_WINDOWS,
  townObservatoryLit,
  townObservatoryLot,
} from "./townObservatoryLot";
import {
  townObservatory,
  townObservatoryCellSpoken,
  townObservatoryCellText,
  townObservatorySpoken,
  townObservatoryAtWork,
  type TownObservatory as Observatory,
  type TownObservatoryCell,
} from "../places/observatory/model";
import { townCivicSigns } from "./townCivicSigns";
import { townInPlaceFixtureOn } from "./TownInPlaceFixture";
import { useTownObservatoryInside } from "./TownObservatoryInside";
import { TownWorldObjectContext } from "./townWorldObject";
import "./townObservatory.css";

/** A harness's one colour (shared/harnessLabels.ts), for its light and badge. */
const harnessStyle = (colour: string) =>
  ({ "--harness": colour }) as CSSProperties;

/**
 * The observatory's DOM layer (#1029): its sign with each harness's 5 h and
 * week used and when each resets, and a lit window per agent at work, on
 * a narrow (phone) town too (#1351). The building, the sign and the town
 * center's ring open it in place (TownObservatoryInside.tsx).
 */
export const TownObservatory = memo(function TownObservatory({
  layout,
  agents,
  rooms,
}: {
  layout: TownLayout;
  agents: ReadonlyMap<string, OfficeAgent>;
  rooms: ReadonlyMap<string, OfficeRoom>;
}) {
  const state = useUsageAnalytics("run", "7d");
  // Who is at work: World's one count (shared/agentStatus.ts), never Town's.
  const published = useContext(TownWorldObjectContext)?.coverage.atWork;
  const atWorkByHarness = useMemo(
    () => townObservatoryAtWork(published),
    [published],
  );
  const observatory = townObservatory(state, atWorkByHarness, clock.now());
  const [enabled] = useState(() => !townInPlaceFixtureOn());
  const open = useTownObservatoryInside({
    layout,
    agents,
    rooms,
    state,
    atWork: atWorkByHarness,
    enabled,
  });
  const lot = townObservatoryLot(layout);
  const at = townCivicSigns(layout, T).observatory;
  const name = `Observatory: ${townObservatorySpoken(observatory)}${open ? ". Open the observatory" : ""}`;
  const press = (event: React.MouseEvent) => {
    event.stopPropagation();
    open?.({ from: "sign" });
  };
  const atWork = observatory.status === "loading" ? [] : observatory.atWork;
  const { lit, more } = townObservatoryLit(atWork);
  return (
    <>
      <button
        type="button"
        className="town-observatory-sign"
        data-town-place="observatory"
        data-help="town.observatory"
        data-quiet={observatory.status !== "ready" || undefined}
        style={{ left: at.x, top: at.y }}
        aria-label={name}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={press}
      >
        <span className="town-observatory-title" aria-hidden="true">
          OBSERVATORY
        </span>
        <SignBody observatory={observatory} />
      </button>
      <div className="town-observatory-lights" aria-hidden="true">
        {lit.map((harness, index) => {
          const at = TOWN_OBSERVATORY_WINDOWS[index]!;
          return (
            <span
              key={index}
              className="town-observatory-light"
              data-harness={harness}
              style={{
                ...harnessStyle(harnessColour(harness)),
                left: lot.x * T + at.x,
                top: lot.y * T + at.y,
                width: TOWN_OBSERVATORY_WINDOW.w,
                height: TOWN_OBSERVATORY_WINDOW.h,
              }}
            />
          );
        })}
        {more ? (
          <span
            className="town-observatory-more"
            style={{ left: (lot.x + lot.w) * T - 8, top: lot.y * T + 70 }}
          >
            +{more}
          </span>
        ) : null}
      </div>
    </>
  );
});

const WAITING = { loading: "Reading usage…", failed: "Usage unavailable" };

function SignBody({ observatory }: { observatory: Observatory }) {
  if (observatory.status !== "ready")
    return (
      <span className="town-observatory-note" aria-hidden="true">
        {WAITING[observatory.status]}
      </span>
    );
  if (!observatory.dials.length)
    return (
      <span className="town-observatory-note" aria-hidden="true">
        No budget reading yet
      </span>
    );
  return (
    <span className="town-observatory-dials" aria-hidden="true">
      <span className="town-observatory-head" />
      <span className="town-observatory-head">5 h</span>
      <span className="town-observatory-head">week</span>
      {observatory.dials.map((dial) => (
        <span
          key={dial.harness}
          className="town-observatory-row"
          data-stale={dial.stale || undefined}
        >
          <span className="town-observatory-name">
            {dial.name}
            {dial.atWork ? (
              <b data-harness={dial.harness} style={harnessStyle(dial.colour)}>
                {dial.atWork}
              </b>
            ) : null}
          </span>
          {dial.cells.map((cell) => (
            <Cell key={cell.label} cell={cell} />
          ))}
          {dial.stale ? (
            <span className="town-observatory-stale">out of date</span>
          ) : null}
        </span>
      ))}
    </span>
  );
}

function Cell({ cell }: { cell: TownObservatoryCell }) {
  return (
    <span
      className="town-observatory-cell"
      data-kind={cell.kind}
      data-low={(cell.kind === "used" && cell.low) || undefined}
      title={townObservatoryCellSpoken(cell)}
    >
      {cell.kind === "used" ? (
        <i style={{ "--used": `${cell.used}%` } as React.CSSProperties} />
      ) : null}
      {townObservatoryCellText(cell)}
    </span>
  );
}
