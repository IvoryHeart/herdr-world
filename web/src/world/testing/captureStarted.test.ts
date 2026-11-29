import { expect, test } from "bun:test";
import { captureStarted } from "./captureStarted";

test("a delayed earlier wait and its duplicate cannot release the replacement capture", async () => {
  const gate = captureStarted();
  const first = gate.expect(1);
  expect(gate.observe(1)).toBe(true);
  await first;
  const replacement = gate.expect(4);
  expect(gate.observe(1)).toBe(false);
  expect(gate.observe(3)).toBe(false);
  expect(gate.observe(4)).toBe(true);
  await replacement;
  const next = gate.expect(5);
  expect(gate.observe(4)).toBe(false);
  expect(gate.observe(5)).toBe(true);
  await next;
});
