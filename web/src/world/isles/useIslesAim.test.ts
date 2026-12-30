import { expect, test } from "bun:test";
import type { IslesTarget } from "./islesTargets";
import { islesPlaceTap } from "./useIslesAim";

const target = (kind: IslesTarget["kind"], key: string, plot?: string) =>
  ({ kind, key, ...(plot ? { plot } : {}) }) as IslesTarget;
const open = (key: string) => ({ place: { key } });

test("with no place open every press is the world's, as before (owner try 6, item 10)", () => {
  expect(islesPlaceTap(null, null)).toBe("keep");
  expect(islesPlaceTap(target("place", "place:library", "library"), null)).toBe(
    "keep",
  );
});

test("while a place is open, a press on it or on nothing is the place's own, the Shipyard's piers included", () => {
  const library = open("library");
  expect(islesPlaceTap(null, library)).toBe("place");
  expect(
    islesPlaceTap(target("place", "place:library", "library"), library),
  ).toBe("place");
  expect(islesPlaceTap(target("pier", "pier:alpha"), open("shipyard"))).toBe(
    "place",
  );
});

test("while a place is open, a desk, agent, seat or robot opens over it, and anything else closes it first", () => {
  const library = open("library");
  for (const kind of ["agent", "desk", "seat", "robot"] as const)
    expect(islesPlaceTap(target(kind, `${kind}:a`, "room-a"), library)).toBe(
      "keep",
    );
  for (const hit of [
    target("place", "place:observatory", "observatory"),
    target("house", "house:room-a", "room-a"),
    target("stop", "stop:home"),
    target("truck", "truck:t1"),
    // A pier is another building's while the Library is open.
    target("pier", "pier:alpha"),
  ])
    expect({ key: hit.key, tap: islesPlaceTap(hit, library) }).toEqual({
      key: hit.key,
      tap: "leave",
    });
});

test("a press on an agent, desk or free seat of the open office reaches it; one on the office's own floor stays the office's", () => {
  const office = open("room-a");
  for (const kind of ["agent", "desk", "seat"] as const)
    expect({
      kind,
      tap: islesPlaceTap(target(kind, `${kind}:a`, "room-a"), office),
    }).toEqual({ kind, tap: "keep" });
  expect(islesPlaceTap(target("house", "house:room-a", "room-a"), office)).toBe(
    "place",
  );
  // Control: the house beside it is another building.
  expect(islesPlaceTap(target("house", "house:room-b", "room-b"), office)).toBe(
    "leave",
  );
});
