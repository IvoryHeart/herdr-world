import { requestTownPlace } from "../spatial/placeRequest";
import { memo, useMemo, useState } from "react";
import { noteAgentStarted } from "../agentStarts";
import type { OfficeAgent } from "../officeProjectionTypes";
import {
  useTownInPlace,
  type TownInPlaceControl,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import {
  TOWN_IN_PLACE_DENSITY as D,
  townInPlaceUpper,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlaceBox";
import { TOWN_TILE as T, type TownLayout } from "./townLayout";
import { townPlaceBoxes } from "./townPlaces";

/**
 * A testing-only switch for places that open in place (#1589): open World
 * with `?townInPlaceFixture` and the observatory's building opens a synthetic
 * test place in place instead of its window, until the page reloads. The
 * page drops the parameter at once. `?townInPlaceFixture=upper` also opens it
 * at once at its second level on its second room, as another view would.
 *
 * The test place has a front wall, two levels, an undimmed area in front of
 * it and a host picker in its location path. Its desks, rooms and hosts are
 * synthetic; its walk-out replays an arrival for the first agent in Town.
 */

type TownInPlaceFixtureMode = "open" | "upper";

const PARAM = "townInPlaceFixture";
let mode: TownInPlaceFixtureMode | null | undefined;

/**
 * The test place is on for this page load: it holds the observatory's key,
 * so the observatory itself stays out of the in-place layer.
 */
export const townInPlaceFixtureOn = () => townInPlaceFixtureMode() !== null;

/** The switch, read once per page load; the parameter is removed. */
function townInPlaceFixtureMode(): TownInPlaceFixtureMode | null {
  if (mode !== undefined) return mode;
  mode = null;
  if (typeof location === "undefined") return mode;
  const url = new URL(location.href);
  const value = url.searchParams.get(PARAM);
  if (value === null) return mode;
  mode = value === "upper" ? "upper" : "open";
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, "", url);
  if (mode === "upper")
    requestTownPlace("observatory", { from: "view", level: 2, target: "b" });
  return mode;
}

const HOSTS = ["host-a.example", "host-b.example"] as const;
const ROOMS = [
  { id: "a", label: "Room A" },
  { id: "b", label: "Room B" },
] as const;

/** The test place's shape over a building's box, in world pixels. */
function townInPlaceFixtureShape(box: TownBox): TownInPlaceShape {
  return {
    box,
    wall: { ...box, y0: box.y0 + T },
    keep: { x0: box.x0 - T, y0: box.y1, x1: box.x1 + T, y1: box.y1 + 2 * T },
    rise: 6 * T,
    artPixel: 1 / D,
    door: { x: (box.x0 + box.x1) / 2, y: box.y1 },
  };
}

/** One art pixel (a quarter Town pixel) rectangle, in art pixels. */
function art(
  context: CanvasRenderingContext2D,
  colour: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  context.fillStyle = colour;
  context.fillRect(x / D, y / D, w / D, h / D);
}

/** The first level's desks, as boxes inside the wall, left to right. */
function desks(wall: TownBox): TownBox[] {
  const w = (wall.x1 - wall.x0) / 5;
  const y0 = wall.y0 + (wall.y1 - wall.y0) * 0.45;
  return [1, 3].map((n) => ({
    x0: wall.x0 + n * w,
    y0,
    x1: wall.x0 + (n + 1) * w,
    y1: y0 + T,
  }));
}

function TownInPlaceFixtureWith({
  layout,
  agents,
}: {
  layout: TownLayout;
  agents: ReadonlyMap<string, OfficeAgent>;
}) {
  const box = townPlaceBoxes(layout).find(([key]) => key === "observatory")![1];
  const [lamp, setLamp] = useState(false);
  const [host, setHost] = useState<string>(HOSTS[0]);
  const first = agents.values().next().value as OfficeAgent | undefined;
  const place = useMemo<TownInPlacePlace>(() => {
    const shape = townInPlaceFixtureShape(box);
    const wall = shape.wall!;
    const upper = townInPlaceUpper(shape)!;
    const [left, right] = desks(wall);
    const half = (upper.x1 - upper.x0) / 2;
    const rooms = ROOMS.map((room, index) => ({
      ...room,
      box: {
        x0: upper.x0 + index * half + T / 2,
        y0: upper.y0 + T,
        x1: upper.x0 + (index + 1) * half - T / 2,
        y1: upper.y1 - T,
      },
    }));
    const lampBox = {
      x0: (wall.x0 + wall.x1) / 2 - T / 2,
      y0: wall.y0 + 2,
      x1: (wall.x0 + wall.x1) / 2 + T / 2,
      y1: wall.y0 + 2 + T,
    };
    const level1: TownInPlaceControl[] = [
      ...[left, right].map((desk, index) => ({
        id: `desk-${index + 1}`,
        label: `Desk ${index + 1}`,
        box: desk,
        text: `Desk ${index + 1}`,
        card: {
          title: `Desk ${index + 1}`,
          body: <p>A synthetic desk on {host}.</p>,
        },
      })),
      {
        id: "lamp",
        label: lamp ? "Turn the lamp off" : "Turn the lamp on",
        box: lampBox,
        run: () => setLamp((on) => !on),
      },
      {
        id: "walk-out",
        label: "Walk an agent out",
        box: {
          x0: shape.door.x - T / 2,
          y0: wall.y1 - T,
          x1: shape.door.x + T / 2,
          y1: wall.y1,
        },
        run: () => {
          const ref = first?.currentTerminalRef;
          if (!ref) return;
          noteAgentStarted({
            connectionId: ref.connectionId,
            generation: ref.generation,
            terminalId: ref.nativeId,
            from: "elsewhere",
            door: shape.door,
          });
        },
      },
      {
        id: "up",
        label: "Go up to the upper floor",
        box: { x0: wall.x1 - T, y0: wall.y0, x1: wall.x1, y1: wall.y0 + T },
        text: "Up",
        up: { target: null },
      },
    ];
    const level2: TownInPlaceControl[] = rooms.map((room) => ({
      id: `room-${room.id}`,
      label: room.label,
      box: room.box,
      text: room.label,
      card: { title: room.label, body: <p>A synthetic room on {host}.</p> },
    }));
    return {
      key: "observatory",
      name: "Test place",
      shape,
      layers: [
        {
          id: "hall",
          level: 1,
          box: wall,
          facts: `lamp:${lamp}`,
          paint(context) {
            const w = (wall.x1 - wall.x0) * D;
            const h = (wall.y1 - wall.y0) * D;
            context.translate(wall.x0, wall.y0);
            art(context, "#3a2c22", 0, 0, w, h);
            for (let y = 0; y < h; y += 8) art(context, "#4a382a", 0, y, w, 1);
            for (const desk of [left, right]) {
              const x = (desk.x0 - wall.x0) * D;
              const y = (desk.y0 - wall.y0) * D;
              art(context, "#8a6420", x, y, (desk.x1 - desk.x0) * D, 6);
              art(context, "#5c4214", x, y + 6, (desk.x1 - desk.x0) * D, 2);
            }
            const lx = (lampBox.x0 - wall.x0) * D;
            art(context, lamp ? "#ffd166" : "#6b6b6b", lx + 12, 8, 8, 6);
            art(context, "#2b2b2b", lx + 15, 14, 2, 10);
          },
        },
        {
          id: "floors",
          level: 2,
          box: upper,
          facts: `host:${host}`,
          paint(context) {
            const w = (upper.x1 - upper.x0) * D;
            const h = (upper.y1 - upper.y0) * D;
            context.translate(upper.x0, upper.y0);
            art(context, "#5a4a3c", 0, 0, w, h);
            art(context, "#2a2018", 0, h - 4, w, 4);
            for (const room of rooms) {
              const x = (room.box.x0 - upper.x0) * D;
              const y = (room.box.y0 - upper.y0) * D;
              const rw = (room.box.x1 - room.box.x0) * D;
              const rh = (room.box.y1 - room.box.y0) * D;
              art(
                context,
                host === HOSTS[0] ? "#2e4a5c" : "#4a2e5c",
                x,
                y,
                rw,
                rh,
              );
              art(context, "#e8dcc0", x, y, rw, 2);
            }
          },
        },
      ],
      controls: (level) => (level === 1 ? level1 : level2),
      steps: (level, target) => {
        if (level === 1) return [];
        const room = ROOMS.find((room) => room.id === target);
        return [
          { label: "Upper floor", level: 2, target: null },
          ...(room
            ? [{ label: room.label, level: 2 as const, target: room.id }]
            : []),
        ];
      },
      slot: (
        <select
          aria-label="Host"
          value={host}
          onChange={(event) => setHost(event.currentTarget.value)}
        >
          {HOSTS.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      ),
    };
  }, [box.x0, box.y0, box.x1, box.y1, lamp, host, first]);
  const open = useTownInPlace(place);
  return open ? (
    <button
      type="button"
      className="town-in-place-fixture-sign"
      style={{ left: (box.x0 + box.x1) / 2, top: box.y1 }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={() => open({ from: "sign" })}
    >
      Test place
    </button>
  ) : null;
}

/** The synthetic test place, only under its testing-only switch. */
export const TownInPlaceFixture = memo(function TownInPlaceFixture(props: {
  layout: TownLayout;
  agents: ReadonlyMap<string, OfficeAgent>;
}) {
  const [on] = useState(townInPlaceFixtureOn);
  return on ? <TownInPlaceFixtureWith {...props} /> : null;
});
