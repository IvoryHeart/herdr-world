import { expect, test } from "bun:test";
import { personLabel, sharePerson } from "./person";

test("this World's person is its key and its title suffix", () => {
  expect(sharePerson("a1b2c3d4e5f60718", " Dev A ")).toEqual({
    world: "a1b2c3d4e5f60718",
    name: "Dev A",
  });
  expect(sharePerson("a1b2c3d4e5f60718", "")).toEqual({
    world: "a1b2c3d4e5f60718",
    name: "World a1b2c3",
  });
  expect(personLabel(sharePerson("a1b2c3d4e5f60718", "Dev A"))).toBe(
    "Dev A (World a1b2c3)",
  );
});

test("a World without a valid key has no share identity", () => {
  expect(() => sharePerson("Not A Key", "Dev A")).toThrow("no valid identity");
});
