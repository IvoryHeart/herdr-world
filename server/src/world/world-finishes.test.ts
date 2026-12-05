import { expect, test } from "bun:test";
import { deskKey } from "../../../shared/deskState";
import { WorldFinishes, type TurnStore } from "./world-finishes";
import type { AgentTurn } from "../storage/agent-turns";
import { CoreMirror } from "../herdr-core/mirror";
import { CoreFirstSight, coreTopology } from "../herdr-core/topology";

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

/** World's saved turns, in memory: what a restart reads back. */
function turnStore(seated: (terminal: string) => boolean = () => true) {
  const rows = new Map<string, AgentTurn>();
  const writes: { terminal_id: string; turn: AgentTurn | null }[][] = [];
  const store: TurnStore = {
    saved: () => [...rows.values()],
    save: async ({ turns }) => {
      writes.push(turns);
      const unseated: string[] = [];
      for (const { terminal_id, turn } of turns)
        if (!turn) rows.delete(terminal_id);
        else if (seated(terminal_id)) rows.set(terminal_id, turn);
        else unseated.push(terminal_id);
      return unseated;
    },
  };
  return { store, rows, writes };
}
const core = (status: string, occupant = "one", terminal = "terminal-a") => ({
  ...pane(status, terminal),
  core_occupant_fingerprint: occupant,
  core_program: `program-${occupant}`,
});

test("a restart keeps a herdr-core agent's finish and waiting start for the same program", async () => {
  const { store, rows } = turnStore();
  const before = new WorldFinishes(undefined, store);
  before.observe(
    "alpha",
    2,
    [core("working"), core("working", "two", "terminal-b")],
    10,
  );
  before.observe(
    "alpha",
    2,
    [core("idle"), core("blocked", "two", "terminal-b")],
    20,
  );
  await before.settled();
  expect([...rows.keys()].sort()).toEqual(["terminal-a", "terminal-b"]);

  // World restarts: its connection generations start again.
  const after = new WorldFinishes(undefined, store);
  // Nothing is published until a read at the new generation takes it over.
  expect(after.finish(key(1))).toBeNull();
  after.observe(
    "alpha",
    1,
    [core("idle"), core("blocked", "two", "terminal-b")],
    30,
  );
  expect(after.finish(key(1))).toMatchObject({ at: 20, reviewed: false });
  expect(after.waitingSince(key(1, "terminal-b"))).toBe(20);
  // Reviewing the finish settles it: its saved turn is deleted.
  expect(after.review(identity(1), after.finish(key(1))!.stop, true)).toBe(
    true,
  );
  await after.settled();
  expect([...rows.keys()]).toEqual(["terminal-b"]);
  const again = new WorldFinishes(undefined, store);
  again.observe("alpha", 1, [core("idle")], 40);
  expect(finishedAt(again, key(1))).toBeNull();
});

test("a turn saved while working finishes at the first read after a restart that shows it idle", async () => {
  const { store } = turnStore();
  const before = new WorldFinishes(undefined, store);
  before.observe("alpha", 2, [core("working")], 10);
  await before.settled();
  const after = new WorldFinishes(undefined, store);
  after.observe("alpha", 1, [core("idle")], 30);
  expect(finishedAt(after, key(1))).toBe(30);
});

test("another program at the address after a restart starts afresh and clears the saved turn", async () => {
  const { store, rows } = turnStore();
  const before = new WorldFinishes(undefined, store);
  before.observe("alpha", 2, [core("working")], 10);
  before.observe("alpha", 2, [core("idle")], 20);
  await before.settled();
  const after = new WorldFinishes(undefined, store);
  after.observe("alpha", 1, [core("idle", "other")], 30);
  expect(finishedAt(after, key(1))).toBeNull();
  await after.settled();
  expect(rows.size).toBe(0);
});

test("a reconnect carries a herdr-core turn to the next generation; a turn no read takes over is dropped at the one after", async () => {
  const { store, rows } = turnStore();
  const finishes = new WorldFinishes(undefined, store);
  finishes.observe("alpha", 2, [core("working")], 10);
  finishes.observe("alpha", 2, [core("idle")], 20);
  finishes.observe("alpha", 3, [core("idle")], 30);
  expect(finishedAt(finishes, key(3))).toBe(20);
  // Generation 4 does not show it; generation 5 drops it.
  finishes.observe("alpha", 4, [], 40);
  await finishes.settled();
  expect(rows.size).toBe(1);
  finishes.observe("alpha", 5, [core("idle")], 50);
  expect(finishedAt(finishes, key(5))).toBeNull();
  await finishes.settled();
  expect(rows.size).toBe(0);
});

test("a Herdr TUI agent's turn is never saved", async () => {
  const { store, writes } = turnStore();
  const finishes = new WorldFinishes(undefined, store);
  finishes.observe("alpha", 2, [pane("working")], 10);
  finishes.observe("alpha", 2, [pane("idle")], 20);
  await finishes.settled();
  expect(writes).toEqual([]);
});

test("a turn whose agent World has not seated yet is saved with a later read", async () => {
  let seated = false;
  const { store, rows, writes } = turnStore(() => seated);
  const finishes = new WorldFinishes(undefined, store);
  finishes.observe("alpha", 2, [core("working")], 10);
  await finishes.settled();
  expect(rows.size).toBe(0);
  seated = true;
  // An unchanged read sends it again.
  finishes.observe("alpha", 2, [core("working")], 20);
  await finishes.settled();
  expect(rows.get("terminal-a")).toMatchObject({ status: "working" });
  expect(writes).toHaveLength(2);
  // Once saved, an unchanged read writes nothing.
  finishes.observe("alpha", 2, [core("working")], 30);
  await finishes.settled();
  expect(writes).toHaveLength(2);
});

/**
 * One World start's reads of a herdr-core host, through the real mirror,
 * first sight and topology (herdr-core/runtime.ts): a restart is a fresh
 * one, whose mirror numbers occupancy afresh and whose first sight takes
 * every turn already ended as seen.
 */
function coreReads() {
  const mirror = new CoreMirror();
  const firstSight = new CoreFirstSight();
  let seq = 0;
  return (records: Record<string, unknown>[]) => {
    const terminals = records.map((fields) => ({
      labels: {},
      argv: ["claude"],
      state: "live",
      ...fields,
    }));
    firstSight.observe("core-a", terminals);
    expect(mirror.baseline(++seq, terminals)).toBe(true);
    return coreTopology(mirror.terminals(), "box", {
      coreId: "core-a",
      occupancy: (address) => mirror.occupancy(address),
      firstSight,
      now: 0,
    }).panes as Record<string, unknown>[];
  };
}
const agent = (address: string, state: string, turn: number) => ({
  address,
  pid: Number(address.slice(1)) + 100,
  status: { state, app: "claude" },
  turn,
});

test("a restart keeps finishes and waiting starts through a fresh core mirror, after terminals come and go", async () => {
  const { store } = turnStore();
  const before = new WorldFinishes(undefined, store);
  const read = coreReads();
  before.observe(
    "alpha",
    2,
    read([
      agent("t1", "working", 1),
      agent("t2", "working", 1),
      agent("t3", "working", 1),
    ]),
    10,
  );
  // t2's turn ends between two reads: herdr-core reports it done.
  const later = read([
    agent("t1", "working", 1),
    agent("t2", "done", 2),
    agent("t3", "blocked", 1),
  ]);
  expect(later.map((pane) => pane.agent_status)).toEqual([
    "working",
    "done",
    "blocked",
  ]);
  before.observe("alpha", 2, later, 20);
  // t1 is removed; its turn is the mirror's, not the saved programs'.
  before.observe(
    "alpha",
    2,
    read([agent("t2", "done", 2), agent("t3", "blocked", 1)]),
    30,
  );
  expect(finishedAt(before, key(2, "t2"))).toBe(20);
  expect(before.waitingSince(key(2, "t3"))).toBe(20);
  await before.settled();

  // World restarts over the same t2 and t3: the fresh mirror numbers their
  // occupancy afresh, and first sight reads t2's ended turn idle.
  const after = new WorldFinishes(undefined, store);
  const panes = coreReads()([
    agent("t2", "done", 2),
    agent("t3", "blocked", 1),
  ]);
  expect(panes.map((pane) => pane.agent_status)).toEqual(["idle", "blocked"]);
  after.observe("alpha", 1, panes, 100);
  expect(finishedAt(after, key(1, "t2"))).toBe(20);
  expect(after.waitingSince(key(1, "t3"))).toBe(20);
  // Another program in t2 (a new pid) is not the one that finished.
  const other = new WorldFinishes(undefined, store);
  other.observe(
    "alpha",
    1,
    coreReads()([{ ...agent("t2", "done", 2), pid: 999 }]),
    110,
  );
  expect(finishedAt(other, key(1, "t2"))).toBeNull();
});
