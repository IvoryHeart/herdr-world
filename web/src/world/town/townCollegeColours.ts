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

export type TownCollegeColours = {
  main: string;
  light: string;
  dark: string;
  wall: string;
};

const toned = new Map<string, TownCollegeColours>();

/**
 * A harness's college colours: its one colour (shared/harnessLabels.ts, the
 * same the Observatory and every other view use) toned toward Town's muted
 * stone and wood (docs/design/style-guide.md), so a college reads by its
 * colour without outshouting the Town around it. Any harness has them,
 * including one only its runtime reports.
 */
export function townCollegeColours(harness: string): TownCollegeColours {
  const cached = toned.get(harness);
  if (cached) return cached;
  const base = harnessColour(harness);
  const colours = {
    main: mix(base, "#8c8476", 0.35),
    light: mix(base, "#e8dfcc", 0.6),
    dark: mix(base, "#3a332c", 0.55),
    wall: mix(base, "#d8cfbd", 0.8),
  };
  toned.set(harness, colours);
  return colours;
}
