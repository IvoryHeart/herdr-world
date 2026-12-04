import { expect, test } from "bun:test";
import { Color, DirectionalLight, Fog, HemisphereLight } from "three";
import { WEATHER_CONDITIONS } from "../../../../shared/weather";
import { townSky } from "../spatial/daylight";
import { townWeatherLook, townWeatherSky } from "../spatial/weather";
import { applyIslesLight } from "./islesLighting";
import { islesAtmosphere, islesHourFor } from "./islesAtmosphere";
import { islesPlacePose } from "./islesCamera";

/*
 * The World view is lit as the prototype lights it, at the hour Town's time
 * of day shows, and stays readable at every hour and in every weather.
 */

const held = (hour: number) => islesAtmosphere(islesHourFor(hour));

test("the held times show the prototype's day, dusk and night", () => {
  // Town holds 12, 18.9 and 23; the World view shows the prototype's hours.
  expect(islesHourFor(12)).toBe(13.2);
  expect(islesHourFor(18.9)).toBe(19);
  expect(islesHourFor(23)).toBe(22.6);
  expect(islesHourFor(9.5)).toBe(9.5);
  const day = held(12);
  expect(day.night).toBe(0);
  expect(day.sunIntensity).toBeGreaterThan(2.5);
  // Dusk: a warm low sun and a peach horizon.
  const dusk = held(18.9);
  expect(dusk.sun.r).toBeGreaterThan(dusk.sun.b * 1.4);
  expect(dusk.horizon.r).toBeGreaterThan(dusk.horizon.b);
  expect(dusk.night).toBeGreaterThan(0.15);
  expect(dusk.night).toBeLessThan(0.62);
  // Night: navy water, moonlight from a fixed side, and still lit.
  const night = held(23);
  expect(night.night).toBeGreaterThan(0.95);
  expect(night.deep.b).toBeGreaterThan(night.deep.r);
  expect(night.skyIntensity).toBeGreaterThanOrEqual(0.95);
  expect(night.exposure).toBeCloseTo(1.14, 6);
});

test("every hour, in every weather at full strength, keeps light on the islands", () => {
  for (let hour = 0; hour < 24; hour += 0.25)
    for (const condition of [null, ...WEATHER_CONDITIONS]) {
      const base = townSky(hour);
      const sky = condition
        ? townWeatherSky(base, townWeatherLook({ condition, intensity: 1 }))
        : base;
      const look = islesAtmosphere(hour, sky);
      const sky_ =
        0.2126 * look.sky.r + 0.7152 * look.sky.g + 0.0722 * look.sky.b;
      expect(look.skyIntensity * sky_).toBeGreaterThan(0.18);
      if (condition && condition !== "clear")
        expect(look.sunIntensity).toBeLessThanOrEqual(
          islesAtmosphere(hour).sunIntensity,
        );
    }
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
    horizon: new Color(0xd9eaf1),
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
    applyIslesLight(islesAtmosphere(14, sky), sky, open);
    // The open level itself is never fogged.
    expect(open.fog.near).toBeGreaterThanOrEqual(distance);
    if (!condition) {
      // On a clear day, the home island behind it (30 m on) is clear too.
      expect(fogAt(open.fog, distance + 30)).toBe(0);
      // The world's own haze, with no place open, is the closer one.
      const world = stage(0);
      applyIslesLight(islesAtmosphere(14, sky), sky, world);
      expect(world.fog.near).toBeLessThan(open.fog.near);
    }
  }
});
