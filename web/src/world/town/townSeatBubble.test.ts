import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { TOWN_FUEL_BUBBLE_WIDTH, buildTownSprites } from "./townSprites";
import { townDeskSlots, type TownCell } from "./townLayout";
import {
  townBubbleScreenScale,
  townSeatBubble,
  townSideBubbleScale,
} from "./townSeatBubble";

type Box = { left: number; right: number; top: number; bottom: number };

const meets = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** A rule's `top` in town.css, the labels' source. */
const cssTop = (selector: string) => {
  const css = readFileSync(new URL("./town.css", import.meta.url), "utf8");
  const tops = [...css.matchAll(/([^{}]+)\{([^}]*)\}/gu)]
    .filter(([, selectors]) =>
      selectors!.split(",").some((one) => one.trim() === selector),
    )
    .map(([, , rule]) => /(?:^|[\s;])top:\s*(-?\d+)px/u.exec(rule!)?.[1])
    .filter((top) => top !== undefined);
  expect(tops).toHaveLength(1);
  return Number(tops[0]);
};

// Seat tags: 5px type at line height 1.25, at most 28px wide plus 3px of
// padding a side; nameplates: 7px type with a 1px border, at most 76px wide.
const SEAT_TAG = { half: 17, height: 5 * 1.25 };
const NAMEPLATE = { half: 38, height: 7 * 1.25 + 2 };
const HEAD = { half: 7, top: -3, bottom: 10 };

const cell = (x: number, y: number, seats: number): TownCell => ({
  col: x / 5,
  row: y / 5,
  x,
  y,
  deskKey: `desk-${x}-${y}`,
  seats,
});
/** World pixels of a desk: its table's left and top edges. */
const origin = (desk: TownCell) => ({ X: (desk.x + 1) * 16, Y: desk.y * 16 });

/** The labels and heads a lower desk's bubble must leave clear. */
function clearOf(lower: TownCell) {
  const upper = cell(lower.x, lower.y - 5, lower.seats);
  const left = cell(lower.x - 5, lower.y, lower.seats);
  const boxes: { what: string; box: Box }[] = [];
  const up = origin(upper);
  boxes.push({
    what: "the nameplate above",
    box: {
      left: up.X + 32 - NAMEPLATE.half,
      right: up.X + 32 + NAMEPLATE.half,
      top: up.Y + cssTop(".town-desk-tag"),
      bottom: up.Y + cssTop(".town-desk-tag") + NAMEPLATE.height,
    },
  });
  for (const desk of [upper, lower, left]) {
    const { X, Y } = origin(desk);
    for (const slot of townDeskSlots(desk.seats)) {
      const cx = X + slot.chairX + 7;
      const tagTop =
        Y + cssTop(slot.top ? ".town-seat-tag-top" : ".town-seat-tag");
      if (desk !== left)
        boxes.push({
          what: `a seat tag of ${desk === upper ? "the desk above" : "its desk"}`,
          box: {
            left: cx - SEAT_TAG.half,
            right: cx + SEAT_TAG.half,
            top: tagTop,
            bottom: tagTop + SEAT_TAG.height,
          },
        });
      if (slot.top && desk !== upper)
        boxes.push({
          what: "a head",
          box: {
            left: cx - HEAD.half,
            right: cx + HEAD.half,
            top: Y + HEAD.top,
            bottom: Y + HEAD.bottom,
          },
        });
    }
  }
  return boxes;
}

/** A canvas stand-in: the sprites only need somewhere to draw. */
class StubCanvas {
  width = 0;
  height = 0;
  getContext() {
    return new Proxy(
      {},
      { get: () => () => ({ addColorStop() {} }), set: () => true },
    );
  }
}

const realDocument = globalThis.document;
let sprites: ReturnType<typeof buildTownSprites>;
beforeAll(() => {
  globalThis.document = {
    createElement: () => new StubCanvas(),
  } as unknown as Document;
  sprites = buildTownSprites();
});
afterAll(() => {
  globalThis.document = realDocument;
});
/** The desk level's zooms, from its narrow-screen entry to full zoom. */
const ZOOMS = [1.05, 1.3, 1.6, 2, 2.5, 3, 4, 5];

test("a top seat's bubble at the desk level leaves every label and head above and beside it clear (#1607)", () => {
  let checked = 0;
  for (const seats of [1, 2, 4]) {
    const lower = cell(5, 5, seats);
    const boxes = clearOf(lower);
    townDeskSlots(seats).forEach((slot, seat) => {
      if (!slot.top) return;
      const anchor = townSeatBubble(lower, seat, true);
      expect(anchor.side).toBe(true);
      for (const art of [sprites.bubbleSide.sleep, sprites.bubbleSide.fuel])
        for (const z of ZOOMS) {
          const scale = townSideBubbleScale(
            townBubbleScreenScale(z),
            z,
            art.width,
          );
          // Placed as the renderer places it: 1px off the head, bouncing
          // at most 3px down.
          const bubble: Box = {
            left: anchor.x - (1 + art.width * scale) / z,
            right: anchor.x - 1 / z,
            top: anchor.y,
            bottom: anchor.y + (art.height * scale + 3) / z,
          };
          for (const { what, box } of boxes) {
            if (meets(bubble, box))
              throw new Error(
                `${seats}-seat desk, seat ${seat}, ${art.width}px bubble at zoom ${z} meets ${what}`,
              );
            checked += 1;
          }
        }
    });
  }
  expect(checked).toBeGreaterThan(500);
});

test("over the head, a top seat's bubble at the desk level would cover the label of the desk above", () => {
  const lower = cell(5, 5, 4);
  const above = clearOf(lower).filter(({ what }) =>
    what.endsWith("the desk above"),
  );
  const anchor = townSeatBubble(lower, 0, false);
  expect(anchor.side).toBe(false);
  const art = sprites.bubble.sleep;
  for (const z of ZOOMS) {
    const scale = townBubbleScreenScale(z) / z;
    const bubble: Box = {
      left: anchor.x - (art.width / 2) * scale,
      right: anchor.x + (art.width / 2) * scale,
      top: anchor.y - 2 / z - art.height * scale,
      bottom: anchor.y - 2 / z,
    };
    expect(above.some(({ box }) => meets(bubble, box))).toBe(true);
  }
});

test("a side bubble is the overhead one turned: same body, tail to the right", () => {
  expect(sprites.bubbleSide.sleep.width).toBe(sprites.bubble.sleep.width + 2);
  expect(sprites.bubbleSide.sleep.height).toBe(sprites.bubble.sleep.height - 2);
  expect(sprites.bubbleSide.fuel.width).toBe(TOWN_FUEL_BUBBLE_WIDTH + 4);
  expect(Object.keys(sprites.bubbleSide)).toEqual(Object.keys(sprites.bubble));
});

test("off the desk level, and for a bottom seat, the bubble stays over the head", () => {
  const desk = cell(5, 5, 4);
  const { X, Y } = origin(desk);
  townDeskSlots(4).forEach((slot, seat) => {
    const room = townSeatBubble(desk, seat, false);
    expect(room).toMatchObject({ side: false, x: X + slot.chairX + 7 });
    const near = townSeatBubble(desk, seat, true);
    if (!slot.top) expect(near).toEqual(room);
  });
  expect(townSeatBubble(desk, 2, false).y).toBe(Y + 33);
});
