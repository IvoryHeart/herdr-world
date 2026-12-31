import { useEffect, useRef } from "react";
import { clock } from "../../clock";
import { shownAt } from "../spatial/play/shownAt";
import { islesFootprint } from "./islesCamera";
import {
  type IslesMinimapDrawing,
  islesMinimapPoint,
  islesMinimapPose,
  islesMinimapView,
} from "./islesMinimapDrawing";
import type { IslesStageHandle } from "./islesStage";

/** A press that moves this far, in CSS pixels, drags the camera along. */
const DRAG = 4;
/** The view's outline, in the prototype's units. */
const OUTLINE = 1.2;
/** How often the bus's square moves while it is out, as the prototype's 0.15 s map. */
const BUS_MS = 150;

/**
 * The desktop's minimap (islesMinimapDrawing.ts), over the camera's controls
 * at the bottom left (IslesDock.tsx), whatever is open. A press flies the
 * camera there and a drag takes it along, at the distance it has; its outline
 * is what the camera shows. A phone's rail has the controls alone.
 */
export function IslesMinimap({
  stage,
  drawing,
  placeOpen,
  onLeave,
  bus,
}: {
  stage: IslesStageHandle | null;
  drawing: IslesMinimapDrawing | null;
  /** A civic building stands open. An open room is the world's own ground: it stays. */
  placeOpen: boolean;
  /** Leaves that building: a press goes elsewhere, as All and Next do. */
  onLeave(): void;
  /** Where the bin bus is while it is out; null at home. */
  bus?: () => { x: number; z: number } | null;
}) {
  const outline = useRef<SVGPolygonElement>(null);
  const busMark = useRef<SVGRectElement>(null);
  /** The press on the map: where it began, and whether it became a drag. */
  const press = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  useEffect(() => {
    if (!stage || !drawing) return;
    const follow = () => {
      const pose = stage.view;
      const { width, height } = stage.size;
      const polygon = outline.current;
      if (!polygon || !pose || !width || !height) return;
      const corners = islesFootprint(pose, width, height);
      const points = corners
        ? islesMinimapView(corners, drawing, (OUTLINE / 2) * drawing.unit)
            .map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`)
            .join(" ")
        : "";
      if (polygon.getAttribute("points") !== points)
        polygon.setAttribute("points", points);
    };
    follow();
    return stage.onView(follow);
  }, [stage, drawing]);
  // The bus moves while the camera does not: its square follows it.
  useEffect(() => {
    const mark = busMark.current;
    if (!bus || !mark || !drawing) return;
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
  }, [bus, drawing]);
  if (!drawing) return null;
  const { box, unit } = drawing;
  const under = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return islesMinimapPoint(
      drawing,
      (event.clientX - rect.left) / rect.width,
      (event.clientY - rect.top) / rect.height,
    );
  };
  /** The camera's pose to go from: out of an open building, the one it had before. */
  const from = () => {
    if (!placeOpen) return stage?.view;
    onLeave();
    return stage?.level()?.pose ?? stage?.view;
  };
  const down = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    press.current = { x: event.clientX, y: event.clientY, dragged: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const move = (event: React.PointerEvent<SVGSVGElement>) => {
    const held = press.current;
    if (!held || !(event.buttons & 1)) return;
    const { clientX: x, clientY: y } = event;
    if (!held.dragged && Math.hypot(x - held.x, y - held.y) < DRAG) return;
    const point = under(event);
    const pose = from();
    if (!stage || !pose || !point) return;
    held.dragged = true;
    stage.frame({ ...pose, ...point });
  };
  const click = (event: React.MouseEvent<SVGSVGElement>) => {
    const dragged = press.current?.dragged;
    press.current = null;
    if (dragged) return;
    const point = under(event);
    const pose = point && from();
    if (stage && pose) stage.fly(islesMinimapPose(pose, point));
  };
  return (
    <nav className="isles-minimap" aria-label="Archipelago map">
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the islands list and their keys reach every island; the map is a pointer's shortcut, as the prototype's. */}
      <svg
        viewBox={`${box.x} ${box.z} ${box.w} ${box.d}`}
        role="img"
        aria-label="Minimap. Click to fly there, drag to move along."
        onPointerDown={down}
        onPointerMove={move}
        onPointerCancel={() => {
          press.current = null;
        }}
        onClick={click}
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
        {drawing.buildings.map((building) => (
          <rect
            key={building.key}
            className={building.ask ? "bld ask" : "bld"}
            x={building.x}
            y={building.z}
            width={building.w}
            height={building.d}
            rx={0.4 * unit}
            strokeWidth={0.8 * unit}
          />
        ))}
        {drawing.islands.map((island) => (
          <text
            key={island.key}
            x={island.nameAt.x}
            y={island.nameAt.z}
            fontSize={7 * unit}
            strokeWidth={2 * unit}
            textAnchor="middle"
          >
            {island.name}
          </text>
        ))}
        <polygon
          ref={outline}
          className="vp"
          points=""
          strokeWidth={OUTLINE * unit}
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
  );
}
