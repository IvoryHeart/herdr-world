import { harnessColour, harnessName } from "../../../../shared/harnessLabels";
import type { OfficeAgent } from "../officeProjectionTypes";

/**
 * The harness lens's categories (Town and Board). Claude, Codex and Pi are
 * shown by their one name and colour (shared/harnessLabels.ts, as every view
 * shows them, #1690); the rest group as Other agent, a presentation category
 * with a lens colour of its own (townLens.css), never a harness's.
 */
export type TownHarness = "claude" | "codex" | "pi" | "other" | "shell";

/** The legend's order. */
export const TOWN_HARNESSES: readonly TownHarness[] = [
  "claude",
  "codex",
  "pi",
  "other",
  "shell",
];

const GROUPS = {
  other: { name: "Other agent", colour: "var(--town-lens-h-other)" },
  shell: { name: "Plain shell", colour: "var(--town-lens-h-shell)" },
};

export const townHarnessName = (harness: TownHarness) =>
  harness === "other" || harness === "shell"
    ? GROUPS[harness].name
    : harnessName(harness);

const townHarnessColour = (harness: TownHarness) =>
  harness === "other" || harness === "shell"
    ? GROUPS[harness].colour
    : harnessColour(harness);

/** The harness lens's legend: each category's name and colour. */
export const TOWN_HARNESS_SWATCHES: readonly {
  label: string;
  color: string;
}[] = TOWN_HARNESSES.map((harness) => ({
  label: townHarnessName(harness),
  color: townHarnessColour(harness),
}));

export function townHarnessOf(
  agent: Pick<OfficeAgent, "harness">,
): TownHarness {
  const name = agent.harness?.toLowerCase() ?? "";
  return name === "claude" || name === "codex" || name === "pi"
    ? name
    : "other";
}
