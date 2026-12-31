import { beforeEach, describe, expect, test } from "bun:test";
import { playLetterPlaces, playLetters, playLetterTyped } from "./playLetters";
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
    for (const n of [0, 1, 22, 23, 43, 44, 200, 484]) {
      const labels = [...playLetters(spots(n), { x: 0, y: 0 }).values()];
      expect(new Set(labels).size).toBe(n);
      for (const label of labels.filter(({ length }) => length === 1))
        expect(labels.filter((other) => other.startsWith(label))).toEqual([
          label,
        ]);
    }
  });
  test("the key that puts them away is on nothing", () => {
    const said = (...closes: string[]) =>
      [...playLetters(spots(484), { x: 0, y: 0 }, closes).values()].join("");
    expect(said()).not.toContain("F");
    expect(said("K")).not.toMatch(/[FK]/);
  });
  test("crowded ones stand beside each other, near their things and in view", () => {
    const size = { width: 1280, height: 720 };
    // Forty agents at one bus stop by the edge, and two rooms well clear.
    const crowd = [
      ...Array.from({ length: 40 }, (_, i) => ({
        key: `crowd${i}`,
        x: 4 + (i % 4) * 3,
        y: 300 + Math.floor(i / 4),
      })),
      { key: "alone", x: 700, y: 400 },
      { key: "corner", x: 1279, y: 719 },
    ];
    const labels = playLetters(crowd, { x: 640, y: 360 });
    const places = playLetterPlaces(crowd, labels, size);
    expect(places.size).toBe(crowd.length);
    expect(places.get("alone")).toEqual({ x: 700, y: 400 });
    // As play.css draws them: 13-pixel bold letters, 6 pixels at each side.
    const boxes = crowd.map(({ key }) => {
      const w = 14 + 10 * labels.get(key)!.length;
      const { x, y } = places.get(key)!;
      return { l: x - w / 2, r: x + w / 2, t: y - 11, b: y + 11 };
    });
    for (const [i, a] of boxes.entries()) {
      expect(a.l >= 0 && a.t >= 0 && a.r <= 1280 && a.b <= 720).toBe(true);
      for (const b of boxes.slice(i + 1))
        expect(a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b).toBe(false);
    }
    for (const { key, x, y } of crowd) {
      const at = places.get(key)!;
      expect(Math.hypot(at.x - x, at.y - y)).toBeLessThan(200);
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
