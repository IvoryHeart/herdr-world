import { expect, test } from "bun:test";
import { islesSignGrid, islesSignRects } from "./islesSignType";

const grid = (rows: string[]) =>
  rows.map((row) => [...row].map((cell) => cell === "X"));

test("a sign's cells become few rectangles: each run joined with the same run below", () => {
  // An H: two stems the height of the grid and the bar across the middle.
  const rects = islesSignRects(grid(["X.X", "X.X", "XXX", "X.X", "X.X"]));
  expect(rects).toEqual([
    { x: 0, y: 0, w: 1, h: 2 },
    { x: 2, y: 0, w: 1, h: 2 },
    { x: 0, y: 2, w: 3, h: 1 },
    { x: 0, y: 3, w: 1, h: 2 },
    { x: 2, y: 3, w: 1, h: 2 },
  ]);
  // Every filled cell is covered exactly once.
  const sample = grid(["XX..XX", "XXXXXX", ".XX.X.", ".XX.X."]);
  const covered = sample.map((row) => row.map(() => 0));
  for (const rect of islesSignRects(sample))
    for (let y = rect.y; y < rect.y + rect.h; y++)
      for (let x = rect.x; x < rect.x + rect.w; x++) covered[y]![x]! += 1;
  expect(covered).toEqual(
    sample.map((row) => row.map((cell) => (cell ? 1 : 0))),
  );
  expect(islesSignRects(grid(["...", "..."]))).toEqual([]);
});

test("without a canvas a sign keeps its block letters", () => {
  expect(islesSignGrid("WAREHOUSE", "sans")).toBeNull();
});
