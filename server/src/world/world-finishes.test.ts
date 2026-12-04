import { expect, test } from "bun:test";
import { deskKey } from "../../../shared/deskState";
import { WorldFinishes } from "./world-finishes";

const pane = (status: string, terminal = "terminal-a") => ({
  pane_id: `p-${terminal}`,
  terminal_id: terminal,
  agent: "claude",
  agent_status: status,
});
const key = (generation = 2, terminal = "terminal-a") =>
  deskKey({
    connection_id: "alpha",
    connection_generation: generation,
    terminal_id: terminal,
    agent_session_fingerprint: null,
  });

test("a turn that ends after a busy read is finished until the agent works again", () => {
  const finishes = new WorldFinishes();
  finishes.observe("alpha", 2, [pane("idle")], 10);
  expect(finishes.finishedAt(key())).toBeNull();
  finishes.observe("alpha", 2, [pane("working")], 20);
  finishes.observe("alpha", 2, [pane("unknown")], 25);
  finishes.observe("alpha", 2, [pane("idle")], 30);
  expect(finishes.finishedAt(key())).toBe(30);
  // Later idle reads and reads without the agent keep the finish.
  finishes.observe("alpha", 2, [pane("idle")], 40);
  finishes.observe("alpha", 2, [], 50);
  expect(finishes.finishedAt(key())).toBe(30);
  finishes.observe("alpha", 2, [pane("blocked")], 60);
  expect(finishes.finishedAt(key())).toBeNull();
});

test("a new connection generation forgets the old one's finishes", () => {
  const finishes = new WorldFinishes();
  finishes.observe("alpha", 2, [pane("working")], 10);
  finishes.observe("alpha", 2, [pane("idle")], 20);
  finishes.observe("alpha", 3, [pane("idle")], 30);
  expect(finishes.finishedAt(key(2))).toBeNull();
  expect(finishes.finishedAt(key(3))).toBeNull();
});

test("the least recently read entries are dropped past the limit", () => {
  const finishes = new WorldFinishes(2);
  const busy = ["a", "b", "c"].map((id) => pane("working", id));
  finishes.observe("alpha", 2, busy, 10);
  finishes.observe(
    "alpha",
    2,
    ["b", "c"].map((id) => pane("idle", id)),
    20,
  );
  expect(finishes.finishedAt(key(2, "a"))).toBeNull();
  expect(finishes.finishedAt(key(2, "b"))).toBe(20);
  expect(finishes.finishedAt(key(2, "c"))).toBe(20);
});
