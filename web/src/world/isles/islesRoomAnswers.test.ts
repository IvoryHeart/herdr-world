import { expect, test } from "bun:test";
import { Ray, Vector3 } from "three";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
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
