import {
  COLLEGE_HARNESSES,
  type CollegeHarness,
  collegeKind,
} from "../../../../shared/harnessColleges";
import { harnessColour } from "../../../../shared/harnessLabels";

/** A colour `amount` of the way from `from` to `to` (both #rrggbb). */
export function mix(from: string, to: string, amount: number) {
  const channel = (hex: string, at: number) =>
    Number.parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16);
  const out = [0, 1, 2].map((at) =>
    Math.round(
      channel(from, at) + (channel(to, at) - channel(from, at)) * amount,
    )
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${out.join("")}`;
}

/**
 * Each college's colours: its harness's one colour (shared/harnessLabels.ts,
 * the same the Observatory and every other view use) toned toward Town's
 * muted stone and wood (docs/design/style-guide.md), so a college reads by
 * its colour without outshouting the Town around it.
 */
export const TOWN_COLLEGE_COLOURS = Object.fromEntries(
  COLLEGE_HARNESSES.map((harness) => {
    const base = harnessColour(collegeKind(harness));
    return [
      harness,
      {
        main: mix(base, "#8c8476", 0.35),
        light: mix(base, "#e8dfcc", 0.6),
        dark: mix(base, "#3a332c", 0.55),
        wall: mix(base, "#d8cfbd", 0.8),
      },
    ];
  }),
) as Record<
  CollegeHarness,
  { main: string; light: string; dark: string; wall: string }
>;
