import type { TownLensView } from "../spatial/lens";
import type { IslesLensId } from "./islesLens";

/** What the lens on shows, above the minimap; nothing under Attention. */
export function IslesLegends({
  view,
  lens,
}: {
  view: TownLensView | null;
  lens: IslesLensId;
}) {
  return (
    <>
      {view ? <IslesLegend view={view} /> : null}
      {lens === "pulls" ? (
        <div className="isles-legend" role="note">
          <strong>Pull requests</strong>
          <span>
            The Warehouse holds open pull requests and their checks; the
            harbour, main's checks and what waits to ship.
          </span>
        </div>
      ) : null}
    </>
  );
}

/** Spend's legend: its scale, low to high, and what it measures. */
function IslesLegend({ view }: { view: TownLensView }) {
  return (
    <div className="isles-legend" role="note" aria-label="Spend legend">
      <strong>Spend</strong>
      <ul>
        {view.swatches.map((swatch) => (
          <li key={swatch.label}>
            <span
              className="isles-swatch"
              style={{ background: swatch.color }}
              aria-hidden="true"
            />
            {swatch.label}
          </li>
        ))}
        {view.noData ? (
          <li>
            <span
              className="isles-swatch isles-swatch-no-data"
              aria-hidden="true"
            />
            No data
          </li>
        ) : null}
      </ul>
      {view.note ? <span>{view.note}</span> : null}
    </div>
  );
}
