import { expect, test } from "bun:test";
import { roomOverlap } from "../testing/roomOverlap";
import {
  type RoomOpening,
  roomGround,
  roomShift,
  roomShiftOn,
} from "./makeRoom";

const home = { key: "home", x: 0, z: 0 };
const opening = (over: Partial<RoomOpening> = {}): RoomOpening => ({
  key: "university",
  island: home,
  base: { x: -10, z: -6, w: 8, d: 3 },
  grown: { w: 20, d: 17 },
  open: 1,
  ...over,
});

test("each side moves out by half of what the building gains, and nothing moves while it is closed", () => {
  const open = [opening()];
  expect(roomShift(-20, -20, open)).toEqual({ x: -6, z: -7 });
  expect(roomShift(5, 9, open)).toEqual({ x: 6, z: 7 });
  // Its own middle stands still; inside its column the ground stretches.
  expect(roomShift(-10, -6, open)).toEqual({ x: 0, z: 0 });
  expect(roomShift(-8, -6, open)).toEqual({ x: 3, z: 0 });
  expect(roomShift(5, 9, [opening({ open: 0 })])).toEqual({ x: 0, z: 0 });
  // A plan no bigger than its closed building makes no room.
  expect(roomShift(5, 9, [opening({ grown: { w: 4, d: 2 } })])).toEqual({
    x: 0,
    z: 0,
  });
});

test("no two points come closer along either axis or change sides, with one closing as another opens", () => {
  const swap = [
    opening({ open: 0.4 }),
    opening({
      key: "office",
      base: { x: 4, z: 13, w: 3.8, d: 2.9 },
      grown: { w: 11, d: 11 },
      open: 0.6,
    }),
  ];
  for (const axis of ["x", "z"] as const) {
    let last = -Infinity;
    for (let at = -40; at <= 40; at += 0.25) {
      const by = roomShift(axis === "x" ? at : 0, axis === "z" ? at : 0, swap);
      expect(at + by[axis] - last).toBeGreaterThanOrEqual(0.25 - 1e-9);
      last = at + by[axis];
    }
  }
});

test("another island moves whole, by its centre", () => {
  const nova = { key: "nova", x: 30, z: 2 };
  const by = roomShiftOn(nova, { x: -10, z: -30 }, [opening()]);
  expect(by).toEqual(roomShift(30, 2, [opening()]));
  // On its own island each thing moves by its own anchor.
  expect(roomShiftOn(home, { x: -20, z: -20 }, [opening()])).toEqual({
    x: -6,
    z: -7,
  });
});

test("the opened ground is its plan, moved by the other opening", () => {
  const other = opening({
    key: "office",
    base: { x: 20, z: 13, w: 4, d: 3 },
    grown: { w: 10, d: 11 },
    open: 0.5,
  });
  expect(roomGround(opening(), [opening()])).toEqual({
    x: -10,
    z: -6,
    w: 20,
    d: 17,
  });
  expect(roomGround(opening(), [opening(), other])).toEqual({
    x: -11.5,
    z: -8,
    w: 20,
    d: 17,
  });
  expect(
    roomOverlap({ x: 0, z: 0, w: 2, d: 2 }, { x: 1.5, z: 0, w: 2, d: 2 }),
  ).toBe(0.5);
});
