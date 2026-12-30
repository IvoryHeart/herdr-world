import { expect, test } from "bun:test";
import { defaultShortcutBindings } from "../../../shortcutBindings";
import { type SpatialAction, spatialActionFor } from "./actions";

const action = (
  id: string,
  shortcut: SpatialAction["shortcut"],
  over: Partial<SpatialAction> = {},
): SpatialAction => ({
  id,
  label: id,
  shortcut,
  why: null,
  run: () => {},
  ...over,
});
const press = (key: string, over = {}) => ({
  key,
  code: `Key${key.toUpperCase()}`,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  shiftKey: false,
  ...over,
});
const bindings = defaultShortcutBindings("linux");

test("a key runs the action bound to it that can run now; one that can't is passed over", () => {
  const next = action("next", "town.next");
  const waits = action("waits", "town.next", { why: "Nothing needs you" });
  expect(spatialActionFor(press("n"), [waits, next], bindings)).toBe(next);
  expect(spatialActionFor(press("n"), [waits], bindings)).toBeUndefined();
  expect(spatialActionFor(press("x"), [next], bindings)).toBeUndefined();
  const remapped = { ...bindings, "town.next": ["X"] };
  expect(spatialActionFor(press("x"), [next], remapped)).toBe(next);
  expect(spatialActionFor(press("n"), [next], remapped)).toBeUndefined();
});

test("a held key runs only an action that goes on", () => {
  const held = press("n", { repeat: true });
  const next = action("next", "town.next");
  expect(spatialActionFor(held, [next], bindings)).toBeUndefined();
  const turn = { ...next, repeats: true };
  expect(spatialActionFor(held, [turn], bindings)).toBe(turn);
});
