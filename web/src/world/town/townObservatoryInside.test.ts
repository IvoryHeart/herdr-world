import { expect, test } from "bun:test";
import type { TownSection } from "../../../../shared/townSections";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { harnessColour, harnessName } from "../../../../shared/harnessLabels";
import type { UsageLimit } from "../../../../shared/usage";
import { usagePaces, usageRunList } from "../../../../shared/usageDerived";
import { usageClipRows } from "../../../../shared/usageRunGroups";
import type { OfficeAgent, OfficeRoom } from "../officeProjectionTypes";
import { type UsageFixtureMode, usageFixture } from "../usage/usageFixture";
import { usageAgentCard, usageRunCard } from "../usage/usageOpener";
import type { UsageReadState } from "../usage/usageStore";
import { townInPlaceFrame, townInPlaceUpper } from "./townInPlace";
import { townDomeGauges } from "../places/observatory/model";
import { layoutTown } from "./townLayout";
import {
  TOWN_LIMIT_FIGURES,
  TOWN_LIMIT_PLACES,
  TOWN_WEEK_TOP,
  townBoardFloor,
  townLimitBoardBoxes,
  townLimitsHall,
  townObservatoryGeometry,
  townObservatoryInsideShape,
  townObservatorySectionRead,
  townOtherLine,
  townWeekDays,
  townWeekPlaque,
  townWeekRows,
  townWeekScale,
  townWeekSeries,
} from "./townObservatoryInsideModel";
import { townObservatoryPlace } from "./TownObservatoryInside";
import { townPlaceBoxes } from "./townPlaces";
import { TOWN_SHAPES } from "./townShape";
import type { TownLook } from "./townSprites";

const NOW = Date.UTC(2026, 10, 18, 12);
const read = (mode: UsageFixtureMode) =>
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
const byHarness = (agents: Iterable<OfficeAgent>) => {
  const map = new Map<string, OfficeAgent[]>();
  for (const a of agents)
    map.set(a.harness!, [...(map.get(a.harness!) ?? []), a]);
  return map;
};

/** The hall, with World's published count of the agents Town stands. */
function hallOf<A>(
  data: Parameters<typeof townLimitsHall>[0],
  standing: ReadonlyMap<string, readonly A[]> = new Map(),
  phone = false,
) {
  const published = new Map([...standing].map(([h, l]) => [h, l.length]));
  return townLimitsHall(data, published, standing, NOW, phone);
}

function town() {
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
  return { layout, house };
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const within = (b: Box, outer: Box) =>
  b.x0 >= outer.x0 && b.x1 <= outer.x1 && b.y0 >= outer.y0 && b.y1 <= outer.y1;
const apart = (a: Box, b: Box) =>
  a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;

test("Limits: Claude runs out early, Codex on pace, each window with its bar, reset and verdict; harness colour only on its dot", () => {
  const hall = hallOf(read("busy"), byHarness(AGENTS.values()));
  expect(hall.full.map((h) => h.harness)).toEqual(["claude", "codex"]);
  const [claude, codex] = hall.full;
  expect(claude!.urgency).toBe(1);
  expect(claude!.windows.map((w) => w.name)).toEqual([
    "5-hour limit",
    "Week limit",
  ]);
  const five = claude!.windows[0]!;
  expect(five.used).toBe(62);
  expect(five.verdict.tone).toBe("bad");
  expect(five.verdict.text).toMatch(/^Too fast: runs out about /);
  // The white line is even use up to the reset: below what is used here.
  expect(five.even).not.toBeNull();
  expect(five.even!).toBeLessThan(62);
  expect(five.reset).toMatch(/^Resets .+ \(in .+\)$/);
  expect(codex!.windows[0]!.verdict.tone).toBe("good");
  expect(codex!.windows[0]!.verdict.text).toMatch(
    /^On pace: about \d+% by the reset$/,
  );
  // The Claude agent at work stands at Claude's board.
  expect(claude!.agents.map((a) => a.key)).toEqual(["a13"]);
});

test("a board says World's published count at work, and stands only the agents Town shows (#1691)", () => {
  // World counts three Claude agents at work; Town shows one of them.
  const hall = townLimitsHall(
    read("busy"),
    new Map([
      ["claude", 3],
      ["codex", 0],
    ]),
    byHarness(AGENTS.values()),
    NOW,
  );
  const claude = hall.full.find((h) => h.harness === "claude")!;
  expect(claude.atWork).toBe(3);
  expect(claude.agents.map((a) => a.key)).toEqual(["a13"]);
  // Pi's scout is shown but World does not count it at work: no figure.
  const pi = hall.other!.find((h) => h.harness === "pi")!;
  expect(pi.atWork).toBe(0);
  expect(pi.agents).toEqual([]);
});

test("a stale reading is out of date with no pace; a week-only reading says its 5-hour limit is not reported; a reached limit is urgent first", () => {
  const stale = hallOf(read("stale"));
  for (const h of stale.full) {
    expect(h.stale).toBe(true);
    for (const w of h.windows) {
      expect(w.verdict.text).toBe("Out of date");
      expect(w.even).toBeNull();
    }
  }
  const reached = hallOf(read("reached"));
  expect(reached.full[0]!.harness).toBe("claude");
  expect(reached.full[0]!.urgency).toBe(0);
  expect(reached.full[0]!.windows[0]!.verdict.text).toBe("Limit reached");
  const codex = reached.full.find((h) => h.harness === "codex")!;
  expect(codex.windows.map((w) => w.name)).toEqual(["Week limit"]);
  expect(codex.missing).toBe("5-hour limit not reported");
});

test("a window's level, reset, pace and even-use line are one host's reading", () => {
  const HOUR = 3_600_000;
  const host = (id: string, five: number, week: number): UsageLimit => ({
    connection_id: id,
    connection_generation: 3,
    harness: "claude",
    state: "available",
    source: "claude-status-line",
    reason: null,
    needs_sign_in: false,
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
  const board = hallOf(data).full.find((h) => h.harness === "claude")!;
  expect(board.windows.map((w) => w.used)).toEqual([10, 90]);
  expect(board.hosts.map((p) => p.connection_id).sort()).toEqual([
    "alpha",
    "alpha",
    "beta",
    "beta",
  ]);
});

test("a host's section shows only its own gauges and budget card; without sections, every host's", () => {
  const HOUR = 3_600_000;
  const host = (id: string, five: number, week: number): UsageLimit => ({
    connection_id: id,
    connection_generation: 3,
    harness: "claude",
    state: "available",
    source: "claude-status-line",
    reason: null,
    needs_sign_in: false,
    observed_at: NOW - 60_000,
    reached: null,
    windows: [
      { window_minutes: 300, used_percent: five, resets_at: NOW + 4 * HOUR },
      { window_minutes: 10080, used_percent: week, resets_at: NOW + 24 * HOUR },
    ],
  });
  const limits = [host("alpha", 10, 90), host("beta", 60, 20)];
  const data = { ...read("busy"), limits, paces: usagePaces(limits, NOW) };
  expect(townObservatorySectionRead(data, null)).toBe(data);
  const beta = townObservatorySectionRead(data, ["beta"]);
  const board = hallOf(beta).full.find((h) => h.harness === "claude")!;
  expect(board.windows.map((w) => w.used)).toEqual([60, 20]);
  expect(new Set(board.hosts.map((p) => p.connection_id))).toEqual(
    new Set(["beta"]),
  );
  // A section with no reading of its own has no Claude gauge to show.
  const none = townObservatorySectionRead(data, ["gamma"]);
  expect(none.limits).toEqual([]);
  expect(hallOf(none).full.find((h) => h.harness === "claude")).toBeUndefined();
  // Only limits and paces narrow here: a section's runs come from its own
  // host's read (useTownObservatoryInside).
  expect(beta.rows).toBe(data.rows);
});

test("a harness whose login needs a sign-in says so on the Other board, never a bar or 0%", () => {
  const hall = hallOf(read("signin"), byHarness(AGENTS.values()));
  const claude = hall.other!.find((h) => h.harness === "claude")!;
  expect(claude.windows).toEqual([]);
  expect(claude.why).toMatch(/^Needs a sign-in: Claude Code/);
  expect(townOtherLine(claude)).toMatch(/tokens this week · needs a sign-in$/);
  expect(hall.full.map((h) => h.harness)).toContain("codex");
});

test("harnesses without a limits reading go on the Other board: never a bar or 0%, tokens before time, and the unused only counted", () => {
  const hall = hallOf(read("busy"), byHarness(AGENTS.values()));
  const other = hall.other!;
  expect(other.map((h) => [h.harness, h.kind])).toEqual([
    ["pi", "tokens"],
    ["cursor", "time"],
    ["opencode", "time"],
  ]);
  for (const h of other) {
    expect(h.windows).toEqual([]);
    expect(townOtherLine(h)).not.toContain("0%");
  }
  expect(townOtherLine(other[0]!)).toMatch(
    /tokens this week · no limits reader$/,
  );
  expect(townOtherLine(other[1]!)).toMatch(/at work · tokens not read$/);
  // Pi's scout at work is counted on the Other board.
  expect(other[0]!.agents.map((a) => a.key)).toEqual(["a15"]);
  expect(hall.unused.length).toBeGreaterThan(0);
  expect(hall.unused).not.toContain("claude");
  expect(hall.unused).not.toContain("cursor");

  // On a phone: one full board, the most urgent, then Other with Codex's
  // compact limits first.
  const phone = hallOf(read("busy"), new Map(), true);
  expect(phone.full.map((h) => h.harness)).toEqual(["claude"]);
  expect(phone.other![0]!.harness).toBe("codex");
  expect(phone.other![0]!.windows).toHaveLength(2);

  // Nothing to tell: no board at all.
  const empty = hallOf(read("empty"));
  expect(empty.full).toEqual([]);
  expect(empty.other).toBeNull();
});

test("many harnesses: full boards only for limits, the rest ranked on the Other board", () => {
  const hall = hallOf(read("many"));
  expect(hall.full.map((h) => h.harness)).toEqual(["claude", "codex"]);
  const kinds = hall.other!.map((h) => h.kind);
  // Tokens rows before time rows, each ranked by the week's measure.
  expect(kinds.indexOf("time")).toBeGreaterThan(kinds.lastIndexOf("tokens"));
  expect(
    hall.other!.filter((h) => h.kind === "tokens").map((h) => h.harness),
  ).toEqual(["gemini", "pi"]);
  expect(hall.other!.length).toBeGreaterThan(4);
});

test("the hall: boards side by side on the wall (stacked on a phone), agents on the floor in front, never on a board, and +N more after the figures", () => {
  const { house } = town();
  for (const phone of [false, true]) {
    const g = townObservatoryGeometry(house, phone);
    const places = phone ? TOWN_LIMIT_PLACES.phone : TOWN_LIMIT_PLACES.desktop;
    const figures = phone
      ? TOWN_LIMIT_FIGURES.phone
      : TOWN_LIMIT_FIGURES.desktop;
    for (let count = 1; count <= places; count++) {
      const boxes = townLimitBoardBoxes(g, count);
      expect(boxes).toHaveLength(count);
      for (const [i, b] of boxes.entries()) {
        expect(within(b, g.wall)).toBe(true);
        for (const c of boxes.slice(i + 1)) expect(apart(b, c)).toBe(true);
        const floor = townBoardFloor(g, b, i, count, figures, true);
        expect(floor.feet).toHaveLength(figures);
        for (const foot of floor.feet) {
          expect(foot.y).toBeGreaterThan(g.floor);
          expect(foot.y).toBeLessThanOrEqual(g.hall.y1);
          for (const c of boxes) expect(foot.y - 20).toBeGreaterThan(c.y1 - 1);
        }
        expect(floor.plate).not.toBeNull();
        expect(floor.plate!.y0).toBeGreaterThan(g.floor);
      }
    }
    // The plaque stands right of the tower; the caption under the hall.
    expect(g.plaque.x0).toBeGreaterThanOrEqual(g.top.x1 - 4);
    expect(g.caption.y0).toBeGreaterThanOrEqual(g.hall.y1);
    const shape = townObservatoryInsideShape(house, phone);
    expect(within(g.hall, shape.box)).toBe(true);
    expect(within(g.plaque, shape.box)).toBe(true);
    // This week opens over the building, the frame fits the week board.
    const upper = townInPlaceUpper(shape)!;
    expect(upper.x1 - upper.x0).toBeCloseTo(g.week.w * g.week.scale, 6);
    const frame = townInPlaceFrame(shape, 2);
    expect(frame.y0).toBe(upper.y0);
    expect(frame.y1 - frame.y0).toBeLessThan((upper.y1 - upper.y0) * 1.25);
  }
});

test("the plaque: the week's tokens, runs and busiest work; with many harnesses how many were used; unknown is never 0", () => {
  // Two harnesses used: the runs and the busiest work.
  const busy = read("busy");
  const two = {
    ...busy,
    runs: {
      ...busy.runs!,
      week: {
        ...busy.runs!.week,
        harnesses: busy.runs!.week.harnesses.slice(0, 2),
      },
    },
  };
  const line = townWeekPlaque(two).line!;
  expect(line).toContain("tokens");
  expect(line).toContain(`${busy.runs!.count} runs`);
  expect(line).toContain("busiest: ");
  const many = townWeekPlaque(read("many"));
  expect(many.line).toMatch(/ · \d+ harnesses used$/);
  const empty = townWeekPlaque(read("empty"));
  expect(empty.line ?? "").not.toMatch(/\b0 tokens/);
});

test("This week: the top harnesses keep their colour, the rest are Other (N), the same in the split, the days and the rows", () => {
  const data = read("many");
  const week = data.runs!.week;
  const tokens = townWeekSeries(week, "tokens");
  expect(tokens.series.length).toBeLessThanOrEqual(TOWN_WEEK_TOP + 1);
  // Tokens not read are named, never 0.
  expect(tokens.notRead).toEqual(
    expect.arrayContaining(["cursor", "kimi", "grok"]),
  );
  for (const s of tokens.series) expect(s.value).toBeGreaterThan(0);
  const read7 = week.harnesses.filter((h) => h.tokens.value !== null);
  expect(tokens.total).toBe(read7.reduce((t, h) => t + h.tokens.value!, 0));
  // Four harnesses' tokens are read: no Other by tokens.
  expect(tokens.series.map((s) => s.key)).not.toContain("other");
  // Time at work compares every harness used: the top 4, then Other (N).
  const time = townWeekSeries(week, "time");
  expect(time.series).toHaveLength(TOWN_WEEK_TOP + 1);
  const other = time.series.find((s) => s.key === "other")!;
  expect(other.name).toBe(`Other (${other.members.length})`);
  expect(other.colour).toBeNull();
  expect(time.notRead).toEqual([]);
  const members = time.series.flatMap((s) => s.members).sort();
  expect(members).toEqual(
    week.harnesses
      .filter((h) => h.time.value !== null)
      .map((h) => h.harness)
      .sort(),
  );
  // The days: seven, today marked, each split into the same series and
  // summing to the day's total.
  const days = townWeekDays(week, "tokens", tokens.series, NOW);
  expect(days).toHaveLength(7);
  expect(days.filter((d) => d.today)).toHaveLength(1);
  expect(days.at(-1)!.today).toBe(true);
  const keys = new Set(tokens.series.map((s) => s.key));
  for (const d of days) {
    for (const p of d.parts) expect(keys.has(p.key)).toBe(true);
    const sum = d.parts.reduce((t, p) => t + p.value, 0);
    expect(sum).toBe(d.total.value ?? 0);
  }
  // The scale is linear from 0 with a round top.
  const scale = townWeekScale(31_000_000);
  expect(scale.top).toBe(50_000_000);
  expect(scale.ticks).toEqual([0, 12_500_000, 25_000_000, 37_500_000, 50e6]);
});

test("What used the most: by work, agent, project or room, most first; unknown last; Started by hand for runs without a branch", () => {
  const data = read("busy");
  const { series } = townWeekSeries(data.runs!.week, "tokens");
  const work = townWeekRows(data, "work", "tokens", series, NO_NAMES);
  expect(work[0]!.key.startsWith("work:")).toBe(true);
  for (const [i, row] of work.entries())
    if (i && row.value !== null)
      expect(row.value).toBeLessThanOrEqual(work[i - 1]!.value ?? Infinity);
  expect(work.map((r) => r.label)).toContain(
    "Started by hand (no pull request)",
  );
  const all = new Set(usageRunList(data.rows).map((r) => r.key));
  expect(new Set(work.flatMap((r) => r.runKeys))).toEqual(all);
  const agents = townWeekRows(data, "agent", "tokens", series, NO_NAMES);
  expect(agents.map((r) => r.key)).toContain("agent:fixture-agent-13");
  for (const group of ["project", "room"] as const)
    expect(
      townWeekRows(data, group, "time", series, NO_NAMES).length,
    ).toBeGreaterThan(0);
  // The rows say the service's totals and counts, also when the read lists
  // fewer runs (its transport limit).
  const clipped = structuredClone(data);
  usageClipRows(clipped, 1);
  for (const group of ["agent", "project", "room"] as const)
    for (const measure of ["tokens", "time"] as const) {
      const rows = (d: typeof data) =>
        townWeekRows(d, group, measure, series, NO_NAMES).map((r) => [
          r.key,
          r.value,
          r.runs,
        ]);
      expect(rows(clipped)).toEqual(rows(data));
    }
  const days = (d: typeof data) =>
    townWeekDays(d.runs!.week, "tokens", series, NOW).map((day) => day.count);
  expect(days(clipped)).toEqual(days(data));
  expect(
    townWeekDays(clipped.runs!.week, "tokens", series, NOW).flatMap(
      (day) => day.runs,
    ).length,
  ).toBeLessThan(days(data).reduce((t, n) => t + n, 0));
});

test("the place: boards, agents and the plaque at level 1; This week's days, rows and runs at level 2, as usage lines open them", () => {
  const { layout } = town();
  const state: UsageReadState = {
    status: "ready",
    data: read("busy"),
    receivedAt: NOW,
  } as UsageReadState;
  const place = (target: string | null, phone = false) =>
    townObservatoryPlace({
      layout,
      agents: AGENTS,
      rooms: new Map<string, OfficeRoom>(),
      state,
      atWork: new Map([
        ["claude", 1],
        ["pi", 1],
      ]),
      now: NOW,
      target,
      measure: "tokens",
      setMeasure: () => {},
      lookOf: () => ({}) as TownLook,
      phone,
    });
  const first = place(null);
  expect(first.key).toBe("observatory");
  const controls = first.controls(1, null);
  const ids = controls.map((control) => control.id);
  for (const id of [
    "top",
    "week",
    "limits:claude",
    "limits:codex",
    "atwork:claude",
    "atwork:other",
    "other:pi",
    "agent:a13",
    "agent:a15",
  ])
    expect(ids).toContain(id);
  expect(controls.find((c) => c.id === "week")!.up).toEqual({ target: null });
  expect(controls.find((c) => c.id === "top")!.tab).toBe(false);
  // The agents' figures are buttons on the floor; their cards are runs.
  const claude = controls.find((c) => c.id === "agent:a13")!;
  expect(claude.pinned).toBeUndefined();
  expect(claude.card?.title).toContain("Claude");
  const labels = first.labels!(1, null).map((label) => label.id);
  expect(labels).toEqual([
    "board:claude",
    "board:codex",
    "board:other",
    "caption",
  ]);
  // On a phone: one full board and Other.
  expect(place(null, true).labels!(1, null).map((l) => l.id)).toEqual([
    "board:claude",
    "board:other",
    "caption",
  ]);

  const byAgent = place("agent").controls(2, "agent");
  const level2 = byAgent.map((control) => control.id);
  expect(level2).toContain("table");
  expect(level2.filter((id) => id.startsWith("day:"))).toHaveLength(7);
  // A peek's run card and an Apartments resident's agent card are controls
  // of This week by agent.
  const fixer = usageRunList(state.status === "ready" ? state.data.rows : [])
    .filter((row) => row.identity?.agent_id === "fixture-agent-13")
    .at(-1)!;
  expect(level2).toContain(usageRunCard(fixer.key));
  expect(level2).toContain(usageAgentCard("fixture-agent-13"));
  expect(
    place("agent")
      .steps(2, "agent")
      .map((s) => s.label),
  ).toEqual(["This week"]);
  expect(first.steps(1, null).map((s) => s.label)).toEqual(["Limits"]);
});

test("a host's section stands only its own agents at work", () => {
  const { layout } = town();
  const state: UsageReadState = {
    status: "ready",
    data: read("busy"),
    receivedAt: NOW,
  } as UsageReadState;
  const section = (host: string, connection: string): TownSection => ({
    id: `observatory/${host}`,
    place: "observatory",
    host,
    label: host,
    this_computer: host === "local",
    colour: null,
    state: "live",
    reason: null,
    fix: null,
    as_of: NOW,
    count: null,
    needs_you: 0,
    actions: [],
    connection_id: connection,
    generation: 1,
    connections: [connection],
  });
  const local = section("local", "fixture");
  const box = section("ssh:box", "box");
  const agentsOn = (open: TownSection) =>
    townObservatoryPlace({
      layout,
      agents: AGENTS,
      rooms: new Map<string, OfficeRoom>(),
      state,
      atWork: new Map([
        ["claude", 1],
        ["pi", 1],
      ]),
      now: NOW,
      target: null,
      measure: "tokens",
      setMeasure: () => {},
      lookOf: () => ({}) as TownLook,
      sections: {
        place: "observatory",
        sections: [local, box],
        shown: [local, box],
        open,
        choose: () => {},
      },
    })
      .controls(1, null)
      .map((control) => control.id)
      .filter((id) => id.startsWith("agent:"));
  expect(agentsOn(local).sort()).toEqual(["agent:a13", "agent:a15"]);
  // The other host's section: this host's agents never stand in it.
  expect(agentsOn(box)).toEqual([]);
});

test("one host's live section still says which harness's limits were not read; with nothing to say, only many hosts get a strip", () => {
  const { layout } = town();
  const section = (host: string, reason: string | null): TownSection => ({
    id: `observatory/${host}`,
    place: "observatory",
    host,
    label: host,
    this_computer: host === "local",
    colour: null,
    state: "live",
    reason,
    fix: null,
    as_of: NOW,
    count: 0,
    needs_you: 0,
    actions: [],
    connection_id: host,
    generation: 1,
    connections: [host],
  });
  const keyring = "Codex limits not read: login kept in the keyring";
  // No runs and nobody at work: no board explains the missing limits.
  const slotOf = (sections: TownSection[]) => {
    const place = townObservatoryPlace({
      layout,
      agents: new Map(),
      rooms: new Map<string, OfficeRoom>(),
      state: {
        status: "ready",
        data: read("empty"),
        receivedAt: NOW,
      } as UsageReadState,
      atWork: new Map(),
      now: NOW,
      target: null,
      measure: "tokens",
      setMeasure: () => {},
      lookOf: () => ({}) as TownLook,
      sections: {
        place: "observatory",
        sections,
        shown: sections,
        open: sections[0]!,
        choose: () => {},
      },
    });
    return place.slot ? renderToStaticMarkup(place.slot as ReactElement) : null;
  };
  const one = slotOf([section("macbook", keyring)]);
  expect(one).toContain(`macbook: ${keyring}`);
  expect(one).toContain('data-one=""');
  expect(slotOf([section("macbook", keyring), section("box", null)])).toContain(
    `macbook: ${keyring}`,
  );
  // One host with nothing to say keeps its plain view: no strip.
  expect(slotOf([section("macbook", null)])).toBeNull();
});

test("Other harnesses lists every row (they scroll on the board), each opening its card; N not used opens the full list", () => {
  const { layout } = town();
  const data = read("many");
  const controls = (unused: string[]) =>
    townObservatoryPlace({
      layout,
      agents: new Map(),
      rooms: new Map<string, OfficeRoom>(),
      state: {
        status: "ready",
        data: {
          ...data,
          runs: { ...data.runs!, week: { ...data.runs!.week, unused } },
        },
        receivedAt: NOW,
      } as UsageReadState,
      atWork: new Map(),
      now: NOW,
      target: null,
      measure: "tokens",
      setMeasure: () => {},
      lookOf: () => ({}) as TownLook,
      phone: false,
    }).controls(1, null);
  for (const unused of [data.runs!.week.unused, []]) {
    const list = controls(unused);
    const hall = hallOf({
      ...data,
      runs: { ...data.runs!, week: { ...data.runs!.week, unused } },
    });
    expect(hall.other!.length).toBeGreaterThan(4);
    // "N not used this week ›" opens the list only when some were not used.
    expect(list.some((c) => c.id === "notused")).toBe(unused.length > 0);
    // Every row, also past the board's height, opens its own card.
    for (const h of hall.other!)
      expect(list.map((c) => c.id)).toContain(`other:${h.harness}`);
  }
});

test("This week's Other card keeps each member harness's own name and colour (#1690)", () => {
  const { layout } = town();
  const data = read("many");
  const { series } = townWeekSeries(data.runs!.week, "time");
  const other = series.find((s) => s.key === "other")!;
  expect(other.members.length).toBeGreaterThan(1);
  const card = townObservatoryPlace({
    layout,
    agents: new Map(),
    rooms: new Map<string, OfficeRoom>(),
    state: { status: "ready", data, receivedAt: NOW } as UsageReadState,
    atWork: new Map(),
    now: NOW,
    target: "harness",
    measure: "time",
    setMeasure: () => {},
    lookOf: () => ({}) as TownLook,
    phone: false,
  })
    .controls(2, "harness")
    .find((c) => c.id === "other-series")!.card!;
  const html = renderToStaticMarkup(card.body as ReactElement);
  // Crossing the top-four threshold never changes a harness's colour.
  for (const member of other.members) {
    expect(html).toContain(
      `--harness:${harnessColour(member)}"></i>${harnessName(member)} `,
    );
  }
  expect(html).not.toContain("transparent");
});
