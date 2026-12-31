import { expect, test } from "bun:test";
import type { BufferGeometry } from "three";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import {
  type IslandDress,
  islandGeometry,
  islandSignature,
} from "./islesGeometry";
import { ISLES_FLOOR, islesBeaches } from "./islesPlaces";

/** A town with a house, a big office and its civic places. */
function town(over: Partial<IslandDress> = {}) {
  const { scene, layout } = sceneOf([
    {
      name: "local",
      rooms: [["working"], new Array<string>(14).fill("working")],
    },
  ]);
  const island = layout.islands[0]!;
  const dress: IslandDress = {
    looks: scene.plots,
    beach: islesBeaches(layout, scene.bridges).get(island.key)!,
    lounge: 0,
    grey: false,
    rooms: true,
    harnesses: ["claude", "codex", "pi"],
    ...over,
  };
  return { island, dress, ...islandGeometry(island, dress) };
}

/** The highest point of `geometry` within a metre of (x, z). */
function top(geometry: BufferGeometry, x: number, z: number) {
  const at = geometry.getAttribute("position");
  let high = 0;
  for (let i = 0; i < at.count; i++)
    if (Math.abs(at.getX(i) - x) < 1 && Math.abs(at.getZ(i) - z) < 1)
      high = Math.max(high, at.getY(i));
  return high;
}

test("with the roofs off, no building rises over a desk's screen: an office shows its desks, a civic place its floor", () => {
  const closed = town();
  const { island, lit, dress } = town({ roofless: true });
  const buildings = island.plots.filter(
    ({ key, kind }) => kind !== "house" && key !== "town-centre",
  );
  expect(buildings.some(({ kind }) => kind === "tower")).toBe(true);
  expect(buildings.filter(({ kind }) => kind === "civic").length).toBe(6);
  const screens = ISLES_FLOOR + 1;
  for (const { key, x, z } of buildings) {
    expect({ key, high: top(closed.lit, x, z) > screens }).toEqual({
      key,
      high: true,
    });
    expect({ key, low: top(lit, x, z) < screens }).toEqual({ key, low: true });
  }
  // The island is drawn again when the roofs come off, and only then.
  expect(islandSignature(island, dress)).not.toBe(
    islandSignature(island, closed.dress),
  );
  expect(islandSignature(island, { ...closed.dress, roofless: false })).toBe(
    islandSignature(island, closed.dress),
  );
});
