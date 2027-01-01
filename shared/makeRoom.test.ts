import { expect, test } from "bun:test";
import { type RoomOpening, roomShift } from "./makeRoom";

const library: RoomOpening = {
  base: { x: 100, y: 50, w: 40, h: 20 },
  grown: { w: 240, h: 120 },
  open: 1,
};

test("what stands beside an open building slides aside, above it up and below it down", () => {
  expect(roomShift(0, 50, [library])).toEqual({ x: -100, y: 0 });
  expect(roomShift(300, 50, [library])).toEqual({ x: 100, y: 0 });
  expect(roomShift(100, 0, [library])).toEqual({ x: 0, y: -50 });
  expect(roomShift(100, 200, [library])).toEqual({ x: 0, y: 50 });
});

test("its own plot stretches evenly, and nothing changes sides", () => {
  expect(roomShift(110, 55, [library])).toEqual({ x: 50, y: 25 });
  const xs = [0, 60, 80, 95, 100, 105, 120, 140, 400];
  const moved = xs.map((x) => x + roomShift(x, 50, [library]).x);
  for (let i = 1; i < moved.length; i += 1)
    expect(moved[i]!).toBeGreaterThan(moved[i - 1]!);
});

test("closed gives back the same places, and two openings add up", () => {
  expect(roomShift(0, 0, [{ ...library, open: 0 }])).toEqual({ x: 0, y: 0 });
  expect(roomShift(0, 0, [])).toEqual({ x: 0, y: 0 });
  const half = { ...library, open: 0.5 };
  const post: RoomOpening = {
    ...library,
    base: { ...library.base, x: 200 },
    open: 0.5,
  };
  expect(roomShift(0, 50, [half, post])).toEqual({ x: -100, y: 0 });
});
