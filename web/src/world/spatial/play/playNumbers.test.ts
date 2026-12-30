import { beforeEach, describe, expect, test } from "bun:test";
import { playLetters, playLetterTyped } from "./playLetters";
import { playNearest } from "./playNearest";
import { playNumber, playNumbers } from "./playNumbers";
import type { SpatialRef } from "./selection";

const auth: SpatialRef = {
  kind: "agent",
  key: "leaf-1",
  connectionId: "one",
  generation: 1,
};
const there = () => true;
const gone = () => false;

describe("your numbers", () => {
  beforeEach(() => playNumbers.resetForTest());
  test("start as the islands and become what you give them", () => {
    expect(playNumber(3, playNumbers.get(), there)).toEqual({
      kind: "island",
      index: 2,
    });
    playNumbers.assign(3, auth);
    expect(playNumber(3, playNumbers.get(), there)).toEqual({
      kind: "selection",
      selection: auth,
    });
  });
  test("a number whose agent is gone is empty, never another agent", () => {
    playNumbers.assign(3, auth);
    expect(playNumber(3, playNumbers.get(), gone)).toEqual({ kind: "empty" });
  });
  test("one thing has one number: a new one frees the old", () => {
    playNumbers.assign(3, auth);
    playNumbers.assign(5, auth);
    expect([...playNumbers.get().keys()]).toEqual([5]);
  });
});

describe("F's letters", () => {
  const spots = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ key: `k${i}`, x: i, y: 0 }));
  test("none starts another, however many things are in view", () => {
    for (const n of [0, 1, 23, 24, 45, 46, 200, 529]) {
      const labels = [...playLetters(spots(n), { x: 0, y: 0 }).values()];
      expect(new Set(labels).size).toBe(n);
      for (const label of labels.filter(({ length }) => length === 1))
        expect(labels.filter((other) => other.startsWith(label))).toEqual([
          label,
        ]);
    }
  });
  test("the nearest to the middle get the first single letters", () => {
    const labels = playLetters(spots(60), { x: 59, y: 0 });
    expect(labels.get("k59")).toBe("A");
    expect(labels.get("k0")).toHaveLength(2);
  });
  test("typing names one, waits for more, or names none", () => {
    const labels = new Map([
      ["one", "A"],
      ["two", "MA"],
    ]);
    expect(playLetterTyped(labels, "A")).toEqual({ key: "one" });
    expect(playLetterTyped(labels, "M")).toBe("more");
    expect(playLetterTyped(labels, "X")).toBe("none");
  });
});

test("an arrow picks the nearest ahead, not what is nearer to the side", () => {
  const spots = [
    { key: "here", x: 0, y: 0 },
    { key: "aside", x: 20, y: 60 },
    { key: "ahead", x: 100, y: 10 },
    { key: "further", x: 160, y: 0 },
  ];
  const from = { key: "here", x: 0, y: 0 };
  expect(playNearest(spots, from, "right")).toBe("ahead");
  expect(playNearest(spots, from, "down")).toBe("aside");
  expect(playNearest(spots, from, "left")).toBeNull();
});
