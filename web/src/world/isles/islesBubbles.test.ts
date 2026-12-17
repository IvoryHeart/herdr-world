import { describe, expect, test } from "bun:test";
import {
  type IslesBubble,
  islesClearBubbles,
  islesLayBubbles,
} from "./islesBubbles";

/*
 * The desks' work bubbles across the stage (world-view design, the work
 * bubbles): leaning away from the room's middle as the prototype's, back in
 * at the stage's edge, and never over a neighbour's words.
 */

const bubble = (
  key: string,
  x: number,
  lean: "left" | "right",
  y = 100,
  w = 200,
): IslesBubble => ({ key, x, y, w, lean });

const spans = (bubbles: IslesBubble[], width: number) => {
  const laid = islesLayBubbles(bubbles, width);
  return bubbles.map((one) => {
    const left = laid.get(one.key)!.left;
    return { key: one.key, left, right: left + one.w };
  });
};

describe("a desk's bubble", () => {
  test("leans 86% of its width toward its side", () => {
    const laid = islesLayBubbles(
      [bubble("l", 400, "left"), bubble("r", 800, "right", 300)],
      1440,
    );
    expect(laid.get("l")).toEqual({ left: 228, side: "left" });
    expect(laid.get("r")).toEqual({ left: 772, side: "right" });
  });

  test("comes back in at the stage's edges", () => {
    const laid = islesLayBubbles(
      [bubble("edge-r", 1420, "right"), bubble("edge-l", 20, "left", 300)],
      1440,
    );
    expect(laid.get("edge-r")).toEqual({ left: 1236, side: "left" });
    expect(laid.get("edge-l")).toEqual({ left: 4, side: "right" });
  });

  test("a bubble flipped in at the edge never lands on its neighbour: the neighbour steps aside", () => {
    // O1: two working desks near the right edge, the right one flipped in.
    const row = [
      bubble("tokens", 1250, "left"),
      bubble("icons", 1360, "right"),
    ];
    const [tokens, icons] = spans(row, 1440);
    expect(icons!.right).toBeLessThanOrEqual(1436);
    expect(tokens!.right).toBeLessThanOrEqual(icons!.left - 6);
  });

  test("a crowded row stays in order and apart; another row is left alone", () => {
    const row = [
      bubble("a", 300, "right"),
      bubble("b", 380, "left"),
      bubble("c", 460, "right"),
      bubble("far", 380, "left", 200),
    ];
    const laid = spans(row, 1440);
    const [a, b, c] = laid
      .sort((p, q) => p.left - q.left)
      .filter((one) => one.key !== "far");
    expect(a!.right).toBeLessThanOrEqual(b!.left - 6);
    expect(b!.right).toBeLessThanOrEqual(c!.left - 6);
    expect(islesLayBubbles(row, 1440).get("far")!.left).toBe(380 - 172);
  });
});

describe("a desk's bubble over the other labels", () => {
  const box = (left: number, top: number, w = 200, h = 40) => ({
    left,
    top,
    w,
    h,
  });
  const shared = (
    a: { left: number; top: number; w: number; h: number },
    b: { left: number; top: number; w: number; h: number },
  ) =>
    Math.max(
      0,
      Math.min(a.left + a.w, b.left + b.w) - Math.max(a.left, b.left),
    ) *
    Math.max(0, Math.min(a.top + a.h, b.top + b.h) - Math.max(a.top, b.top));

  test("stays put where it covers nothing", () => {
    const moved = islesClearBubbles(
      [{ key: "tune", ...box(500, 40) }],
      [box(800, 40, 60, 20)],
    );
    expect(moved.get("tune")).toEqual({ dx: 0, dy: 0 });
  });

  test("steps up off a room's chip it would cover (O3's '1 waiting')", () => {
    const chip = box(470, 60, 70, 22);
    const moved = islesClearBubbles([{ key: "tune", ...box(500, 40) }], [chip]);
    const { dx, dy } = moved.get("tune")!;
    expect(dx).toBe(0);
    expect(dy).toBeLessThan(0);
    expect(40 + dy + 40).toBeLessThanOrEqual(chip.top);
  });

  test("slides sideways off a name it cannot step over (O3's 'scorer')", () => {
    // A name as tall as the bubble's whole reach up and down.
    const moved = islesClearBubbles(
      [{ key: "ship", ...box(500, 40) }],
      [box(470, -40, 60, 160)],
      1440,
    );
    expect(moved.get("ship")).toEqual({ dx: 30, dy: 0 });
  });

  test("never slides past the stage's edge", () => {
    const moved = islesClearBubbles(
      [{ key: "edge", ...box(1236, 40) }],
      [box(1200, -40, 60, 160)],
      1440,
    );
    expect(moved.get("edge")!.dx).toBeLessThanOrEqual(0);
  });

  test("a moved bubble does not land on another bubble", () => {
    // A name across the lower bubble's top; up runs into the upper bubble.
    const name = box(500, 40, 60, 16);
    const moved = islesClearBubbles(
      [
        { key: "upper", ...box(500, -2) },
        { key: "lower", ...box(500, 40) },
      ],
      [name],
    );
    expect(moved.get("upper")).toEqual({ dx: 0, dy: 0 });
    const { dx, dy } = moved.get("lower")!;
    const lower = box(500 + dx, 40 + dy);
    expect(shared(lower, box(500, -2))).toBe(0);
    expect(shared(lower, name)).toBe(0);
  });

  test("one with no clear place covers least, never a whole bubble", () => {
    // Wide names over and under it; only the upper bubble's place is free of
    // names.
    const labels = [box(440, 40, 320, 16), box(440, 82, 320, 48)];
    const moved = islesClearBubbles(
      [
        { key: "upper", ...box(500, -2) },
        { key: "lower", ...box(500, 40) },
      ],
      labels,
    );
    const { dx, dy } = moved.get("lower")!;
    const lower = box(500 + dx, 40 + dy);
    const covered =
      shared(lower, box(500, -2)) +
      labels.reduce((sum, label) => sum + shared(lower, label), 0);
    // Staying covers the name above: 200 x 16.
    expect(covered).toBeLessThanOrEqual(200 * 16);
    expect(shared(lower, box(500, -2))).toBeLessThan(200 * 40);
  });
});
