import { expect, test } from "bun:test";
import { Ray, Vector3 } from "three";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import { setMakeRoom } from "../spatial/play/shownAt";
import { houseSize } from "./islesPlaces";
import { islesRoomOnGround } from "./islesRoomAnswers";

test("the ground lit round a room takes a drop as the room does, and none beyond it", () => {
  const { layout } = sceneOf([{ name: "local", rooms: [["idle"], ["idle"]] }]);
  const island = layout.islands[0]!;
  const plot = island.plots.find(({ kind }) => kind !== "civic")!;
  const { w } = houseSize(plot);
  const at = (dx: number) =>
    islesRoomOnGround(
      layout,
      new Ray(
        new Vector3(island.x + plot.x + dx, 50, island.z + plot.z),
        new Vector3(0, -1, 0),
      ),
    );
  expect(at(0)).toBe(plot.key);
  expect(at(-w / 2 - 0.5)).toBe(plot.key);
  expect(at(-w / 2 - 0.6)).not.toBe(plot.key);
});

test("a room open in place takes a drop on the whole of its drawn floor", () => {
  const { layout } = sceneOf([{ name: "local", rooms: [["idle"], ["idle"]] }]);
  const island = layout.islands[0]!;
  const plot = island.plots.find(({ kind }) => kind !== "civic")!;
  const spot = { x: island.x + plot.x, z: island.z + plot.z };
  // Its floor is drawn twenty metres aside and twelve wide.
  const floor = {
    x0: spot.x + 14,
    x1: spot.x + 26,
    z0: spot.z - 4,
    z1: spot.z + 4,
  };
  const its = (at: { x: number; z: number }) =>
    Math.hypot(at.x - spot.x, at.z - spot.z) < 0.01;
  setMakeRoom(
    Object.assign(
      (at: { x: number; z: number }) =>
        its(at) ? { x: spot.x + 20, z: spot.z } : at,
      { floor: (at: { x: number; z: number }) => (its(at) ? floor : null) },
    ),
  );
  try {
    const at = (x: number) =>
      islesRoomOnGround(
        layout,
        new Ray(new Vector3(x, 50, spot.z), new Vector3(0, -1, 0)),
      );
    expect(at(floor.x0 + 0.1)).toBe(plot.key);
    expect(at(floor.x1 - 0.1)).toBe(plot.key);
    expect(at(floor.x1 + 0.2)).not.toBe(plot.key);
    expect(at(spot.x)).not.toBe(plot.key);
  } finally {
    setMakeRoom(null);
  }
});
