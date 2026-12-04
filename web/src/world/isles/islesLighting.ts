/**
 * The World view's lights for an hour (world-view design D10), as the
 * prototype lights its archipelago (docs/design/world-view/prototype.html,
 * `applySky`): the sky's hemisphere light over its ground colour, a sun (or
 * the moon) that follows the camera's target with a tight shadow box, a
 * cool fill from the far side, the exposure the hour asks for, and haze
 * from the camera's distance. Pure: the stage applies it (islesStage.ts).
 */

import type {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  WebGLRenderer,
} from "three";
import type { TownSky } from "../spatial/daylight";
import type { IslesAtmosphere } from "./islesAtmosphere";

/** The prototype's 60 units of haze beyond the camera's reach, at half its scale. */
const HAZE_REACH = 30;
/** How far back the haze draws while a place is open. */
const PLACE_CLEAR = 4;
/** How far the sun stands from the target, toward it. */
const SUN_REACH = 80;

/**
 * The stage's light for the hour's `look` and Town's weather (`sky`): haze
 * that thickens with the weather and, while a place is open (`place`, 0–1),
 * draws back so the place and the town around it stand clear.
 */
export function applyIslesLight(
  look: IslesAtmosphere,
  sky: Pick<TownSky, "fog">,
  stage: {
    horizon: Color;
    fog: Fog;
    hemisphere: HemisphereLight;
    sun: DirectionalLight;
    renderer?: Pick<WebGLRenderer, "toneMappingExposure">;
    /** What the camera looks at. */
    target?: { x: number; z: number };
    /** The camera's distance, in metres. */
    distance: number;
    place: number;
  },
) {
  const { fog, hemisphere, sun, distance } = stage;
  fog.color.copy(stage.horizon);
  // The prototype's haze, from the camera's distance: what it looks at is
  // clear, the far islands soften and the horizon is gone. An open place is
  // framed from a few metres, where that haze would fog the town around
  // it, so it draws back as the place opens.
  const haze = (1 - 0.75 * sky.fog) * (1 + (PLACE_CLEAR - 1) * stage.place);
  fog.near = distance * 1.15 * haze;
  fog.far = (distance * 3.6 + HAZE_REACH) * haze;
  hemisphere.color.copy(look.sky);
  hemisphere.groundColor.copy(look.ground);
  hemisphere.intensity = look.skyIntensity;
  sun.color.copy(look.sun);
  sun.intensity = look.sunIntensity;
  const x = stage.target?.x ?? 0;
  const z = stage.target?.z ?? 0;
  const [dx, dy, dz] = look.sunDirection;
  sun.target.position.set(x, 0, z);
  sun.position.set(x + dx * SUN_REACH, dy * SUN_REACH, z + dz * SUN_REACH);
  // The shadow box covers what the camera frames, as the prototype's does.
  const half = Math.min(55, Math.max(8, distance * 0.62));
  const box = sun.shadow.camera;
  if (Math.abs(box.right - half) > half * 0.08) {
    box.left = -half;
    box.right = half;
    box.top = half * 0.85;
    box.bottom = -half * 0.85;
    box.near = 1;
    box.far = SUN_REACH * 2.4;
    box.updateProjectionMatrix();
  }
  if (stage.renderer) stage.renderer.toneMappingExposure = look.exposure;
}
