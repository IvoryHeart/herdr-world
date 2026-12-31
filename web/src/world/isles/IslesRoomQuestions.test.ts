import { expect, test } from "bun:test";
import { islesQuestionsShown } from "./IslesRoomQuestions";
import type { IslesRoomLight } from "./islesRoofSigns";

const light = (key: string, x: number, z = 0): IslesRoomLight => ({
  key,
  island: "home",
  mark: "ask",
  agents: [key],
  x,
  y: 2,
  z,
  lifts: true,
  back: z - 1,
  end: x + 1,
});
/** Looking down, `metre` pixels to a metre, the middle of the view at 0, 0. */
const view = (metre: number, width = 1200) => ({
  size: { width, height: 800 },
  open: false,
  roofless: false,
  project: (x: number, _y: number, z: number) => ({
    x: width / 2 + x * metre,
    y: 400 + z * metre,
    front: true,
    metre,
  }),
});
const keys = (lights: IslesRoomLight[], stage = view(40)) =>
  islesQuestionsShown(lights, stage).map(({ light }) => light.key);

test("a question shows only near enough to read, on screen, three at most", () => {
  const row = [light("a", 0), light("b", 7), light("c", -7), light("d", 14)];
  expect(keys(row)).toEqual(["a", "b", "c"]);
  expect(keys(row, view(20))).toEqual([]);
  expect(keys([light("away", 40)])).toEqual([]);
});

test("none stands over another: the nearer the middle stays", () => {
  expect(keys([light("beside", 2), light("middle", 0)])).toEqual(["middle"]);
});

test("none stands under what floats over the map", () => {
  const card = { left: 400, right: 800, top: 300, bottom: 360 };
  expect(islesQuestionsShown([light("a", 0)], view(40), [card])).toEqual([]);
  const away = { ...card, left: 900, right: 1100 };
  expect(islesQuestionsShown([light("a", 0)], view(40), [away])).toHaveLength(
    1,
  );
});

test("on a phone it stays whole at the screen's side", () => {
  const [shown] = islesQuestionsShown([light("a", 4)], view(40, 390));
  expect(shown!.at.x).toBeLessThanOrEqual(390 - 116);
});

test("under the view's top edge it stands beside its lamp, whole and clear of it", () => {
  const [shown] = islesQuestionsShown([light("a", 0, -8)], view(40));
  expect(shown!.at.y).toBeGreaterThanOrEqual(76);
  expect(shown!.at.x - 116).toBeGreaterThan(600);
});
