import { expect, test } from "bun:test";
import { balanceShards } from "./testing/balance-shards";
import { worldBrowserSuites } from "./world-browser-suites";
import models from "./verification-timings.json";
import townTimings from "./world-browser-timings.json";
import { verificationModels } from "../quint/models";
import {
  townCanvasCases,
  townCanvasPhase,
} from "../web/src/world/town/TownCanvas.cases";

test("longest-first assignment partitions cases deterministically by measured work", () => {
  expect(
    balanceShards(
      ["a", "b", "c", "d", "e"],
      { a: 8, b: 7, c: 3, d: 2, e: 1 },
      2,
    ),
  ).toEqual([
    ["a", "d", "e"],
    ["b", "c"],
  ]);
  for (const count of [0, -1, 1.5, NaN])
    expect(() => balanceShards(["a"], { a: 1 }, count)).toThrow();
  expect(() => balanceShards(["a", "a"], { a: 1 }, 2)).toThrow();
  for (const bad of [0, -1, NaN, Infinity])
    expect(() => balanceShards(["a"], { a: bad }, 2)).toThrow();
});

test("every maintained model has a measured weight and each Town group is registered", () => {
  expect(Object.keys(models.seconds).sort()).toEqual(
    [...verificationModels].sort(),
  );
  for (const group of Object.keys(townCanvasCases)) {
    const name =
      group === "baseline" ? "town/TownCanvas" : `town/TownCanvas.${group}`;
    expect(worldBrowserSuites).toContain(
      `web/src/world/${name}.quick.browser.test.ts`,
    );
  }
});

test("Town partitions retain the original cases plus reception, core desk and bus proofs", () => {
  const cases = Object.values(townCanvasCases).flat();
  const original = [
    ...["summary", "peeks", "activation", "lighting", "moves", "reflow"].map(
      (phase) => [1440, 900, `typical-${phase}`, 0],
    ),
    ...["summary", "peeks", "activation", "lighting", "moves", "reflow"].map(
      (phase) => [390, 900, `typical-${phase}`, 0],
    ),
    [390, 844, "recovery", 0],
    [1440, 900, "recovery", 0],
    ...["summary", "peeks", "activation", "lighting", "moves", "reflow"].map(
      (phase) => [1440, 900, `max-${phase}`, 0],
    ),
    [390, 844, "extended-controls", 0],
    [390, 844, "extended-moves", 0],
    [390, 844, "extended-reflow", 0],
    [960, 1080, "extended-controls", 0],
    [960, 1080, "extended-moves", 0],
    [960, 1080, "extended-reflow", 0],
    [1440, 900, "extended-controls", 0],
    [1440, 900, "extended-moves", 0],
    [1440, 900, "extended-reflow", 0],
    [1080, 1920, "extended-controls", 0],
    [1080, 1920, "extended-moves", 0],
    [1080, 1920, "extended-reflow", 0],
    [1080, 1920, "extended", 300],
    [390, 844, "incremental", 0],
    [1440, 900, "plates", 0],
    [390, 844, "plates", 0],
    [390, 844, "fold", 0],
    [960, 1080, "fold", 0],
    [1440, 900, "fold", 0],
    [1080, 1920, "fold", 0],
    [2560, 1440, "fold", 0],
    [390, 844, "fold-protected", 0],
    [390, 844, "protected", 0],
    [390, 844, "navigation", 0],
    [1440, 900, "navigation", 0],
    // Pressing each place's building opens one window frame (#1170).
    [1440, 900, "places", 0],
    [390, 844, "places", 0],
    // A place opens in place, at both widths and under reduced motion (#1589).
    [1440, 900, "in-place", 0],
    [390, 844, "in-place", 0],
    [1440, 900, "in-place-reduced", 0],
    // The reception filter's visibility check (#501), at phone and desktop width.
    [390, 844, "reception", 0],
    [1440, 900, "reception", 0],
    // Tapping herdr-core desks (#1006), at phone and desktop width.
    [412, 915, "core", 0],
    [1440, 900, "core", 0],
    // Full bus trips have independent deadlines at both original typical widths.
    [1440, 900, "bus", 0],
    [390, 900, "bus", 0],
    // A lost GPU context, restored or not, at phone and desktop width (#1815).
    [390, 844, "context", 0],
    [1440, 900, "context", 0],
  ];
  expect(cases.map((item) => JSON.stringify(item)).sort()).toEqual(
    original.map((item) => JSON.stringify(item)).sort(),
  );
});

test("Town phase selection preserves topology and rejects missing interaction groups", () => {
  for (const scale of ["typical", "max", "extended"])
    for (const phase of [
      "summary",
      "peeks",
      "activation",
      "lighting",
      "controls",
      "moves",
      "reflow",
    ])
      expect(townCanvasPhase(`${scale}-${phase}`)).toEqual({ scale, phase });
  for (const scale of ["fold-protected", "bus", "reception", "typical", "max"])
    expect(townCanvasPhase(scale)).toEqual({ scale, phase: "all" });
  for (const token of ["typical-typo", "max-typo", "extended-typo"])
    expect(() => townCanvasPhase(token)).toThrow("Unknown Town case phase");
});

test("Town timing rows follow every registered split without stale whole journeys", () => {
  const timings = townTimings.cases as Record<string, Record<string, number>>;
  for (const [group, cases] of Object.entries(townCanvasCases)) {
    const suffix = group === "baseline" ? "" : `.${group}`;
    const file = `web/src/world/town/TownCanvas${suffix}.quick.browser.test.ts`;
    const names = cases.map(
      ([width, height, scale, delay]) =>
        `the Office town renders, queues blocked agents and zooms into rooms at ${width}px by ${height}px (${scale}, ${delay}ms zoom frames)`,
    );
    expect(Object.keys(timings[file] ?? {}).sort(), file).toEqual(names.sort());
  }
});
