/**
 * The World view's lights for a sky (world-view design D10): the sky's own
 * light, held above a moonlit floor so the islands, houses and agents stay
 * readable at every hour and in every weather. By day nothing changes; at
 * night and in a storm the ambient light turns toward moonlight just far
 * enough to reach the floor, so night still reads as night (a cool, dimmer
 * scene) and never as a black screen. Town's lamps and lit windows glow on
 * top. Pure: the stage applies what this returns (islesStage.ts).
 */

import {
  Color,
  type DirectionalLight,
  type Fog,
  type HemisphereLight,
} from "three";
import type { TownSky } from "../spatial/daylight";
import { ISLES_PALETTE } from "./islesPalette";

/** Moonlight: the colour the ambient light turns toward after dark. */
const MOONLIGHT = new Color(0x8e9cc9);
/**
 * @internal Exported for its test.
 * The least light the islands get, in the units islesLightLevel counts:
 * about Town's dusk: a little over a third of a clear noon's.
 */
export const ISLES_LIGHT_FLOOR = 0.85;

export type IslesLighting = {
  ambient: Color;
  ambientIntensity: number;
  sun: Color;
  sunIntensity: number;
};

const luminance = (color: Color) =>
  0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;

/**
 * @internal Exported for its test.
 * How much light falls on open ground: the ambient light's and half the
 * sun's (it comes in at an angle). The floor is measured in these units.
 */
export function islesLightLevel(lighting: IslesLighting) {
  return (
    lighting.ambientIntensity * luminance(lighting.ambient) +
    0.5 * lighting.sunIntensity * luminance(lighting.sun)
  );
}

/**
 * The lights for `sky`, whose dome's horizon colour is `horizon`.
 * @internal
 */
export function islesLighting(sky: TownSky, horizon: Color): IslesLighting {
  const strength = Math.max(0.06, sky.sun);
  const lighting: IslesLighting = {
    ambient: horizon.clone(),
    ambientIntensity: 0.55 + 0.9 * (1 - sky.lights * 0.6),
    sun: new Color(sky.sun > 0.05 ? ISLES_PALETTE.sun : ISLES_PALETTE.moon),
    sunIntensity: 0.25 + 2.4 * strength * (1 - 0.6 * sky.fog),
  };
  const level = islesLightLevel(lighting);
  if (level >= ISLES_LIGHT_FLOOR) return lighting;
  // Turn the ambient toward moonlight just far enough to reach the floor;
  // past full moonlight, raise its strength.
  const sun = 0.5 * lighting.sunIntensity * luminance(lighting.sun);
  const from = luminance(lighting.ambient);
  const to = luminance(MOONLIGHT);
  const wanted = (ISLES_LIGHT_FLOOR - sun) / lighting.ambientIntensity;
  const t = Math.min(1, (wanted - from) / Math.max(1e-6, to - from));
  lighting.ambient.lerp(MOONLIGHT, t);
  if (t >= 1) lighting.ambientIntensity = (ISLES_LIGHT_FLOOR - sun) / to;
  return lighting;
}

/** The prototype's 60 m of haze beyond the camera's reach, at this scale. */
const HAZE_REACH = 17;
/** How far back the haze draws while a place is open. */
const PLACE_CLEAR = 4;

/**
 * The stage's light for `sky`: haze that thickens with the weather and, while
 * a place is open (`place`, 0–1), draws back so the place and the town
 * around it stand clear; the sky's light held
 * above the moonlit floor; and the sun on its arc from the hour, as Town's
 * shadows fall (spatial/daylight.ts).
 */
export function applyIslesLight(
  sky: TownSky,
  stage: {
    horizon: Color;
    fog: Fog;
    hemisphere: HemisphereLight;
    sun: DirectionalLight;
    /** The camera's distance, in metres. */
    distance: number;
    place: number;
  },
) {
  const { fog, hemisphere, sun, distance } = stage;
  fog.color.copy(stage.horizon);
  // The prototype's haze, from the camera's distance: what it looks at is
  // clear, the far islands soften and the horizon is gone
  // (docs/design/world-view/prototype.html, near ×1.15, far ×3.6 + 60 at
  // its scale, about a third of it at this one).
  // An open place is framed from a few metres, where that haze would fog
  // the town around it, so it draws back as the place opens.
  const haze = (1 - 0.75 * sky.fog) * (1 + (PLACE_CLEAR - 1) * stage.place);
  fog.near = distance * 1.15 * haze;
  fog.far = (distance * 3.6 + HAZE_REACH) * haze;
  const lighting = islesLighting(sky, stage.horizon);
  hemisphere.color.copy(lighting.ambient);
  hemisphere.intensity = lighting.ambientIntensity;
  sun.color.copy(lighting.sun);
  sun.intensity = lighting.sunIntensity;
  const strength = Math.max(0.06, sky.sun);
  const angle = Math.atan2(sky.shadowY || 1, sky.shadowX || -1);
  const across = 160;
  sun.position.set(
    -Math.cos(angle) * across,
    40 + 160 * strength,
    -Math.sin(angle) * across,
  );
  sun.target.position.set(0, 0, 0);
}
