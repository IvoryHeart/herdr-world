import {
  BufferGeometry,
  Float32BufferAttribute,
  Points,
  PointsMaterial,
} from "three";
import type { TownSky } from "../spatial/daylight";
import type { IslesCameraPose } from "./islesCamera";
import { ISLES_PALETTE } from "./islesPalette";

/**
 * Rain and snow from Town's weather (spatial/weather.ts): one point cloud
 * around the camera's target. It falls only on ambient frames; still, it
 * hangs in the air, so the weather still reads under calm motion.
 */
const COUNT = 1400;
const BOX = 80;
const HEIGHT = 50;

export function createIslesWeather() {
  const positions = new Float32Array(COUNT * 3);
  let seed = 0x5eed;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = 0; i < COUNT; i++) {
    positions[i * 3] = (random() - 0.5) * BOX;
    positions[i * 3 + 1] = random() * HEIGHT;
    positions[i * 3 + 2] = (random() - 0.5) * BOX;
  }
  const geometry = new BufferGeometry();
  const attribute = new Float32BufferAttribute(positions, 3);
  geometry.setAttribute("position", attribute);
  const material = new PointsMaterial({
    color: ISLES_PALETTE.rain,
    size: 0.18,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  const points = new Points(geometry, material);
  points.name = "isles-weather";
  points.frustumCulled = false;
  points.visible = false;
  return {
    points,
    /** Shows the sky's rain or snow over the target; falls by `dt` seconds. */
    update(sky: TownSky, pose: IslesCameraPose | null, dt: number) {
      const snow = sky.snow > sky.rain;
      const amount = Math.max(sky.rain, sky.snow);
      points.visible = amount > 0.05 && !!pose;
      if (!points.visible || !pose) return;
      material.color.set(snow ? ISLES_PALETTE.snow : ISLES_PALETTE.rain);
      material.size = snow ? 0.32 : 0.16;
      material.opacity = 0.35 + 0.5 * amount;
      geometry.setDrawRange(0, Math.round(COUNT * amount));
      points.position.set(pose.x, 0, pose.z);
      if (dt <= 0) return;
      const fall = (snow ? 4 : 28) * dt;
      for (let i = 0; i < COUNT; i++) {
        let y = positions[i * 3 + 1]! - fall;
        if (y < 0) y += HEIGHT;
        positions[i * 3 + 1] = y;
      }
      attribute.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
