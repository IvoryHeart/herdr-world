import { describe, expect, test } from "bun:test";
import {
  blendIslesPose,
  ISLES_FOV,
  type IslesCameraPose,
  islesFootprint,
  islesFramedStill,
  islesHousePose,
} from "./islesCamera";
import { TOWER_WIDTH } from "./islesPlaces";

type P = { x: number; z: number };

/* The camera's flight between two poses (world-view design D11). */

const pose = (over: Partial<IslesCameraPose> = {}): IslesCameraPose => ({
  x: 0,
  z: 0,
  distance: 100,
  azimuth: 0,
  elevation: 0.8,
  ...over,
});

describe("the camera's flight", () => {
  test("starts at the first pose and ends at the second", () => {
    const from = pose();
    const to = pose({ x: 40, z: -20, distance: 25, azimuth: 1, elevation: 1 });
    const start = blendIslesPose(from, to, 0);
    const end = blendIslesPose(from, to, 1);
    for (const key of Object.keys(to) as (keyof IslesCameraPose)[]) {
      expect(start[key]).toBeCloseTo(from[key]!, 9);
      expect(end[key]).toBeCloseTo(to[key]!, 9);
    }
  });

  test("turns the short way round", () => {
    const from = pose({ azimuth: 3 });
    const to = pose({ azimuth: -3 });
    const middle = blendIslesPose(from, to, 0.5).azimuth;
    // Through π, not back through 0.
    expect(Math.abs(Math.cos(middle) - Math.cos(Math.PI))).toBeLessThan(0.01);
  });

  test("zooms evenly on a log scale: halfway is the geometric mean", () => {
    const middle = blendIslesPose(
      pose({ distance: 10 }),
      pose({ distance: 1000 }),
      0.5,
    );
    expect(middle.distance).toBeCloseTo(100, 6);
  });
});

test("a tower's close-up stands square on and low, its height filling the frame, its width on a narrow screen", () => {
  const k = 2 * Math.tan((ISLES_FOV / 2) * (Math.PI / 180));
  const tower = 6;
  const wide = islesHousePose(3, -2, tower, 1.1, 16 / 10);
  expect(wide.azimuth).toBe(0);
  expect(wide.elevation).toBeLessThan(0.3);
  expect(wide.y).toBe(tower / 2);
  // The tower fills most of the frame's height, with room above and below.
  const fill = tower / (wide.distance * k);
  expect(fill).toBeGreaterThan(0.7);
  expect(fill).toBeLessThan(0.9);
  // A phone stands back until the tower's width fits across.
  const phone = islesHousePose(3, -2, tower, 1.1, 390 / 844);
  expect(TOWER_WIDTH / (phone.distance * k * (390 / 844))).toBeLessThan(1);
  expect(phone.distance).toBeGreaterThan(wide.distance);
  // A house keeps its view from above, turned as the camera was.
  expect(islesHousePose(3, -2, 0, 1.1).elevation).toBe(1);
});

test("a flight away from the framing of all islands keeps it, whatever the screen's free band does", () => {
  const all = pose({ distance: 300 });
  const framed = JSON.stringify(all);
  // At rest on the framing, or flying back to it: a band change frames again.
  expect(islesFramedStill(framed, all)).toBe(true);
  expect(islesFramedStill(framed, pose({ x: 9 }), all)).toBe(true);
  // A place opening on a phone hides its card, so the band changes in the
  // same moment its flight starts from the framing: that flight is kept.
  expect(islesFramedStill(framed, all, pose({ x: 40, distance: 30 }))).toBe(
    false,
  );
  // Moved by hand, or never framed: the band leaves the camera alone.
  expect(islesFramedStill(framed, pose({ x: 9 }))).toBe(false);
  expect(islesFramedStill(null, all)).toBe(false);
});

test("the minimap's view: the screen's corners on the sea, wider at the top, null above the horizon", () => {
  const pose = { x: 10, z: -4, distance: 30, azimuth: 0, elevation: 0.92 };
  const corners = islesFootprint(pose, 1440, 900, 0)!;
  expect(corners).toHaveLength(4);
  const [tl, tr, br, bl] = corners as [P, P, P, P];
  // Looking north (−z): the top edge lies farther north and wider than the bottom.
  expect(tl.z).toBeLessThan(bl.z);
  expect(tr.x - tl.x).toBeGreaterThan(br.x - bl.x);
  // Around the point looked at, symmetric left to right.
  expect((tl.x + tr.x) / 2).toBeCloseTo(10, 5);
  expect(tl.z).toBeLessThan(-4);
  expect(bl.z).toBeGreaterThan(-4);
  // Nearly level, the top of the screen sees the sky.
  expect(islesFootprint({ ...pose, elevation: 0.1 }, 1440, 900)).toBeNull();
});
