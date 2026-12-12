import { expect, test } from "bun:test";
import { Color, SRGBColorSpace } from "three";
import { islesRugOf } from "./islesHouses";

/*
 * A room's rug (islesHouses.ts): the prototype's rugs are soft pastels in
 * the room's hue, never darkened toward the desks' wood.
 */

const hslOf = (hex: number) => {
  const hsl = { h: 0, s: 0, l: 0 };
  new Color(hex).getHSL(hsl, SRGBColorSpace);
  return hsl;
};

test("a room's rug keeps its hue at the prototype's pastel lightness and saturation", () => {
  for (const room of ["#b9654c", "#55698a", "#c69a4b", "#748654", "#5d5f73"]) {
    const rug = hslOf(islesRugOf(room));
    const own = hslOf(new Color(room).getHex(SRGBColorSpace));
    expect(Math.abs(rug.h - own.h)).toBeLessThan(0.02);
    expect(rug.l).toBeCloseTo(0.57, 1);
    expect(rug.s).toBeGreaterThanOrEqual(0.19);
    expect(rug.s).toBeLessThanOrEqual(0.46);
  }
  // A grey room still has a little colour.
  expect(hslOf(islesRugOf("#808080")).l).toBeCloseTo(0.57, 1);
});
