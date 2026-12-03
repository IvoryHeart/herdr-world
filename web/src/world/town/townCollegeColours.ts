import type { CollegeHarness } from "../../../../shared/harnessColleges";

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
 * Each college's colours: the spec-stage design's harness palette toned
 * toward Town's muted stone and wood (docs/design/style-guide.md), so a
 * college reads by its colour without outshouting the Town around it.
 * Presentation only: a harness's colour is no World fact.
 */
const SPEC_COLLEGE: Record<
  CollegeHarness,
  readonly [string, string, string, string]
> = {
  claude: ["#c4673f", "#f1c7a2", "#7c3a22", "#ead6bb"],
  codex: ["#2f8088", "#a6dbd4", "#1b4d54", "#d3e6e2"],
  pi: ["#4c64c8", "#bcc8f6", "#2b3b88", "#d9def3"],
  omp: ["#5e8f3c", "#cde3a6", "#365a20", "#dde9ca"],
  kimi: ["#8a4f9e", "#e2c6ee", "#56285f", "#e8dcef"],
  grok: ["#5b6f86", "#c9d5e3", "#34445a", "#dde3ea"],
  muse: ["#b8506a", "#f2c2ce", "#702b3c", "#f0d9de"],
  agy: ["#c2902f", "#f3dea6", "#7a5513", "#efe3c6"],
};
export const TOWN_COLLEGE_COLOURS = Object.fromEntries(
  Object.entries(SPEC_COLLEGE).map(([harness, [main, light, dark, wall]]) => [
    harness,
    {
      main: mix(main, "#8c8476", 0.35),
      light: mix(light, "#e8dfcc", 0.4),
      dark: mix(dark, "#3a332c", 0.3),
      wall: mix(wall, "#d8cfbd", 0.55),
    },
  ]),
) as Record<
  CollegeHarness,
  { main: string; light: string; dark: string; wall: string }
>;
