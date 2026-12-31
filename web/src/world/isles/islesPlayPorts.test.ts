import { expect, test } from "bun:test";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { WorldObject } from "../worldObject";
import { islesPlanView } from "./islesPlanView";
import { islesPlayPorts } from "./islesPlayPorts";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";

const at = (
  key: string,
  kind: IslesTarget["kind"],
  more: Partial<IslesTarget> = {},
) =>
  ({
    key,
    kind,
    island: "a",
    name: key,
    text: key,
    x: 1,
    y: 0,
    z: 2,
    radius: 1,
    priority: 0,
    ...more,
  }) as IslesTarget;
const REF = { connectionId: "alpha", generation: 3 };
const targets = [
  at("island:a", "island", { text: "Alpha" }),
  at("house:r", "house", { plot: "r" }),
  at("agent:one", "agent", { agent: "one" }),
  at("agent:hidden", "agent", { agent: "hidden" }),
  at("place:post-office", "place", { plot: "post-office" }),
  at("place:town-centre", "place", { plot: "town-centre" }),
];

/** `showing`: the target an open room shows, its camera with it. */
function setup(
  placeOpen = false,
  showing: string | null = null,
  own?: IslesStageHandle,
) {
  const calls: string[] = [];
  const log =
    (name: string) =>
    (...args: unknown[]) =>
      void calls.push([name, ...args].join(" "));
  const stage = {
    size: { width: 100, height: 100 },
    project: () => ({ x: 10, y: 20, front: true, metre: 40 }),
    focus: log("focus"),
    focusHouse: log("focusHouse"),
    frameIsland: log("frameIsland"),
    frameAll: log("frameAll"),
    turnStep: log("turn"),
    zoomStep: log("zoom"),
  } as unknown as IslesStageHandle;
  const agent = (key: string) => ({ agent: { key, currentPaneRef: REF } });
  const ports = islesPlayPorts({
    world: {} as WorldObject,
    office: {
      roster: [agent("one"), agent("hidden")],
      rooms: [{ key: "r", workspaceRef: REF }],
    } as unknown as HerdrOfficeProjection,
    windowsOpen: 0,
    choosing: false,
    stage: own ?? stage,
    targets,
    byKey: new Map(targets.map((target) => [target.key, target])),
    hides: (target) => target.key === "agent:hidden",
    enter: log("enter"),
    setFocused: log("focused"),
    shows(target) {
      if (target.key === showing) return true;
      if (placeOpen) log("leave")();
      return false;
    },
    placeOpen,
    leavePlace: log("leave"),
    openPlace: (target) => log("open")(target.key),
    lens: "attention",
    onLens: log("lens"),
    openCard: log("card"),
    openChat: log("chat"),
    move: log("move"),
    team: log("team"),
    toast: log("toast"),
  });
  return { calls, ports };
}

test("finding flies to what is selected, and leaves an open building first", () => {
  const { calls, ports } = setup(true);
  ports.goTo({ kind: "room", key: "r", ...REF });
  expect(calls).toEqual([
    "focused house:r",
    "leave",
    "enter house:r",
    "focusHouse 1 2 0",
  ]);
  expect(ports.islands()).toEqual(["Alpha"]);
  expect(ports.goIsland(0)).toBe(true);
  expect(calls.at(-1)).toBe("frameIsland a");
  expect(ports.goIsland(1)).toBe(false);
});

test("finding an agent its room shows leaves the camera to the room; opening a room is a press on it", () => {
  const { calls, ports } = setup(false, "agent:one");
  ports.goTo({ kind: "agent", key: "one", ...REF });
  expect(calls).toEqual(["focused agent:one"]);
  ports.openRoom("r");
  expect(calls.at(-1)).toBe("open house:r");
});

test("the Go to menu opens a building, and says when one isn't there", () => {
  const { calls, ports } = setup();
  expect(ports.goPlace("go.postOffice")).toBeNull();
  expect(calls).toEqual(["open place:post-office"]);
  expect(ports.goPlace("go.library")).toBe("That building isn't on the map");
  expect(ports.goPlace("go.center")).toBeNull();
  expect(calls.at(-1)).toBe("focus 1 2 4");
});

test("an open building holds the lens, never the camera", () => {
  const { calls, ports } = setup(true);
  expect(ports.stage("stage.lens")).toBe("Leave the open building first");
  expect(ports.stage("stage.turnLeft")).toBeNull();
  expect(ports.stage("stage.zoomIn")).toBeNull();
  expect(calls).toEqual(["turn -1", "zoom 1"]);
});

test("roofs off and straight down switch alone, while a building is open as well", () => {
  islesPlanView.reset();
  for (const placeOpen of [false, true]) {
    const { calls, ports } = setup(placeOpen);
    expect(ports.stage("stage.roofs")).toBeNull();
    expect(islesPlanView.get()).toEqual({ roofless: true, down: false });
    expect(ports.stage("stage.down")).toBeNull();
    expect(islesPlanView.get()).toEqual({ roofless: true, down: true });
    ports.stage("stage.roofs");
    expect(islesPlanView.get()).toEqual({ roofless: false, down: true });
    ports.stage("stage.down");
    expect(islesPlanView.get()).toEqual({ roofless: false, down: false });
    // The open building stays, and the camera is the stage's own to move.
    expect(calls).toEqual([]);
  }
});

test("a camera that moves says so; a frame of the same view doesn't", () => {
  const listeners = new Set<() => void>();
  let pan = 0;
  const stage = {
    size: { width: 100, height: 100 },
    project: (x: number, _y: number, z: number) => ({ x: x - pan, y: z }),
    onView(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  } as unknown as IslesStageHandle;
  const { ports } = setup(false, null, stage);
  let moved = 0;
  const stop = ports.onCamera(() => moved++);
  const frame = () => listeners.forEach((listener) => listener());
  // The stage tells a new listener of its next frame, moved or not.
  frame();
  expect(moved).toBe(0);
  pan = 30;
  frame();
  expect(moved).toBe(1);
  // Each view once: it stands still there, then moves on, or back.
  frame();
  expect(moved).toBe(1);
  pan = 0;
  frame();
  expect(moved).toBe(2);
  stop();
  expect(listeners.size).toBe(0);
});
