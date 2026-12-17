/**
 * The World view's lights for an hour (world-view design D10), as the
 * prototype lights its archipelago (docs/design/world-view/prototype.html,
 * `applySky`): the sky's hemisphere light over its ground colour, a sun (or
 * the moon) that follows the camera's target with a tight shadow box, a
 * cool fill from the far side, the exposure the hour asks for, and haze
 * from the camera's distance. Pure: the stage applies it (islesStage.ts).
 */

import {
  DirectionalLight,
  Fog,
  HemisphereLight,
  type WebGLRenderer,
} from "three";
import type { TownSky } from "../spatial/daylight";
import {
  createIslesHour,
  type IslesAtmosphere,
  islesAtmosphere,
} from "./islesAtmosphere";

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
  fog.color.copy(look.horizon);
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

/**
 * The stage's lights and haze, and the hour they show: the prototype's sky
 * light, its sun with a soft shadow and its fill, eased toward a newly chosen
 * time of day.
 */
export class IslesLights {
  readonly hemisphere = new HemisphereLight(0xdbe9ff, 0x6f7a55, 1.1);
  readonly sun = new DirectionalLight(0xfff3df, 2.8);
  /** The prototype's cool fill from the far side. */
  readonly fill = new DirectionalLight(0xbcd2ff, 0.25);
  readonly fog = new Fog(0xcfe0e6, 200, 1200);
  private readonly hour = createIslesHour();

  constructor() {
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 3;
    this.fill.position.set(-30, 25, -20);
  }

  /** What the stage adds to its scene. */
  get objects() {
    return [this.hemisphere, this.sun, this.sun.target, this.fill];
  }

  /**
   * This frame's look for Town's sky, applied to the lights and haze; and
   * whether the hour still eases toward a new time of day.
   */
  frame(
    dt: number,
    animated: boolean,
    sky: TownSky,
    stage: Omit<
      Parameters<typeof applyIslesLight>[2],
      "fog" | "hemisphere" | "sun"
    >,
  ) {
    const hour = this.hour.frame(dt, animated);
    const look = islesAtmosphere(hour.hour, sky);
    applyIslesLight(look, sky, {
      ...stage,
      fog: this.fog,
      hemisphere: this.hemisphere,
      sun: this.sun,
    });
    return { look, moving: hour.moving };
  }

  /** The shadow map's side, from the quality profile. */
  shadows(size: number) {
    if (size === this.sun.shadow.mapSize.x) return;
    this.sun.shadow.mapSize.set(size, size);
    this.forgetShadow();
  }

  /** Drops the shadow map, for three.js to make again (a restored context). */
  forgetShadow() {
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }
}
