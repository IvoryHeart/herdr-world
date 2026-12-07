import { expect, test } from "bun:test";
import { TownCamera } from "./townCamera";
import {
  TOWN_IN_PLACE_DENSITY as D,
  townDimRects,
  townInPlaceBuilding,
  townInPlaceDimsUpper,
  townInPlaceFrame,
  townInPlaceUpper,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlaceBox";
import {
  TOWN_IN_PLACE_FADE_MS,
  TOWN_IN_PLACE_GROW_MS,
  townInPlacePath,
  townInPlaceScrollDrag,
  townInPlaceCardLift,
  townInPlaceScrollThumb,
  TownInPlaceMotion,
  TownInPlaceState,
} from "../spatial/inPlace";
import { townInPlaceClose } from "./townInPlaceCloseOn";
import { layoutTown, TOWN_SHAPES, TOWN_TILE as T } from "./townLayout";
import { TownPlaces } from "./townPlaces";

const box: TownBox = { x0: 160, y0: 32, x1: 256, y1: 96 };
const shape = (fields: Partial<TownInPlaceShape> = {}): TownInPlaceShape => ({
  box,
  wall: { ...box, y0: box.y0 + T },
  keep: { x0: box.x0 - T, y0: box.y1, x1: box.x1 + T, y1: box.y1 + 2 * T },
  rise: 6 * T,
  artPixel: 1 / D,
  door: { x: 208, y: 96 },
  ...fields,
});

const area = (rects: readonly TownBox[]) =>
  rects.reduce((sum, r) => sum + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
const inside = (x: number, y: number, r: TownBox) =>
  x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;

test("the dim covers the rest of Town, never the place nor what it keeps undimmed", () => {
  const outer = { x0: -400, y0: -400, x1: 800, y1: 600 };
  const place = shape();
  const upper = townInPlaceUpper(place)!;
  const holes = [place.box, upper, place.keep];
  const rects = townDimRects(outer, holes);
  // No overlaps: the outer box less the holes, which share no pixels.
  expect(area(rects)).toBe(
    area([outer]) - area([place.box, upper, place.keep!]),
  );
  for (const [x, y] of [
    [200, 50], // in the building
    [200, 0], // in the grown second level
    [150, 110], // the kept area, beside the door
  ] as const)
    expect(rects.some((r) => inside(x, y, r))).toBe(false);
  for (const [x, y] of [
    [100, 50],
    [300, 50],
    [200, 200],
    [200, upper.y0 - 1],
  ] as const)
    expect(rects.some((r) => inside(x, y, r))).toBe(true);
  // A place with no kept area and no second level leaves only its building.
  const bare = townDimRects(outer, [box, null, null]);
  expect(area(bare)).toBe(area([outer]) - area([box]));
  // Holes outside the outer box are clipped to it.
  expect(area(townDimRects(outer, [{ ...outer, x0: -900 }]))).toBe(0);
  // The sky a second level will fill is dimmed until it grows there, unless
  // the place keeps that area undimmed (a harbour's sea under a pier).
  expect(townInPlaceDimsUpper(upper, place.keep)).toBe(true);
  expect(townInPlaceDimsUpper(upper, null)).toBe(true);
  expect(townInPlaceDimsUpper(upper, { ...upper, y0: upper.y0 - 1 })).toBe(
    false,
  );
  expect(townInPlaceDimsUpper(null, null)).toBe(false);
});

test("the second level grows upward by the place's rise; the frame grows with it", () => {
  const place = shape();
  expect(townInPlaceUpper(place)).toEqual({
    x0: box.x0,
    y0: box.y0 - 6 * T,
    x1: box.x1,
    y1: box.y0,
  });
  expect(townInPlaceFrame(place, 1)).toEqual(box);
  expect(townInPlaceFrame(place, 2)).toEqual({ ...box, y0: box.y0 - 6 * T });
  // A place without a second level never grows.
  expect(townInPlaceUpper(shape({ rise: 0 }))).toBeNull();
  expect(townInPlaceFrame(shape({ rise: 0 }), 2)).toEqual(box);
  // A second level wider than its building reaches over both sides, and the
  // frame takes it in.
  const wide = shape({ spread: 2 * T });
  expect(townInPlaceUpper(wide)).toEqual({
    x0: box.x0 - 2 * T,
    y0: box.y0 - 6 * T,
    x1: box.x1 + 2 * T,
    y1: box.y0,
  });
  expect(townInPlaceFrame(wide, 2)).toEqual({
    x0: box.x0 - 2 * T,
    y0: box.y0 - 6 * T,
    x1: box.x1 + 2 * T,
    y1: box.y1,
  });
});

test("a place with a focus frames that part of its whole growth at the second level", () => {
  // A tower of floors: the whole growth stands, and opening on one floor
  // frames that floor with the room its card docks in.
  const floor: TownBox = {
    x0: box.x0,
    y0: box.y0 - 4 * T,
    x1: box.x1,
    y1: box.y0 - 2 * T,
  };
  const tower = shape({
    room: { right: 8 * T },
    focus: (target) => (target === "one" ? floor : null),
  });
  expect(townInPlaceFrame(tower, 2, "one")).toEqual({
    ...floor,
    x1: floor.x1 + 8 * T,
  });
  // No focused part, or the first level: the usual frame.
  expect(townInPlaceFrame(tower, 2, null)).toEqual({
    ...box,
    y0: box.y0 - 6 * T,
    x1: box.x1 + 8 * T,
  });
  expect(townInPlaceFrame(tower, 1, "one")).toEqual({
    ...box,
    x1: box.x1 + 8 * T,
  });
  // The growth is still the whole rise, not the focused floor.
  expect(townInPlaceUpper(tower, "one")).toEqual(townInPlaceUpper(tower));
});

test("a place with parts grows its second level from the part it opens on", () => {
  // A harbour: no wall, the sea kept, a pier per lane growing from its
  // lowest row (a box of no height at the lane's foot).
  const piers: Record<string, TownBox> = {
    a: { x0: 400, y0: 200, x1: 752, y1: 200 },
    b: { x0: 400, y0: 296, x1: 752, y1: 296 },
  };
  const harbour = shape({
    wall: null,
    rise: 13 * T,
    part: (target) => piers[target ?? ""] ?? box,
  });
  expect(townInPlaceUpper(harbour, "b")).toEqual({
    x0: 400,
    y0: 296 - 13 * T,
    x1: 752,
    y1: 296,
  });
  // The frame is the walked part and its growth, not the whole place.
  expect(townInPlaceFrame(harbour, 2, "a")).toEqual({
    x0: 400,
    y0: 200 - 13 * T,
    x1: 752,
    y1: 200,
  });
  // The first level frames the whole place; no part grows without a target.
  expect(townInPlaceFrame(harbour, 1, "a")).toEqual(box);
  expect(townInPlaceUpper(harbour)).toEqual(
    townInPlaceUpper(shape({ rise: 13 * T })),
  );
  // The state keeps what the second level grew on while it folds and fades.
  const state = new TownInPlaceState<Place>((place) => place.upper);
  const place: Place = { key: "observatory", upper: true };
  state.enter(place, { from: "building", level: 2, target: "b" });
  expect(state.grown).toBe("b");
  state.stepTo(1);
  expect(state.grown).toBe("b");
  state.stepTo(2, "a");
  expect(state.grown).toBe("a");
  state.stepTo(0);
  expect(state.grown).toBe("a");
  state.enter(place, { from: "sign" });
  expect(state.grown).toBeNull();
});

test("the location path is Town, the place and then the place's own segments", () => {
  expect(townInPlacePath("Library", [])).toEqual([
    { label: "Town", level: 0 },
    { label: "Library", level: 1 },
  ]);
  expect(
    townInPlacePath("Library", [
      { label: "All shelves", level: 2, target: null },
      { label: "floor", level: 2, target: "floor" },
    ]).map((step) => step.label),
  ).toEqual(["Town", "Library", "All shelves", "floor"]);
});

test("the wall fades first, then the second level grows; leaving folds before the wall returns", () => {
  const motion = new TownInPlaceMotion(() => false);
  motion.to(2, 0);
  expect(motion.step(0)).toBe(true);
  expect(motion.open).toBe(0);
  // Halfway through the fade: nothing has grown yet.
  motion.step(TOWN_IN_PLACE_FADE_MS / 2);
  expect(motion.open).toBeCloseTo(0.5);
  expect(motion.rise).toBe(0);
  motion.step(TOWN_IN_PLACE_FADE_MS);
  expect(motion.open).toBe(1);
  motion.step(TOWN_IN_PLACE_FADE_MS + TOWN_IN_PLACE_GROW_MS / 2);
  expect(motion.rise).toBeCloseTo(0.5);
  expect(motion.step(TOWN_IN_PLACE_FADE_MS + TOWN_IN_PLACE_GROW_MS)).toBe(
    false,
  );
  expect(motion.rise).toBe(1);
  // Leaving the place: the second level folds back, then the wall returns.
  const left = 10_000;
  motion.to(0, left);
  motion.step(left + TOWN_IN_PLACE_GROW_MS / 2);
  expect(motion.rise).toBeCloseTo(0.5);
  expect(motion.open).toBe(1);
  motion.step(left + TOWN_IN_PLACE_GROW_MS);
  expect(motion.rise).toBe(0);
  motion.step(left + TOWN_IN_PLACE_GROW_MS + TOWN_IN_PLACE_FADE_MS);
  expect(motion.open).toBe(0);
  expect(motion.moving).toBe(false);
});

test("under reduced motion every level appears and goes without animation", () => {
  const motion = new TownInPlaceMotion(() => true);
  motion.to(2, 0);
  expect(motion.step(0)).toBe(false);
  expect([motion.open, motion.rise]).toEqual([1, 1]);
  motion.to(1, 5);
  expect(motion.step(5)).toBe(false);
  expect([motion.open, motion.rise]).toEqual([1, 0]);
  motion.to(0, 6);
  expect([motion.open, motion.rise]).toEqual([0, 0]);
});

type Place = { key: "observatory"; upper: boolean };

test("the state opens one place at a level and steps out one level at a time", () => {
  const state = new TownInPlaceState<Place>((place) => place.upper);
  let changes = 0;
  state.subscribe(() => changes++);
  const place: Place = { key: "observatory", upper: true };
  // Straight at the second level, on a target, as another view opens it.
  state.enter(place, { from: "view", level: 2, target: "b" });
  expect(state.open).toMatchObject({ level: 2, target: "b", from: "view" });
  // A path segment keeps the target unless it names another.
  state.stepTo(2);
  expect(state.open?.target).toBe("b");
  state.stepTo(2, null);
  expect(state.open?.target).toBeNull();
  state.showCard("room-a");
  expect(state.open?.card).toBe("room-a");
  // Each level step closes the card.
  state.stepTo(1);
  expect(state.open).toMatchObject({ level: 1, target: null, card: null });
  state.stepTo(0);
  expect(state.open).toBeNull();
  // Still shown while it fades; closed() once it has.
  expect(state.shown).toBe(place);
  state.closed();
  expect(state.shown).toBeNull();
  expect(changes).toBe(7);
  // A place with no second level opens at its first, whatever is asked.
  const flat: Place = { key: "observatory", upper: false };
  state.enter(flat, { from: "sign", level: 2, target: "b" });
  expect(state.open).toMatchObject({ level: 1, target: null });
  state.stepTo(2);
  expect(state.open?.level).toBe(1);
  // refresh() tells listeners a shown place changed its description.
  const before = changes;
  state.refresh();
  expect(changes).toBe(before + 1);
});

test("a first-level entry keeps its target and card, and gets it back when the second folds", () => {
  const state = new TownInPlaceState<Place>((place) => place.upper);
  const place: Place = { key: "observatory", upper: true };
  // The Library at a host and reader; the Warehouse with a pull request docked.
  state.enter(place, { from: "view", target: "reader-7", card: "desk-1" });
  expect(state.open).toMatchObject({
    level: 1,
    target: "reader-7",
    card: "desk-1",
  });
  state.stepTo(2, "b");
  expect(state.open).toMatchObject({ level: 2, target: "b", card: null });
  // Folding (Escape, Back, the path's place segment) restores the first's.
  state.stepTo(1);
  expect(state.open).toMatchObject({ level: 1, target: "reader-7" });
  // A path segment that names another target moves to it.
  state.stepTo(1, null);
  expect(state.open?.target).toBeNull();
  state.stepTo(2);
  expect(state.open?.target).toBeNull();
});

test("the camera frames the place clear of what it keeps clear above, right of and below it (#1802)", () => {
  const { layout } = layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    TOWN_SHAPES.wide,
  );
  const frame = { x0: 160, y0: 96, x1: 256, y1: 160 };
  for (const keep of [
    { top: 126, right: 0, bottom: 76 },
    { top: 0, right: 62, bottom: 0 },
    { top: 70, right: 56, bottom: 200 },
  ]) {
    const camera = new TownCamera();
    camera.configure(layout, {
      width: 390,
      height: 844,
      inset: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    camera.settleOn(frame, 1 / D, 1, keep);
    camera.update(10);
    const a = camera.toScreen(frame.x0, frame.y0);
    const b = camera.toScreen(frame.x1, frame.y1);
    // Whole, 24 px in from the screen and from what is kept clear.
    expect(a.x).toBeGreaterThanOrEqual(24 - 1e-6);
    expect(a.y).toBeGreaterThanOrEqual(keep.top + 24 - 1e-6);
    expect(b.x).toBeLessThanOrEqual(390 - keep.right - 24 + 1e-6);
    expect(b.y).toBeLessThanOrEqual(844 - keep.bottom - 24 + 1e-6);
    // Centred in what is left.
    expect((a.x + b.x) / 2).toBeCloseTo((390 - keep.right) / 2);
    expect((a.y + b.y) / 2).toBeCloseTo((844 + keep.top - keep.bottom) / 2);
  }
});

test("the camera settles crisp on the place, above the town if it must, and comes back", () => {
  const { layout } = layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    TOWN_SHAPES.wide,
  );
  const camera = new TownCamera();
  camera.configure(layout, {
    width: 1440,
    height: 900,
    inset: { top: 0, right: 0, bottom: 0, left: 0 },
  });
  camera.jumpTo(layout.width * 8, layout.height * 8, camera.limits!.home);
  // A building at the town's top, grown above it.
  const top = { x0: 160, y0: 0, x1: 256, y1: 64 };
  const frame = townInPlaceFrame(shape({ box: top }), 2);
  for (const resolution of [1, 2]) {
    camera.settleOn(frame, 1 / D, resolution);
    camera.update(10);
    expect(camera.moving).toBe(false);
    // Crisp: whole canvas pixels under each art pixel, or the fit if none.
    const fits =
      camera.z * (frame.x1 - frame.x0) <= 1440 &&
      camera.z * (frame.y1 - frame.y0) <= 900;
    expect(fits).toBe(true);
    const pixels = (camera.z * resolution) / D;
    if (pixels >= 1)
      expect(Math.abs(pixels - Math.round(pixels))).toBeLessThan(1e-3);
    // The whole frame is on screen, the second level above the town too.
    const a = camera.toScreen(frame.x0, frame.y0);
    const b = camera.toScreen(frame.x1, frame.y1);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeLessThanOrEqual(900);
    expect(camera.above).toBeGreaterThan(0);
    expect(camera.y).toBeLessThan(0);
  }
  // Closed: the camera flies back within the town and may not leave it again.
  camera.settleBack();
  camera.update(10);
  expect(camera.above).toBe(0);
  expect(camera.y).toBeGreaterThanOrEqual(0);
});

test("a place that opens in place wins over its window, and hears where it was opened from", () => {
  const places = new TownPlaces();
  const opened: string[] = [];
  places.register("library", () => opened.push("window"));
  expect(places.open("library")).toBe(true);
  const off = places.registerInPlace("library", (from) =>
    opened.push(`in place from ${from}`),
  );
  expect(places.open("library", "ring")).toBe(true);
  expect(places.open("library")).toBe(true);
  off();
  expect(places.open("library")).toBe(true);
  expect(opened).toEqual([
    "window",
    "in place from ring",
    "in place from building",
    "window",
  ]);
  expect(places.open("post")).toBe(false);
});

test("a place's scroll bar: no thumb when the content fits, a thumb its share of the track, a drag that moves the content in step and stops at the ends", () => {
  expect(townInPlaceScrollThumb(0, 100, 100)).toBeNull();
  expect(townInPlaceScrollThumb(0, 0, 400)).toBeNull();
  expect(townInPlaceScrollThumb(0, 100, 400)).toEqual({ start: 0, size: 0.25 });
  expect(townInPlaceScrollThumb(300, 100, 400)).toEqual({
    start: 0.75,
    size: 0.25,
  });
  // A long list keeps a thumb large enough to grab.
  expect(townInPlaceScrollThumb(0, 100, 10_000)!.size).toBe(0.12);
  // Dragging the thumb the track's free length scrolls the whole range.
  expect(townInPlaceScrollDrag(0, 75, 100, 100, 400)).toBe(300);
  expect(townInPlaceScrollDrag(0, 25, 100, 100, 400)).toBe(100);
  expect(townInPlaceScrollDrag(100, 500, 100, 100, 400)).toBe(300);
  expect(townInPlaceScrollDrag(100, -500, 100, 100, 400)).toBe(0);
  expect(townInPlaceScrollDrag(40, 10, 100, 100, 100)).toBe(40);
});

test("a desktop card rises just enough to stay inside the window, never above the path", () => {
  const window = { top: 60, bottom: 900 };
  // Fits: stays at its object's top.
  expect(townInPlaceCardLift({ top: 300, bottom: 700 }, window, 2, 0)).toBe(0);
  // 100 screen px past the bottom at 2 screen px per parent px: 50 up.
  expect(townInPlaceCardLift({ top: 500, bottom: 1000 }, window, 2, 0)).toBe(
    50,
  );
  // Measured again once lifted, it holds that lift.
  expect(townInPlaceCardLift({ top: 400, bottom: 900 }, window, 2, 50)).toBe(
    50,
  );
  // Never above the path: a card taller than the room keeps its top there.
  expect(townInPlaceCardLift({ top: 100, bottom: 1200 }, window, 1, 0)).toBe(
    40,
  );
  // Room again below (the camera moved): it comes back down.
  expect(townInPlaceCardLift({ top: 200, bottom: 400 }, window, 1, 30)).toBe(0);
  expect(townInPlaceCardLift({ top: 0, bottom: 10 }, window, 0, 7)).toBe(7);
});

test("Close stands at the open building's drawn top-right corner, its second level's when grown, over the boards kept above it, never the room kept right for cards nor a focused crop", () => {
  const room = { top: 3 * T, right: 5 * T };
  const corner = (b: TownBox) => ({ x: b.x1, y: b.y0 });
  expect(corner(townInPlaceBuilding(shape({ room }), 1))).toEqual({
    x: box.x1,
    y: box.y0 - 3 * T,
  });
  // The observatory's planetarium reaches past the building's sides.
  expect(
    corner(townInPlaceBuilding(shape({ room, spread: 2 * T }), 2)),
  ).toEqual({
    x: box.x1 + 2 * T,
    y: box.y0 - 9 * T,
  });
  // A place that focuses part of its growth (the University's college, with
  // room for its docked card): still the whole drawn building (#1802).
  const floor = {
    x0: box.x0,
    y0: box.y0 - 4 * T,
    x1: box.x1 + 8 * T,
    y1: box.y0 - 2 * T,
  };
  expect(
    corner(townInPlaceBuilding(shape({ room, focus: () => floor }), 2, "a")),
  ).toEqual({ x: box.x1, y: box.y0 - 9 * T });
  // A place with parts: the part it grew from, not the whole building.
  const part = { x0: 176, y0: 32, x1: 208, y1: 96 };
  expect(
    corner(townInPlaceBuilding(shape({ part: () => part }), 2, "a")),
  ).toEqual({
    x: part.x1,
    y: part.y0 - 6 * T,
  });
});

test("Close stands just outside the building's corner, moves with it and stays on the visible edge nearest it, clear of the path and zoom controls", () => {
  const area = { x0: 0, y0: 0, x1: 1000, y1: 700 };
  /** A building on screen 400 x 300 with its top-right corner at (x, y). */
  const at = (x: number, y: number): TownBox => ({
    x0: x - 400,
    y0: y,
    x1: x,
    y1: y + 300,
  });
  // Right of the wall, 6 px out, level with the roof: off the building.
  expect(townInPlaceClose(at(600, 200), 30, area)).toEqual({ x: 606, y: 200 });
  // Panned with the building.
  expect(townInPlaceClose(at(640, 180), 30, area)).toEqual({ x: 646, y: 180 });
  // The corner off the right, above and below: the nearest visible edge.
  expect(townInPlaceClose(at(1400, 200), 30, area)).toEqual({ x: 958, y: 200 });
  expect(townInPlaceClose(at(1400, -300), 44, area)).toEqual({ x: 944, y: 12 });
  expect(townInPlaceClose(at(-50, 900), 44, area)).toEqual({ x: 12, y: 644 });
  // Zoomed in with the top off screen (#1802): at the top, right of the
  // wall, not out where the camera kept room for a card.
  const tower = { x0: 100, y0: -1500, x1: 700, y1: 1600 };
  const views = { x0: 12, y0: 12, x1: 531, y1: 54 };
  expect(townInPlaceClose(tower, 30, area, [views])).toEqual({
    x: 706,
    y: 12,
  });
  // The location path at the top left: it steps below it.
  const path = { x0: 12, y0: 12, x1: 300, y1: 52 };
  expect(townInPlaceClose(at(200, -40), 30, area, [path])).toEqual({
    x: 206,
    y: 58,
  });
  // The zoom controls centred on the right, the corner off screen: beside
  // them, on the nearest side.
  const zoom = { x0: 944, y0: 290, x1: 984, y1: 410 };
  expect(townInPlaceClose(at(1200, 390), 30, area, [zoom])).toEqual({
    x: 958,
    y: 416,
  });
  // Just above them, off the building, is nearest.
  expect(townInPlaceClose(at(1200, 260), 30, area, [zoom])).toEqual({
    x: 958,
    y: 254,
  });
  // A phone: no room right of the wall, so just above the corner, clear of
  // the zoom controls.
  const screen = { x0: 0, y0: 0, x1: 390, y1: 844 };
  const phone = { x0: 334, y0: 341, x1: 374, y1: 503 };
  const apartments = { x0: 36, y0: 297.875, x1: 354, y1: 576.125 };
  expect(townInPlaceClose(apartments, 44, screen, [phone])).toEqual({
    x: 310,
    y: 247.875,
  });
  // Framed left of the zoom controls, the roof level with them: above the
  // corner rather than over them.
  const rail = { x0: 320, y0: 303, x1: 374, y1: 541 };
  const university = { x0: 36, y0: 331, x1: 278, y1: 437 };
  expect(townInPlaceClose(university, 44, screen, [rail])).toEqual({
    x: 234,
    y: 281,
  });
  // A tiny Town keeps it inside the margin.
  expect(
    townInPlaceClose(at(900, 900), 44, { x0: 0, y0: 0, x1: 40, y1: 40 }),
  ).toEqual({ x: 12, y: 12 });
});
