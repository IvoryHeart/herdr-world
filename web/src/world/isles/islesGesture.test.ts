import { expect, test } from "bun:test";
import {
  ISLES_GRAB_PX,
  ISLES_HOLD_MS,
  IslesGestures,
  movedIslesPose,
} from "./islesGesture";

const touch = { button: 0, shift: false, pointerType: "touch" };
const first = { ...touch, primary: true };
const second = { ...touch, primary: false };
const mouse = { button: 0, shift: false, primary: true, pointerType: "mouse" };

const moved = <T extends { type: string }>(moves: T[]) =>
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

test("the secondary button turns when it moves, and gives an order when it does not", () => {
  const g = new IslesGestures();
  const right = { ...mouse, button: 2 };
  g.down(1, { x: 10, y: 10 }, 0, right);
  expect(g.move(1, { x: 30, y: 15 }, 10)).toEqual([{ type: "turn", dx: 20 }]);
  // A turn is never an order.
  expect(moved(g.up(1, { x: 30, y: 15 }, 20))).toEqual([]);
  g.down(1, { x: 10, y: 10 }, 30, right);
  expect(moved(g.up(1, { x: 11, y: 10 }, 40))).toEqual([
    { type: "order", at: { x: 11, y: 10 } },
  ]);
  // The next plain press pans again.
  g.down(1, { x: 10, y: 10 }, 80, mouse);
  expect(g.move(1, { x: 20, y: 10 }, 90)).toEqual([
    { type: "pan", dx: 10, dy: 0 },
  ]);
});

test("Ctrl and a click is an order on a Mac and picks the harness elsewhere; Cmd is the Mac's", () => {
  const at = { x: 10, y: 10 };
  const press = (mac: boolean, keys: object) => {
    const g = new IslesGestures(mac);
    g.down(1, at, 0, { ...mouse, ...keys });
    return moved(g.up(1, at, 10));
  };
  expect(press(true, { ctrl: true })).toEqual([{ type: "order", at }]);
  expect(press(false, { ctrl: true })).toEqual([
    { type: "tap", at, same: true },
  ]);
  expect(press(true, { meta: true })).toEqual([
    { type: "tap", at, same: true },
  ]);
  expect(press(true, { shift: true })).toEqual([
    { type: "tap", at, add: true },
  ]);
});

const grab = (height: number, selected = false) => ({
  key: "writer",
  height,
  selected,
});

test("a drag from a figure carries it when it is big enough or selected; else the map moves", () => {
  for (const [figure, type] of [
    [grab(ISLES_GRAB_PX), "lift"],
    [grab(ISLES_GRAB_PX - 1), "pan"],
    [grab(6, true), "lift"],
    [null, "pan"],
  ] as const) {
    const g = new IslesGestures();
    g.down(1, { x: 10, y: 10 }, 0, { ...mouse, grab: figure });
    expect(g.move(1, { x: 30, y: 10 }, 10)[0]?.type).toBe(type);
  }
  const g = new IslesGestures();
  g.down(1, { x: 10, y: 10 }, 0, { ...mouse, grab: grab(40) });
  // A press that stays put is still a tap.
  expect(moved(g.move(1, { x: 12, y: 10 }, 5))).toEqual([]);
  expect(g.move(1, { x: 30, y: 10 }, 10)).toEqual([
    { type: "lift", key: "writer", at: { x: 30, y: 10 }, held: false },
  ]);
  expect(g.move(1, { x: 40, y: 10 }, 20)).toEqual([
    { type: "carry", at: { x: 40, y: 10 } },
  ]);
  expect(g.up(1, { x: 50, y: 10 }, 30)).toEqual([
    { type: "drop", at: { x: 50, y: 10 } },
  ]);
});

test("a finger holds a figure to lift it; a swipe across it pans, and a second finger lets it go", () => {
  const press = { ...first, grab: grab(40) };
  const g = new IslesGestures();
  g.down(1, { x: 10, y: 10 }, 0, press);
  expect(g.waits(press)).toBe(true);
  expect(g.move(1, { x: 40, y: 10 }, 50)[0]?.type).toBe("pan");
  expect(g.hold(1, ISLES_HOLD_MS)).toEqual([]);
  g.up(1, { x: 40, y: 10 }, 400);
  g.down(1, { x: 10, y: 10 }, 500, press);
  expect(g.hold(1, 850)).toEqual([
    { type: "lift", key: "writer", at: { x: 10, y: 10 }, held: true },
  ]);
  expect(moved(g.down(2, { x: 90, y: 10 }, 900, second))).toEqual([
    { type: "settle" },
  ]);
  expect(g.move(2, { x: 170, y: 10 }, 910)[0]?.type).toBe("zoom");
});

test("Shift and a drag draws a box, over figures too", () => {
  const g = new IslesGestures();
  const from = { x: 10, y: 10 };
  g.down(1, from, 0, { ...mouse, shift: true, grab: grab(40) });
  expect(g.move(1, { x: 60, y: 50 }, 10)).toEqual([
    { type: "box", from, to: { x: 60, y: 50 } },
  ]);
  expect(moved(g.up(1, { x: 70, y: 60 }, 20))).toEqual([
    { type: "boxDrop", from, to: { x: 70, y: 60 } },
  ]);
});

test("with Select on, one finger draws and a tap adds; two fingers move the map", () => {
  const g = new IslesGestures();
  g.selecting = true;
  const from = { x: 10, y: 10 };
  g.down(1, from, 0, first);
  expect(moved(g.up(1, from, 10))).toEqual([
    { type: "tap", at: from, add: true },
  ]);
  g.down(1, from, 20, first);
  expect(g.move(1, { x: 60, y: 50 }, 30)[0]?.type).toBe("box");
  expect(moved(g.down(2, { x: 90, y: 50 }, 40, second))).toEqual([
    { type: "boxCancel" },
  ]);
  expect(g.move(2, { x: 120, y: 50 }, 50)[0]?.type).toBe("zoom");
  // One finger left moves the map on: no stray box.
  g.up(2, { x: 120, y: 50 }, 60);
  expect(g.move(1, { x: 70, y: 50 }, 70)[0]?.type).toBe("pan");
  expect(moved(g.up(1, { x: 70, y: 50 }, 80))).toEqual([]);
});

test("Escape ends a carry or a box and nothing else; the pointer's later moves do nothing", () => {
  const g = new IslesGestures();
  expect(g.cancel()).toEqual([]);
  g.down(1, { x: 10, y: 10 }, 0, { ...mouse, grab: grab(40) });
  expect(g.cancel()).toEqual([]);
  g.move(1, { x: 40, y: 10 }, 10);
  expect(g.cancel()).toEqual([{ type: "settle" }]);
  expect(g.move(1, { x: 80, y: 10 }, 20)).toEqual([]);
  expect(g.up(1, { x: 80, y: 10 }, 30)).toEqual([]);
  g.down(1, { x: 10, y: 10 }, 40, { ...mouse, shift: true });
  g.move(1, { x: 40, y: 10 }, 50);
  expect(g.cancel()).toEqual([{ type: "boxCancel" }]);
  // A plain pan is the camera's: Escape leaves it.
  g.down(1, { x: 10, y: 10 }, 60, mouse);
  g.move(1, { x: 40, y: 10 }, 70);
  expect(g.cancel()).toEqual([]);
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
