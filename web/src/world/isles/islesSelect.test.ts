import { expect, test } from "bun:test";
import { Box3, Ray, Vector3 } from "three";
import {
  islesAgentMeant,
  islesBoxed,
  islesGrabOf,
  islesSameKind,
  type IslesSightline,
} from "./islesSelect";
import type { IslesTarget } from "./islesTargets";

/*
 * Whom a box, a press and "every agent like it" reach. The camera here
 * looks straight down, ten pixels to a metre.
 */
const target = (
  kind: IslesTarget["kind"],
  key: string,
  x: number,
  z: number,
  more: Partial<IslesTarget> = {},
): IslesTarget => ({
  key: `${kind}:${key}`,
  kind,
  island: "home",
  name: key,
  text: key,
  x,
  y: 1,
  z,
  radius: 1,
  priority: 1,
  ...more,
});
const figure = (key: string, x: number, z: number, island = "home") =>
  target("agent", key, x, z, {
    agent: key,
    island,
    shape: { x0: x - 0.3, x1: x + 0.3, y0: 0, y1: 1, z0: z - 0.3, z1: z + 0.3 },
  });
const sight = (open = false): IslesSightline => ({
  project: (x, y, z) => ({ x: x * 10, y: z * 10 - y * 4, front: true }),
  rayAt: (x, y) =>
    new Ray(new Vector3(x / 10, 50, y / 10 + 0.2), new Vector3(0, -1, 0)),
  buildings: new Map([
    ["atlas", new Box3(new Vector3(4, 0, 4), new Vector3(6, 3, 6))],
  ]),
  ghosts: new Set(),
  open,
});
const targets = [
  target("house", "atlas", 5, 5, { plot: "atlas" }),
  figure("writer", 1, 1),
  figure("tester", 2, 2),
  figure("inside", 5, 5),
  figure("far", 20, 20),
  target("desk", "d1", 1, 1, { item: "d1" }),
  target("robot", "checker", 2, 1, {
    shape: { x0: 1.7, x1: 2.3, y0: 0, y1: 1, z0: 0.7, z1: 1.3 },
  }),
];
const all = [
  { x: 100, y: 100 },
  { x: 0, y: 0 },
] as const;

test("a box takes the agents in sight inside it, drawn either way", () => {
  expect(islesBoxed(targets, ...all, sight())).toEqual(["writer", "tester"]);
  // With the houses open close up, those inside are in sight too.
  expect(islesBoxed(targets, ...all, sight(true))).toEqual([
    "writer",
    "tester",
    "inside",
  ]);
  expect(
    islesBoxed(targets, { x: 0, y: 0 }, { x: 15, y: 15 }, sight()),
  ).toEqual(["writer"]);
});

test("a figure under a press says how tall it is drawn; nothing else is carried", () => {
  expect(islesGrabOf(targets[1]!, sight(), new Set(["writer"]))).toEqual({
    key: "agent:writer",
    height: 4,
    selected: true,
  });
  expect(islesGrabOf(targets[0]!, sight(), new Set())).toBeNull();
  expect(islesGrabOf(null, sight(), new Set())).toBeNull();
});

test("every agent like it is of its harness and on its island", () => {
  const agents = new Map([
    ["writer", { harness: "claude" }],
    ["tester", { harness: "codex" }],
    ["inside", { harness: "claude" }],
    ["away", { harness: "claude" }],
  ]);
  const more = [...targets, figure("away", 40, 40, "north")];
  expect(islesSameKind("inside", more, agents)).toEqual(["inside", "writer"]);
});

test("a desk means the one agent working there, a shared or empty desk nobody", () => {
  const agents = new Map([
    ["writer", { deskKey: "a" }],
    ["tester", { deskKey: "b" }],
    ["critic", { deskKey: "b" }],
  ]);
  const desk = (item: string) => target("desk", item, 0, 0, { item });
  expect(islesAgentMeant(desk("a"), agents)).toBe("writer");
  expect(islesAgentMeant(desk("b"), agents)).toBeNull();
  expect(islesAgentMeant(desk("c"), agents)).toBeNull();
  expect(islesAgentMeant(figure("critic", 0, 0), agents)).toBe("critic");
  expect(islesAgentMeant(null, agents)).toBeNull();
});

test("a figure seated in an open room is boxed where its seat is drawn", () => {
  const seated = target("agent", "seated", 1, 1, {
    agent: "seated",
    shape: {
      x0: 0.7,
      x1: 1.3,
      y0: 0,
      y1: 1,
      z0: 0.7,
      z1: 3,
      at: { x: 1, z: 1 },
    },
  });
  expect(
    islesBoxed([seated], { x: 0, y: 0 }, { x: 15, y: 12 }, sight()),
  ).toEqual(["seated"]);
});
