import { describe, expect, test } from "bun:test";
import { placeBeside } from "./hoverPlacement";
import { areaClearOf, type Box } from "./visibleArea";

const box = (
  left: number,
  top: number,
  width: number,
  height: number,
): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

/** A point anchor: a peek beside where the pointer rests. */
const point = (x: number, y: number): Box => box(x, y, 0, 0);

const inside = (
  placed: { left: number; top: number },
  size: { width: number; height: number },
  area: Box,
  gap = 8,
) =>
  placed.left >= area.left + gap &&
  placed.top >= area.top + gap &&
  placed.left + size.width <= area.right - gap &&
  placed.top + size.height <= area.bottom - gap;

const overlaps = (
  placed: { left: number; top: number },
  size: { width: number; height: number },
  other: Box,
) =>
  placed.left < other.right &&
  other.left < placed.left + size.width &&
  placed.top < other.bottom &&
  other.top < placed.top + size.height;

describe("hover cards and tooltips stay on screen (#2005)", () => {
  const window = box(0, 0, 1200, 800);
  const topbar = box(0, 0, 1200, 48);
  // The visible area: the window less the top bar (visibleArea.ts).
  const area = areaClearOf(window, [topbar]);
  const card = { width: 240, height: 180 };

  test("a card that fits on its usual side stays there", () => {
    const placed = placeBeside({
      anchor: box(500, 400, 60, 40),
      size: card,
      area,
      side: "top",
    });
    expect(placed).toEqual({ left: 410, top: 212, side: "top", fits: true });
  });

  test("the CSS alignment along the edge is kept while it fits", () => {
    const placed = placeBeside({
      anchor: box(500, 400, 60, 40),
      size: card,
      area,
      side: "top",
      cross: 480,
    });
    expect(placed.left).toBe(480);
    expect(placed.side).toBe("top");
  });

  test("top edge: a board under the top bar flips below, fully visible", () => {
    // A reception pill just below the top bar: no room above it.
    const anchor = box(500, 60, 60, 20);
    const placed = placeBeside({ anchor, size: card, area, side: "top" });
    expect(placed.side).toBe("bottom");
    expect(placed.fits).toBe(true);
    expect(placed.top).toBe(anchor.bottom + 8);
    expect(inside(placed, card, area)).toBe(true);
    // Never under the top bar.
    expect(overlaps(placed, card, topbar)).toBe(false);
  });

  test("bottom edge: a card hung below flips above", () => {
    const anchor = box(500, 740, 60, 30);
    const placed = placeBeside({ anchor, size: card, area, side: "bottom" });
    expect(placed.side).toBe("top");
    expect(placed.top).toBe(anchor.top - 8 - card.height);
    expect(inside(placed, card, area)).toBe(true);
  });

  test("left edge: a card shifts along the edge to stay inside", () => {
    const anchor = box(4, 400, 20, 20);
    const placed = placeBeside({ anchor, size: card, area, side: "top" });
    expect(placed.side).toBe("top");
    expect(placed.left).toBe(8);
    expect(inside(placed, card, area)).toBe(true);
  });

  test("right edge: a card shifts back along the edge", () => {
    const anchor = box(1180, 400, 16, 20);
    const placed = placeBeside({ anchor, size: card, area, side: "top" });
    expect(placed.side).toBe("top");
    expect(placed.left).toBe(1200 - 8 - card.width);
    expect(inside(placed, card, area)).toBe(true);
  });

  test("a peek past the right edge flips to the left of its point", () => {
    const peek = { width: 260, height: 120 };
    const placed = placeBeside({
      anchor: point(1100, 300),
      size: peek,
      area,
      side: "right",
      offset: 18,
    });
    expect(placed.side).toBe("left");
    expect(placed.left).toBe(1100 - 18 - peek.width);
    expect(inside(placed, peek, area)).toBe(true);
  });

  test("with no room above or below, the card goes to the side with most room", () => {
    const short = areaClearOf(box(0, 0, 1200, 400), [topbar]);
    const tall = { width: 200, height: 250 };
    const placed = placeBeside({
      anchor: box(900, 200, 60, 20),
      size: tall,
      area: short,
      side: "top",
    });
    expect(placed.side).toBe("left");
    expect(placed.left).toBe(900 - 8 - tall.width);
    expect(inside(placed, tall, short)).toBe(true);
  });

  test("among sides that fit, the one with the most room wins", () => {
    // Under the top bar near the right: 744px spare to the left, 524px below.
    expect(
      placeBeside({
        anchor: box(1000, 60, 60, 20),
        size: card,
        area,
        side: "top",
      }).side,
    ).toBe("left");
    // In a narrow window the sides have 14px spare, below 524px.
    const narrow = areaClearOf(box(0, 0, 600, 800), [topbar]);
    const below = placeBeside({
      anchor: box(270, 60, 60, 20),
      size: card,
      area: narrow,
      side: "top",
    });
    expect(below.side).toBe("bottom");
    expect(inside(below, card, narrow)).toBe(true);
  });

  test("phone width: a board at the top flips below and fits across", () => {
    const phone = areaClearOf(box(0, 0, 390, 844), [box(0, 0, 390, 48)]);
    const board = { width: 300, height: 200 };
    const placed = placeBeside({
      anchor: box(330, 56, 50, 18),
      size: board,
      area: phone,
      side: "top",
    });
    expect(placed.side).toBe("bottom");
    expect(placed.left).toBe(390 - 8 - board.width);
    expect(inside(placed, board, phone)).toBe(true);
  });

  test("phone width: a card wider than the screen keeps its start in view", () => {
    const phone = areaClearOf(box(0, 0, 390, 844), [box(0, 0, 390, 48)]);
    const wide = { width: 420, height: 160 };
    const placed = placeBeside({
      anchor: box(180, 400, 30, 20),
      size: wide,
      area: phone,
      side: "top",
    });
    expect(placed.left).toBe(8);
    expect(placed.top).toBeGreaterThanOrEqual(56);
  });

  test("a side panel narrows the area and pushes the card beside it", () => {
    const navigator = box(0, 48, 290, 752);
    const clear = areaClearOf(area, [navigator]);
    const placed = placeBeside({
      anchor: box(300, 400, 20, 20),
      size: card,
      area: clear,
      side: "top",
    });
    expect(placed.left).toBe(298);
    expect(overlaps(placed, card, navigator)).toBe(false);
  });

  test("an open floating window beyond the anchor ends that side's room", () => {
    const peek = { width: 260, height: 120 };
    const floating = box(700, 100, 450, 600);
    const placed = placeBeside({
      anchor: point(600, 300),
      size: peek,
      area,
      side: "right",
      offset: 18,
      obstacles: [floating],
    });
    expect(placed.side).toBe("left");
    expect(placed.left).toBe(600 - 18 - peek.width);
    expect(overlaps(placed, peek, floating)).toBe(false);
    // Without the window, the peek keeps its usual side.
    expect(
      placeBeside({
        anchor: point(600, 300),
        size: peek,
        area,
        side: "right",
        offset: 18,
      }).side,
    ).toBe("right");
  });

  test("a window under the anchor itself (the card's own) is not avoided", () => {
    const placed = placeBeside({
      anchor: point(600, 300),
      size: { width: 260, height: 120 },
      area,
      side: "right",
      offset: 18,
      obstacles: [box(400, 100, 600, 600)],
    });
    expect(placed.side).toBe("right");
  });

  test("a card too tall for any side keeps its title in view", () => {
    const huge = { width: 300, height: 900 };
    const placed = placeBeside({
      anchor: box(500, 400, 60, 40),
      size: huge,
      area,
      side: "top",
    });
    expect(placed.fits).toBe(false);
    expect(placed.top).toBe(area.top + 8);
    expect(placed.left).toBeGreaterThanOrEqual(8);
    expect(placed.left + huge.width).toBeLessThanOrEqual(1192);
  });
});
