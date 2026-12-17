import { expect, test } from "bun:test";
import { Color } from "three";
import {
  BRIDGE_HALO,
  createIslesHalos,
  islesHaloGeometry,
  STREET_HALO,
} from "./islesHalos";

/*
 * The lamps' pools of light (islesHalos.ts), as the prototype's additive
 * glow sprites: a street lamp's warm 2.6 and a lit bridge lamp's 1.5 at
 * half scale, none by day on the street and a faint one on the bridge,
 * full at night on the prototype's curve.
 */

test("a halo is a point with its colour, size across and day and night strength", () => {
  expect(islesHaloGeometry([])).toBeNull();
  const geometry = islesHaloGeometry([
    { ...STREET_HALO, x: 1, y: 2, z: 3 },
    { ...BRIDGE_HALO, colour: 0x5fd3c4, x: -1, y: 0.5, z: 0 },
  ])!;
  expect([...geometry.getAttribute("position").array]).toEqual([
    1, 2, 3, -1, 0.5, 0,
  ]);
  expect(
    [...geometry.getAttribute("size").array].map((n) => +n.toFixed(2)),
  ).toEqual([1.3, 0.75]);
  // The street's dark by day; the bridge's faint by day, as the prototype's.
  expect(
    [...geometry.getAttribute("strength").array].map((n) => +n.toFixed(2)),
  ).toEqual([0, 0.85, 0.15, 0.7]);
  const teal = new Color(0x5fd3c4);
  const colour = geometry.getAttribute("color");
  expect(colour.getX(1)).toBeCloseTo(teal.r, 5);
  expect(colour.getZ(1)).toBeCloseTo(teal.b, 5);
  geometry.dispose();
});

test("the halos come up with the night on the prototype's curve: none by dusk's first light, full by deep night", () => {
  const halos = createIslesHalos();
  const night = () => halos.material.uniforms.uNight!.value as number;
  halos.night(0);
  expect(night()).toBe(0);
  halos.night(0.2);
  expect(night()).toBe(0);
  halos.night(0.55);
  expect(night()).toBeCloseTo(0.5, 5);
  halos.night(1);
  expect(night()).toBe(1);
  // Added light that never hides what stands behind it.
  expect(halos.material.depthWrite).toBe(false);
  expect(halos.material.blending).toBe(2);
  const points = halos.points(null, "isles-halos:empty");
  expect(points.frustumCulled).toBe(false);
  expect(points.geometry.getAttribute("position")).toBeUndefined();
  halos.material.dispose();
});
