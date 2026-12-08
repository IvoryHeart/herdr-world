import { describe, expect, test } from "bun:test";
import type { UsageRunsAtOnce } from "../../../../shared/usageAnalytics";
import {
  type IslesObservatoryFacts,
  islesObservatoryPlace,
} from "./islesObservatory";
import { islesSkyline } from "./islesSkyline";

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
      controls.filter((c) => c.pressed).map((c) => c.id);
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
