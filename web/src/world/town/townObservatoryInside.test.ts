import { expect, test } from "bun:test";
import type { UsageLimit } from "../../../../shared/usage";
import { usagePaces, usageRunList } from "../../../../shared/usageDerived";
import type { OfficeAgent, OfficeRoom } from "../officeProjectionTypes";
import { usageFixture } from "../usage/usageFixture";
import { usageAgentCard, usageRunCard } from "../usage/usageOpener";
import type { UsageReadState } from "../usage/usageStore";
import { townInPlaceFrame, townInPlaceUpper } from "./townInPlace";
import { layoutTown } from "./townLayout";
import {
  TOWN_DOME_AGENTS,
  townDomeFixtures,
  townDomeGauges,
  townDomeSpots,
  townObservatoryInsideShape,
  townSky,
  townSkyAreas,
  townSkyKey,
  townSkyline,
  townSkyUnread,
} from "./townObservatoryInsideModel";
import { townObservatoryWorking } from "./townObservatoryModel";
import {
  TOWN_CHART_PHONE_WIDTH,
  townObservatoryPlace,
  townSkyChartRows,
} from "./TownObservatoryInside";
import { townPlaceBoxes } from "./townPlaces";
import { TOWN_SHAPES } from "./townShape";
import type { TownLook } from "./townSprites";

const NOW = Date.UTC(2026, 10, 18, 12);
const read = (mode: "busy" | "stale" | "reached" | "empty") =>
  usageFixture(NOW, mode, { group_by: "run", window: "7d" });

/** A synthetic agent at work in a fixture run's pane. */
function agent(index: number, harness: string): OfficeAgent {
  return {
    key: `a${index}`,
    agentId: `fixture-agent-${index}`,
    displayLabel: `agent ${index}`,
    harness,
    semanticStatus: "working",
    currentPaneRef: {
      connectionId: "fixture",
      generation: 1,
      nativeId: `fixture-pane-${index}`,
    },
  } as unknown as OfficeAgent;
}
// The live Claude fixer on its third round, and the Pi scout.
const AGENTS = new Map([
  ["a13", agent(13, "claude")],
  ["a15", agent(15, "pi")],
]);
const NO_NAMES = { agent: () => null, room: () => null };

test("the dome's gauges: Claude early, Codex on track, Pi covered and why, stale dimmed without a pace", () => {
  const working = townObservatoryWorking(AGENTS.values());
  const gauges = townDomeGauges(read("busy"), working, NOW);
  const by = new Map(gauges.map((gauge) => [gauge.harness, gauge]));
  const claude = by.get("claude")!;
  expect(claude.covered).toBe(false);
  expect(claude.rings[0].tone).toBe("early");
  expect(claude.rings[0].pace?.verdict).toBe("early");
  // The even-use tick sits below what is used when early.
  expect(claude.rings[0].even).toBeLessThan(
    claude.rings[0].cell.kind === "used" ? claude.rings[0].cell.used : 0,
  );
  expect(by.get("codex")!.rings[0].pace?.verdict).toBe("on-track");
  expect(by.get("codex")!.rings[0].tone).toBe("normal");
  const pi = by.get("pi")!;
  expect(pi.covered).toBe(true);
  expect(pi.why).toBe("World has no limits reader for Pi.");
  expect(pi.atWork).toBe(1);
  // Unknown is never zero: a covered ring has no cell value to draw.
  expect(pi.rings.every((ring) => ring.cell.kind === "none")).toBe(true);

  const stale = townDomeGauges(read("stale"), working, NOW);
  const old = stale.find((gauge) => gauge.harness === "claude")!;
  expect(old.stale).toBe(true);
  expect(old.rings.every((ring) => ring.even === null)).toBe(true);
});

test("a gauge's level, reset, pace and even-use mark are one host's reading", () => {
  const HOUR = 3_600_000;
  const host = (id: string, five: number, week: number): UsageLimit => ({
    connection_id: id,
    connection_generation: 3,
    harness: "claude",
    state: "available",
    source: "claude-status-line",
    reason: null,
    observed_at: NOW - 60_000,
    reached: null,
    windows: [
      { window_minutes: 300, used_percent: five, resets_at: NOW + 4 * HOUR },
      { window_minutes: 10080, used_percent: week, resets_at: NOW + 24 * HOUR },
    ],
  });
  // Alpha has the least left (its week); Beta used more of its 5 h.
  const limits = [host("alpha", 10, 90), host("beta", 60, 20)];
  const data = { ...read("busy"), limits, paces: usagePaces(limits, NOW) };
  const claude = townDomeGauges(data, new Map(), NOW).find(
    (gauge) => gauge.harness === "claude",
  )!;
  for (const [ring, used] of [
    [claude.rings[0], 10],
    [claude.rings[1], 90],
  ] as const) {
    expect(ring.cell).toMatchObject({ kind: "used", used });
    expect(ring.pace).toMatchObject({
      connection_id: "alpha",
      connection_generation: 3,
      used_percent: used,
    });
  }
  // Another generation of the same host is not this reading.
  const moved = limits.map((l) =>
    l.connection_id === "alpha" ? l : { ...l, connection_generation: 4 },
  );
  const paces = usagePaces(moved, NOW).map((p) =>
    p.connection_id === "alpha" ? { ...p, connection_generation: 2 } : p,
  );
  const unbound = townDomeGauges(
    { ...data, limits, paces },
    new Map(),
    NOW,
  ).find((gauge) => gauge.harness === "claude")!;
  expect(unbound.rings.map((ring) => [ring.pace, ring.even])).toEqual([
    [null, null],
    [null, null],
  ]);
});

test("the dome's room holds every gauge, plate and agent spot, the upper part that opens the sky chart and the sky plaque", () => {
  const { layout } = layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    TOWN_SHAPES.wide,
  );
  const house = townPlaceBoxes(layout).find(
    ([key]) => key === "observatory",
  )![1];
  const shape = townObservatoryInsideShape(house);
  const wall = shape.wall!;
  const inside = (b: { x0: number; y0: number; x1: number; y1: number }) =>
    b.x0 >= wall.x0 && b.x1 <= wall.x1 && b.y0 >= wall.y0 && b.y1 <= wall.y1;
  for (const count of [1, 3, 5]) {
    const spots = townDomeSpots(shape, count);
    expect(spots).toHaveLength(count);
    for (const spot of spots) {
      expect(inside(spot.gauge)).toBe(true);
      expect(inside(spot.plate)).toBe(true);
      expect(spot.feet).toHaveLength(TOWN_DOME_AGENTS);
      for (const foot of spot.feet)
        expect(inside({ x0: foot.x, y0: foot.y, x1: foot.x, y1: foot.y })).toBe(
          true,
        );
    }
    // No two gauges overlap.
    for (const [i, a] of spots.entries())
      for (const b of spots.slice(i + 1))
        expect(
          a.gauge.x1 <= b.gauge.x0 ||
            b.gauge.x1 <= a.gauge.x0 ||
            a.gauge.y1 <= b.gauge.y0 ||
            b.gauge.y1 <= a.gauge.y0,
        ).toBe(true);
  }
  const fixtures = townDomeFixtures(shape);
  // The building's whole upper part opens the sky chart: the dome and its
  // telescope, the gallery and the tower chamber with its chart.
  expect(inside(fixtures.top)).toBe(true);
  const part = fixtures.plaque;
  expect(
    part.x0 >= fixtures.top.x0 &&
      part.x1 <= fixtures.top.x1 &&
      part.y0 >= fixtures.top.y0 &&
      part.y1 <= fixtures.top.y1,
  ).toBe(true);
  // The tower chamber hangs no picture: a constellation that meant nothing
  // was taken down.
  expect("picture" in fixtures).toBe(false);
  expect(fixtures.top.y1).toBeLessThanOrEqual(
    Math.min(...townDomeSpots(shape, 4).map((spot) => spot.plate.y0)),
  );
  expect(inside(fixtures.plaque)).toBe(true);
  // The sky chart is wider than the building, its stars above the skyline.
  const upper = townInPlaceUpper(shape)!;
  expect(upper.x1 - upper.x0).toBeGreaterThan(house.x1 - house.x0);
  const sky = townSkyAreas(upper);
  expect(sky.stars.y1).toBeLessThanOrEqual(sky.skyline.y0);
  expect(sky.skyline.y1).toBeLessThanOrEqual(upper.y1);
});

test("the sky has one star per run, grouped by agent, with fixer lines, rings and hollow stars", () => {
  const data = read("busy");
  const runs = usageRunList(data.rows);
  const sky = townSky(data, "agent", NO_NAMES);
  expect(sky.stars.map((star) => star.key).sort()).toEqual(
    runs.map((row) => row.key).sort(),
  );
  // Every star stands in its constellation's slot, inside the sky.
  for (const c of sky.constellations)
    for (const star of c.stars) {
      expect(star.group).toBe(c.key);
      expect(star.x).toBeGreaterThanOrEqual(c.x0);
      expect(star.x).toBeLessThanOrEqual(c.x1);
      expect(star.y).toBeGreaterThanOrEqual(0);
      expect(star.y).toBeLessThanOrEqual(1);
    }
  expect(sky.constellations.map((c) => c.key)).toContain(
    "agent:fixture-agent-13",
  );
  // The fixer's rounds on one item are joined, in order.
  expect(sky.lines.some((line) => line.keys.length >= 3)).toBe(true);
  // The third-round fixer with a near-full context is ringed.
  const fixer = sky.stars.find(
    (star) => star.row.identity?.agent_id === "fixture-agent-13",
  )!;
  expect(fixer.ringed).toBe(true);
  expect(fixer.live).toBe(true);
  // A harness whose tokens World does not read is a hollow star, never 0.
  const cursor = sky.stars.find((star) => star.row.run.harness === "cursor");
  expect(cursor?.hollow).toBe(true);
  // Grid ticks climb from 1k.
  expect(sky.ticks[0]?.label).toBe("1k");
  // By day: seven slots, a constellation per day with runs.
  const days = townSky(data, "day", NO_NAMES);
  expect(days.constellations.every((c) => c.key.startsWith("day:"))).toBe(true);
});

test("by day the chart stands all seven days, shades the part of the week whose logs were not read and says in one line how to read it", () => {
  const data = read("busy");
  const sky = townSky(data, "day", NO_NAMES);
  expect(sky.days).toHaveLength(7);
  for (const [i, day] of sky.days.entries()) {
    expect(day.x1).toBeGreaterThan(day.x0);
    if (i) expect(day.x0).toBeCloseTo(sky.days[i - 1]!.x1);
  }
  // The fixture's Claude read stopped at its newest logs: everything before
  // the oldest log it read is marked, and only Claude is named.
  const unread = townSkyUnread(data, sky)!;
  expect(unread.harnesses).toEqual(["Claude"]);
  expect(unread.x1).toBeGreaterThan(0);
  expect(unread.x1).toBeLessThanOrEqual(1);
  // Other groupings have no time axis to shade; a read of every log has
  // nothing to shade.
  expect(townSkyUnread(data, townSky(data, "agent", NO_NAMES))).toBeNull();
  expect(
    townSkyUnread(read("empty"), townSky(read("empty"), "day", NO_NAMES)),
  ).toBeNull();
  expect(townSky(data, "agent", NO_NAMES).days).toEqual([]);
  const key = townSkyKey("day");
  for (const words of ["one run", "the day it began", "tokens", "crew role"])
    expect(key).toContain(words);
  expect(townSkyKey("agent")).not.toBe(key);
});

test("a harness that reports only its week keeps a live gauge: the 5-hour ring is not reported, the week ring reads", () => {
  const gauges = townDomeGauges(read("reached"), new Map(), NOW);
  const codex = gauges.find((gauge) => gauge.harness === "codex")!;
  expect(codex.covered).toBe(false);
  expect(codex.rings[0].cell.kind).toBe("none");
  expect(codex.rings[1].cell.kind).not.toBe("none");
});

test("the horizon's skyline counts runs at once per hour, for one harness or all", () => {
  const data = read("busy");
  const all = townSkyline(data, null);
  const claude = townSkyline(data, "claude");
  expect(all.length).toBeGreaterThan(0);
  expect(claude).toHaveLength(all.length);
  const sum = (h: { building: number; checking: number; other: number }) =>
    h.building + h.checking + h.other;
  for (const [i, hour] of claude.entries())
    expect(sum(hour)).toBeLessThanOrEqual(sum(all[i]!));
  // All is the service's overlap peak, never the harnesses' peaks added.
  const at = data.runs!.at_once;
  for (const [i, hour] of at.hours.entries())
    expect(sum(all[i]!)).toBe(hour.all ? sum(hour.all) : 0);
  expect(all.some((hour) => sum(hour) > 0)).toBe(true);
  // Nothing observed is an empty skyline, not a skyline of zeros.
  expect(townSkyline(read("empty"), null).some((h) => sum(h) > 0)).toBe(false);
});

test("the place: gauges and agents at level 1, groupings, stars and their cards at level 2, as usage lines open them", () => {
  const { layout } = layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    TOWN_SHAPES.wide,
  );
  const state: UsageReadState = {
    status: "ready",
    data: read("busy"),
    receivedAt: NOW,
  } as UsageReadState;
  const place = (target: string | null) =>
    townObservatoryPlace({
      layout,
      agents: AGENTS,
      rooms: new Map<string, OfficeRoom>(),
      state,
      now: NOW,
      target,
      skyline: null,
      setSkyline: () => {},
      lookOf: () => ({}) as TownLook,
    });
  const first = place(null);
  expect(first.key).toBe("observatory");
  const ids = first.controls(1, null).map((control) => control.id);
  expect(ids).toContain("top");
  const top = first.controls(1, null).find((c) => c.id === "top")!;
  expect(top.up).toEqual({ target: null });
  expect(ids).toContain("sky");
  expect(ids).toContain("gauge:claude");
  expect(ids).toContain("gauge:pi");
  expect(ids).toContain("agent:a13");
  // Gauges are reached by keyboard; their tags repeat them for the pointer.
  const tag = first.controls(1, null).find((c) => c.id === "tag:claude")!;
  expect(tag.tab).toBe(false);
  expect(tag.card?.title).toBe("Claude budget");

  const byAgent = place("agent").controls(2, "agent");
  const level2 = byAgent.map((control) => control.id);
  for (const by of ["by:day", "by:agent", "by:project", "by:room"])
    expect(level2).toContain(by);
  expect(level2).toContain("table");
  expect(level2).toContain("skyline:all");
  // A peek's run card and an Apartments resident's constellation card are
  // controls of the sky chart by agent.
  const fixer = usageRunList(state.status === "ready" ? state.data.rows : [])
    .filter((row) => row.identity?.agent_id === "fixture-agent-13")
    .at(-1)!;
  expect(level2).toContain(usageRunCard(fixer.key));
  expect(level2).toContain(usageAgentCard("fixture-agent-13"));
  expect(byAgent.find((control) => control.id === "by:agent")?.pressed).toBe(
    true,
  );
});

test("on a phone the sky chart's chip rows wrap and centre under the disc, so every chip stays on the screen", () => {
  const { layout } = layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    TOWN_SHAPES.wide,
  );
  const house = townPlaceBoxes(layout).find(
    ([key]) => key === "observatory",
  )![1];
  const shape = townObservatoryInsideShape(house);
  // The settled camera centres the sky chart's frame: its centre is the
  // disc's, where a phone's rows hang.
  const frame = townInPlaceFrame(shape, 2);
  const { disc } = townSkyAreas(townInPlaceUpper(shape)!);
  expect((frame.x0 + frame.x1) / 2).toBeCloseTo(disc.cx, 6);

  const cards = ["Table", "By role", "What World can read"];
  // Every supported harness at once, the widest switch.
  const harnesses = [
    null,
    "claude",
    "codex",
    "kimi",
    "grok",
    "pi",
    "omp",
    "muse",
    "antigravity",
  ];
  const phone = townSkyChartRows({ phone: true, cards, harnesses });
  const half = TOWN_CHART_PHONE_WIDTH / 2;
  for (const row of [phone.bar, phone.runs, phone.back])
    for (const chip of row) {
      expect(chip.x).toBeGreaterThanOrEqual(-half);
      expect(chip.x + chip.w).toBeLessThanOrEqual(half);
    }
  // Every switch is there, the toolbar's cards on their own line and Back
  // under the switch.
  expect(phone.runs.filter((chip) => !chip.label)).toHaveLength(
    harnesses.length,
  );
  const table = phone.bar.find((chip) => chip.text === "Table")!;
  expect(table.y).toBeGreaterThan(phone.bar[0]!.y);
  expect(phone.back[0]!.y).toBeGreaterThan(phone.runs.at(-1)!.y);

  // A desktop keeps one line each: the switch ends at its point, left of
  // the building, and Back starts at its point, right of it.
  const desk = townSkyChartRows({ phone: false, cards, harnesses });
  for (const row of [desk.bar, desk.runs, desk.back])
    expect(row.every((chip) => chip.y === 0)).toBe(true);
  expect(desk.runs.at(-1)!.x + desk.runs.at(-1)!.w).toBeLessThanOrEqual(0);
  expect(desk.back[0]!.x).toBeGreaterThanOrEqual(0);
});
