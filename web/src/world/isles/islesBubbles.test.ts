import { describe, expect, test } from "bun:test";
import { type IslesBubble, islesLayBubbles } from "./islesBubbles";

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
