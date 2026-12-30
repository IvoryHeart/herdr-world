import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { UsageRunsAtOnce } from "../../../../shared/usageAnalytics";
import {
  type IslesObservatoryFacts,
  islesObservatoryPlace,
} from "./islesObservatory";
import type { TownDomeGauge } from "../places/observatory/model";
import type { IslesInPlaceControl } from "./islesPlaceController";
import { islesSkyline, islesSkylineBoard } from "./islesSkyline";
import { townLookFor } from "../spatial/look";

type Rect = IslesInPlaceControl["rect"];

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
  islesObservatoryPlace(
    facts(atOnce),
    { x: 0, y: 0, z: 0 },
    { w: 4, h: 3, d: 4 },
    0,
    phone,
    { chosen, choose: (harness) => chose.push(harness) },
  );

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
    expect(place(false, "beta").drawing.facts).not.toBe(
      place(false, "alpha").drawing.facts,
    );
  });

  test("labels its board and hours, and stands no switch without a read", () => {
    const labels = place(false)
      .labels?.(2, null)
      .map((label) => label.id);
    expect(labels).toEqual(
      expect.arrayContaining(["at-once", "hour:day", "hour:half", "hour:now"]),
    );
    const none = islesObservatoryPlace(
      facts(null),
      { x: 0, y: 0, z: 0 },
      { w: 4, h: 3, d: 4 },
      0,
      false,
    );
    expect(
      none.controls(2, null).some((c) => c.id.startsWith("at-once:")),
    ).toBe(false);
    expect(none.labels?.(2, null).some((l) => l.id === "at-once")).toBe(false);
  });

  for (const phone of [false, true])
    test(`no two of the sky chart's controls overlap (${phone ? "phone" : "desktop"})`, () => {
      const controls = place(phone).controls(2, null);
      const box = (c: (typeof controls)[number]) => ({
        x0: c.rect.x - c.rect.w / 2,
        x1: c.rect.x + c.rect.w / 2,
        y0: c.rect.y - c.rect.h / 2,
        y1: c.rect.y + c.rect.h / 2,
      });
      for (const [i, a] of controls.entries())
        for (const b of controls.slice(i + 1)) {
          const p = box(a);
          const q = box(b);
          const apart =
            p.x1 <= q.x0 || q.x1 <= p.x0 || p.y1 <= q.y0 || q.y1 <= p.y0;
          expect({ pair: [a.id, b.id], apart }).toEqual({
            pair: [a.id, b.id],
            apart: true,
          });
        }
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
      { x: 0, y: 0, z: 0 },
      { w: 4, h: 3, d: 4 },
      0,
      phone,
    );
  };
  const apart = (a: { rect: Rect }, b: { rect: Rect }) =>
    a.rect.x + a.rect.w / 2 <= b.rect.x - b.rect.w / 2 + 1e-9 ||
    b.rect.x + b.rect.w / 2 <= a.rect.x - a.rect.w / 2 + 1e-9 ||
    a.rect.y + a.rect.h / 2 <= b.rect.y - b.rect.h / 2 + 1e-9 ||
    b.rect.y + b.rect.h / 2 <= a.rect.y - a.rect.h / 2 + 1e-9;

  for (const phone of [false, true])
    test(`each harness's name stands at its own dial, the dials centred, for one to five harnesses (${phone ? "phone" : "desktop"})`, () => {
      for (let n = 1; n <= names.length; n += 1) {
        const place = many(n, phone);
        const plates = (place.labels?.(1, null) ?? []).filter((l) =>
          l.id.startsWith("plate:"),
        );
        // At most three dials, centred on the building whatever their number.
        expect(plates.length).toBe(Math.min(n, 3));
        const middle =
          plates.reduce((sum, l) => sum + l.rect.x, 0) / plates.length;
        expect(Math.abs(middle)).toBeLessThan(1e-9);
        const switches = place
          .controls(2, null)
          .filter((c) => c.id.startsWith("at-once:"));
        expect(switches.length).toBe(n);
        const chips = plates.map(
          (plate) =>
            switches.find((c) => c.id === `at-once:${plate.id.slice(6)}`)!,
        );
        // Each centred on its own dial, all in one row, on a phone too:
        // its dials stand wider apart and a long name wraps (X28).
        chips.forEach((chip, i) =>
          expect({ chip: chip.id, x: chip.rect.x }).toEqual({
            chip: chip.id,
            x: expect.closeTo(plates[i]!.rect.x, 9),
          }),
        );
        expect(new Set(chips.map((c) => c.rect.y)).size).toBe(1);
        if (phone) {
          // Under the dials' rings (0.88 round their centre, a unit under
          // the plates), the phone's 44 px (2.9 unit) targets clear of them.
          const ring = plates[0]!.rect.y - (1.0 + 0.88) * 0.5;
          for (const chip of chips)
            expect(chip.rect.y + (2.9 / 2) * 0.5).toBeLessThan(ring);
          // The board's name under them, above those with no dial.
          const board = place.labels!(2, null).find((l) => l.id === "at-once")!;
          expect(board.rect.y).toBeLessThan(chips[0]!.rect.y);
          for (const chip of switches.filter((c) => !chips.includes(c)))
            expect(chip.rect.y).toBeLessThan(board.rect.y);
        }
        // Those with no dial stand below those on one.
        const onDial = switches.filter((c) =>
          plates.some((l) => l.id === `plate:${c.id.slice(8)}`),
        );
        const lowest = Math.min(...onDial.map((c) => c.rect.y));
        for (const chip of switches.filter((c) => !onDial.includes(c)))
          expect(chip.rect.y).toBeLessThan(lowest);
        // And none overlaps another control.
        const controls = place.controls(2, null);
        for (const [i, a] of controls.entries())
          for (const b of controls.slice(i + 1))
            expect({ pair: [a.id, b.id], apart: apart(a, b) }).toEqual({
              pair: [a.id, b.id],
              apart: true,
            });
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
      { x: 0, y: 0, z: 0 },
      { w: 4, h: 3, d: 4 },
      0,
      false,
    );
    const labels = place.labels?.(1, null) ?? [];
    const ids = [...labels, ...place.controls(1, null)].map((one) => one.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id.startsWith("plate:"))).toEqual([
      "plate:claude",
      "plate:claude/work",
    ]);
    expect(ids.filter((id) => id.startsWith("agent:"))).toEqual(["agent:a1"]);
    const first = labels.find((one) => one.id === "plate:claude")!;
    expect(
      place.controls(2, null).find((one) => one.id === "at-once:claude")!.rect
        .x,
    ).toBeCloseTo(first.rect.x, 9);
  });

  test("a phone's chart crowds nothing: names in one row, each on its own dial, wrapped to fit, days by one letter, its key on the screen, Back under the switches, its cards apart (X28)", () => {
    const place = islesObservatoryPlace(
      {
        ...facts({ ...atOnce, harnesses: ["claude", "codex"] }),
        gauges: ["claude", "codex"].map(gauge),
      },
      { x: 0, y: 0, z: 0 },
      { w: 4, h: 3, d: 4 },
      0,
      true,
    );
    const controls = place.controls(2, null);
    const one = (id: string) => controls.find((c) => c.id === id)!;
    const [claude, codex] = [one("at-once:claude"), one("at-once:codex")];
    expect(claude.rect.y).toBe(codex.rect.y);
    expect(claude.look).toBe("obs-switch-wrap");
    const plates = (place.labels?.(1, null) ?? []).filter((l) =>
      l.id.startsWith("plate:"),
    );
    expect([claude.rect.x, codex.rect.x]).toEqual(plates.map((l) => l.rect.x));
    expect(claude.rect.x + claude.rect.w / 2).toBeLessThan(
      codex.rect.x - codex.rect.w / 2,
    );
    const back = one("dome");
    for (const chip of [claude, codex])
      expect(back.rect.y + back.rect.h / 2).toBeLessThan(
        chip.rect.y - chip.rect.h / 2,
      );
    const labels = place.labels?.(2, null) ?? [];
    const days = labels.filter((l) => l.id.startsWith("day:"));
    expect(days.length).toBeGreaterThan(0);
    for (const d of days)
      expect(
        renderToStaticMarkup(<>{d.content}</>).replace(/<[^>]+>/g, ""),
      ).toHaveLength(1);
    const hours = labels.filter((l) => l.id.startsWith("hour:"));
    expect(hours.length).toBe(3);
    for (const hour of hours)
      expect(back.rect.y + back.rect.h / 2).toBeLessThan(
        hour.rect.y - hour.rect.h / 2,
      );
    const board = labels.find((l) => l.id === "stars-board")!;
    const key = labels.find((l) => l.id === "hollow")!;
    expect(key.rect.w).toBeLessThanOrEqual(board.rect.w);
    const cards = ["runs", "role", "read"].map(one);
    for (const [a, b] of [
      [cards[0]!, cards[1]!],
      [cards[1]!, cards[2]!],
    ])
      expect(
        b!.rect.x - b!.rect.w / 2 - (a!.rect.x + a!.rect.w / 2),
      ).toBeGreaterThanOrEqual(0.5); // metres: a clear prototype unit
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
    islesObservatoryPlace(
      read,
      { x: 0, y: 0, z: 0 },
      { w: 4, h: 3, d: 4 },
      0,
      false,
      { chosen: null, choose: () => {}, starsBy: by, chooseStars: () => {} },
    );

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
    expect(opened("agent").drawing.facts).not.toBe(opened("day").drawing.facts);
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
