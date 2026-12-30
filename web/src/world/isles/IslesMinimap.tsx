import { type ReactNode, useEffect, useRef } from "react";
import { clock } from "../../clock";
import { shownAt } from "../spatial/play/shownAt";
import { useStageShellControls } from "../spatial/StageMoreButton";
import { islesFitInBand, islesFootprint } from "./islesCamera";
import {
  type IslesMinimapDrawing,
  islesMinimapPoint,
  islesMinimapPose,
} from "./islesMinimapDrawing";
import type { IslesStageHandle } from "./islesStage";

/**
 * The view's outline shows once the camera is closer than the whole world:
 * an island's view already, as the prototype's home view shows it.
 */
const CLOSER = 0.92;
/** How often the bus's square moves while it is out, as the prototype's 0.15 s map. */
const BUS_MS = 150;

/**
 * The desktop's minimap at the bottom left (islesMinimapDrawing.ts), with what
 * else stands in that corner (a lens's legend) above it. A press flies the
 * camera there; its outline follows the camera while it is closer than the
 * whole world. Not on a phone, nor while a place is open, as the
 * prototype's.
 */
export function IslesMinimap({
  stage,
  drawing,
  placeOpen,
  bus,
  children,
}: {
  stage: IslesStageHandle | null;
  drawing: IslesMinimapDrawing | null;
  placeOpen: boolean;
  /** Where the bin bus is while it is out; null at home. */
  bus?: () => { x: number; z: number } | null;
  /** What else stands at the bottom left, above the map. */
  children?: ReactNode;
}) {
  const phone = useStageShellControls() !== null;
  const outline = useRef<SVGPolygonElement>(null);
  const busMark = useRef<SVGRectElement>(null);
  const shown = !phone && !placeOpen && drawing !== null;
  useEffect(() => {
    if (!stage || !shown || !drawing) return;
    const follow = () => {
      const pose = stage.view;
      const { width, height } = stage.size;
      const polygon = outline.current;
      if (!polygon || !pose || !width || !height) return;
      const all = islesFitInBand(drawing.fit, width, height, null).distance;
      const corners =
        pose.distance < all * CLOSER
          ? islesFootprint(pose, width, height)
          : null;
      const { box } = drawing;
      const clamp = (v: number, lo: number, span: number) =>
        Math.min(lo + span * 2, Math.max(lo - span, v)).toFixed(1);
      const points = corners
        ? corners
            .map(
              (p) => `${clamp(p.x, box.x, box.w)},${clamp(p.z, box.z, box.d)}`,
            )
            .join(" ")
        : "";
      if (polygon.getAttribute("points") !== points)
        polygon.setAttribute("points", points);
    };
    follow();
    return stage.onView(follow);
  }, [stage, shown, drawing]);
  // The bus moves while the camera does not: its square follows it.
  useEffect(() => {
    const mark = busMark.current;
    if (!shown || !bus || !mark || !drawing) return;
    const half = 1.3 * drawing.unit;
    const place = () => {
      const out = bus();
      const at = out && shownAt(out);
      mark.setAttribute("visibility", at ? "visible" : "hidden");
      if (!at) return;
      mark.setAttribute("x", (at.x - half).toFixed(2));
      mark.setAttribute("y", (at.z - half).toFixed(2));
    };
    place();
    const timer = clock.setInterval(place, BUS_MS);
    return () => clock.clearInterval(timer);
  }, [shown, bus, drawing]);
  if (phone || !drawing) return <>{children}</>;
  const { box, unit } = drawing;
  const fly = (event: React.MouseEvent<SVGSVGElement>) => {
    const pose = stage?.view;
    if (!stage || !pose) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const point = islesMinimapPoint(
      drawing,
      (event.clientX - rect.left) / rect.width,
      (event.clientY - rect.top) / rect.height,
    );
    stage.fly(islesMinimapPose(pose, point));
  };
  return (
    <div className="isles-corner">
      {children}
      <nav
        className="isles-minimap"
        aria-label="Archipelago map"
        hidden={!shown}
      >
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: the islands list and their keys reach every island; the map is a pointer's shortcut, as the prototype's. */}
        <svg
          viewBox={`${box.x} ${box.z} ${box.w} ${box.d}`}
          role="img"
          aria-label="Minimap. Click to fly there."
          onClick={fly}
        >
          {drawing.islands.map((island) => (
            <path
              key={island.key}
              className={island.down ? "isl down" : "isl"}
              d={island.path}
              strokeWidth={0.6 * unit}
              strokeDasharray={island.down ? `${2 * unit} ${2 * unit}` : ""}
            />
          ))}
          {drawing.bridges.map((bridge) => (
            <line
              key={bridge.key}
              className={bridge.down ? "br down" : "br"}
              x1={bridge.from.x}
              y1={bridge.from.z}
              x2={bridge.to.x}
              y2={bridge.to.z}
              strokeWidth={1.4 * unit}
              strokeDasharray={bridge.down ? `${2 * unit} ${2 * unit}` : ""}
            />
          ))}
          {drawing.islands.map((island) => (
            <text
              key={island.key}
              x={island.nameAt.x}
              y={island.nameAt.z}
              fontSize={7 * unit}
              textAnchor="middle"
            >
              {island.name}
            </text>
          ))}
          <polygon
            ref={outline}
            className="vp"
            points=""
            strokeWidth={0.9 * unit}
          />
          {drawing.trucks.map((truck) => (
            <rect
              key={truck.key}
              className="truck"
              x={truck.x - unit}
              y={truck.z - unit}
              width={2 * unit}
              height={2 * unit}
              rx={0.5 * unit}
            />
          ))}
          <rect
            ref={busMark}
            className="bus"
            width={2.6 * unit}
            height={2.6 * unit}
            rx={0.6 * unit}
            visibility="hidden"
          />
          {drawing.dots.map((dot) => (
            <circle
              key={dot.key}
              className={`dot ${dot.tone}`}
              cx={dot.x}
              cy={dot.z}
              r={dot.r * unit}
              strokeWidth={0.8 * unit}
            />
          ))}
        </svg>
      </nav>
    </div>
  );
}
