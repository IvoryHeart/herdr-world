import { expect, test } from "bun:test";
import { islesOrderTarget } from "./islesOrderTarget";
import type { IslesTarget } from "./islesTargets";

const target = (kind: IslesTarget["kind"], more: Partial<IslesTarget> = {}) =>
  ({
    key: `${kind}:x`,
    kind,
    island: "home",
    name: "x",
    text: "x",
    x: 0,
    y: 0,
    z: 0,
    radius: 1,
    priority: 1,
    ...more,
  }) satisfies IslesTarget;
const trucks = [
  { key: "pr-12", ref: "example/shop#12", why: "its checks fail" },
];

test("each thing on the islands is ordered as what it is; the ground orders nothing", () => {
  const of = (one: IslesTarget | null) => islesOrderTarget(one, trucks);
  expect(of(target("house", { plot: "r1" }))).toEqual({
    kind: "room",
    key: "r1",
  });
  expect(of(target("seat", { plot: "r1" }))).toEqual({
    kind: "room",
    key: "r1",
  });
  expect(of(target("desk", { item: "d1", plot: "r1" }))).toEqual({
    kind: "desk",
    key: "d1",
  });
  expect(of(target("agent", { agent: "a1" }))).toEqual({
    kind: "agent",
    key: "a1",
  });
  expect(of(target("truck", { item: "pr-12" }))).toEqual({
    kind: "pullRequest",
    ref: "example/shop#12",
    why: "its checks fail",
  });
  // A truck that has left the yard since is no pull request now.
  expect(of(target("truck", { item: "pr-9" }))).toBeNull();
  expect(of(target("stop"))).toEqual({ kind: "bin" });
  expect(of(target("island"))).toBeNull();
  // A robot takes no message, and nobody moves to one.
  expect(of(target("robot", { item: "check:shop" }))).toBeNull();
  expect(of(target("place", { plot: "library" }))).toBeNull();
  expect(of(null)).toBeNull();
});
