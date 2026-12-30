import type { EdgeArrow } from "../spatial/edgeArrows";
import { EdgeArrows, EdgeArrowStore } from "../spatial/EdgeArrowLayer";
import type { TownEdgeMark } from "./townEdgeArrows";
import "./townEdgeArrows.css";

/** Town's store of the arrows its canvas computes. */
export class TownEdgeArrowStore extends EdgeArrowStore {}

/** A brief ring on the agent an arrow or Next went to, in world pixels,
 * shown once the camera has arrived. */
export type TownPulse = {
  seq: number;
  mark: TownEdgeMark;
  x: number;
  y: number;
};

export function TownPulseRing({ pulse }: { pulse: TownPulse | null }) {
  if (!pulse) return null;
  return (
    <span
      key={pulse.seq}
      className="town-pulse"
      data-mark={pulse.mark}
      aria-hidden="true"
      style={{
        left: `${pulse.x}px`,
        top: `${pulse.y}px`,
      }}
    />
  );
}

/** Next's transient position, "2 of 7 · N next", read out politely. */
export function TownNextLabel({ text }: { text: string }) {
  return (
    <div
      className="town-next-label"
      role="status"
      aria-live="polite"
      hidden={!text}
    >
      {text}
    </div>
  );
}

/** The edge arrows and Next's label, laid over the Town view. */
export function TownEdgeOverlay({
  edge,
}: {
  edge: {
    arrowStore: TownEdgeArrowStore;
    buildingLabel: (buildingKey: string) => string;
    goToArrow: (arrow: EdgeArrow) => void;
    nextText: string;
  };
}) {
  return (
    <>
      <EdgeArrows
        store={edge.arrowStore}
        buildingLabel={edge.buildingLabel}
        onGo={edge.goToArrow}
      />
      <TownNextLabel text={edge.nextText} />
    </>
  );
}
