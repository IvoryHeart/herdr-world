import { expect, test } from "bun:test";
import { IslesGestures, movedIslesPose } from "./islesGesture";

const touch = { button: 0, shift: false, pointerType: "touch" };
const first = { ...touch, primary: true };
const second = { ...touch, primary: false };
const mouse = { button: 0, shift: false, primary: true, pointerType: "mouse" };

const moved = (moves: { type: string }[]) =>
  moves.filter((move) => move.type !== "stop");

test("one finger pans, and a short press is a tap", () => {
  const g = new IslesGestures();
  g.down(1, { x: 100, y: 100 }, 0, first);
  expect(moved(g.move(1, { x: 102, y: 101 }, 10))).toEqual([]);
  expect(g.up(1, { x: 102, y: 101 }, 20)).toEqual([
    { type: "tap", at: { x: 102, y: 101 } },
  ]);
  g.down(1, { x: 100, y: 100 }, 100, first);
  expect(g.move(1, { x: 130, y: 120 }, 110)).toEqual([
    { type: "pan", dx: 30, dy: 20 },
  ]);
  expect(g.move(1, { x: 140, y: 120 }, 120)).toEqual([
    { type: "pan", dx: 10, dy: 0 },
  ]);
  expect(moved(g.up(1, { x: 140, y: 120 }, 130))).toEqual([]);
});

test("a second finger pinches with the first: it never takes over the drag", () => {
  const g = new IslesGestures();
  g.down(1, { x: 100, y: 300 }, 0, first);
  g.move(1, { x: 100, y: 320 }, 10);
  expect(moved(g.down(2, { x: 200, y: 320 }, 20, second))).toEqual([]);
  // The second finger moving alone is half a pinch, never a pan.
  const apart = g.move(2, { x: 300, y: 320 }, 30);
  expect(apart).toEqual([{ type: "zoom", factor: 0.5, dx: 50, dy: 0 }]);
  // Together again: farther, and their middle moves back.
  expect(g.move(2, { x: 200, y: 320 }, 40)).toEqual([
    { type: "zoom", factor: 2, dx: -50, dy: 0 },
  ]);
  // One lifts: the other pans on from where it is, with no tap.
  expect(moved(g.up(2, { x: 200, y: 320 }, 50))).toEqual([]);
  expect(g.move(1, { x: 110, y: 320 }, 60)).toEqual([
    { type: "pan", dx: 10, dy: 0 },
  ]);
  expect(moved(g.up(1, { x: 110, y: 320 }, 70))).toEqual([]);
});

test("the secondary button or Shift turns, and the secondary button never taps", () => {
  const g = new IslesGestures();
  g.down(1, { x: 10, y: 10 }, 0, { ...mouse, button: 2 });
  expect(g.move(1, { x: 30, y: 15 }, 10)).toEqual([{ type: "turn", dx: 20 }]);
  expect(moved(g.up(1, { x: 30, y: 15 }, 20))).toEqual([]);
  g.down(1, { x: 10, y: 10 }, 30, { ...mouse, button: 2 });
  expect(moved(g.up(1, { x: 10, y: 10 }, 40))).toEqual([]);
  g.down(1, { x: 10, y: 10 }, 50, { ...mouse, shift: true });
  expect(g.move(1, { x: 0, y: 10 }, 60)).toEqual([{ type: "turn", dx: -10 }]);
  g.up(1, { x: 0, y: 10 }, 70);
  // The next plain press pans again.
  g.down(1, { x: 10, y: 10 }, 80, mouse);
  expect(g.move(1, { x: 20, y: 10 }, 90)).toEqual([
    { type: "pan", dx: 10, dy: 0 },
  ]);
});

test("a press stops the camera's flight; a cancelled press never taps", () => {
  const g = new IslesGestures();
  expect(g.down(1, { x: 10, y: 10 }, 0, first)).toEqual([{ type: "stop" }]);
  expect(g.up(1, null, 10)).toEqual([]);
});

test("a pinch's move zooms by its factor, within the place's nearest, and pans with the fingers", () => {
  const pose = { x: 0, z: 0, distance: 100, azimuth: 0, elevation: 0.8 };
  const stage = { extent: 400, nearest: undefined, height: 800 };
  const closer = movedIslesPose(
    pose,
    { type: "zoom", factor: 0.5, dx: 0, dy: 0 },
    stage,
  );
  expect(closer.distance).toBe(50);
  expect([closer.x, closer.z]).toEqual([0, 0]);
  const panned = movedIslesPose(
    pose,
    { type: "zoom", factor: 1, dx: 40, dy: 0 },
    stage,
  );
  expect(panned.distance).toBe(100);
  expect(panned.x).not.toBe(0);
  // A place lets the camera come closer than the world does.
  const near = { ...pose, distance: 4 };
  const inPlace = movedIslesPose(
    near,
    { type: "zoom", factor: 0.5, dx: 0, dy: 0 },
    { ...stage, nearest: 1 },
  );
  const inWorld = movedIslesPose(
    near,
    { type: "zoom", factor: 0.5, dx: 0, dy: 0 },
    stage,
  );
  expect(inPlace.distance).toBeLessThan(inWorld.distance);
  expect(
    movedIslesPose(pose, { type: "turn", dx: 100 }, stage).azimuth,
  ).toBeCloseTo(-0.6);
});
