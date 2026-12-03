import { afterEach, beforeEach, expect, test } from "bun:test";
import { injectClock } from "../../clock";
import { worldLocalStorage } from "../../browserStorage";
import {
  readOfficePreferences,
  writeOfficePreferences,
} from "../officePreferences";
import { openPlace } from "../spatial/openPlace";
import {
  type IslesInPlacePlace,
  IslesInPlaceController,
  type IslesRect,
} from "./islesPlaceController";
import type { IslesStageHandle } from "./islesStage";

/*
 * A place opened in place in the World view (world-view design D7, task
 * 6.1), on the shared state and motion, against a fake stage: the building
 * drawn open while it shows, the camera settled in front of each level and
 * back, zooming out stepping out one level at a time with the camera left
 * where the zoom put it, and the open place another view left open.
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

function stage() {
  const calls: string[] = [];
  let view = () => {};
  const handle = {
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

test("zooming out past the open level steps out one level at a time, the camera staying put", () => {
  const { controller, calls, view } = opened();
  controller.enter("apartments", {
    from: "building",
    level: 2,
    target: "older",
  });
  rest();
  // The camera settles at 10; its own flight never steps out.
  view(30, true);
  view(10);
  expect(controller.state.open?.level).toBe(2);
  view(12);
  expect(controller.state.open?.level).toBe(2);
  calls.length = 0;
  view(14);
  expect(controller.state.open?.level).toBe(1);
  expect(calls.some((call) => call.startsWith("settle"))).toBe(false);
  view(14);
  view(19);
  expect(controller.state.open).toBeNull();
  expect(calls).toContain("back here");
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
