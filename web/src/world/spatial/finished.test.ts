import { expect, test } from "bun:test";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { WorldObject } from "../worldObject";
import {
  nextTownFinished,
  PageWaitingFeed,
  TownFinishedTracker,
  withTownFinished,
} from "./finished";

const statuses = (entries: Record<string, string>) =>
  new Map(Object.entries(entries));
const agents = (entries: Record<string, string>) =>
  Object.entries(entries).map(([key, semanticStatus]) => ({
    key,
    semanticStatus: semanticStatus as "working",
  }));

test("an agent that goes from working to idle has finished", () => {
  const step = nextTownFinished(
    statuses({ a: "working", b: "blocked", c: "idle" }),
    agents({ a: "idle", b: "idle", c: "idle" }),
    new Set(),
  );
  expect(step.started).toEqual(["a", "b"]);
  expect([...step.finished]).toEqual(["a", "b"]);
});

test("a finished agent stops being finished when it works again or leaves", () => {
  const step = nextTownFinished(
    statuses({ a: "idle", b: "idle" }),
    agents({ a: "working" }),
    new Set(["a", "b"]),
  );
  expect(step.started).toEqual([]);
  expect([...step.finished]).toEqual([]);
});

test("an agent idle from the start has not finished anything", () => {
  const current = new Set<string>();
  const step = nextTownFinished(new Map(), agents({ a: "idle" }), current);
  expect(step.finished).toBe(current);
});

test("Town presents unchecked finishes as done and checked ones as idle", () => {
  const agent = (key: string, semanticStatus: string) => ({
    key,
    semanticStatus,
    roomKey: "room",
    currentPaneRef: { connectionId: "synthetic", nativeId: key },
  });
  const office = {
    rooms: [{ roomAgents: [agent("a", "idle"), agent("b", "done")] }],
    receptions: [],
    barAgents: [],
    roster: [
      { roomKey: "room", agent: agent("a", "idle") },
      { roomKey: "room", agent: agent("b", "done") },
      { roomKey: "room", agent: agent("c", "idle") },
    ],
  } as unknown as HerdrOfficeProjection;
  const presented = withTownFinished(office, new Set(["a"]), new Set(["b"]));
  expect(presented.roster.map(({ agent }) => agent.semanticStatus)).toEqual([
    "done",
    "idle",
    "idle",
  ]);
  expect(
    presented.rooms[0]!.roomAgents.map((agent) => agent.semanticStatus),
  ).toEqual(["done", "idle"]);
  expect(withTownFinished(office, new Set(), new Set())).toBe(office);
});

test("a check also applies to a finish Town inferred, wherever it was made", () => {
  const agent = (key: string, semanticStatus: string) => ({
    key,
    semanticStatus,
    roomKey: "room",
    currentPaneRef: { connectionId: "synthetic", nativeId: key },
  });
  const office = {
    rooms: [],
    receptions: [],
    barAgents: [],
    roster: [
      { roomKey: "room", agent: agent("a", "idle") },
      { roomKey: "room", agent: agent("b", "done") },
    ],
  } as unknown as HerdrOfficeProjection;
  // Both finished while Town watched; both are checked.
  const presented = withTownFinished(
    office,
    new Set(["a", "b"]),
    new Set(["a", "b"]),
  );
  expect(presented.roster.map(({ agent }) => agent.semanticStatus)).toEqual([
    "idle",
    "idle",
  ]);
});

/** An aggregate World holding these agents: key → status or [status, stale]. */
const worldOf = (entries: Record<string, string | [string, boolean]>) =>
  ({
    leaves: Object.entries(entries).map(([id, value]) => {
      const [status, stale] = Array.isArray(value) ? value : [value, false];
      return { kind: "agent", id, status, stale };
    }),
  }) as unknown as WorldObject;

const freshFeed = () =>
  new PageWaitingFeed(new TownFinishedTracker(), {
    blocked: new Map(),
    done: new Map(),
  });

test("Board sees a finish Town observed before the switch (#787)", () => {
  const tracker = new TownFinishedTracker();
  // Town is open while the agent works, then closes; Board opens on it idle.
  tracker.observe(agents({ a: "working" }));
  tracker.observe(agents({ a: "idle" }));
  expect([...tracker.get()]).toEqual(["a"]);
  // The same tracker, fed again, keeps it.
  tracker.observe(agents({ a: "idle" }));
  expect([...tracker.get()]).toEqual(["a"]);
});

test("the page observes every agent the World has, whatever a view shows", () => {
  const feed = freshFeed();
  // Town presents one room and the Hosts filter hides another host: the
  // aggregate still has both agents, so both finishes are seen.
  feed.feed(worldOf({ a: "working", hidden: "working" }), 100);
  feed.feed(worldOf({ a: "idle", hidden: "idle" }), 200);
  expect([...feed.tracker.get()].sort()).toEqual(["a", "hidden"]);
  // A finish stays until the World no longer has the agent.
  feed.feed(worldOf({ a: "idle" }), 300);
  expect([...feed.tracker.get()]).toEqual(["a"]);
});

test("waiting starts when an agent is first seen blocked or finished", () => {
  const feed = freshFeed();
  feed.feed(worldOf({ a: "blocked", b: "working", c: ["blocked", true] }), 100);
  expect([...feed.since.blocked]).toEqual([["a", 100]]);
  // Still blocked later: the time it started is kept.
  feed.feed(worldOf({ a: "blocked", b: "idle", c: ["blocked", true] }), 200);
  expect([...feed.since.blocked]).toEqual([["a", 100]]);
  expect([...feed.since.done]).toEqual([["b", 200]]);
  // No longer blocked, or gone: forgotten.
  feed.feed(worldOf({ a: "working" }), 300);
  expect(feed.since.blocked.size).toBe(0);
  expect(feed.since.done.size).toBe(0);
});

test("every view may hand over the same World: it is observed once", () => {
  const feed = freshFeed();
  const world = worldOf({ a: "blocked" });
  feed.feed(world, 100);
  feed.since.blocked.clear();
  feed.feed(world, 200);
  expect(feed.since.blocked.size).toBe(0);
  feed.feed(worldOf({ a: "blocked" }), 300);
  expect([...feed.since.blocked]).toEqual([["a", 300]]);
});
