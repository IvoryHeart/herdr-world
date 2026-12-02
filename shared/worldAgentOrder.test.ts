import { expect, test } from "bun:test";
import {
  AGENT_ORDER_LIMITS,
  agentOrderOf,
  parseAgentOrderSetting,
  withAgentOrder,
} from "./worldAgentOrder";

test("a setting value is an order only when bounded, unique and qualified", () => {
  expect(parseAgentOrderSetting(["studio/w1:p2", "lab/p1"])).toEqual([
    "studio/w1:p2",
    "lab/p1",
  ]);
  for (const wrong of [
    "studio/p1",
    ["studio/p1", "studio/p1"],
    ["p1"],
    ["/p1"],
    ["studio/"],
    [1],
    [`studio/${"p".repeat(AGENT_ORDER_LIMITS.ref)}`],
    Array.from({ length: AGENT_ORDER_LIMITS.entries + 1 }, (_, i) => `s/${i}`),
  ])
    expect(parseAgentOrderSetting(wrong)).toBeNull();
});

test("one connection's order is read and replaced; every other one is kept", () => {
  const order = ["studio/p2", "lab/p9", "studio/p1"];
  expect(agentOrderOf(order, "studio")).toEqual(["p2", "p1"]);
  expect(agentOrderOf(order, "stud")).toEqual([]);
  expect(agentOrderOf(null, "studio")).toEqual([]);
  expect(withAgentOrder(order, "studio", ["p1", "p3", "p1"])).toEqual([
    "lab/p9",
    "studio/p1",
    "studio/p3",
  ]);
  expect(withAgentOrder(null, "lab", ["p1"])).toEqual(["lab/p1"]);
});

test("an order too long is refused, never trimmed of another connection's agents", () => {
  const full = Array.from(
    { length: AGENT_ORDER_LIMITS.entries },
    (_, i) => `lab/p${i}`,
  );
  expect(withAgentOrder(full, "studio", ["p1"])).toBeNull();
  expect(withAgentOrder([], "studio", ["p".repeat(200)])).toBeNull();
  expect(withAgentOrder(full, "lab", ["p1"])).toEqual(["lab/p1"]);
});
