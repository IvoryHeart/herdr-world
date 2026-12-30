import { expect, test } from "bun:test";
import { Box3, Ray, Vector3 } from "three";
import type { IslesCameraPose } from "./islesCamera";
import { islesEye } from "./islesCutaway";
import {
  islesBehind,
  islesBuildingOf,
  islesGhosts,
  islesShapePick,
} from "./islesSight";
import { islesDeskSolids } from "./islesShapes";
import type { IslesTarget } from "./islesTargets";

/** Two houses in a row: `front` stands 4 m nearer the street (+z). */
const box = (x: number, z: number, top = 3) =>
  new Box3(new Vector3(x - 1, 0, z - 1), new Vector3(x + 1, top, z + 1));
const buildings = new Map([
  ["back", box(0, 0)],
  // Taller: from the street it covers the back house.
  ["front", box(0, 4, 5)],
  ["aside", box(12, 0)],
]);
const house = (plot: string, x: number, z: number): IslesTarget => ({
  key: `house:${plot}`,
  kind: "house",
  island: "home",
  name: plot,
  text: plot,
  x,
  y: 4,
  z,
  radius: 4,
  priority: 1,
  plot,
});
const back = house("back", 0, 0);
const front = house("front", 0, 4);
const aside = house("aside", 12, 0);
/** An agent at a desk in the back house. */
const agent: IslesTarget = {
  key: "agent:a1",
  kind: "agent",
  island: "home",
  name: "a1",
  text: "a1",
  x: 0,
  y: 0.5,
  z: 0,
  radius: 3,
  priority: 1,
  agent: "a1",
  plot: "back",
  shape: { x0: -0.45, y0: 0.35, z0: -0.3, x1: 0.45, y1: 1.45, z1: 0.75 },
};
const targets = [front, back, aside, agent];
const down = (x: number, z: number) =>
  new Ray(new Vector3(x, 50, z), new Vector3(0, -1, 0));
const from = (eye: Vector3, to: Vector3) =>
  new Ray(eye, to.clone().sub(eye).normalize());
const none = { ghosts: new Set<string>(), open: false };

test("a press goes to the building it lands on, not the one whose label anchor is nearest", () => {
  // Straight down on the back house's roof, by the front house's anchor:
  // the back house, though the front's label stands nearer the press.
  expect(islesShapePick(targets, buildings, down(0.5, -0.8), none)).toBe(back);
  expect(islesShapePick(targets, buildings, down(0, 4), none)).toBe(front);
  expect(islesShapePick(targets, buildings, down(6, 0), none)).toBeNull();
});

test("from the street the front house takes a press until it is see-through; then the press passes to the house behind", () => {
  const street = new Vector3(0, 2, 30);
  const ray = from(street, new Vector3(0, 1.5, 0));
  expect(islesShapePick(targets, buildings, ray, none)).toBe(front);
  expect(
    islesShapePick(targets, buildings, ray, {
      ghosts: new Set(["front"]),
      open: false,
    }),
  ).toBe(back);
});

test("an agent inside a house takes a press only while the houses stand open; one in front of the walls always does", () => {
  const ray = down(0, 0.2);
  expect(islesShapePick(targets, buildings, ray, none)).toBe(back);
  expect(islesShapePick(targets, buildings, ray, { ...none, open: true })).toBe(
    agent,
  );
  // In the lounge, outside any house.
  const lounging = {
    ...agent,
    shape: { x0: 5.7, y0: 0, z0: -0.3, x1: 6.3, y1: 1.1, z1: 0.3 },
  };
  expect(
    islesShapePick([front, back, lounging], buildings, down(6, 0), none),
  ).toBe(lounging);
});

test("the air over a desk hides nobody: the agent seen behind it takes the press, and the desk what lands on it", () => {
  const box = (z: number) => ({
    x0: -0.36,
    y0: 0,
    z0: z - 0.6,
    x1: 0.36,
    y1: 1.1,
    z1: z + 0.25,
  });
  const sitter = {
    ...agent,
    shape: box(0),
    solids: islesDeskSolids(box(0), true),
  };
  const desk = {
    ...agent,
    key: "desk:d1",
    kind: "desk" as const,
    agent: undefined,
    shape: box(1),
    solids: islesDeskSolids(box(1), false),
  };
  const eye = new Vector3(0, 5, 6);
  const pick = (to: Vector3) =>
    islesShapePick([desk, sitter], new Map(), from(eye, to), none);
  // Over the front desk's screen, at the head behind it.
  expect(pick(new Vector3(0, 0.95, 0.1))).toBe(sitter);
  expect(pick(new Vector3(0, 0.6, 0.5))).toBe(desk);
  expect(pick(new Vector3(0, 0.3, 1))).toBe(desk);
  // Beside its own chair there is only air, and nobody else: still the desk.
  expect(
    islesShapePick(
      [desk],
      new Map(),
      from(eye, new Vector3(0.3, 0.9, 1)),
      none,
    ),
  ).toBe(desk);
});

test("a robot on the street takes the press that lands on it, and none beside it", () => {
  const robot = {
    ...agent,
    key: "robot:check",
    kind: "robot" as const,
    agent: undefined,
    shape: { x0: 5.8, y0: 0, z0: -0.2, x1: 6.2, y1: 0.8, z1: 0.2 },
  };
  const street = [front, back, robot];
  expect(islesShapePick(street, buildings, down(6, 0), none)).toBe(robot);
  expect(islesShapePick(street, buildings, down(7, 0), none)).toBeNull();
});

test("the buildings in front of the one you mean are see-through, from every camera turn, and only those", () => {
  const pose = (azimuth: number): IslesCameraPose => ({
    x: 0,
    z: 0,
    distance: 30,
    azimuth,
    elevation: 0.35,
  });
  // From the street (+z) the front house covers the back one.
  expect(islesGhosts(buildings, pose(0), back)).toEqual(["front"]);
  // From behind, nothing covers it; the front house is the one covered.
  expect(islesGhosts(buildings, pose(Math.PI), back)).toEqual([]);
  expect(islesGhosts(buildings, pose(Math.PI), front)).toEqual(["back"]);
  // Nothing is aimed: nothing is see-through.
  expect(islesGhosts(buildings, pose(0), null)).toEqual([]);
  for (let step = 0; step < 16; step++) {
    const turned = pose((step * Math.PI) / 8);
    const eye = islesEye(turned);
    const to = buildings.get("back")!.getCenter(new Vector3());
    for (const key of islesGhosts(buildings, turned, back)) {
      // Each one stands nearer the camera than the house it hides.
      const near = buildings.get(key)!.distanceToPoint(eye);
      expect(near).toBeLessThan(eye.distanceTo(to));
      expect(key).not.toBe("back");
    }
  }
  // An agent at its desk means its house; the house is never its own ghost.
  expect(islesGhosts(buildings, pose(0), agent)).toEqual(["front"]);
});

test("a building target names its building; the bus depot its scenery", () => {
  expect(islesBuildingOf(back)).toBe("back");
  expect(islesBuildingOf(agent)).toBeNull();
  expect(
    islesBuildingOf({
      ...back,
      key: "place:bus-depot",
      kind: "place",
      plot: undefined,
    }),
  ).toBe("bus-depot");
});

test("a label behind an open building is out of sight; one before it, above it or inside it is not", () => {
  // From the street (+z, low): the front house stands before the back one.
  const pose: IslesCameraPose = {
    x: 0,
    z: 2,
    distance: 30,
    azimuth: 0,
    elevation: 0.15,
  };
  // The back house's label, low behind the front house: hidden by it.
  expect(islesBehind(buildings, pose, "front", { x: 0, y: 2, z: 0 })).toBe(
    true,
  );
  // A label in front of the front house, or high above it, is seen.
  expect(islesBehind(buildings, pose, "front", { x: 0, y: 2, z: 8 })).toBe(
    false,
  );
  expect(islesBehind(buildings, pose, "front", { x: 0, y: 40, z: 0 })).toBe(
    false,
  );
  // A label inside the open building is its own.
  expect(islesBehind(buildings, pose, "front", { x: 0, y: 2, z: 4 })).toBe(
    false,
  );
  // A building it doesn't know hides nothing.
  expect(islesBehind(buildings, pose, "none", { x: 0, y: 2, z: 0 })).toBe(
    false,
  );
});

test("close up an office keeps its roof: a press lands on it, not on the agent inside", () => {
  const office = { ...back, tower: 3 };
  const ray = down(0, 0.2);
  const open = { ...none, open: true };
  expect(islesShapePick([office, agent], buildings, ray, open)).toBe(office);
  // Opened in place it has no walls left to cover its agents.
  expect(islesShapePick([office, agent], new Map(), ray, open)).toBe(agent);
});
