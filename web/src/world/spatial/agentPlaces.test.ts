import { describe, expect, test } from "bun:test";
import {
  keepSince,
  type PlacedAgent,
  placeIslandAgents,
  RECEPTION_QUEUE_SLOTS,
  restsInLounge,
  waitsAtReception,
  type WaitingSince,
} from "./agentPlaces";

const agent = (
  key: string,
  status: string,
  extra: Partial<PlacedAgent> = {},
): PlacedAgent => ({
  key,
  island: "home",
  status,
  asking: false,
  outOfFuel: false,
  pinnedDesk: false,
  stale: false,
  ...extra,
});

const since = (
  blocked: Record<string, number> = {},
  done: Record<string, number> = {},
): WaitingSince => ({
  blocked: new Map(Object.entries(blocked)),
  done: new Map(Object.entries(done)),
});

const NONE = new Set<string>();

describe("who waits at reception", () => {
  test("blocked, asking and finished agents wait; the filter and a summons keep them seated", () => {
    const free = { held: false, summoned: false };
    expect(waitsAtReception("blocked", false, free)).toBe(true);
    expect(waitsAtReception("done", false, free)).toBe(true);
    expect(waitsAtReception("working", true, free)).toBe(true);
    expect(waitsAtReception("working", false, free)).toBe(false);
    expect(waitsAtReception("idle", false, free)).toBe(false);
    expect(
      waitsAtReception("blocked", false, { held: true, summoned: false }),
    ).toBe(false);
    expect(
      waitsAtReception("blocked", false, { held: false, summoned: true }),
    ).toBe(false);
    // A question still waits for the user after a summons.
    expect(
      waitsAtReception("blocked", true, { held: false, summoned: true }),
    ).toBe(true);
  });

  test("only idle agents with nothing holding them rest in the lounge", () => {
    const free = { summoned: false, asking: false, pinnedDesk: false };
    expect(restsInLounge("idle", false, free)).toBe(true);
    expect(restsInLounge("working", false, free)).toBe(false);
    expect(restsInLounge("idle", true, free)).toBe(false);
    expect(restsInLounge("idle", false, { ...free, pinnedDesk: true })).toBe(
      false,
    );
    expect(restsInLounge("idle", false, { ...free, summoned: true })).toBe(
      false,
    );
  });
});

describe("placing agents on islands", () => {
  test("the queue is blocked oldest first, then asking, then finished", () => {
    const places = placeIslandAgents(
      [
        agent("done-a", "done"),
        agent("ask", "working", { asking: true }),
        agent("late", "blocked"),
        agent("early", "blocked"),
      ],
      {
        held: NONE,
        since: since({ late: 20, early: 10 }, { "done-a": 5 }),
        loungeSpots: () => 0,
      },
    );
    const slot = (key: string) => places.byAgent.get(key);
    expect(slot("early")).toEqual({ kind: "queue", slot: 0 });
    expect(slot("late")).toEqual({ kind: "queue", slot: 1 });
    expect(slot("ask")).toEqual({ kind: "queue", slot: 2 });
    expect(slot("done-a")).toEqual({ kind: "queue", slot: 3 });
    expect(places.overflow.size).toBe(0);
  });

  test("past the queue, waiting agents stay seated and the reception counts them exactly", () => {
    const agents = Array.from({ length: RECEPTION_QUEUE_SLOTS + 3 }, (_, i) =>
      agent(`b${String(i).padStart(2, "0")}`, "blocked"),
    );
    const blocked = Object.fromEntries(agents.map(({ key }, i) => [key, i]));
    const places = placeIslandAgents(agents, {
      held: NONE,
      since: since(blocked),
      loungeSpots: () => 0,
    });
    expect(places.overflow.get("home")).toBe(3);
    // The oldest fill the queue; the newest wait at their desks.
    expect(places.byAgent.get("b00")).toEqual({ kind: "queue", slot: 0 });
    expect(places.byAgent.get("b12")).toEqual({ kind: "desk", cue: "waiting" });
  });

  test("each island has its own reception and lounge", () => {
    const places = placeIslandAgents(
      [
        agent("a", "blocked", { island: "one" }),
        agent("b", "blocked", { island: "two" }),
        agent("c", "idle", { island: "one" }),
        agent("d", "idle", { island: "one" }),
        agent("e", "idle", { island: "two" }),
      ],
      {
        held: NONE,
        since: since({ a: 1, b: 2 }),
        loungeSpots: (island) => (island === "one" ? 1 : 3),
      },
    );
    expect(places.byAgent.get("a")).toEqual({ kind: "queue", slot: 0 });
    expect(places.byAgent.get("b")).toEqual({ kind: "queue", slot: 0 });
    expect(places.byAgent.get("c")).toEqual({ kind: "lounge", spot: 0 });
    // No lounge spot free: seated with the idle cue.
    expect(places.byAgent.get("d")).toEqual({ kind: "desk", cue: "idle" });
    expect(places.byAgent.get("e")).toEqual({ kind: "lounge", spot: 0 });
  });

  test("pinned desks, out-of-fuel, held, stale and working agents stay seated", () => {
    const places = placeIslandAgents(
      [
        agent("pinned", "idle", { pinnedDesk: true }),
        agent("fuel", "idle", { outOfFuel: true }),
        agent("held", "blocked"),
        agent("stale", "blocked", { stale: true }),
        agent("work", "working"),
      ],
      {
        held: new Set(["held"]),
        since: since({ held: 1, stale: 1 }),
        loungeSpots: () => 9,
      },
    );
    for (const key of ["pinned", "fuel", "held", "stale", "work"])
      expect(places.byAgent.get(key)).toEqual({ kind: "desk", cue: null });
    expect(places.overflow.size).toBe(0);
  });

  test("the same agents and record place the same way", () => {
    const agents = [
      agent("x", "blocked"),
      agent("y", "blocked"),
      agent("z", "idle"),
    ];
    const options = {
      held: NONE,
      since: since({ x: 3, y: 3 }),
      loungeSpots: () => 1,
    };
    const first = placeIslandAgents(agents, options);
    const second = placeIslandAgents([...agents].reverse(), options);
    expect([...second.byAgent].sort()).toEqual([...first.byAgent].sort());
    // A tie in time falls back to the key.
    expect(first.byAgent.get("x")).toEqual({ kind: "queue", slot: 0 });
  });
});

describe("the page's waiting record", () => {
  test("starts an agent when first seen and forgets it when it stops", () => {
    const record = new Map<string, number>();
    keepSince(record, new Set(["a"]), 100);
    keepSince(record, new Set(["a", "b"]), 200);
    expect([...record]).toEqual([
      ["a", 100],
      ["b", 200],
    ]);
    keepSince(record, new Set(["b"]), 300);
    expect([...record]).toEqual([["b", 200]]);
  });
});
