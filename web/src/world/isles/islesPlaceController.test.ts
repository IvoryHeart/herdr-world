import { afterEach, beforeEach, expect, test } from "bun:test";
import { injectClock } from "../../clock";
import { worldLocalStorage } from "../../browserStorage";
import {
  readOfficePreferences,
  writeOfficePreferences,
} from "../officePreferences";
import { openPlace } from "../spatial/openPlace";
import {
  type IslesCampusPlace,
  type IslesInPlacePlace,
  IslesInPlaceController,
  type IslesRect,
} from "./islesPlaceController";
import { ISLES_ROOM_MS } from "./islesStageTuning";
import type { IslesStageHandle } from "./islesStage";

/*
 * A place opened in place in the World view (world-view design D7, task
 * 6.1), on the shared state and motion, against a fake stage: the building
 * drawn open while it shows, the camera settled in front of each level and
 * back, the place staying open however far the user zooms out, and the
 * open place another view left open.
 */

let now = 0;
let frames: FrameRequestCallback[] = [];
let undo: () => void = () => undefined;

beforeEach(() => {
  now = 0;
  frames = [];
  openPlace.set(null);
  undo = injectClock({
    monotonic: () => now,
    requestAnimationFrame: (callback) => {
      frames.push(callback);
      return frames.length;
    },
    cancelAnimationFrame: () => undefined,
  });
});

afterEach(() => {
  undo();
  calm(false);
});

// This browser's storage, where Settings keeps calm.
if (!("localStorage" in globalThis)) {
  const items = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      get length() {
        return items.size;
      },
      key: (index: number) => [...items.keys()][index] ?? null,
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
      clear: () => items.clear(),
    },
  });
}

/** Town's calm setting, as Settings writes it. */
function calm(on: boolean) {
  writeOfficePreferences(worldLocalStorage, {
    ...readOfficePreferences(worldLocalStorage),
    townCalm: on,
  });
}

/** Runs frames until the motion rests. */
function rest() {
  for (let n = 0; n < 200 && frames.length; n++) {
    now += 50;
    const next = frames;
    frames = [];
    for (const frame of next) frame(now);
  }
}

const front = (y: number, h: number): IslesRect => ({ x: 0, y, z: 1, w: 3, h });

function place(key = "apartments"): IslesInPlacePlace {
  return {
    key,
    name: "Apartments",
    hasUpper: true,
    steps: () => [],
    controls: () => [],
    drawing: {
      key,
      at: { x: 0, y: 1, z: 0 },
      size: { w: 3, h: 2, d: 3 },
      rise: 2,
      walls: 0xffffff,
      facts: "",
      inside: [],
      upper: [],
    },
    frame: (level) => (level === 2 ? front(4, 2) : front(2, 2)),
  };
}

/** A building on one floor, its middle at `x`, 20 m by 10 m opened. */
function campus(key: string, x: number): IslesCampusPlace {
  return {
    key,
    name: key,
    hasUpper: true,
    steps: () => [],
    controls: () => [],
    campus: {
      opening: {
        key,
        island: { key: "home", x: 0, z: 0 },
        base: { x, z: 0, w: 4, d: 3 },
        grown: { w: 20, d: 10 },
        open: 1,
      } as IslesCampusPlace["campus"]["opening"],
      facts: "",
      draw: () => ({ lit: [], glow: [] }) as never,
    },
    ground: (level) =>
      level === 2 ? { x: 5, z: 1, w: 6, d: 4 } : { x: 0, z: 0, w: 20, d: 10 },
  };
}

function stage() {
  const calls: string[] = [];
  let view = () => {};
  /** How far each campus stood open, step by step. */
  const rooms: Record<string, number>[] = [];
  const grounds: { x: number; z: number; w: number; d: number }[] = [];
  const drawnCampuses: string[][] = [];
  const handle = {
    setCampuses: (all: readonly { opening: { key: string } }[]) =>
      drawnCampuses.push(all.map((one) => one.opening.key)),
    makeRoom: (all: readonly { key: string; open: number }[]) =>
      rooms.push(Object.fromEntries(all.map((one) => [one.key, one.open]))),
    settleGround: (at: (typeof grounds)[number]) => grounds.push(at),
    distance: 10,
    flying: false,
    size: { width: 1440, height: 900 },
    onView: (listener: () => void) => {
      view = listener;
      return () => undefined;
    },
    setPlace: (drawing: { key: string } | null) =>
      calls.push(`draw ${drawing?.key ?? "none"}`),
    movePlace: (open: number, rise: number) =>
      calls.push(`move ${open} ${rise}`),
    settlePlace: (rect: IslesRect | null, stay?: boolean) =>
      calls.push(rect ? `settle ${rect.y}` : `back${stay ? " here" : ""}`),
  };
  return {
    handle,
    calls,
    rooms,
    grounds,
    drawnCampuses,
    view: (distance: number, flying = false) => {
      handle.distance = distance;
      handle.flying = flying;
      view();
    },
  };
}

function opened() {
  const controller = new IslesInPlaceController();
  const fake = stage();
  const release = controller.use(fake.handle as unknown as IslesStageHandle);
  const detach = controller.attach();
  controller.define(place());
  return { controller, ...fake, detach, release };
}

test("pressing a place draws it open and settles the camera in front of its first level", () => {
  const { controller, calls } = opened();
  expect(controller.enter("apartments", { from: "building" })).toBe(true);
  rest();
  expect(calls).toContain("draw apartments");
  expect(calls).toContain("settle 2");
  expect(calls.at(-1)).toBe("move 1 0");
  expect(controller.state.open?.level).toBe(1);
});

test("the second level grows and the camera frames it; Back steps out one level, then home", () => {
  const { controller, calls } = opened();
  controller.enter("apartments", { from: "building" });
  rest();
  controller.stepTo(2, "older");
  rest();
  expect(calls).toContain("settle 4");
  expect(calls.at(-1)).toBe("move 1 1");
  controller.stepTo(1);
  rest();
  expect(calls.at(-1)).toBe("move 1 0");
  calls.length = 0;
  controller.stepTo(0);
  expect(calls).toContain("back");
  rest();
  // Folded and faded, the building is drawn closed again.
  expect(calls.at(-1)).toBe("draw none");
  expect(controller.state.shown).toBeNull();
});

test("zooming out never steps out: the place stays open at its level and the camera stays where the user put it", () => {
  const { controller, calls, view } = opened();
  controller.enter("apartments", {
    from: "building",
    level: 2,
    target: "older",
  });
  rest();
  view(30, true);
  view(10);
  calls.length = 0;
  for (const distance of [14, 19, 40, 400]) view(distance);
  expect(controller.state.open?.level).toBe(2);
  expect(controller.state.open?.target).toBe("older");
  expect(calls).toEqual([]);
  // Stepping out is the user's: the path to the first level, then World.
  controller.stepTo(1);
  expect(controller.state.open?.level).toBe(1);
  controller.stepTo(0);
  expect(controller.state.open).toBeNull();
});

test("a place another view left open opens at the same level when the World view shows", () => {
  openPlace.set({
    key: "apartments",
    level: 2,
    target: "older",
    first: null,
    card: null,
  });
  const controller = new IslesInPlaceController();
  const fake = stage();
  controller.use(fake.handle as unknown as IslesStageHandle);
  controller.attach();
  controller.define(place());
  controller.settledPlaces();
  expect(controller.state.open?.level).toBe(2);
  expect(controller.state.open?.target).toBe("older");
  expect(controller.state.open?.from).toBe("view");
  // Control: a place nobody left open stays closed.
  openPlace.set(null);
  const other = new IslesInPlaceController();
  other.use(stage().handle as unknown as IslesStageHandle);
  other.attach();
  other.define(place());
  other.settledPlaces();
  expect(other.state.open).toBeNull();
});

for (const still of [false, true])
  test(`${still ? "under calm" : "under default motion"}, the building ${still ? "opens and its second level appears at once" : "opens and grows in steps"}`, () => {
    calm(still);
    const { controller, calls } = opened();
    controller.enter("apartments", { from: "building" });
    rest();
    controller.stepTo(2, "older");
    rest();
    const moves = calls.filter((call) => call.startsWith("move "));
    expect(moves.at(-1)).toBe("move 1 1");
    // Between closed and open, only calm skips every step.
    const between = moves.filter(
      (move) => !["move 0 0", "move 1 0", "move 1 1"].includes(move),
    );
    if (still) expect(between).toEqual([]);
    else expect(between.length).toBeGreaterThan(0);
  });

test("leaving the view with a place open gives the kept stage back to the world, so the view shows again unfogged, the camera back", () => {
  const { controller, calls, handle, detach, release } = opened();
  controller.enter("apartments", { from: "building" });
  rest();
  controller.stepTo(2, "older");
  rest();
  calls.length = 0;
  // The view unmounts as React runs it: the attach, the stage, the places.
  detach();
  release();
  controller.forget("apartments");
  rest();
  expect(calls).toEqual(["draw none", "move 0 0", "back"]);
  // Another view closed the place meanwhile; the World view shows again.
  openPlace.set(null);
  calls.length = 0;
  const again = new IslesInPlaceController();
  again.use(handle as unknown as IslesStageHandle);
  again.attach();
  again.define(place());
  rest();
  expect(calls.filter((call) => call !== "draw none")).toEqual([]);
});

test("leaving the view with nothing open leaves the stage alone", () => {
  const { calls, detach, release } = opened();
  calls.length = 0;
  detach();
  release();
  expect(calls).toEqual([]);
});

test("a phone turned with a place open frames the open level again", () => {
  const { controller, calls, handle, view } = opened();
  controller.enter("apartments", { from: "building" });
  rest();
  view(10);
  calls.length = 0;
  // The same shape again is no change.
  view(10);
  expect(calls).toEqual([]);
  handle.size = { width: 900, height: 1440 };
  view(10);
  expect(calls).toEqual(["settle 2"]);
  // Still open at its level: turning is not zooming out.
  expect(controller.state.open?.level).toBe(1);
});

/** Runs the movement for `ms`, a frame every 10 ms. */
function run(ms: number) {
  for (const end = now + ms; now < end; ) {
    now += 10;
    const next = frames;
    frames = [];
    for (const frame of next) frame(now);
  }
}

function campuses() {
  const all = opened();
  all.controller.define(campus("university", 0));
  all.controller.define(campus("room", 30));
  return all;
}

test("a building on one floor opens in one movement of about half a second, the camera on its ground, and a step out closes it wholly", () => {
  const { controller, calls, rooms, grounds, drawnCampuses } = campuses();
  controller.enter("university", { from: "building" });
  expect(drawnCampuses.at(-1)).toEqual(["university"]);
  expect(grounds.at(-1)).toEqual({ x: 0, z: 0, w: 20, d: 10 });
  run(ISLES_ROOM_MS / 2);
  expect(rooms.at(-1)!.university).toBeGreaterThan(0.3);
  expect(rooms.at(-1)!.university).toBeLessThan(0.7);
  run(ISLES_ROOM_MS / 2 + 10);
  expect(rooms.at(-1)).toEqual({ university: 1 });
  expect(frames).toEqual([]);
  // Its second level is a part of the same ground: nothing grows or fades.
  controller.stepTo(2, "claude");
  rest();
  expect(grounds.at(-1)).toEqual({ x: 5, z: 1, w: 6, d: 4 });
  expect(rooms.at(-1)).toEqual({ university: 1 });
  expect(calls.filter((call) => call.startsWith("move ")).at(-1)).toBe(
    "move 0 0",
  );
  controller.stepTo(0);
  expect(calls.at(-2)).toBe("back");
  rest();
  expect(rooms.at(-1)).toEqual({});
  expect(drawnCampuses.at(-1)).toEqual([]);
  expect(controller.state.shown).toBeNull();
});

test("a second building opened halfway closes the first from where it had got to, in the same movement, and one step out returns to the world", () => {
  const { controller, rooms, calls } = campuses();
  controller.enter("university", { from: "building" });
  run(ISLES_ROOM_MS / 2);
  const reached = rooms.at(-1)!.university!;
  rooms.length = 0;
  controller.enter("room", { from: "building" });
  run(ISLES_ROOM_MS + 20);
  // No jump: it goes on from there, one falling as the other rises.
  expect(Math.abs(rooms[0]!.university! - reached)).toBeLessThan(0.05);
  const both = rooms.filter((one) => one.university && one.room);
  expect(both.length).toBeGreaterThan(5);
  for (let n = 1; n < rooms.length; n++) {
    expect(rooms[n]!.university ?? 0).toBeLessThanOrEqual(
      rooms[n - 1]!.university ?? 0,
    );
    expect(rooms[n]!.room ?? 0).toBeGreaterThanOrEqual(rooms[n - 1]!.room ?? 0);
  }
  expect(rooms.at(-1)).toEqual({ room: 1 });
  controller.stepTo(0);
  expect(controller.state.open).toBeNull();
  expect(calls).toContain("back");
  rest();
  expect(rooms.at(-1)).toEqual({});
});

test("the view hears once where the town stands each time a movement of it is over, and not before: opened, one for another, grown, closed", () => {
  const { controller, rooms } = campuses();
  const heard: { stands: string; room: Record<string, number> }[] = [];
  let last = controller.stands;
  controller.state.subscribe(() => {
    if (controller.stands === last) return;
    last = controller.stands;
    heard.push({ stands: last, room: rooms.at(-1)! });
  });
  controller.enter("university", { from: "building" });
  run(ISLES_ROOM_MS / 2);
  expect(heard).toEqual([]);
  rest();
  expect(heard.map(({ room }) => room)).toEqual([{ university: 1 }]);
  // Another part of the same ground moves nothing.
  controller.stepTo(2, "claude");
  rest();
  expect(heard).toHaveLength(1);
  controller.stepTo(0);
  run(ISLES_ROOM_MS / 2);
  controller.enter("room", { from: "building" });
  run(ISLES_ROOM_MS / 2);
  expect(heard).toHaveLength(1);
  rest();
  expect(heard.at(-1)!.room).toEqual({ room: 1 });
  // A room that grew by a desk takes more ground at once.
  const more = campus("room", 30);
  more.campus.opening.grown.w += 4;
  controller.define(more);
  expect(heard).toHaveLength(3);
  controller.stepTo(0);
  rest();
  expect(heard.map(({ room }) => room).slice(3)).toEqual([{}]);
  expect(new Set(heard.map(({ stands }) => stands)).size).toBe(4);
});

test("a place that opens upward closes an open campus as it opens, and a campus an open place", () => {
  const { controller, rooms, calls } = campuses();
  controller.enter("university", { from: "building" });
  rest();
  controller.enter("apartments", { from: "building" });
  rest();
  expect(rooms.at(-1)).toEqual({});
  expect(calls.filter((call) => call.startsWith("draw ")).at(-1)).toBe(
    "draw apartments",
  );
  controller.enter("university", { from: "building" });
  rest();
  expect(rooms.at(-1)).toEqual({ university: 1 });
  expect(calls.filter((call) => call.startsWith("draw ")).at(-1)).toBe(
    "draw none",
  );
});

test("pressed one after another, buildings never ask the stage for more room than it makes", () => {
  const { controller, rooms } = campuses();
  for (let n = 0; n < 6; n++) controller.define(campus(`r${n}`, 40 + n * 10));
  // From one wholly open, so it is still closing as the others are pressed.
  controller.enter("university", { from: "building" });
  rest();
  for (let n = 0; n < 6; n++) {
    controller.enter(`r${n}`, { from: "building" });
    run(60);
  }
  expect(Math.max(...rooms.map((one) => Object.keys(one).length))).toBe(3);
  rest();
  expect(rooms.at(-1)).toEqual({ r5: 1 });
});

test("under calm a building is open at once, and closed at once", () => {
  calm(true);
  const { controller, rooms } = campuses();
  controller.enter("university", { from: "building" });
  expect(rooms.at(-1)).toEqual({ university: 1 });
  controller.enter("room", { from: "building" });
  expect(rooms.at(-1)).toEqual({ room: 1 });
  controller.stepTo(0);
  expect(rooms.at(-1)).toEqual({});
  for (const step of rooms)
    for (const open of Object.values(step)) expect([0, 1]).toContain(open);
});

test("leaving the view with a building open gives the stage back with the town as laid out", () => {
  const { controller, rooms, drawnCampuses, detach, release } = campuses();
  controller.enter("university", { from: "building" });
  rest();
  detach();
  release();
  expect(rooms.at(-1)).toEqual({});
  expect(drawnCampuses.at(-1)).toEqual([]);
});
