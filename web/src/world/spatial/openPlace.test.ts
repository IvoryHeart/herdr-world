import { afterEach, expect, test } from "bun:test";
import { TownInPlaceState } from "./inPlace";
import { openPlace } from "./openPlace";

type Place = { key: string; upper: boolean };
const tower: Place = { key: "observatory", upper: true };
const shed: Place = { key: "post", upper: false };
const view = () => new TownInPlaceState<Place>((place) => place.upper);

afterEach(() => openPlace.set(null));

test("the view on screen keeps the shared open place: place, level, targets and card", () => {
  const town = view();
  town.enter(tower, { from: "sign", target: "desk" });
  // Not shown yet: nothing is shared.
  expect(openPlace.get()).toBeNull();
  town.share(true);
  town.stepTo(2, "floor-2");
  town.showCard("book");
  expect(openPlace.get()).toEqual({
    key: "observatory",
    level: 2,
    target: "floor-2",
    first: "desk",
    card: "book",
  });
  // Leaving while shown leaves nothing open for the next view.
  town.stepTo(0);
  expect(openPlace.get()).toBeNull();
});

test("a closing view folds its places without clearing the one the next view opens", () => {
  const town = view();
  town.share(true);
  town.enter(tower, {
    from: "sign",
    level: 2,
    target: "floor-2",
    card: "book",
  });
  town.share(false);
  town.stepTo(0);
  expect(openPlace.get()?.key).toBe("observatory");

  const world = view();
  // Not shown yet, or another place: no resume.
  expect(world.resume(tower)).toBe(false);
  world.share(true);
  expect(world.resume(shed)).toBe(false);
  expect(world.resume(tower)).toBe(true);
  expect(world.open).toMatchObject({
    place: tower,
    level: 2,
    target: "floor-2",
    first: null,
    card: "book",
    from: "view",
  });
  expect(world.shown).toBe(tower);
  // Once open, the view keeps its own place.
  expect(world.resume(tower)).toBe(false);
});

test("a second level resumes at the first where the place has none", () => {
  openPlace.set({
    key: "post",
    level: 2,
    target: "floor-2",
    first: "trolley",
    card: "letter",
  });
  const world = view();
  world.share(true);
  expect(world.resume(shed)).toBe(true);
  expect(world.open).toMatchObject({
    level: 1,
    target: "trolley",
    first: "trolley",
    card: null,
  });
  expect(openPlace.get()).toEqual({
    key: "post",
    level: 1,
    target: "trolley",
    first: "trolley",
    card: null,
  });
});
