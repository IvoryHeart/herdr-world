import { describe, expect, test } from "bun:test";
import {
  type IslandInput,
  type IslandPlot,
  islesTowerCells,
  layoutIslands,
} from "../spatial/islands";
import type { IslesPlotLook } from "./islesModel";
import { islesOffice, islesOfficeDrawing } from "./islesOffice";
import { deskSpot, islesOfficePlan } from "./islesPlaces";
import { islesRoomRule } from "./islesRoomRule";
import { islesOfficePlace } from "./useIslesOffices";

/*
 * A room on one floor (world-view design D7): closed, its chimneys say how
 * many rows of desks it holds; opened, each agent's place is carried from
 * where the closed building has it to its own desk on the open floor.
 */

const rooms = (counts: readonly number[]): IslandInput[] => [
  {
    key: "home",
    label: "home",
    local: true,
    rooms: counts.map((desks, n) => {
      const tabs = Array.from({ length: desks }, (_, tab) => tab);
      const rows = Array.from({ length: Math.ceil(desks / 4) }, (_, row) =>
        tabs.slice(row * 4, row * 4 + 4),
      );
      return { key: `r${n}`, desks, tower: islesTowerCells(tabs, rows) };
    }),
  },
];
const lookOf = (plot: IslandPlot): IslesPlotLook =>
  ({
    key: plot.key,
    colour: "#3d5a80",
    grey: false,
    windows: [],
    greyDesks: [],
    units: Array.from({ length: plot.desks ?? 0 }, (_, desk) => ({
      desk,
      light: "working",
      grey: false,
      ended: false,
    })),
  }) as unknown as IslesPlotLook;

const CHIMNEY = 0.26;

test("a closed office has a chimney a row of desks, up to four", () => {
  const layout = layoutIslands(rooms([7, 9, 14, 40]));
  const stacks = ["r0", "r1", "r2", "r3"].map((key) => {
    const plot = layout.islands[0]!.plots.find((one) => one.key === key)!;
    const parts = islesOffice(plot, lookOf(plot), false);
    const count = parts.lit.filter((part) => {
      part.computeBoundingBox();
      const { min, max } = part.boundingBox!;
      return (
        Math.abs(max.x - min.x - CHIMNEY) < 0.002 &&
        Math.abs(max.z - min.z - CHIMNEY) < 0.002
      );
    }).length;
    for (const part of [...parts.lit, ...parts.glow, ...parts.roof])
      part.dispose();
    return count;
  });
  expect(stacks).toEqual([2, 3, 4, 4]);
});

describe("an opened room", () => {
  const layout = layoutIslands(rooms([1, 2, 3, 4, 6, 7, 14, 40]));
  const island = layout.islands[0]!;
  const plots = island.plots.filter((plot) => plot.kind !== "civic");

  for (const plot of plots)
    test(`of ${plot.desks} desks carries every agent from its closed place to its own desk`, () => {
      const drawing = islesOfficeDrawing(island, plot, lookOf(plot));
      const plan = islesOfficePlan(plot);
      const shown = (open: number) =>
        islesRoomRule(
          layout,
          [],
          [{ ...drawing.opening, open }],
          (_key, spot, at) => drawing.within?.(spot, at) ?? null,
        );
      const tabs = Array.from({ length: plot.desks! }, (_, tab) => tab);
      const seats = tabs.map((_, unit) => {
        const { seat } = deskSpot(plot, unit, tabs);
        return { x: island.x + seat.x, z: island.z + seat.z };
      });
      seats.forEach((seat, unit) => {
        const at = shown(1)(seat);
        const want = plan.seats[unit]!;
        expect(at.x).toBeCloseTo(island.x + plot.x + want.x, 6);
        expect(at.z).toBeCloseTo(island.z + plot.z + want.z, 6);
        // Closed, it is where the layout has it.
        const closed = shown(0)(seat);
        expect(closed.x).toBeCloseTo(seat.x, 9);
        expect(closed.z).toBeCloseTo(seat.z, 9);
      });
    });

  test("keeps the World's name, has no second level, and is framed whole", () => {
    const plot = plots.at(-1)!;
    const place = islesOfficePlace(island, plot, lookOf(plot), false, "web");
    const { w, d } = islesOfficePlan(plot);
    expect(place.name).toBe("web");
    expect(place.hasUpper).toBe(false);
    // Whole, and the street before its gate, where its + New stands.
    const framed = place.ground(1, null);
    expect({ x: framed.x, w: framed.w }).toEqual({ x: 0, w });
    expect(framed.z - framed.d / 2).toBeCloseTo(-d / 2, 9);
    // It stands 1.2 m out from the gate (islesTargets.ts).
    expect(framed.z + framed.d / 2).toBeGreaterThan(d / 2 + 1.2);
    expect(place.campus.opening.grown).toEqual({ w, d });
  });
});
