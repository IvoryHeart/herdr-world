import { expect, test } from "bun:test";
import { IslesMovedWalks } from "./islesMovedWalks";

const agent = (
  key: string,
  roomKey: string,
  generation = 1,
  stale = false,
) => ({
  key,
  roomKey,
  stale,
  currentTerminalRef: { connectionId: "a", generation, nativeId: `t-${key}` },
});
const second = () => 1000;

test("an agent World shows in another room walks there once; the first look and a reconnect do not", () => {
  const moved = new IslesMovedWalks();
  expect(moved.update([agent("writer", "atlas")], second, 0, false)).toBe(
    false,
  );
  expect(moved.update([agent("writer", "cove")], second, 10, false)).toBe(true);
  expect(moved.walks).toEqual([
    { agentKey: "writer", from: "atlas", to: "cove", begin: 10, end: 1010 },
  ]);
  expect(moved.nextChange()).toBe(1010);
  expect(moved.update([agent("writer", "cove")], second, 500, false)).toBe(
    false,
  );
  expect(moved.update([agent("writer", "cove")], second, 1010, false)).toBe(
    true,
  );
  expect(moved.walks).toEqual([]);
  // Another generation: whoever sits there now is not known to be the same.
  moved.update([agent("writer", "atlas", 2)], second, 1020, false);
  expect(moved.walks).toEqual([]);
});

test("moved again on its way, it sets off anew; ended, it stops", () => {
  const moved = new IslesMovedWalks();
  moved.update([agent("writer", "atlas")], second, 0, false);
  moved.update([agent("writer", "cove")], second, 10, false);
  moved.update([agent("writer", "atlas")], second, 20, false);
  expect(moved.walks).toEqual([
    { agentKey: "writer", from: "cove", to: "atlas", begin: 20, end: 1020 },
  ]);
  moved.update([], second, 30, false);
  expect(moved.walks).toEqual([]);
});

test("none walks when motion is still, with no way there, or on a lost host's last word", () => {
  const moved = new IslesMovedWalks();
  moved.update([agent("writer", "atlas")], second, 0, false);
  moved.update([agent("writer", "cove")], second, 10, true);
  expect(moved.walks).toEqual([]);
  moved.update([agent("writer", "atlas")], () => null, 20, false);
  expect(moved.walks).toEqual([]);
  moved.update([agent("writer", "cove", 1, true)], second, 30, false);
  expect(moved.walks).toEqual([]);
  // Back where it was: it never left.
  moved.update([agent("writer", "atlas")], second, 40, false);
  expect(moved.walks).toEqual([]);
});
