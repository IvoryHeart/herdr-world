import { expect, test } from "bun:test";
import type { IslesCameraPose } from "./islesCamera";
import { IslesWheelZoom } from "./islesWheelZoom";

/*
 * A wheel or trackpad over the World view (owner try 5): two fingers pan at
 * once; a pinch or a notch zooms, eased in over frames, about the pointer,
 * and stops at the camera's limits.
 */

const start: IslesCameraPose = {
  x: 0,
  z: 0,
  distance: 100,
  azimuth: 0,
  elevation: 0.9,
};
// A 600×400 stage at the viewport's corner: its middle is (300, 200).
const canvas = {
  clientHeight: 400,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 400 }),
} as unknown as HTMLElement;
const bounds = { extent: 400, nearest: undefined, height: 400 };
const middle = { x: 300, y: 200 };

/** Frames at 60 a second until the zoom rests; the poses on the way. */
function settle(zoom: IslesWheelZoom, pose: IslesCameraPose) {
  const poses: IslesCameraPose[] = [];
  for (let frame = 0; frame < 600 && zoom.active; frame += 1) {
    const next = zoom.frame(pose, 1 / 60, bounds);
    if (next) poses.push((pose = next));
  }
  return poses;
}

test("a pinch zooms in eased: the first frame moves part of it, the rest lands, and the camera comes to rest", () => {
  const zoom = new IslesWheelZoom();
  expect(zoom.wheel(start, { kind: "zoom", scale: 2 }, middle, canvas)).toBe(
    start,
  );
  expect(zoom.active).toBe(true);
  const poses = settle(zoom, start);
  expect(zoom.active).toBe(false);
  expect(poses.length).toBeGreaterThan(2);
  // Part first, then nearer each frame, never past the pinch.
  expect(poses[0]!.distance).toBeLessThan(100);
  expect(poses[0]!.distance).toBeGreaterThan(50);
  for (let i = 1; i < poses.length; i += 1)
    expect(poses[i]!.distance).toBeLessThanOrEqual(poses[i - 1]!.distance);
  expect(poses.at(-1)!.distance).toBeCloseTo(50, 3);
  // About the stage's middle nothing slides sideways.
  expect(poses.at(-1)!.x).toBeCloseTo(0, 6);
  expect(poses.at(-1)!.z).toBeCloseTo(0, 6);
});

test("ticks add up, and a zoom about the pointer moves the camera toward it", () => {
  const zoom = new IslesWheelZoom();
  const right = { x: 500, y: 200 };
  zoom.wheel(start, { kind: "zoom", scale: Math.SQRT2 }, right, canvas);
  zoom.wheel(start, { kind: "zoom", scale: Math.SQRT2 }, right, canvas);
  const end = settle(zoom, start).at(-1)!;
  expect(end.distance).toBeCloseTo(50, 3);
  // Turned 0: the pointer right of the middle is +x; the camera follows it.
  expect(end.x).toBeGreaterThan(0);
  expect(end.z).toBeCloseTo(0, 6);
});

test("a zoom stops at the camera's limits and rests there", () => {
  const zoom = new IslesWheelZoom();
  zoom.wheel(start, { kind: "zoom", scale: 1e6 }, middle, canvas);
  const poses = settle(zoom, start);
  expect(zoom.active).toBe(false);
  expect(poses.at(-1)!.distance).toBeCloseTo(3.25, 6);
});

test("two fingers pan at once, and stop a zoom still easing in", () => {
  const zoom = new IslesWheelZoom();
  zoom.wheel(start, { kind: "zoom", scale: 2 }, middle, canvas);
  const panned = zoom.wheel(
    start,
    { kind: "pan", dx: -40, dy: 0 },
    middle,
    canvas,
  );
  expect(zoom.active).toBe(false);
  expect(panned.distance).toBe(100);
  // Fingers to the left (a drag of -40) move the view right: +x.
  expect(panned.x).toBeGreaterThan(0);
  expect(zoom.frame(panned, 1 / 60, bounds)).toBeNull();
});
