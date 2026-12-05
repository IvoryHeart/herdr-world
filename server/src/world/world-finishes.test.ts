import { expect, test } from "bun:test";
import { deskKey } from "../../../shared/deskState";
import { WorldFinishes } from "./world-finishes";

const pane = (status: string, terminal = "terminal-a") => ({
  pane_id: `p-${terminal}`,
  terminal_id: terminal,
  agent: "claude",
  agent_status: status,
});
const identity = (generation = 2, terminal = "terminal-a") => ({
  connection_id: "alpha",
  connection_generation: generation,
  terminal_id: terminal,
  agent_session_fingerprint: null,
});
const key = (generation = 2, terminal = "terminal-a") =>
  deskKey(identity(generation, terminal));
const finishedAt = (finishes: WorldFinishes, key: string) =>
  finishes.finish(key)?.at ?? null;

test("a turn that ends after a busy read is finished until the agent works again", () => {
  const finishes = new WorldFinishes();
  finishes.observe("alpha", 2, [pane("idle")], 10);
  expect(finishedAt(finishes, key())).toBeNull();
  finishes.observe("alpha", 2, [pane("working")], 20);
  finishes.observe("alpha", 2, [pane("unknown")], 25);
  finishes.observe("alpha", 2, [pane("idle")], 30);
  expect(finishedAt(finishes, key())).toBe(30);
  // Later idle reads and reads without the agent keep the finish.
  finishes.observe("alpha", 2, [pane("idle")], 40);
  finishes.observe("alpha", 2, [], 50);
  expect(finishedAt(finishes, key())).toBe(30);
  finishes.observe("alpha", 2, [pane("blocked")], 60);
  expect(finishedAt(finishes, key())).toBeNull();
});

test("a new connection generation forgets the old one's finishes", () => {
  const finishes = new WorldFinishes();
  finishes.observe("alpha", 2, [pane("working")], 10);
  finishes.observe("alpha", 2, [pane("idle")], 20);
  finishes.observe("alpha", 3, [pane("idle")], 30);
  expect(finishedAt(finishes, key(2))).toBeNull();
  expect(finishedAt(finishes, key(3))).toBeNull();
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
  expect(finishedAt(finishes, key(2, "a"))).toBeNull();
  expect(finishedAt(finishes, key(2, "b"))).toBe(20);
  expect(finishedAt(finishes, key(2, "c"))).toBe(20);
});

test("a blocked agent waits from the first read that showed it blocked", () => {
  const finishes = new WorldFinishes();
  finishes.observe("alpha", 2, [pane("working")], 10);
  expect(finishes.waitingSince(key())).toBeNull();
  finishes.observe("alpha", 2, [pane("blocked")], 20);
  finishes.observe("alpha", 2, [pane("unknown")], 25);
  finishes.observe("alpha", 2, [pane("blocked")], 30);
  expect(finishes.waitingSince(key())).toBe(20);
  finishes.observe("alpha", 2, [pane("working")], 40);
  finishes.observe("alpha", 2, [pane("blocked")], 50);
  expect(finishes.waitingSince(key())).toBe(50);
});

test("a finish is reviewed by its own stop, for the occupant that finished, until it works again", () => {
  const core = (status: string, occupant: string) => ({
    ...pane(status),
    core_occupant_fingerprint: occupant,
  });
  const finishes = new WorldFinishes();
  finishes.observe("alpha", 2, [core("working", "one")], 10);
  finishes.observe("alpha", 2, [core("idle", "one")], 20);
  const seen = finishes.finish(key())!;
  expect(seen).toMatchObject({ at: 20, reviewed: false });
  // Another stop, generation or terminal is refused.
  expect(finishes.review(identity(), 'seen:[19,"one"]', true)).toBe(false);
  expect(finishes.review(identity(3), seen.stop, true)).toBe(false);
  expect(finishes.review(identity(2, "terminal-b"), seen.stop, true)).toBe(
    false,
  );
  expect(finishes.review(identity(), seen.stop, true)).toBe(true);
  expect(finishes.finish(key())?.reviewed).toBe(true);
  // Later idle reads keep the review; a new turn ends it.
  finishes.observe("alpha", 2, [core("idle", "one")], 30);
  expect(finishes.finish(key())?.reviewed).toBe(true);
  finishes.observe("alpha", 2, [core("working", "one")], 40);
  expect(finishes.review(identity(), seen.stop, true)).toBe(false);
  finishes.observe("alpha", 2, [core("idle", "one")], 50);
  expect(finishes.finish(key())).toMatchObject({ at: 50, reviewed: false });
  // Another program at the address starts afresh: the old stop is refused.
  const before = finishes.finish(key())!.stop;
  finishes.observe("alpha", 2, [core("idle", "two")], 60);
  expect(finishedAt(finishes, key())).toBeNull();
  expect(finishes.review(identity(), before, true)).toBe(false);
});
