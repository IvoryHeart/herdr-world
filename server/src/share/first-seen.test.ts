import { expect, test } from "bun:test";
import { FirstSeen, factKey } from "./first-seen";

test("a fact ages from this World's first sight of it", () => {
  const seen = new FirstSeen();
  expect(seen.age("run", 500)).toBe(0);
  expect(seen.age("run", 700)).toBe(200);
  expect(seen.age("other", 700)).toBe(0);
});

test("a clock set back starts the wait again", () => {
  const seen = new FirstSeen();
  seen.age("run", 500);
  expect(seen.age("run", 400)).toBe(0);
  expect(seen.age("run", 450)).toBe(50);
});

test("a fact no longer shown is forgotten in its own scope only", () => {
  const seen = new FirstSeen();
  const box = factKey("box", 1);
  const other = factKey("box", 11);
  seen.age(box + factKey("run"), 0);
  seen.age(other + factKey("run"), 0);
  seen.retain(box, new Set());
  expect(seen.age(box + factKey("run"), 10)).toBe(0);
  expect(seen.age(other + factKey("run"), 10)).toBe(10);
});
