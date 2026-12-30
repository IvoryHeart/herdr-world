import { expect, test } from "bun:test";
import { Ray, Vector3 } from "three";
import { layoutIslands } from "../spatial/islands";
import { islesEye } from "./islesCutaway";
import { islesBuildings, islesShapePick } from "./islesSight";
import type { IslesTarget } from "./islesTargets";

/*
 * A press beside a dome or a clock tower, inside the building's box but in
 * the open air, on the real home town.
 */
const layout = layoutIslands([
  { key: "home", label: "home", local: true, rooms: [{ key: "r1", desks: 2 }] },
]);
const home = layout.islands[0]!;
const buildings = islesBuildings(layout);
const none = { ghosts: new Set<string>(), open: false };
const place = (key: string) =>
  ({
    key: key === "bus-depot" ? "place:bus-depot" : `place:${key}`,
    kind: "place",
    plot: key,
  }) as IslesTarget;
/** What stands beyond a building: an agent's figure, big enough to be hit. */
const beyond = (at: Vector3) =>
  ({
    key: "agent:writer",
    kind: "agent",
    agent: "writer",
    shape: {
      x0: at.x - 0.5,
      x1: at.x + 0.5,
      y0: at.y - 0.5,
      y1: at.y + 0.5,
      z0: at.z - 0.5,
      z1: at.z + 0.5,
    },
  }) as IslesTarget;

/** A press on `spot`, seen from a camera low over the street before `key`. */
function press(key: string, spot: { x: number; y: number }, azimuth = 0) {
  const box = buildings.get(key)!;
  const middle = box.getCenter(new Vector3());
  const eye = islesEye({
    x: middle.x,
    y: spot.y,
    z: middle.z,
    distance: 24,
    azimuth,
    elevation: 0.12,
  });
  const across = { x: Math.cos(azimuth), z: -Math.sin(azimuth) };
  const to = new Vector3(
    middle.x + across.x * spot.x,
    spot.y,
    middle.z + across.z * spot.x,
  );
  const ray = new Ray(eye, to.clone().sub(eye).normalize());
  const behind = ray.at(eye.distanceTo(to) + 6, new Vector3());
  const pick = islesShapePick(
    [place(key), beyond(behind)],
    buildings,
    ray,
    none,
  );
  return { pick: pick?.key ?? null, inBox: ray.intersectsBox(box) };
}

test("beside the Observatory's dome a press goes to what is seen there; on its dome, tower or hall, to the Observatory", () => {
  // Its dome is 0.8 m either way of its middle; its hall 2.3 m.
  for (const x of [-1.7, 1.7])
    expect(press("observatory", { x, y: 4.6 })).toEqual({
      pick: "agent:writer",
      inBox: true,
    });
  for (const spot of [
    { x: 0, y: 4.6 },
    { x: 0.6, y: 3.6 },
    { x: -1.7, y: 1.8 },
    { x: 1.7, y: 1.8 },
  ])
    expect(press("observatory", spot).pick).toBe("place:observatory");
});

test("so it is from other sides, and for the University's clock tower", () => {
  for (const azimuth of [0.5, -0.5])
    expect(press("observatory", { x: 1.9, y: 4.9 }, azimuth)).toEqual({
      pick: "agent:writer",
      inBox: true,
    });
  expect(press("university", { x: 2.8, y: 6 })).toEqual({
    pick: "agent:writer",
    inBox: true,
  });
  expect(press("university", { x: 2.8, y: 1.9 }).pick).toBe("place:university");
});

test("every civic building still takes a press on its walls, wherever its island stands", () => {
  const keys = home.plots
    .filter((plot) => plot.kind === "civic" && plot.key !== "town-centre")
    .map((plot) => plot.key);
  expect(keys.length).toBeGreaterThan(4);
  for (const key of [...keys, "bus-depot"])
    expect({ key, pick: press(key, { x: 0.3, y: 1.7 }).pick }).toEqual({
      key,
      pick: `place:${key}`,
    });
});
