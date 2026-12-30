import { useSyncExternalStore, type CSSProperties } from "react";
import { AGENT_MARKS } from "../agentMarks";
import {
  edgeArrowLabel,
  edgeArrowsEqual,
  type EdgeArrow,
  type EdgeMark,
} from "./edgeArrows";
import "./edgeArrows.css";

/** World's mark for each edge mark (agentMarks.ts). */
const KIND: Record<EdgeMark, keyof typeof AGENT_MARKS> = {
  needs: "needs",
  asks: "asks",
  done: "done",
};

/**
 * The arrows a view computes each frame; the arrow layer renders only
 * when they change on screen, so a still view renders nothing.
 */
export class EdgeArrowStore {
  private arrows: readonly EdgeArrow[] = [];
  private readonly listeners = new Set<() => void>();
  get = () => this.arrows;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  set(next: readonly EdgeArrow[]) {
    if (edgeArrowsEqual(this.arrows, next)) return;
    this.arrows = next;
    for (const listener of this.listeners) listener();
  }
}

/** Arrows pinned to a spatial view's edges, to what needs you off screen. */
export function EdgeArrows({
  store,
  buildingLabel,
  onGo,
}: {
  store: EdgeArrowStore;
  buildingLabel: (buildingKey: string) => string;
  onGo: (arrow: EdgeArrow) => void;
}) {
  const arrows = useSyncExternalStore(store.subscribe, store.get, store.get);
  if (!arrows.length) return null;
  return (
    <div className="town-edge-arrows">
      {arrows.map((arrow) => {
        const label = edgeArrowLabel(arrow, buildingLabel);
        return (
          <button
            key={arrow.id}
            type="button"
            className="town-edge-arrow"
            data-mark={arrow.mark}
            data-compass={arrow.compass}
            style={
              {
                left: `${arrow.x}px`,
                top: `${arrow.y}px`,
                "--angle": `${arrow.angle}rad`,
              } as CSSProperties
            }
            aria-label={label}
            title={label}
            onClick={() => onGo(arrow)}
          >
            <span className="town-edge-arrow-tip" aria-hidden="true" />
            <span className="town-edge-arrow-mark" aria-hidden="true">
              {AGENT_MARKS[KIND[arrow.mark]].glyph}
            </span>
            {arrow.count > 1 ? (
              <b className="town-edge-arrow-count" aria-hidden="true">
                {arrow.count}
              </b>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
