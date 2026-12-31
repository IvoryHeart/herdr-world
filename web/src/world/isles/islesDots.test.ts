import { expect, test } from "bun:test";
import { islesDots, islesDotsWidth } from "./islesDots";

test("a few desks have a dot each, many a dot and a count per state, what needs you first", () => {
  expect(islesDots(["done", "ask"])).toEqual([{ dot: "done" }, { dot: "ask" }]);
  expect(
    islesDots([
      ...Array.from({ length: 14 }, () => "done" as const),
      "working",
      "ask",
      "blocked",
      null,
    ]),
  ).toEqual([
    { dot: "blocked", count: 2 },
    { dot: "done", count: 14 },
    { dot: "working", count: 1 },
    { dot: null, count: 1 },
  ]);
  // Sixteen finished desks take less than three dots' width, not sixteen's.
  expect(
    islesDotsWidth(Array.from({ length: 16 }, () => "done" as const)),
  ).toBeLessThan(islesDotsWidth(["done", "done", "done", "done"]));
});
