import { expect, test } from "bun:test";
import {
  type HostHarness,
  harnessState,
  harnessSupports,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import type { WorldObject } from "../worldObject";
import { worldCollegeHost } from "../colleges";
import {
  townUniversityFloorState,
  townUniversityTower,
} from "./TownUniversityInPlace";
import {
  TOWN_UNIVERSITY_FULL,
  TOWN_UNIVERSITY_SEATS,
  TOWN_UNIVERSITY_SPOTS,
  townUniversityBox,
  townUniversityEnrolBox,
  townUniversityFloors,
  townUniversityGate,
  townUniversityHall,
  townUniversityHallBoxes,
  townUniversityPage,
  townUniversityRise,
  townUniversitySeats,
  townUniversityShape,
  townUniversityWalk,
} from "./townUniversityInside";
import { townUniversityLotBeside } from "./townUniversityLot";

const lot = townUniversityLotBeside({ x: 20, w: 14, street: 30 } as never);
type Box = { x0: number; y0: number; x1: number; y1: number };
const inside = (a: Box, b: Box) =>
  a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1;
const apart = (a: Box, b: Box) =>
  a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;

test("the hall pages its saved agents, + New agent among the spots", () => {
  expect(townUniversityPage([], 0, 6)).toEqual({
    page: 0,
    pages: 1,
    shown: [],
    previous: false,
    next: false,
  });
  const items = Array.from({ length: 13 }, (_, i) => i);
  const first = townUniversityPage(items, 0, 6);
  expect(first.shown).toEqual([0, 1, 2, 3, 4, 5]);
  expect([first.previous, first.next]).toEqual([false, true]);
  const last = townUniversityPage(items, 2, 6);
  expect(last.shown).toEqual([12]);
  expect([last.previous, last.next]).toEqual([true, false]);
  // A page past the end (a profile removed elsewhere) shows the last one.
  expect(townUniversityPage(items, 9, 6).page).toBe(2);
  expect(townUniversityPage(items, -1, 6).page).toBe(0);
  expect(TOWN_UNIVERSITY_SPOTS.phone).toBeLessThan(TOWN_UNIVERSITY_SPOTS.wide);
  expect(TOWN_UNIVERSITY_FULL).toBe(
    "64 of 64 saved agents. Remove one from its diploma to add another",
  );
});

test("the hall's spots, arrows and lift stand inside it and apart", () => {
  const hall = townUniversityHall(townUniversityBox(lot));
  for (const count of [1, 3, 6]) {
    const row = townUniversityHallBoxes(hall, count);
    expect(row.spots).toHaveLength(count);
    for (const [i, spot] of row.spots.entries()) {
      expect(inside(spot.agent, hall)).toBe(true);
      expect(inside(spot.cell, hall)).toBe(true);
      expect(apart(spot.cell, row.lift)).toBe(true);
      expect(apart(spot.cell, row.previous)).toBe(true);
      expect(apart(spot.cell, row.next)).toBe(true);
      const after = row.spots[i + 1];
      if (after) expect(apart(spot.cell, after.cell)).toBe(true);
    }
    expect(inside(row.lift, hall)).toBe(true);
    expect(row.doors.y).toBe(hall.y1);
  }
});

// Five installed harnesses, one of them made up: the tower takes whatever
// World publishes, in its order.
const FIVE = ["claude", "codex", "pi", "gemini", "zephyr"];

test("only an installed harness has a floor, bottom up, over one Other harnesses band", () => {
  const tower = { floors: FIVE, others: true };
  const box = townUniversityBox(lot);
  const rise = townUniversityRise(tower);
  expect(rise).toBeLessThan(
    townUniversityRise({ floors: [...FIVE, "kimi"], others: true }),
  );
  expect(rise).toBeGreaterThan(
    townUniversityRise({ floors: FIVE, others: false }),
  );
  const upper = { x0: box.x0, y0: box.y0 - rise, x1: box.x1, y1: box.y0 };
  const { floors, others, lift, roof } = townUniversityFloors(upper, tower);
  expect(floors.map((floor) => floor.harness)).toEqual(FIVE);
  // The band stands right above the hall, below every floor.
  expect(others).not.toBeNull();
  expect(others!.box.y1).toBe(upper.y1);
  expect(inside(others!.plaque, others!.box)).toBe(true);
  expect(apart(others!.plaque, lift)).toBe(true);
  expect(others!.box.y1 - others!.box.y0).toBeLessThan(
    floors[0]!.box.y1 - floors[0]!.box.y0,
  );
  let bottom = others!.box.y0;
  for (const floor of floors) {
    expect(floor.box.y1).toBe(bottom);
    bottom = floor.box.y0;
    expect(inside(floor.plaque, floor.box)).toBe(true);
    expect(apart(floor.plaque, lift)).toBe(true);
    for (const room of floor.rooms) {
      expect(inside(room, floor.box)).toBe(true);
      expect(apart(room, floor.plaque)).toBe(true);
      expect(apart(room, lift)).toBe(true);
    }
  }
  // The roof sits right on top of the last floor.
  expect(roof.y1).toBe(bottom);
  expect(roof.y0).toBe(upper.y0);
  const shape = townUniversityShape(lot, tower);
  expect(shape.rise).toBe(rise);
  expect(shape.door).toEqual(townUniversityGate(lot));
  // A harness that is not installed has no floor to frame.
  expect(shape.focus!("grok")).toBeNull();
  expect(shape.focus!("zephyr")).not.toBeNull();
});

test("with every harness installed there is no Other harnesses band", () => {
  const tower = { floors: FIVE, others: false };
  const box = townUniversityBox(lot);
  const rise = townUniversityRise(tower);
  const upper = { x0: box.x0, y0: box.y0 - rise, x1: box.x1, y1: box.y0 };
  const { floors, others, roof } = townUniversityFloors(upper, tower);
  expect(others).toBeNull();
  expect(floors.map((floor) => floor.harness)).toEqual(FIVE);
  expect(floors[0]!.box.y1).toBe(upper.y1);
  expect(roof.y1).toBe(floors.at(-1)!.box.y0);
});

test("a college's students sit in its lecture hall; opening on it frames its floor", () => {
  const missing = { floors: FIVE, others: true };
  const box = townUniversityBox(lot);
  const rise = townUniversityRise(missing);
  const upper = { x0: box.x0, y0: box.y0 - rise, x1: box.x1, y1: box.y0 };
  const { floors } = townUniversityFloors(upper, missing);
  const claude = floors.find((floor) => floor.harness === "claude")!;
  const seats = townUniversitySeats(claude.box);
  expect(seats).toHaveLength(TOWN_UNIVERSITY_SEATS);
  for (const [i, seat] of seats.entries()) {
    expect(inside(seat, claude.rooms![2]!)).toBe(true);
    for (const other of seats.slice(i + 1)) {
      // Seats on one bench stand apart; the front bench sits lower.
      if (other.y1 === seat.y1) expect(apart(seat, other)).toBe(true);
      else expect(other.y1).toBeGreaterThan(seat.y1);
    }
  }
  // Enrol stands in one place on every floor: the lectern, inside the
  // Lecture hall and clear of every seat, whether seats are free or full.
  for (const floor of floors.filter((f) => f.rooms)) {
    const enrol = townUniversityEnrolBox(floor.box);
    expect(inside(enrol, floor.rooms![2]!)).toBe(true);
    for (const seat of townUniversitySeats(floor.box))
      expect(apart(enrol, seat)).toBe(true);
    // The same spot relative to its floor on every floor.
    expect(enrol.x0 - floor.box.x0).toBeCloseTo(
      townUniversityEnrolBox(claude.box).x0 - claude.box.x0,
    );
    expect(enrol.y1 - floor.box.y0).toBeCloseTo(
      townUniversityEnrolBox(claude.box).y1 - claude.box.y0,
    );
  }
  // Wide: the floor and the room its diploma docks in; a phone: the floor.
  const wide = townUniversityShape(lot, missing).focus!("claude")!;
  const phone = townUniversityShape(lot, missing, true).focus!("claude")!;
  expect(phone).toEqual(claude.box);
  expect(wide.x0).toBe(claude.box.x0);
  expect(wide.x1).toBeGreaterThan(claude.box.x1);
  expect(townUniversityShape(lot, missing).focus!(null)).toBeNull();
});

test("a hired agent walks along the hall to its doors, then out to the gate", () => {
  const hall = townUniversityHall(townUniversityBox(lot));
  const row = townUniversityHallBoxes(hall, 6);
  const gate = townUniversityGate(lot);
  const walk = townUniversityWalk(row.spots[0]!.agent, row.doors, gate);
  expect(walk.turn.y).toBe(walk.from.y);
  expect(walk.to.x).toBe(walk.turn.x);
  expect(walk.to.y).toBeGreaterThan(walk.turn.y);
  // The gate is on the first street's pavement, in front of the forecourt.
  expect(gate.y).toBeLessThan(30 * 16);
  expect(gate.y).toBeGreaterThan(lot.yardY * 16);
});

const readiness = (
  over: Partial<NonNullable<HostHarness["readiness"]>> = {},
): HostHarness["readiness"] => ({
  kind: "claude",
  installed: true,
  logged_in: true,
  can_log_in: true,
  probe: {
    source: "world-harness-probe",
    state: "ok",
    reason: "complete",
    observed_at: 1,
  },
  ...over,
});
const college = (
  harness: string,
  ready: HostHarness["readiness"] = readiness(),
): HostHarness => ({
  harness,
  readiness: ready,
  state: harnessState(ready),
  supports: harnessSupports(harness),
  skills: [],
  servers: [],
});
const host = (
  id: string,
  colleges: HostHarness[],
  over: Partial<WorldHostHarnesses> = {},
): WorldHostHarnesses => ({
  connection_id: id,
  generation: 1,
  read_at: 1,
  harnesses: colleges,
  ...over,
});

test("a floor is open, locked when signed out, missing when not installed, stale on a stale host", () => {
  const read = host("a", [
    college("claude"),
    college("codex", readiness({ logged_in: false })),
    college("kimi", readiness({ installed: false })),
    // Installed, its sign-in not checked (no login probe): still a floor.
    college(
      "grok",
      readiness({
        logged_in: null,
        probe: {
          source: "world-harness-probe",
          state: "unknown",
          reason: "auth-unsupported",
          observed_at: 1,
        },
      }),
    ),
    // Not checked at all yet.
    college("pi", readiness({ installed: null, logged_in: null })),
  ]);
  expect(townUniversityFloorState(read, "claude")).toBe("open");
  expect(townUniversityFloorState(read, "codex")).toBe("locked");
  expect(townUniversityFloorState(read, "kimi")).toBe("missing");
  expect(townUniversityFloorState(read, "grok")).toBe("open");
  expect(townUniversityFloorState(read, "pi")).toBe("missing");
  // A harness World does not list, or no host: no floor.
  expect(townUniversityFloorState(read, "zephyr")).toBe("missing");
  expect(townUniversityFloorState(null, "claude")).toBe("missing");
  // A stale host keeps its floors, without actions.
  expect(
    townUniversityFloorState(
      { ...read, stale: { message: "offline" } },
      "claude",
    ),
  ).toBe("stale");
});

test("the tower: a floor per installed harness in World's order, the rest in one band", () => {
  const read = host("a", [
    college("claude"),
    college("codex", readiness({ logged_in: false })),
    college("kimi", readiness({ installed: false })),
    college("zephyr"),
    college("agy", readiness({ installed: false })),
  ]);
  // Signed out is installed: it keeps a floor.
  const { tower, others } = townUniversityTower(read);
  expect(tower).toEqual({
    floors: ["claude", "codex", "zephyr"],
    others: true,
  });
  expect(others.map((row) => row.harness)).toEqual(["kimi", "agy"]);
  expect(townUniversityTower(host("b", [college("claude")])).tower).toEqual({
    floors: ["claude"],
    others: false,
  });
  expect(townUniversityTower(null).tower).toEqual({
    floors: [],
    others: false,
  });
});

test("the University's host: the chosen one, else the shown ready one, else any ready one", () => {
  const world = (selected: string, states: Record<string, string>) =>
    ({
      hosts: Object.entries(states).map(([connectionId, state]) => ({
        connectionId,
        selectedHost: connectionId === selected,
        connection: { state, generation: 1 },
      })),
    }) as unknown as Pick<WorldObject, "hosts">;
  const a = host("a", []);
  const b = host("b", []);
  const both = [a, b];
  expect(
    worldCollegeHost(both, world("b", { a: "ready", b: "ready" }), null),
  ).toBe(b);
  expect(
    worldCollegeHost(both, world("b", { a: "ready", b: "offline" }), null),
  ).toBe(a);
  expect(
    worldCollegeHost(both, world("b", { a: "ready", b: "ready" }), "a"),
  ).toBe(a);
  expect(worldCollegeHost(both, null, null)).toBe(a);
  expect(worldCollegeHost([], null, null)).toBeNull();
});

test("Enrol is a primary-sized button: 32 px on desktop, 44 px on a phone", async () => {
  const read = async (file: string) =>
    (await Bun.file(new URL(file, import.meta.url)).text())
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\s+/g, " ");
  // The hall's look, and the cards' (shared with the World view).
  const css = `${await read("./townUniversity.css")} ${await read(
    "../places/university/universityCards.css",
  )}`;
  const PHONE =
    /@media \(max-width: 640px\) \{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g;
  const phone = [...css.matchAll(PHONE)].map((match) => match[1]!).join(" ");
  const desktop = css.replace(PHONE, "");
  const rules = (selector: RegExp, within: string) =>
    [...within.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, head]) => selector.test(head!.trim()))
      .map(([, head, body]) => ({ head: head!.trim(), body: body! }));
  const px = (property: string, list: { body: string }[]) =>
    Math.max(
      0,
      ...list.map((rule) =>
        Number(new RegExp(`${property}: (\\d+)px`).exec(rule.body)?.[1] ?? 0),
      ),
    );
  /** Classes and attributes, then elements: enough for these selectors. */
  const specificity = (selector: string) => {
    const classes = selector.match(/\.[\w-]+|\[[^\]]+\]|:(?!is\()[\w-]+/g);
    const elements = selector
      .replace(/\.[\w-]+|\[[^\]]+\]|:[\w-]+(\([^)]*\))?/g, "")
      .match(/\b[a-z]+\b/g);
    return (classes?.length ?? 0) * 100 + (elements?.length ?? 0);
  };
  // In the hall: the lectern's Enrol, kept one size on screen at every zoom.
  const seat = /\[data-control\^="enrol:"\] \.town-in-place-tag$/;
  const seatRules = rules(seat, desktop);
  expect(px("min-height", seatRules)).toBeGreaterThanOrEqual(32);
  expect(seatRules.map((rule) => rule.body).join(" ")).toContain(
    "scale(var(--iz))",
  );
  expect(px("min-height", rules(seat, phone))).toBeGreaterThanOrEqual(44);
  // The Lecture hall card's Enrol a new agent.
  const card = /^\.town-university-primary\.town-university-enrol$/;
  const cardRules = rules(card, desktop);
  expect(px("min-height", cardRules)).toBeGreaterThanOrEqual(32);
  expect(px("min-height", rules(card, phone))).toBeGreaterThanOrEqual(44);
  // Town's shell sets every button's font: the card's rule must outrank it.
  const shell = /\.town-view-shell button \{/.exec(await read("./town.css"));
  expect(shell).not.toBeNull();
  for (const rule of [...cardRules, ...rules(card, phone)])
    expect(specificity(rule.head)).toBeGreaterThan(
      specificity(".town-view-shell button"),
    );
  // A readable label, dark on brass.
  for (const rule of [...seatRules, ...cardRules]) {
    expect(rule.body).toContain("color: #2a1a0e");
    expect(rule.body).toContain("background: #e8b84a");
    expect(px("font-size", [rule])).toBeGreaterThanOrEqual(14);
  }
});
