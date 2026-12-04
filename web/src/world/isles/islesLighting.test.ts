import { expect, test } from "bun:test";
import { Color, DirectionalLight, Fog, HemisphereLight } from "three";
import { WEATHER_CONDITIONS } from "../../../../shared/weather";
import { townSky } from "../spatial/daylight";
import { townWeatherLook, townWeatherSky } from "../spatial/weather";
import {
  applyIslesLight,
  ISLES_LIGHT_FLOOR,
  islesLightLevel,
  islesLighting,
} from "./islesLighting";
import { islesPlacePose } from "./islesCamera";
import { ISLES_PALETTE } from "./islesPalette";

/*
 * The World view stays readable at every hour and in every weather: the
 * light on the islands never falls below the moonlit floor, and a clear day
 * is lit exactly as its sky says.
 */

/** The dome's horizon for a sky, as islesSky.ts tints it. */
const horizonOf = (sky: ReturnType<typeof townSky>) =>
  new Color(ISLES_PALETTE.skyHorizon)
    .lerp(new Color(ISLES_PALETTE.skyHorizonNight), sky.lights)
    .multiply(new Color(sky.r, sky.g, sky.b));

test("every hour, in every weather at full strength, keeps at least the floor", () => {
  const weathers = [null, ...WEATHER_CONDITIONS];
  for (let hour = 0; hour < 24; hour += 0.25)
    for (const condition of weathers) {
      const base = townSky(hour);
      const sky = condition
        ? townWeatherSky(base, townWeatherLook({ condition, intensity: 1 }))
        : base;
      const level = islesLightLevel(islesLighting(sky, horizonOf(sky)));
      expect(level).toBeGreaterThanOrEqual(ISLES_LIGHT_FLOOR - 1e-9);
    }
});

test("a clear noon is lit exactly as its sky says; night turns toward moonlight", () => {
  const noon = townSky(12);
  const lit = islesLighting(noon, horizonOf(noon));
  expect(lit.ambient.getHex()).toBe(horizonOf(noon).getHex());
  expect(islesLightLevel(lit)).toBeGreaterThan(2 * ISLES_LIGHT_FLOOR);
  const night = townSky(23);
  const moonlit = islesLighting(night, horizonOf(night));
  // Cool: more blue than red, so night still reads as night.
  expect(moonlit.ambient.b).toBeGreaterThan(moonlit.ambient.r);
  expect(islesLightLevel(moonlit)).toBeCloseTo(ISLES_LIGHT_FLOOR, 6);
});

test("an open place and the town around it stand clear of the haze, in any weather", () => {
  // The Warehouse's loading floor, about 6 m wide, framed on a desktop.
  const { distance } = islesPlacePose(
    { x: 0, y: 1, z: 0, w: 6, h: 3.4 },
    1440 / 900,
  );
  const fogAt = (fog: Fog, depth: number) =>
    Math.min(1, Math.max(0, (depth - fog.near) / (fog.far - fog.near)));
  const stage = (place: number) => ({
    horizon: new Color(ISLES_PALETTE.skyHorizon),
    fog: new Fog(0xffffff, 1, 2),
    hemisphere: new HemisphereLight(),
    sun: new DirectionalLight(),
    distance,
    place,
  });
  for (const condition of [null, ...WEATHER_CONDITIONS]) {
    const base = townSky(14);
    const sky = condition
      ? townWeatherSky(base, townWeatherLook({ condition, intensity: 1 }))
      : base;
    const open = stage(1);
    applyIslesLight(sky, open);
    // The open level itself is never fogged.
    expect(open.fog.near).toBeGreaterThanOrEqual(distance);
    if (!condition) {
      // On a clear day, the home island behind it (30 m on) is clear too.
      expect(fogAt(open.fog, distance + 30)).toBe(0);
      // The world's own haze, with no place open, is the closer one.
      const world = stage(0);
      applyIslesLight(sky, world);
      expect(world.fog.near).toBeLessThan(open.fog.near);
    }
  }
});
