import { describe, expect, test } from "bun:test";
import { blendIslesPose, type IslesCameraPose } from "./islesCamera";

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
