import { describe, expect, test } from "bun:test";
import {
  type PlacedAgent,
  placeIslandAgents,
  RECEPTION_QUEUE_SLOTS,
  restsInLounge,
  waitsAtReception,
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

/** Gives each listed agent its place in World's reception order. */
const ordered = (agents: PlacedAgent[], keys: string[]) =>
  agents.map((each) =>
    keys.includes(each.key)
      ? { ...each, receptionOrder: keys.indexOf(each.key) }
      : each,
  );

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
  test("the queue is blocked in World's order, then asking, then finished", () => {
    const places = placeIslandAgents(
      ordered(
        [
          agent("done-a", "done"),
          agent("ask", "working", { asking: true }),
          agent("late", "blocked"),
          agent("early", "blocked"),
        ],
        ["early", "late", "done-a"],
      ),
      { held: NONE, loungeSpots: () => 0 },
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
      agent(`b${String(i).padStart(2, "0")}`, "blocked", { receptionOrder: i }),
    );
    const places = placeIslandAgents(agents, {
      held: NONE,
      loungeSpots: () => 0,
    });
    expect(places.overflow.get("home")).toBe(3);
    // The first in World's order fill the queue; the rest wait at their desks.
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
        loungeSpots: () => 9,
      },
    );
    for (const key of ["pinned", "fuel", "held", "stale", "work"])
      expect(places.byAgent.get(key)).toEqual({ kind: "desk", cue: null });
    expect(places.overflow.size).toBe(0);
  });

  test("the same agents place the same way", () => {
    const agents = [
      agent("x", "blocked"),
      agent("y", "blocked"),
      agent("z", "idle"),
    ];
    const options = {
      held: NONE,
      loungeSpots: () => 1,
    };
    const first = placeIslandAgents(agents, options);
    const second = placeIslandAgents([...agents].reverse(), options);
    expect([...second.byAgent].sort()).toEqual([...first.byAgent].sort());
    // Without World's order, the key decides.
    expect(first.byAgent.get("x")).toEqual({ kind: "queue", slot: 0 });
  });
});
