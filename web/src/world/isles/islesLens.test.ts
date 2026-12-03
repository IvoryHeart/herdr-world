import { describe, expect, test } from "bun:test";
import type { TownLensMark } from "../spatial/lens";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import {
  ISLES_ATTENTION,
  ISLES_PILLAR_MAX,
  islesLensDrawing,
  islesLensStep,
} from "./islesLens";

/*
 * The World view's lenses (world-view design D7): Attention draws the world
 * as it is; Spend raises a pillar per room to today's spend; Pull requests
 * lights the Warehouse. A missing reading is never drawn as zero.
 */

const { layout } = sceneOf([
  { name: "home", rooms: [["working"], ["idle"], ["working"]] },
  { name: "far", rooms: [["working"]] },
]);
const rooms = layout.islands.flatMap((island) =>
  island.plots
    .filter((plot) => plot.kind !== "civic")
    .map((plot) => ({ island: island.key, key: plot.key })),
);
const everywhere = () => true;

describe("lenses", () => {
  test("Attention draws nothing and keeps the land's colour", () => {
    expect(islesLensDrawing("attention", layout, everywhere)).toBe(
      ISLES_ATTENTION,
    );
  });

  test("Spend: the costliest room's pillar is tallest, a room with no reading stands short and apart, never as zero", () => {
    const [top, half, none, missing] = rooms;
    const marks = new Map<string, TownLensMark>([
      [top!.key, { swatch: 4, words: "$2 today" }],
      [half!.key, { swatch: 3, words: "$1 today" }],
      [none!.key, { swatch: 0, words: "No usage today" }],
      [missing!.key, { swatch: "no-data", words: "No data" }],
    ]);
    const amounts = new Map([
      [top!.key, 2],
      [half!.key, 1],
      [none!.key, 0],
    ]);
    const drawing = islesLensDrawing(
      "spend",
      layout,
      everywhere,
      marks,
      amounts,
    );
    expect(drawing.dim).toBe(true);
    const height = new Map(drawing.pillars.map((p) => [p.key, p.height]));
    expect(height.get(top!.key)).toBe(ISLES_PILLAR_MAX);
    expect(height.get(half!.key)).toBeCloseTo(ISLES_PILLAR_MAX / 2, 6);
    expect(height.get(none!.key)!).toBeLessThan(height.get(missing!.key)!);
    expect(drawing.pillars.find((p) => p.key === missing!.key)?.swatch).toBe(
      "no-data",
    );
  });

  test("Spend leaves out the rooms the Hosts filter hides", () => {
    const far = layout.islands.find((island) => island.label === "far")!;
    const marks = new Map<string, TownLensMark>(
      rooms.map((room) => [room.key, { swatch: 1, words: "some" }]),
    );
    const drawing = islesLensDrawing(
      "spend",
      layout,
      (island) => island !== far.key,
      marks,
      new Map(rooms.map((room) => [room.key, 1])),
    );
    const hidden = rooms.filter((room) => room.island === far.key);
    expect(hidden.length).toBeGreaterThan(0);
    for (const room of hidden)
      expect(drawing.pillars.some((p) => p.key === room.key)).toBe(false);
    expect(drawing.pillars).toHaveLength(rooms.length - hidden.length);
  });

  test("Pull requests lights the harbour's quay too while it stands", () => {
    const quay = { root: { x: 10, z: 2 }, end: { x: 14, z: 2 } };
    const drawing = islesLensDrawing(
      "pulls",
      layout,
      everywhere,
      undefined,
      undefined,
      quay,
    );
    expect(drawing.beacons.map((beacon) => beacon.key)).toEqual([
      "warehouse",
      "harbour",
    ]);
    expect(drawing.beacons[1]).toEqual(
      expect.objectContaining({ x: 12, z: 2 }),
    );
    // Attention and Spend never light it.
    expect(
      islesLensDrawing("spend", layout, everywhere, undefined, undefined, quay)
        .beacons,
    ).toEqual([]);
  });

  test("Pull requests lights the Warehouse on the home island", () => {
    const drawing = islesLensDrawing("pulls", layout, everywhere);
    const home = layout.islands.find((island) => island.home)!;
    const warehouse = home.plots.find((plot) => plot.key === "warehouse")!;
    expect(drawing.beacons).toEqual([
      expect.objectContaining({
        key: "warehouse",
        x: home.x + warehouse.x,
        z: home.z + warehouse.z,
      }),
    ]);
    expect(drawing.pillars).toEqual([]);
    expect(drawing.dim).toBe(true);
  });

  test("L steps Attention → Spend → Pull requests and wraps; Shift+L goes back", () => {
    expect(islesLensStep("attention", 1)).toBe("spend");
    expect(islesLensStep("pulls", 1)).toBe("attention");
    expect(islesLensStep("attention", -1)).toBe("pulls");
  });
});
