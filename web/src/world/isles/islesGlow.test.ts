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

test("the lamps are the prototype's cream globes by day and amber at night, and the houses' opening keeps them so", async () => {
  const glow = createIslesGlow();
  glow.night(0);
  const day = glow.lamp.clone();
  expect(Math.min(day.r, day.g, day.b)).toBeGreaterThan(0.5);
  expect(day.r).toBeGreaterThanOrEqual(day.g);
  expect(day.g).toBeGreaterThan(day.b);
  glow.night(1);
  expect(
    glow.lamp.equals(
      new Color(ISLES_PALETTE.lampLit).multiply(glow.material.color),
    ),
  ).toBe(true);
  // Its shader gives a part in the lamps' colour the lamp's light; the
  // opening hook (islesOpen.ts) runs after it, not instead of it.
  const { MeshStandardMaterial } = await import("three");
  const { createIslesOpenMaterials } = await import("./islesOpen");
  const opened = createIslesOpenMaterials(
    new MeshStandardMaterial(),
    glow.material,
  );
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: "#include <begin_vertex>",
    fragmentShader: "#include <color_fragment>",
  };
  glow.material.onBeforeCompile(shader as never, null as never);
  expect(shader.fragmentShader).toContain("diffuseColor.rgb = uIslesLamp");
  expect(shader.vertexShader).toContain("uIslesOpen");
  expect(shader.uniforms.uIslesLamp).toEqual({ value: glow.lamp });
  expect(glow.material.customProgramCacheKey()).toBe("isles-glow|isles-open");
  opened.dispose();
  glow.material.dispose();
});
