import { MathUtils, type PerspectiveCamera } from "three";

/**
 * The World view's camera: it looks down at a point on the sea from a
 * distance, turned by an azimuth. Per-browser presentation in this page's
 * memory (design D12), kept across view switches; never stored.
 */
export type IslesCameraPose = {
  x: number;
  z: number;
  distance: number;
  /** Radians around the vertical, 0 looking north (toward −z). */
  azimuth: number;
  /** Radians above the horizon. */
  elevation: number;
};

export const ISLES_FOV = 35;
const MIN_DISTANCE = 14;
const ELEVATION = MathUtils.degToRad(48);

function islesCameraLimits(extent: number) {
  return { min: MIN_DISTANCE, max: Math.max(80, extent * 5) };
}

/** A pose that frames a circle of `radius` around (x, z). */
export function islesFrame(
  x: number,
  z: number,
  radius: number,
  aspect: number,
  azimuth = 0,
): IslesCameraPose {
  const half = MathUtils.degToRad(ISLES_FOV / 2);
  // The narrower of the two fields must hold the circle.
  const vertical = radius / Math.tan(half);
  const horizontal = radius / (Math.tan(half) * Math.max(0.2, aspect));
  return {
    x,
    z,
    distance: Math.max(MIN_DISTANCE, 1.1 * Math.max(vertical, horizontal)),
    azimuth,
    elevation: ELEVATION,
  };
}

export function applyIslesPose(
  camera: PerspectiveCamera,
  pose: IslesCameraPose,
) {
  const flat = Math.cos(pose.elevation) * pose.distance;
  camera.position.set(
    pose.x + Math.sin(pose.azimuth) * flat,
    Math.sin(pose.elevation) * pose.distance,
    pose.z + Math.cos(pose.azimuth) * flat,
  );
  camera.lookAt(pose.x, 0, pose.z);
  camera.near = Math.max(0.5, pose.distance / 50);
  camera.far = pose.distance * 12 + 2000;
  camera.updateProjectionMatrix();
}

/** Moves the target by a screen drag of (dx, dy) CSS pixels in a view `height` tall. */
export function panIslesPose(
  pose: IslesCameraPose,
  dx: number,
  dy: number,
  height: number,
): IslesCameraPose {
  const perPixel =
    (2 * pose.distance * Math.tan(MathUtils.degToRad(ISLES_FOV / 2))) /
    Math.max(1, height);
  const right = { x: Math.cos(pose.azimuth), z: -Math.sin(pose.azimuth) };
  const forward = { x: -Math.sin(pose.azimuth), z: -Math.cos(pose.azimuth) };
  // Dragging the sea toward you moves the view away; the ground is tilted.
  const tilt = 1 / Math.max(0.3, Math.sin(pose.elevation));
  return {
    ...pose,
    x: pose.x - right.x * dx * perPixel + forward.x * dy * perPixel * tilt,
    z: pose.z - right.z * dx * perPixel + forward.z * dy * perPixel * tilt,
  };
}

export function zoomIslesPose(
  pose: IslesCameraPose,
  factor: number,
  extent: number,
): IslesCameraPose {
  const { min, max } = islesCameraLimits(extent);
  return {
    ...pose,
    distance: MathUtils.clamp(pose.distance * factor, min, max),
  };
}

export function turnIslesPose(
  pose: IslesCameraPose,
  radians: number,
): IslesCameraPose {
  return { ...pose, azimuth: pose.azimuth + radians };
}

/**
 * The pose `t` (0–1) of the way from `from` to `to`, eased in and out; the
 * camera turns the short way round.
 */
export function blendIslesPose(
  from: IslesCameraPose,
  to: IslesCameraPose,
  t: number,
): IslesCameraPose {
  const k = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const turn = Math.atan2(
    Math.sin(to.azimuth - from.azimuth),
    Math.cos(to.azimuth - from.azimuth),
  );
  const mix = (a: number, b: number) => a + (b - a) * k;
  return {
    x: mix(from.x, to.x),
    z: mix(from.z, to.z),
    // Distance eases on a log scale, so a long zoom feels even.
    distance: Math.exp(mix(Math.log(from.distance), Math.log(to.distance))),
    azimuth: from.azimuth + turn * k,
    elevation: mix(from.elevation, to.elevation),
  };
}
