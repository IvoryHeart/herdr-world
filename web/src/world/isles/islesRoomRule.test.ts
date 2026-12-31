import { expect, test } from "bun:test";
import { islandBridges, layoutIslands } from "../spatial/islands";
import {
  type RoomOpening,
  roomShiftOn,
  roomSourceOn,
} from "../spatial/makeRoom";
import { groups } from "./islesBus.fixture";
import { islesRoads, shoreWobble } from "./islesPlaces";
import { islesRoomRule } from "./islesRoomRule";
import { ISLES_SHALLOWS_REACH, islesShallowsField } from "./islesShallows";
import { islesFront } from "./islesStreets";

const layout = layoutIslands(groups(9));
const bridges = islesRoads(layout, islandBridges(layout), () => true);
const home = layout.islands[0]!;
const plot = (key: string) => home.plots.find((one) => one.key === key)!;
const university = plot("university");
const opening = (open = 1): RoomOpening => ({
  key: "university",
  island: home,
  base: {
    x: home.x + university.x,
    z: home.z + university.z,
    w: university.w!,
    d: university.d!,
  },
  grown: { w: 24, d: 18 },
  open,
});

test("everything inside a building moves as the building, and the ground beside it by itself", () => {
  const rule = islesRoomRule(layout, bridges, [opening()]);
  for (const one of home.plots) {
    if (one.key === "university") continue;
    const middle = { x: home.x + one.x, z: home.z + one.z };
    const front = home.z + islesFront(home, one.key, one.z);
    const by = roomShiftOn(home, { x: middle.x, z: front }, [opening()]);
    for (const dx of [-0.8, 0, 0.8]) {
      const spot = rule({ x: middle.x + dx, z: middle.z + 0.4 });
      expect(spot.x - middle.x - dx).toBeCloseTo(by.x, 9);
      expect(spot.z - middle.z - 0.4).toBeCloseTo(by.z, 9);
    }
  }
  const lawn = { x: home.x - 15.6, z: home.z - 2.75 };
  const by = roomShiftOn(home, lawn, [opening()]);
  expect(rule(lawn)).toEqual({ x: lawn.x + by.x, z: lawn.z + by.z });
});

test("the opening building's own contents unfold as it says, on its moved floor", () => {
  const seat = { x: home.x + university.x + 1, z: home.z + university.z };
  const rule = islesRoomRule(layout, bridges, [opening(0.5)], (key, _, open) =>
    key === "university" ? { x: 4 * open, z: -2 * open } : null,
  );
  expect(rule(seat)).toEqual({ x: seat.x + 2, z: seat.z - 1 });
  // Without a plan for it, the floor stretches: a spot at its wall is at the campus's edge.
  const wall = {
    x: home.x + university.x + university.w! / 2,
    z: seat.z,
  };
  expect(
    islesRoomRule(layout, bridges, [opening()])(wall).x -
      (home.x + university.x),
  ).toBeCloseTo(12, 9);
});

test("on a bridge a spot stays on the line between its moved ends", () => {
  const rule = islesRoomRule(layout, bridges, [opening()]);
  expect(bridges.length).toBe(8);
  for (const { start, end } of bridges) {
    const [a, b] = [rule(start), rule(end)];
    for (const t of [0.1, 0.35, 0.5, 0.8]) {
      const at = rule({
        x: start.x + (end.x - start.x) * t,
        z: start.z + (end.z - start.z) * t,
      });
      const line = {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
      };
      expect(Math.hypot(at.x - line.x, at.z - line.z)).toBeLessThan(0.6);
    }
  }
});

test("closed, every spot is exactly where the layout has it", () => {
  const rule = islesRoomRule(layout, bridges, [opening(0)]);
  for (const island of layout.islands)
    for (const one of island.plots) {
      const spot = { x: island.x + one.x + 0.3, z: island.z + one.z - 0.2 };
      expect(rule(spot)).toEqual(spot);
    }
});

test("the shallows follow the moved shores, read back from where they are drawn", () => {
  const openings = [opening()];
  for (const island of [home, layout.islands[3]!]) {
    const source = roomSourceOn(island, openings);
    for (let k = 0; k < 24; k++) {
      const angle = (k / 24) * Math.PI * 2;
      const r = island.radius + shoreWobble(island)(angle);
      const shore = {
        x: island.x + Math.cos(angle) * r,
        z: island.z + Math.sin(angle) * r,
      };
      const by = roomShiftOn(island, shore, openings);
      expect(source.x(shore.x + by.x)).toBeCloseTo(shore.x, 6);
      expect(source.z(shore.z + by.z)).toBeCloseTo(shore.z, 6);
    }
  }
  // Home alone: another island stands just west of it.
  const field = islesShallowsField([home], openings)!;
  const metres = (x: number, z: number) => {
    const step = field.span / field.side;
    const col = Math.floor((x - field.x0) / step);
    const row = Math.floor((z - field.z0) / step);
    return (field.data[row * field.side + col]! / 255) * ISLES_SHALLOWS_REACH;
  };
  // Straight out west of the opened campus: land to its moved shore, then sea.
  const z = home.z + university.z;
  const west = Math.PI + Math.atan2(-university.z, home.radius);
  const r = home.radius + shoreWobble(home)(west);
  const by = roomShiftOn(home, { x: home.x - r, z }, openings);
  expect(by.x).toBe(-8);
  expect(metres(home.x - r + by.x + 3, z)).toBe(0);
  expect(metres(home.x - r + by.x - 5, z)).toBeGreaterThan(2);
});
