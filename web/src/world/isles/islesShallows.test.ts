import { describe, expect, test } from "bun:test";
import type { IslandLayout } from "../spatial/islands";
import { ISLES_SHALLOWS_REACH, islesShallowsField } from "./islesShallows";
import { shoreWobble } from "./islesPlaces";

const island = (key: string, x: number, z: number, radius: number) =>
  ({ key, x, z, radius }) as IslandLayout;

describe("the shallows' distance field", () => {
  test("no islands, no field", () => {
    expect(islesShallowsField([])).toBeNull();
  });

  test("reads 0 on land, rises across the shallows and is open water past their reach", () => {
    const home = island("home", 0, 0, 12);
    const far = island("far", 60, 10, 8);
    const field = islesShallowsField([home, far])!;
    const at = (x: number, z: number) => {
      const step = field.span / field.side;
      const col = Math.floor((x - field.x0) / step);
      const row = Math.floor((z - field.z0) / step);
      return (field.data[row * field.side + col]! / 255) * ISLES_SHALLOWS_REACH;
    };
    expect(at(0, 0)).toBe(0);
    expect(at(60, 10)).toBe(0);
    // Two metres out from the wobbled shore, due east of home.
    const shore = home.radius + shoreWobble(home.key)(0);
    expect(at(shore + 2, 0)).toBeCloseTo(2, 0);
    // Halfway between the islands is beyond the shallows.
    expect(at(34, 5)).toBe(ISLES_SHALLOWS_REACH);
    // The field covers both islands and their shallows.
    expect(field.x0).toBeLessThanOrEqual(-12 - ISLES_SHALLOWS_REACH);
    expect(field.x0 + field.span).toBeGreaterThanOrEqual(
      68 + ISLES_SHALLOWS_REACH,
    );
  });
});
