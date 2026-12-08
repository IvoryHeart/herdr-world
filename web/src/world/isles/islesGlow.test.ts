import { expect, test } from "bun:test";
import { Color } from "three";
import { islesBloomAt } from "./islesBloom";
import { ISLES_WINDOW } from "./islesCivicArt";
import { createIslesGlow } from "./islesGlow";
import { ISLES_PALETTE } from "./islesPalette";

/*
 * The night glow (world-view design D8): lit windows and lamps turn amber
 * at night, the prototype's warm points, not white. ACES bleaches toward
 * white what is bright in every channel, so the glow keeps red past 1 and
 * blue well under it, and it stays bright enough for the night bloom.
 */

const luminance = (c: Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

test("at night every glow keeps its hue: red past 1, blue held well under it, above the bloom's threshold", () => {
  const glow = createIslesGlow();
  glow.night(1);
  const { threshold } = islesBloomAt(1);
  for (const hex of [ISLES_WINDOW, ISLES_PALETTE.lampLit]) {
    const lit = new Color(hex).multiply(glow.material.color);
    expect(lit.r).toBeGreaterThan(1);
    expect(lit.g).toBeLessThan(lit.r * 0.6);
    expect(lit.b).toBeLessThan(0.3);
    expect(luminance(lit)).toBeGreaterThan(threshold);
  }
  glow.material.dispose();
});

test("by day the glow is glass, and the bloom's threshold is above anything the sun lights", () => {
  const glow = createIslesGlow();
  glow.night(0);
  const glass = new Color(ISLES_WINDOW).multiply(glow.material.color);
  expect(Math.max(glass.r, glass.g, glass.b)).toBeLessThan(1);
  expect(islesBloomAt(0).threshold).toBeGreaterThan(2);
  glow.material.dispose();
});

test("by day the windows are the prototype's blue-grey glass", () => {
  const glow = createIslesGlow();
  glow.night(0);
  const glass = new Color(ISLES_WINDOW).multiply(glow.material.color);
  expect(glass.b).toBeGreaterThan(glass.r * 1.4);
  expect(glass.b).toBeGreaterThan(glass.g * 1.2);
  glow.material.dispose();
});
