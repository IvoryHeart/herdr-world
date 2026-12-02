import { expect, test } from "bun:test";
import { townInPlacePath } from "./inPlace";
import { AGENT_URGENCY_ORDER, agentUrgency } from "./urgency";

const calm = { status: "working", asking: false, seen: true, fuel: false };

test("an agent's mark: fuel over everything, then blocked, a question, an unseen finish", () => {
  expect(
    agentUrgency({ ...calm, status: "blocked", asking: true, fuel: true }),
  ).toBe("fuel");
  expect(agentUrgency({ ...calm, status: "blocked", asking: true })).toBe(
    "blocked",
  );
  expect(
    agentUrgency({ ...calm, status: "done", asking: true, seen: false }),
  ).toBe("ask");
  expect(agentUrgency({ ...calm, status: "done", seen: false })).toBe("done");
  expect(agentUrgency({ ...calm, status: "done" })).toBeNull();
  for (const status of ["working", "idle", "unknown"])
    expect(agentUrgency({ ...calm, status, seen: false })).toBeNull();
});

test("the urgency order is shared: blocked, a question, out of fuel, a finish", () => {
  expect(AGENT_URGENCY_ORDER).toEqual(["blocked", "ask", "fuel", "done"]);
});

test("an open place's path starts at the view that shows it", () => {
  const steps = [{ label: "Floor 2", level: 2 as const }];
  expect(townInPlacePath("Library", steps)).toEqual([
    { label: "Town", level: 0 },
    { label: "Library", level: 1 },
    { label: "Floor 2", level: 2 },
  ]);
  expect(townInPlacePath("Library", [], "World")[0]).toEqual({
    label: "World",
    level: 0,
  });
});
