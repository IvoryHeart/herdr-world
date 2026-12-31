import { describe, expect, test } from "bun:test";
import { shiftInto } from "../hoverPlacement";
import { areaClearOf, type Box } from "../visibleArea";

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

describe("a place card stays on screen (#1392)", () => {
  const stage = box(0, 0, 1200, 800);

  test("a card that fits where it hangs does not move", () => {
    expect(shiftInto(box(300, 200, 240, 160), stage)).toEqual({ x: 0, y: 0 });
  });

  test("a table's card centred on a plate at the left edge moves right", () => {
    // Centred on a tag 40px from the edge, half of a 240px card is off-screen.
    expect(shiftInto(box(-80, 30, 240, 160), stage)).toEqual({ x: 88, y: 0 });
  });

  test("a card past the right or bottom edge moves back in", () => {
    expect(shiftInto(box(1100, 700, 240, 160), stage)).toEqual({
      x: -148,
      y: -68,
    });
  });

  test("a card larger than the area keeps its start in view", () => {
    expect(shiftInto(box(-50, -50, 240, 900), box(0, 0, 1200, 400))).toEqual({
      x: 58,
      y: 58,
    });
  });

  test("the navigator over the left edge pushes the card beside it", () => {
    const navigator = box(0, 6, 290, 794);
    const area = areaClearOf(stage, [navigator]);
    expect(area).toEqual({ left: 290, top: 0, right: 1200, bottom: 800 });
    // A card at the top-left, half behind the navigator.
    expect(shiftInto(box(150, 20, 240, 160), area)).toEqual({ x: 148, y: 0 });
  });

  test("the top bar and Zen's dock push the card below them", () => {
    const topbar = box(0, 0, 1200, 48);
    const dock = box(500, 0, 200, 40);
    expect(areaClearOf(stage, [topbar])).toEqual({
      left: 0,
      top: 48,
      right: 1200,
      bottom: 800,
    });
    expect(areaClearOf(stage, [dock]).top).toBe(40);
    expect(
      shiftInto(box(520, 10, 200, 100), areaClearOf(stage, [dock])),
    ).toEqual({ x: 0, y: 38 });
  });

  test("chrome beside the area, or a navigator hidden off its edge, changes nothing", () => {
    const town = box(300, 60, 900, 740);
    // The navigator as a grid column next to the stage, the top bar above it.
    expect(
      areaClearOf(town, [box(12, 60, 284, 740), box(0, 0, 1200, 48)]),
    ).toEqual(town);
    // Zen's hidden navigator keeps a 6px reveal strip.
    expect(areaClearOf(stage, [box(-284, 6, 290, 794)]).left).toBe(6);
  });

  test("a navigator and a top bar leave the same bounds in either DOM order", () => {
    const navigator = box(0, 0, 290, 800);
    const topbar = box(0, 0, 1200, 48);
    const clear = { left: 290, top: 48, right: 1200, bottom: 800 };
    expect(areaClearOf(stage, [navigator, topbar])).toEqual(clear);
    expect(areaClearOf(stage, [topbar, navigator])).toEqual(clear);
  });
});
