import { expect, test } from "bun:test";
import { Color } from "three";
import { WEATHER_CONDITIONS } from "../../../../shared/weather";
import { townSky } from "../spatial/daylight";
import { townWeatherLook, townWeatherSky } from "../spatial/weather";
import {
  ISLES_LIGHT_FLOOR,
  islesLightLevel,
  islesLighting,
} from "./islesLighting";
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
