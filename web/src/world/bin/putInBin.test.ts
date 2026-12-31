import { expect, test } from "bun:test";
import type { WorldObjectNode } from "../worldObject";
import { binnableAgent } from "./putInBin";

const agent = (over: Partial<Record<string, unknown>>) =>
  ({
    kind: "agent",
    stale: false,
    actionable: false,
    ...over,
  }) as unknown as WorldObjectNode;

test("every view bins the same agents: a live Herdr one, and a live herdr-core one World starts (owner try 5)", () => {
  expect(binnableAgent(agent({ actionable: true }))).toBe(true);
  // A newly started agent runs on herdr-core: never actionable, but World
  // controls it (coreControl), so it goes in the bin like Town's drop.
  expect(
    binnableAgent(agent({ coreControl: true, viewOnly: "core agent" })),
  ).toBe(true);
  expect(binnableAgent(agent({ actionable: true, stale: true }))).toBe(false);
  expect(binnableAgent(agent({ viewOnly: "seen only" }))).toBe(false);
  expect(binnableAgent(agent({ kind: "terminal", actionable: true }))).toBe(
    false,
  );
  expect(binnableAgent(undefined)).toBe(false);
});
