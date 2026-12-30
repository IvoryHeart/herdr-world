import { expect, test } from "bun:test";
import { Box3 } from "three";
import { islesRobotTargets } from "./islesRobotTargets";
import {
  ISLES_ROBOT_LOOKS,
  ISLES_ROBOT_SIZES,
  IslesRobots,
} from "./islesRobots";
import type { IslesChecker, IslesTick } from "./useIslesRobots";

const checker = {
  key: "checker:pr-9",
  item: "pr-9",
  result: "fail",
  words: "Checks failed",
  truck: {
    key: "pr-9",
    ref: "example-org/widgets#9",
    name: "#9 Fix the cart",
    x: 4,
    z: 6,
  },
} as IslesChecker;

const tick = (over: Partial<IslesTick> = {}) =>
  ({
    key: "tick:t1",
    machine: { id: "t1", name: "atlas tick", room: "shop" },
    island: "home",
    at: { x: 1, y: 0, z: 2 },
    out: false,
    words: "Late 4 min",
    alert: "Late 4 min",
    ...over,
  }) as IslesTick;

test("a checker is named with its pull request and World's result, and opens its card", () => {
  const [target] = islesRobotTargets("home", [checker], [], null);
  expect(target).toMatchObject({
    key: "robot:checker:pr-9",
    kind: "robot",
    island: "home",
    name: "#9 Fix the cart checker: Checks failed",
    text: "Checks failed",
    item: "pr-9",
  });
  // Never an agent, and not in a room.
  expect(target!.agent).toBeUndefined();
  expect(target!.plot).toBeUndefined();
});

test("a tick says when it is late, and is pressed only where it stands", () => {
  const [late] = islesRobotTargets("home", [], [tick()], null);
  expect(late).toMatchObject({
    key: "robot:tick:t1",
    name: "atlas tick, robot: Late 4 min",
    text: "atlas tick · Late 4 min",
    item: "t1",
    plot: "shop",
  });
  expect(late!.agent).toBeUndefined();
  expect(late!.shape).toBeDefined();
  const [out] = islesRobotTargets(
    "home",
    [],
    [tick({ out: true, words: "Every 5 min", alert: null })],
    null,
  );
  expect(out!.text).toBe("atlas tick");
  expect(out!.shape).toBeUndefined();
});

test("a press reaches as far as each look does", () => {
  for (const look of ISLES_ROBOT_LOOKS)
    for (const kind of ["tick", "checker"] as const) {
      const robots = new IslesRobots();
      const at = { x: 0, y: 0, z: 0 };
      robots.set([
        kind === "checker"
          ? { key: "r", look, lamp: "pass", truck: "pr" }
          : {
              key: "r",
              look,
              lamp: "idle",
              way: {
                path: [at, { ...at, x: 1 }],
                pose: () => ({
                  share: 0,
                  heading: "still",
                  carrying: null,
                  cup: null,
                  stopped: false,
                }),
              },
            },
      ]);
      robots.frame(0, () => at);
      const box = new Box3().setFromObject(robots.group);
      const size = ISLES_ROBOT_SIZES[kind];
      const stand = robots.at("r")!;
      const reach = Math.max(
        box.max.x - stand.x,
        stand.x - box.min.x,
        box.max.z - stand.z,
        stand.z - box.min.z,
      );
      expect(reach).toBeLessThanOrEqual(size.half);
      expect(box.max.y - stand.y).toBeLessThanOrEqual(size.height);
      expect(reach).toBeGreaterThan(size.half * 0.6);
      robots.dispose();
    }
});

test("the open Warehouse hides its yard: its checkers cannot be reached, a tick still can", () => {
  const keys = (open: string | null) =>
    islesRobotTargets("home", [checker], [tick()], open).map(({ key }) => key);
  expect(keys("warehouse")).toEqual(["robot:tick:t1"]);
  expect(keys("library")).toEqual(["robot:checker:pr-9", "robot:tick:t1"]);
});
