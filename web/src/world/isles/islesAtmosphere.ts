import { Color } from "three";
import { townDaylightHour } from "../spatial/daylight";
import type { TownSky } from "../spatial/daylight";

/**
 * The World view's sky, light and water by the hour: the prototype's sky
 * keys (docs/design/world-view/prototype.html, "sky", `KEYS`), sampled at
 * the hour Town's time of day shows (spatial/daylight.ts), so every spatial
 * view keeps one time of day. Each key holds the dome's zenith and horizon,
 * the sun's colour and strength, the ambient sky and ground light, the sea's
 * deep, shallow and foam colours, how far night has come and the exposure.
 * Town's weather (spatial/weather.ts) greys and dims what the hour gives.
 * Pure but for the hour's easing; the stage applies it (islesStage.ts).
 */

type Key = {
  h: number;
  top: number;
  hor: number;
  sun: number;
  sunI: number;
  hs: number;
  hg: number;
  hi: number;
  deep: number;
  shal: number;
  foam: number;
  night: number;
  exp: number;
};

const KEYS: readonly Key[] = [
  {
    h: 0,
    top: 0x0b1730,
    hor: 0x1d2a44,
    sun: 0xa9bcf0,
    sunI: 0.8,
    hs: 0x7086c2,
    hg: 0x263042,
    hi: 0.95,
    deep: 0x10263b,
    shal: 0x1f4a5e,
    foam: 0x7f9bbd,
    night: 1,
    exp: 1.14,
  },
  {
    h: 4.8,
    top: 0x16213f,
    hor: 0x3a4468,
    sun: 0xa9bcf0,
    sunI: 0.75,
    hs: 0x7086c2,
    hg: 0x283044,
    hi: 0.95,
    deep: 0x132b43,
    shal: 0x2a5269,
    foam: 0x8ea6c4,
    night: 0.95,
    exp: 1.14,
  },
  {
    h: 6.2,
    top: 0x6683b8,
    hor: 0xf2b48e,
    sun: 0xffb27a,
    sunI: 1.4,
    hs: 0xc9b8d8,
    hg: 0x6d6450,
    hi: 0.8,
    deep: 0x3e7393,
    shal: 0x8db8bd,
    foam: 0xfde8d8,
    night: 0.35,
    exp: 1.0,
  },
  {
    h: 8,
    top: 0x86b6dc,
    hor: 0xe8eee4,
    sun: 0xffe3bd,
    sunI: 2.6,
    hs: 0xd8e7f7,
    hg: 0x7a7a58,
    hi: 1.05,
    deep: 0x3f86a3,
    shal: 0x7fc4c9,
    foam: 0xf4f7f2,
    night: 0,
    exp: 1.0,
  },
  {
    h: 12.5,
    top: 0x6fa9dc,
    hor: 0xd9eaf1,
    sun: 0xfff6e8,
    sunI: 3.0,
    hs: 0xdbe9ff,
    hg: 0x6f7a55,
    hi: 1.1,
    deep: 0x3a86a6,
    shal: 0x7ccbcf,
    foam: 0xf6f9f6,
    night: 0,
    exp: 1.0,
  },
  {
    h: 16.6,
    top: 0x7aa9d8,
    hor: 0xefe3c9,
    sun: 0xffe1b0,
    sunI: 2.7,
    hs: 0xe2e4ef,
    hg: 0x7a7350,
    hi: 1.0,
    deep: 0x3c7f9d,
    shal: 0x86c2c2,
    foam: 0xf7f3ea,
    night: 0,
    exp: 1.0,
  },
  {
    h: 18.7,
    top: 0x6c86bd,
    hor: 0xffbf8a,
    sun: 0xffab6a,
    sunI: 2.3,
    hs: 0xf0d2c2,
    hg: 0x7a6650,
    hi: 1.0,
    deep: 0x3b6f90,
    shal: 0x93b8bc,
    foam: 0xffeadb,
    night: 0.15,
    exp: 1.06,
  },
  {
    h: 19.8,
    top: 0x3c4a80,
    hor: 0xd98479,
    sun: 0xff8a6a,
    sunI: 0.95,
    hs: 0x9a92c0,
    hg: 0x4a4048,
    hi: 0.85,
    deep: 0x24476a,
    shal: 0x4b6f88,
    foam: 0xe8c6c0,
    night: 0.62,
    exp: 1.08,
  },
  {
    h: 20.8,
    top: 0x16224a,
    hor: 0x3a3f6a,
    sun: 0xa9bcf0,
    sunI: 0.8,
    hs: 0x7086c2,
    hg: 0x262d40,
    hi: 0.95,
    deep: 0x12283f,
    shal: 0x224a60,
    foam: 0x8a9fc2,
    night: 0.95,
    exp: 1.14,
  },
  {
    h: 24,
    top: 0x0b1730,
    hor: 0x1d2a44,
    sun: 0xa9bcf0,
    sunI: 0.8,
    hs: 0x7086c2,
    hg: 0x263042,
    hi: 0.95,
    deep: 0x10263b,
    shal: 0x1f4a5e,
    foam: 0x7f9bbd,
    night: 1,
    exp: 1.14,
  },
];

/**
 * The hour each held time shows in the prototype (`MODE_H`). Town holds its
 * own (spatial/daylight.ts); the World view shows the prototype's light for
 * the same choice.
 */
const HELD: Record<string, number> = { 12: 13.2, 18.9: 19, 23: 22.6 };

export type IslesAtmosphere = {
  hour: number;
  top: Color;
  horizon: Color;
  sun: Color;
  sunIntensity: number;
  sky: Color;
  ground: Color;
  skyIntensity: number;
  deep: Color;
  shallow: Color;
  foam: Color;
  /** How far night has come, 0–1: lamps, lit windows, stars and the moon. */
  night: number;
  exposure: number;
  /** Where the light comes from, toward the sun (or the moon at night). */
  sunDirection: [number, number, number];
  /** Where the dome draws the sun's disc. */
  sunDisc: [number, number, number];
};

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: number, b: number, t: number) =>
  new Color(a).lerp(new Color(b), t);

const GREY = new Color(0x9aa3ab);

/** The prototype's sky at `hour` (`sampleSky`), under Town's weather. */
export function islesAtmosphere(
  hour: number,
  weather?: TownSky,
): IslesAtmosphere {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1]!.h <= h) i++;
  const a = KEYS[i]!;
  const b = KEYS[i + 1]!;
  const t = smooth((h - a.h) / (b.h - a.h));
  const dayT = Math.min(1, Math.max(0, (h - 5.7) / (20.2 - 5.7)));
  const day = h > 5.7 && h < 20.2;
  const dir = day
    ? [Math.cos(Math.PI * dayT) * 0.95, Math.sin(Math.PI * dayT) + 0.16, 0.55]
    : [-0.45, 0.9, 0.5];
  const disc = [
    Math.cos(Math.PI * dayT) * 0.95,
    Math.sin(Math.PI * dayT) * 0.55 - 0.02,
    -0.6,
  ];
  const unit = (v: number[]) => {
    const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
    return [v[0]! / l, v[1]! / l, v[2]! / l] as [number, number, number];
  };
  const look: IslesAtmosphere = {
    hour: h,
    top: mix(a.top, b.top, t),
    horizon: mix(a.hor, b.hor, t),
    sun: mix(a.sun, b.sun, t),
    sunIntensity: lerp(a.sunI, b.sunI, t),
    sky: mix(a.hs, b.hs, t),
    ground: mix(a.hg, b.hg, t),
    skyIntensity: lerp(a.hi, b.hi, t),
    deep: mix(a.deep, b.deep, t),
    shallow: mix(a.shal, b.shal, t),
    foam: mix(a.foam, b.foam, t),
    night: lerp(a.night, b.night, t),
    exposure: lerp(a.exp, b.exp, t),
    sunDirection: unit(dir),
    sunDisc: unit(disc),
  };
  if (weather) {
    // Town's weather: an overcast sky greys the dome and the water and
    // hides the sun; its tint darkens what is left.
    const overcast = Math.min(
      1,
      weather.fog + 0.6 * (weather.rain + weather.snow),
    );
    const dim = 1 - 0.45 * overcast;
    for (const color of [look.top, look.horizon, look.deep, look.shallow])
      color.lerp(
        GREY.clone().multiplyScalar(dim * (1 - 0.7 * look.night) + 0.1),
        overcast * 0.5,
      );
    look.sunIntensity *= 1 - 0.75 * overcast;
    look.skyIntensity *= 1 - 0.15 * overcast;
  }
  return look;
}

/** @internal The prototype's hour for the hour Town holds, or the clock's own. */
export function islesHourFor(townHour: number) {
  return HELD[String(townHour)] ?? townHour;
}

/**
 * The hour on show: it eases toward a newly chosen time of day as the
 * prototype's does (`setTimeMode`), forward round the clock, or jumps there
 * under calm motion.
 */
export function createIslesHour() {
  let shown = islesHourFor(townDaylightHour());
  let from = shown;
  let span = 0;
  let elapsed = 0;
  let duration = 0;
  return {
    get hour() {
      return shown;
    },
    /** This frame's hour, and whether it still moves. */
    frame(dt: number, animated: boolean) {
      const goal = islesHourFor(townDaylightHour());
      const settled = (((from + span) % 24) + 24) % 24;
      if (Math.abs(goal - settled) > 1e-3) {
        let d = goal - shown;
        while (d < 0) d += 24;
        if (d > 12) d -= 24;
        from = shown;
        span = d;
        elapsed = 0;
        duration = 2.6 + Math.abs(d) * 0.12;
      }
      if (!animated || duration === 0) {
        shown = goal;
        from = goal;
        span = 0;
        duration = 0;
        return { hour: shown, moving: false };
      }
      elapsed = Math.min(duration, elapsed + dt);
      const k = elapsed / duration;
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      shown = (((from + span * e) % 24) + 24) % 24;
      const moving = elapsed < duration;
      if (!moving) duration = 0;
      return { hour: shown, moving };
    },
  };
}
