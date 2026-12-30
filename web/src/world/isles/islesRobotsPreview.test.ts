import { expect, test } from "bun:test";
import { islesPreviewLook, islesPreviewTick } from "./islesRobotsPreview";

/* The preview's tick plays every outcome, in the shape World would publish. */

const AGENTS = [
  { key: "one", plot: "storefront" },
  { key: "two", plot: "storefront" },
  { key: "three", plot: "api" },
];

test("the round: well, found, a burst, failed, late, and well again", () => {
  const seen = Array.from({ length: 6 }, (_, n) => {
    const tick = islesPreviewTick(n, 0, 1_000_000, AGENTS)!;
    return [tick.runs, tick.lastRun?.outcome, tick.state];
  });
  expect(seen).toEqual([
    [1, "ok", "waiting"],
    [2, "found", "waiting"],
    [5, "ok", "waiting"],
    [6, "failed", "failed"],
    // Late is a missed run: no new one.
    [6, "failed", "late"],
    [7, "ok", "waiting"],
  ]);
});

test("before the round it has not run, so the first run is news", () => {
  const before = islesPreviewTick(2, 3, 0, AGENTS)!;
  expect(before).toMatchObject({ runs: 0, lastRun: null, state: "waiting" });
  expect(islesPreviewTick(3, 3, 0, AGENTS)!.runs).toBe(1);
});

test("it reports to an agent in another room; with none it has no handler", () => {
  expect(islesPreviewTick(0, 0, 0, AGENTS)).toMatchObject({
    room: "storefront",
    handler: "three",
  });
  expect(islesPreviewTick(0, 0, 0, AGENTS.slice(0, 2))?.handler).toBeNull();
  expect(islesPreviewTick(0, 0, 0, [])).toBeNull();
});

test("the looks: one asked for, all in turn, else the usual one", () => {
  expect(islesPreviewLook("?robots=tin")(0)).toBe("tin");
  expect([0, 1, 2, 3].map(islesPreviewLook("?robots=all"))).toEqual([
    "crate",
    "tin",
    "trolley",
    "crate",
  ]);
  expect(islesPreviewLook("")(5)).toBe("crate");
  expect(islesPreviewLook("?robots=other")(0)).toBe("crate");
});
