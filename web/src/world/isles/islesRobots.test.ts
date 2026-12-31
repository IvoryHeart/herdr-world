import { expect, test } from "bun:test";
import {
  Box3,
  Color,
  type InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Vector3,
} from "three";
import type { TownWarehouse } from "../places/warehouse/model";
import { layoutIslands } from "../spatial/islands";
import type { MachinePose } from "../spatial/machines";
import { IslesDelivery } from "./islesDelivery";
import {
  ISLES_ROBOT_LOOKS,
  type IslesRobot,
  type IslesRobotLook,
  IslesRobots,
} from "./islesRobots";
import { islesYard } from "./islesYard";
import { islesWalkGraph } from "./islesWalk";
import { islesCheckers, islesTickRest, islesTickWay } from "./useIslesRobots";

/*
 * What is drawn for a robot: one instance in its look, its lamp in its
 * state's colour, the cup where its trip has it, and a checker beside its
 * truck wherever the truck is.
 */

const PATH = [
  { x: 0, y: 1, z: 0 },
  { x: 4, y: 1, z: 0 },
];
const pose = (more: Partial<MachinePose> = {}): MachinePose => ({
  share: 0,
  heading: "still",
  carrying: null,
  cup: null,
  stopped: false,
  ...more,
});
const robot = (
  at: MachinePose,
  look: IslesRobotLook = "crate",
): IslesRobot => ({
  key: "tick",
  look,
  lamp: "idle",
  way: { path: PATH, pose: () => at },
});

const meshOf = (robots: IslesRobots, name: string) =>
  robots.group.children.find((child) => child.name === name) as
    | InstancedMesh
    | undefined;
const drawn = (robots: IslesRobots, name: string) => {
  const mesh = meshOf(robots, name);
  return mesh?.visible ? mesh.count : 0;
};
const placed = (mesh: InstancedMesh, n = 0) => {
  const matrix = new Matrix4();
  mesh.getMatrixAt(n, matrix);
  return new Vector3().setFromMatrixPosition(matrix);
};
function show(at: MachinePose, look?: IslesRobotLook) {
  const robots = new IslesRobots();
  robots.set([robot(at, look)]);
  const moving = robots.frame(0, () => null);
  return { robots, moving };
}

test("every look is one body and one lamp mesh, on the ground, agent-sized", () => {
  for (const look of ISLES_ROBOT_LOOKS) {
    const { robots, moving } = show(pose(), look);
    expect(moving).toBe(false);
    expect(robots.group.children.map((child) => child.name)).toEqual([
      `isles-robot-${look}`,
      `isles-robot-lamp-${look}`,
    ]);
    const { geometry } = meshOf(robots, `isles-robot-${look}`)!;
    const size = new Box3().setFromBufferAttribute(
      geometry.getAttribute("position") as never,
    );
    // Its wheels are many-sided: a hair over the ground.
    expect(size.min.y).toBeCloseTo(0, 2);
    expect(size.max.y).toBeGreaterThan(0.9);
    expect(size.max.y).toBeLessThan(1.2);
    robots.dispose();
  }
});

test("a robot on its trip carries the cup; delivered, it stands at the handler", () => {
  const cup = { outcome: "ok", count: 1 } as const;
  const out = show(pose({ share: 0.5, heading: "out", carrying: cup }));
  expect(out.moving).toBe(true);
  expect(drawn(out.robots, "isles-robot-cups")).toBe(1);
  const carried = placed(meshOf(out.robots, "isles-robot-cups")!);
  const at = out.robots.at("tick")!;
  // In front of it, the way it goes, over the ground.
  expect(carried.x).toBeGreaterThan(at.x + 0.1);
  expect(carried.y).toBeGreaterThan(1.2);

  const there = show(pose({ share: 1, cup }));
  // It is about to turn back.
  expect(there.moving).toBe(true);
  expect(placed(meshOf(there.robots, "isles-robot-cups")!).x).toBeCloseTo(4);
  // Short of the cup, not in it.
  expect(there.robots.at("tick")!.x).toBeLessThan(3.8);
});

test("a finding flies one flag; several runs stand as cups, three at most", () => {
  const flagged = show(pose({ cup: { outcome: "found", count: 2 } })).robots;
  expect(drawn(flagged, "isles-robot-cups")).toBe(2);
  expect(drawn(flagged, "isles-robot-flags")).toBe(1);
  const many = show(pose({ cup: { outcome: "ok", count: 40 } })).robots;
  expect(drawn(many, "isles-robot-cups")).toBe(3);
  expect(drawn(many, "isles-robot-flags")).toBe(0);
});

test("stopped, its lamp is red and it does not move", () => {
  const { robots, moving } = show(pose({ share: 0.3, stopped: true }));
  expect(moving).toBe(false);
  const lamp = new Color();
  meshOf(robots, "isles-robot-lamp-crate")!.getColorAt(0, lamp);
  expect(lamp.r).toBeGreaterThan(0.9);
  expect(lamp.g).toBeLessThan(0.1);
});

test("a mesh with nothing in it is hidden, and one that is full grows", () => {
  const robots = new IslesRobots();
  const many = Array.from({ length: 21 }, (_, n) => ({
    ...robot(pose({ share: n / 21 })),
    key: `tick${n}`,
  }));
  robots.set(many);
  robots.frame(0, () => null);
  expect(robots.count).toBe(21);
  const body = meshOf(robots, "isles-robot-crate")!;
  expect(body.count).toBe(21);
  // Those placed before it grew are where they were put.
  expect(placed(body, 3).x).toBeCloseTo(robots.at("tick3")!.x);
  robots.set([]);
  robots.frame(0, () => null);
  expect(robots.count).toBe(0);
  for (const child of robots.group.children) expect(child.visible).toBe(false);
});

/* ---------- Checkers in the yard ---------- */

const layout = layoutIslands([
  {
    key: "local",
    label: "Local",
    local: true,
    rooms: [
      { key: "a", desks: 2 },
      { key: "b", desks: 2 },
    ],
  },
]);
const parcel = (number: number, more: object = {}) => ({
  key: `pr${number}`,
  number,
  title: `Change ${number}`,
  repo: "example-org/project-1",
  bay: "waiting" as const,
  why: "waiting for CI",
  unknown: false,
  state: "waiting" as const,
  author: null,
  roles: [],
  checks: "pending" as const,
  updatedAt: 0,
  createdAt: number,
  ...more,
});
const warehouse = (parcels: object[]) =>
  ({
    status: "open",
    parcels,
    counts: {},
    stale: false,
  }) as unknown as TownWarehouse;
const yardOf = (house: TownWarehouse) => islesYard(layout, house, () => "#48c");

test("a checker for each truck in the yard with checks, none for a folded one", () => {
  const house = warehouse([
    parcel(1),
    parcel(2, { checks: "none" }),
    parcel(3, { checks: "fail" }),
    parcel(4),
  ]);
  expect(
    islesCheckers(house, yardOf(house)).map(({ item, result }) => [
      item,
      result,
    ]),
  ).toEqual([
    ["pr1", "pending"],
    ["pr3", "fail"],
  ]);
  const closed = { status: "closed", detail: "" } as TownWarehouse;
  expect(islesCheckers(closed, yardOf(closed))).toEqual([]);
});

test("a checker goes where its truck goes, and hides when the yard does", () => {
  const delivery = new IslesDelivery(
    new MeshBasicMaterial(),
    new MeshBasicMaterial(),
  );
  const checker: IslesRobot = {
    key: "checker",
    look: "crate",
    lamp: "pending",
    truck: "pr1",
  };
  const set = (bay: string, now: number) =>
    delivery.set(
      {
        layout,
        yard: yardOf(warehouse([parcel(1, { bay })])),
        harbour: null,
        robots: [checker],
      },
      now,
      false,
    );
  const beside = (now: number) => {
    const truck = delivery.truckAt("pr1", now)!;
    const at = delivery.robotAt("checker")!;
    return [at.x - truck.x, at.z - truck.z];
  };
  set("waiting", 0);
  const gap = beside(0);
  expect(delivery.robotCount).toBe(1);
  // Pending is no proof of a running job: it stands still.
  expect(delivery.frame(100, 0, true)).toBe(false);
  set("ready", 1000);
  delivery.frame(1300, 0, true);
  expect(beside(1300)[0]).toBeCloseTo(gap[0]!);
  expect(beside(1300)[1]).toBeCloseTo(gap[1]!);
  delivery.showTrucks(false);
  delivery.frame(9000, 0, true);
  expect(delivery.robotCount).toBe(0);
  delivery.dispose();
});

/* ---------- A tick's way ---------- */

test("a tick's way runs from beside its door to its handler's doorstep", () => {
  const graph = () => islesWalkGraph(layout, []);
  const way = islesTickWay(layout, graph, "a", "b")!;
  expect(way.ms).toBeGreaterThan(0);
  expect(way.stop).toBeGreaterThan(0);
  expect(way.stop).toBeLessThanOrEqual(0.5);
  // Its handler in its own room, or none: home, and nowhere to drive.
  for (const handler of ["a", null, "gone"])
    expect(islesTickWay(layout, graph, "a", handler)).toMatchObject({ ms: 0 });
  expect(islesTickWay(layout, graph, "gone", "b")).toBeNull();
});

test("a tick is named at home while it is out, and where a failed run stopped it", () => {
  const home = islesTickRest(PATH, pose());
  expect(home).toMatchObject({ at: { x: 0, z: 0 }, out: false });
  // On its way, at its handler's door, and coming back.
  for (const away of [
    pose({ share: 0.4, heading: "out" }),
    pose({ share: 1 }),
    pose({ share: 0.4, heading: "back" }),
  ]) {
    const rest = islesTickRest(PATH, away);
    expect(rest.out).toBe(true);
    expect([rest.at.x, rest.at.z]).toEqual([home.at.x, home.at.z]);
  }
  const stopped = islesTickRest(PATH, pose({ share: 0.5, stopped: true }));
  expect(stopped.out).toBe(false);
  expect(stopped.at.x).toBeGreaterThan(1);
});
