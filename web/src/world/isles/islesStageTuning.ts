import type { IslesCameraPose } from "./islesCamera";

/*
 * The 3D stage's timing and distances (islesStage.ts).
 */

/** How long a lost context may take to come back before the stage gives up. */
export const RESTORE_MS = 5000;
/** Ambient frames' spacing: 30 a second at most. */
export const AMBIENT_FRAME_MS = 1000 / 30;
/** Ambient motion sleeps this long after the last interaction or change. */
export const AMBIENT_AWAKE_MS = 30_000;
export const SKY_RADIUS = 1500;
/** Closer than this roofs lift and houses open (D7; prototype `updateHouses`). */
export const ROOF_LIFT = 25;
/** How long the camera takes to fly to a target. */
export const FLIGHT_MS = 420;
/** How long a building takes to open or close on one floor, the town and the camera with it. */
export const ISLES_ROOM_MS = 560;
/** A pinch's or notch's zoom eases in with this time constant, in seconds. */
export const ZOOM_EASE_S = 0.06;
/** One press of zoom in or out, and one turn of Q or E: the map's eight sides. */
export const ZOOM_STEP = 0.72;
export const TURN_STEP = Math.PI / 4;
/** How dark the land turns while a lens is on. */
export const LENS_DIM = 0.38;

/**
 * Closer than this the houses stand open after a flight to `pose`: a house's
 * close-up opens however far a phone's free band sets the camera back
 * (port-54), anything else at ROOF_LIFT.
 */
export function islesOpensWithin(pose: IslesCameraPose, house: boolean) {
  return house ? Math.max(ROOF_LIFT, pose.distance * 1.05) : ROOF_LIFT;
}
