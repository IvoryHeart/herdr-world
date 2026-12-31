import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { UsageRunsAtOnce } from "../../../../shared/usageAnalytics";
import {
  type IslesObservatoryFacts,
  islesObservatoryPlace,
} from "./islesObservatory";
import {
  campusBuilding,
  onCampus,
  onScreen,
  overlapping,
} from "./islesCampus.fixture";
import type { TownDomeGauge } from "../places/observatory/model";
import type { IslesInPlaceControl } from "./islesPlaceController";
import { islesSkyline, islesSkylineBoard } from "./islesSkyline";
import { observatoryCampus } from "../spatial/civicCampus";
import { townLookFor } from "../spatial/look";

type Rect = IslesInPlaceControl["rect"];

const BUILDING = campusBuilding("observatory");
const HOUR = 3_600_000;
const until = Date.UTC(2026, 0, 8, 12);
const work = (building: number, checking: number, other: number) => ({
  building,
  checking,
  other,
});

// Two synthetic harnesses: alpha busy through the day, beta only at its end.
const atOnce: UsageRunsAtOnce = {
  hours: Array.from({ length: 24 }, (_, n) => ({
    start: until - (24 - n) * HOUR,
    harnesses: {
      alpha: work(n % 3, 1, 0),
      ...(n > 20 ? { beta: work(0, 0, 5) } : {}),
    },
    all: work(n % 3, 1, n > 20 ? 5 : 0),
  })).reverse(),
  harnesses: ["alpha", "beta"],
  day_peaks: {
    alpha: { count: 3, start: until - 2 * HOUR },
    beta: { count: 5, start: until - HOUR },
  },
  week_peaks: {},
  day_peak_all: null,
  week_peak_all: null,
  max: 8,
};

const facts = (read: UsageRunsAtOnce | null): IslesObservatoryFacts => ({
  status: "ready",
  gauges: [],
  agents: new Map(),
  runs: [],
  window: { from: until - 7 * 24 * HOUR, until },
  tokens: null,
  atOnce: read,
  now: until,
});

const place = (
  phone: boolean,
  chosen: string | null = null,
  chose: string[] = [],
) =>
  islesObservatoryPlace(facts(atOnce), BUILDING, phone, {
    chosen,
    choose: (harness) => chose.push(harness),
  });

describe("the sky chart's skyline", () => {
  test("stacks one bar per hour of the last 24, oldest first, by work", () => {
    const { hours, max } = islesSkyline(atOnce, "alpha");
    expect(hours).toHaveLength(24);
    expect(hours[0]).toEqual([0, 1, 0]);
    expect(hours[23]).toEqual([2, 1, 0]);
    expect(max).toBe(3);
    // A harness without runs in an hour stands no bar there.
    const beta = islesSkyline(atOnce, "beta");
    expect(beta.hours[0]).toEqual([0, 0, 0]);
    expect(beta.hours[23]).toEqual([0, 0, 5]);
    expect(beta.max).toBe(5);
    expect(islesSkyline(null, "alpha").hours).toEqual([]);
  });

  test("its switch shows the chosen harness, the first by default, and chooses another", () => {
    const chose: string[] = [];
    const first = place(false, null, chose).controls(2, null);
    const pressed = (controls: typeof first) =>
      controls
        .filter((c) => c.pressed && c.id.startsWith("at-once:"))
        .map((c) => c.id);
    expect(pressed(first)).toEqual(["at-once:alpha"]);
    first.find((c) => c.id === "at-once:beta")?.run?.();
    expect(chose).toEqual(["beta"]);
    expect(pressed(place(false, "beta").controls(2, null))).toEqual([
      "at-once:beta",
    ]);
    // A choice with no runs in the read falls back to the first.
    expect(pressed(place(false, "gone").controls(2, null))).toEqual([
      "at-once:alpha",
    ]);
    // The switch names the busiest moment for those who can't see the bars.
    expect(first.find((c) => c.id === "at-once:beta")?.label).toContain(
      "at most 5",
    );
    // The drawing changes with the choice, so the bars are drawn again.
    expect(place(false, "beta").campus.facts).not.toBe(
      place(false, "alpha").campus.facts,
    );
  });

  test("labels its board and hours, and stands no switch without a read", () => {
    const labels = place(false)
      .labels?.(2, null)
      .map((label) => label.id);
    expect(labels).toEqual(
      expect.arrayContaining(["at-once", "hour:day", "hour:half", "hour:now"]),
    );
    const none = islesObservatoryPlace(facts(null), BUILDING, false);
    expect(
      none.controls(2, null).some((c) => c.id.startsWith("at-once:")),
    ).toBe(false);
    expect(none.labels?.(2, null).some((l) => l.id === "at-once")).toBe(false);
  });

  for (const phone of [false, true])
    test(`no two of the sky chart's controls overlap (${phone ? "phone" : "desktop"})`, () => {
      const open = place(phone);
      const controls = open.controls(2, null);
      expect(controls.length).toBeGreaterThan(8);
      expect(overlapping(open, 2, phone, { backs: ["stars-board"] })).toEqual(
        [],
      );
    });
});

describe("the sky chart's names and ticks (owner try 6, item 8)", () => {
  const ring = (label: "5 h" | "week") => ({
    label,
    cell: { kind: "none" } as never,
    pace: null,
    even: null,
    tone: "none" as const,
  });
  const gauge = (harness: string): TownDomeGauge => ({
    key: harness,
    harness,
    name: harness,
    covered: true,
    why: null,
    signIn: false,
    stale: false,
    rings: [ring("5 h"), ring("week")],
    atWork: 0,
    hosts: [],
  });
  const names = ["alpha", "beta", "gamma", "delta", "epsilon"];
  const many = (n: number, phone: boolean) => {
    const harnesses = names.slice(0, n);
    return islesObservatoryPlace(
      {
        ...facts({ ...atOnce, harnesses }),
        gauges: harnesses.map(gauge),
      },
      BUILDING,
      phone,
    );
  };

  for (const phone of [false, true])
    test(`each harness's switch stands on the chart in line with its own gauge, the gauges centred, for one to five harnesses (${phone ? "phone" : "desktop"})`, () => {
      for (let n = 1; n <= names.length; n += 1) {
        const place = many(n, phone);
        const tags = place
          .controls(1, null)
          .filter((c) => c.id.startsWith("budget:"));
        // At most three gauges, centred on the plaza whatever their number.
        expect(tags.length).toBe(Math.min(n, 3));
        const x = (part: { rect: Rect }) => onCampus(place, part.rect).x;
        const middle = tags.reduce((sum, l) => sum + x(l), 0) / tags.length;
        expect(Math.abs(middle)).toBeLessThan(1e-9);
        const switches = place
          .controls(2, null)
          .filter((c) => c.id.startsWith("at-once:"));
        expect(switches.length).toBe(n);
        const chips = tags.map(
          (tag) => switches.find((c) => c.id === `at-once:${tag.id.slice(7)}`)!,
        );
        // Each in line with its own gauge, all in one row, on a phone too.
        chips.forEach((chip, i) =>
          expect({ chip: chip.id, x: x(chip) }).toEqual({
            chip: chip.id,
            x: expect.closeTo(x(tags[i]!), 9),
          }),
        );
        const up = (part: { rect: Rect }) =>
          onScreen(place, part.rect, phone).y;
        expect(new Set(chips.map((c) => up(c).toFixed(6))).size).toBe(1);
        const board = place.labels!(2, null).find((l) => l.id === "at-once")!;
        if (phone) {
          // The board's name under them, above those with no gauge.
          expect(up(board)).toBeLessThan(up(chips[0]!));
          for (const chip of switches.filter((c) => !chips.includes(c)))
            expect(up(chip)).toBeLessThan(up(board));
        }
        // Those with no gauge stand below those in line with one.
        const lowest = Math.min(...chips.map(up));
        for (const chip of switches.filter((c) => !chips.includes(c)))
          expect(up(chip)).toBeLessThan(lowest);
        // And none overlaps another control, here or by the gauges.
        for (const level of [1, 2] as const)
          expect(
            overlapping(place, level, phone, { backs: ["stars-board"] }),
          ).toEqual([]);
      }
    });

  test("a harness with two configuration folders has a dial for each, its agents and switch at the first only", () => {
    const place = islesObservatoryPlace(
      {
        ...facts({ ...atOnce, harnesses: ["claude"] }),
        gauges: [
          { ...gauge("claude"), name: "Claude Code" },
          {
            ...gauge("claude"),
            key: "claude/work",
            name: "Claude Code (work)",
          },
        ],
        agents: new Map([
          ["claude", [{ id: "a1", name: "Ada", look: townLookFor("a1") }]],
        ]),
      },
      BUILDING,
      false,
    );
    const labels = place.labels?.(1, null) ?? [];
    const ids = [...labels, ...place.controls(1, null)].map((one) => one.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id.startsWith("budget:"))).toEqual([
      "budget:claude",
      "budget:claude/work",
    ]);
    expect(ids.filter((id) => id.startsWith("agent:"))).toEqual(["agent:a1"]);
    const at = (level: 1 | 2, id: string) =>
      place.controls(level, null).find((one) => one.id === id)!.rect.x;
    expect(at(2, "at-once:claude")).toBeCloseTo(at(1, "budget:claude"), 9);
  });

  test("a phone's chart crowds nothing: switches in one row, each in line with its gauge, days by one letter, the board below them with its cards apart and Back last (X28)", () => {
    const place = islesObservatoryPlace(
      {
        ...facts({ ...atOnce, harnesses: ["claude", "codex"] }),
        gauges: ["claude", "codex"].map(gauge),
      },
      BUILDING,
      true,
    );
    const controls = place.controls(2, null);
    const labels = place.labels?.(2, null) ?? [];
    const see = (id: string) => {
      const part = [...controls, ...labels].find((c) => c.id === id)!;
      const at = onScreen(place, part.rect, true);
      return {
        x: at.x,
        left: at.x - at.w / 2,
        right: at.x + at.w / 2,
        top: at.y + at.h / 2,
        bottom: at.y - at.h / 2,
        w: at.w,
      };
    };
    const [claude, codex] = [see("at-once:claude"), see("at-once:codex")];
    expect(claude.top).toBeCloseTo(codex.top, 9);
    expect(claude.right).toBeLessThan(codex.left);
    const gauges = place
      .controls(1, null)
      .map((c) => ({ id: c.id, x: onCampus(place, c.rect).x }))
      .filter((c) => c.id.startsWith("budget:"));
    expect([claude.x, codex.x]).toEqual(
      gauges.map((g) => expect.closeTo(g.x, 9)),
    );
    const days = labels.filter((l) => l.id.startsWith("day:"));
    expect(days.length).toBeGreaterThan(0);
    for (const d of days)
      expect(
        renderToStaticMarkup(<>{d.content}</>).replace(/<[^>]+>/g, ""),
      ).toHaveLength(1);
    // Down the screen: the hours, the switches, the board, then Back.
    const hours = labels.filter((l) => l.id.startsWith("hour:"));
    expect(hours.length).toBe(3);
    for (const hour of hours) {
      expect(claude.top).toBeLessThan(see(hour.id).bottom);
      expect(codex.top).toBeLessThan(see(hour.id).bottom);
    }
    expect(see("stars-board").top).toBeLessThan(see("at-once").bottom);
    expect(see("hollow").bottom).toBeGreaterThan(see("stars-board").top);
    expect(see("hollow").w).toBeLessThanOrEqual(see("stars-board").w);
    for (const card of ["runs", "role", "read"])
      expect(see("gauges").top).toBeLessThan(see(card).bottom);
    const { unit } = observatoryCampus(["claude", "codex"], true);
    // Its cards a clear unit of the chart apart, 14 px on a phone.
    expect(see("role").left - see("runs").right).toBeGreaterThanOrEqual(unit);
    expect(see("read").left - see("role").right).toBeGreaterThanOrEqual(unit);
    // Everything lies on the ground the camera frames for the chart.
    const ground = place.ground(2, null);
    for (const part of [...controls, ...labels]) {
      const at = onCampus(place, part.rect);
      expect(Math.abs(at.x - ground.x) + part.rect.w / 2).toBeLessThanOrEqual(
        ground.w / 2,
      );
      expect(Math.abs(at.z - ground.z)).toBeLessThanOrEqual(ground.d / 2);
    }
  });

  test("the time ticks stand on the scale they name: −24 h at its first hour's start, now at its last hour's end, −12 h halfway", () => {
    const at = (x: number, y: number, w: number, h: number) =>
      ({ x, y, z: 0, w, h }) as Rect;
    const { labels } = islesSkylineBoard({
      atOnce,
      harness: "alpha",
      choose: () => undefined,
      phone: false,
      up: 0,
      xs: 8,
      dials: new Map(),
      dialY: 0,
      at,
    });
    const x = (id: string) => labels.find((l) => l.id === id)?.rect.x;
    expect([x("hour:day"), x("hour:half"), x("hour:now")]).toEqual([-8, 0, 8]);
  });
});

describe("the sky chart's layouts", () => {
  // Two runs of one pull request on one agent, a third on another.
  const run = (key: string, at: number, tokens: number, pr: number | null) => ({
    key,
    harness: "alpha",
    role: "worker",
    at,
    tokens,
    live: false,
    pr,
  });
  const read: IslesObservatoryFacts = {
    ...facts(atOnce),
    runs: [
      run("r1", until - 50 * HOUR, 40_000, 7),
      run("r2", until - 30 * HOUR, 90_000, 7),
      run("r3", until - 10 * HOUR, 20_000, null),
    ],
    groups: {
      agent: [
        {
          key: "a1",
          label: "builder",
          runKeys: ["r1", "r2"],
          runs: 2,
          tokens: 130_000,
        },
        { key: "a2", label: "scout", runKeys: ["r3"], runs: 1, tokens: 20_000 },
      ],
    },
  };
  const opened = (by: "day" | "agent") =>
    islesObservatoryPlace(read, BUILDING, false, {
      chosen: null,
      choose: () => {},
      starsBy: by,
      chooseStars: () => {},
    });

  test("by day the stars name their days and pull requests; gathered, their constellations", () => {
    const ids = (by: "day" | "agent") =>
      opened(by).labels!(2, null).map((label) => label.id);
    expect(ids("day")).toEqual(expect.arrayContaining(["pr:7"]));
    expect(ids("day").some((id) => id.startsWith("day:"))).toBe(true);
    expect(ids("day").some((id) => id.startsWith("group:"))).toBe(false);
    expect(ids("agent")).toEqual(
      expect.arrayContaining(["group:a1", "group:a2"]),
    );
    expect(
      ids("agent").some((id) => id.startsWith("day:") || id.startsWith("pr:")),
    ).toBe(false);
    // The chart redraws for a new layout.
    expect(opened("agent").campus.facts).not.toBe(opened("day").campus.facts);
  });

  test("pull requests that peak in the same hours keep their tags apart", () => {
    const runs = [1, 2, 3, 4, 5].map((n) =>
      run(`p${n}`, until - (20 + n) * HOUR, 50_000 + n * 1000, n),
    );
    for (const phone of [false, true]) {
      const place = islesObservatoryPlace({ ...read, runs }, BUILDING, phone);
      const tags = place.labels!(2, null).filter((label) =>
        label.id.startsWith("pr:"),
      );
      expect(tags).toHaveLength(5);
      expect(overlapping(place, 2, phone, { backs: ["stars-board"] })).toEqual(
        [],
      );
    }
  });

  test("gathered, the Table card lists each constellation's runs and tokens", () => {
    const table = opened("agent")
      .controls(2, null)
      .find((control) => control.id === "runs")!;
    const html = renderToStaticMarkup(<>{table.card!.body}</>);
    expect(html).toContain("Stars by agent");
    expect(html).toMatch(/builder<\/td><td>2<\/td><td>130k/);
    expect(
      renderToStaticMarkup(
        <>
          {
            opened("day")
              .controls(2, null)
              .find((control) => control.id === "runs")!.card!.body
          }
        </>,
      ),
    ).not.toContain("Stars by");
  });
});
