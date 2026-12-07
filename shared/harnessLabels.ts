/**
 * Each harness's one display name and one colour, keyed by Herdr's agent id
 * (#1690), from World's one harness registry (shared/harnessRegistry.ts). Every view (Apartments' plates and resident cards, the
 * Observatory closed and open, the Town and Board harness lens, the Library,
 * the launcher and profile editor, usage text and `herdr-world usage`) reads
 * these two functions, never a table of its own, so a harness looks the same
 * in every building.
 *
 * The name is the harness's full product name: what Integrations lists and
 * what World's search matches ("Claude Code" finds a Claude agent, #1329).
 * The colours keep the Okabe–Ito colour-blind safe hues for Claude, Codex and
 * Pi (the lens palette); the rest are told apart from them and each other.
 * Grouping harnesses into "Other" is a view's presentation; it never changes
 * a harness's colour.
 */
import {
  HARNESS_REGISTRY,
  harnessEntry,
  knownHarness,
} from "./harnessRegistry";

/**
 * The harnesses World supports (what Integrations lists and usage's "Not
 * used this window" counts), in Integrations' order.
 */
export const WORLD_HARNESSES: readonly string[] = HARNESS_REGISTRY.filter(
  (each) => each.integration,
).map((each) => each.id);

/** "Claude Code", "Codex", "Pi": a harness's one display name. */
export const harnessName = (harness: string) => harnessEntry(harness).name;

/** A harness's one colour; one without an entry is grey-blue. */
export const harnessColour = (harness: string) =>
  knownHarness(harness) ? harnessEntry(harness).colour : "#8f9ab8";

/**
 * A new agent's default tab name when the launch names none: its harness id,
 * capitalised ("Claude", "Kimi"), so its agent name stays the id (`claude`,
 * `claude-2`). It names a new tab, not the harness; views show harnessName.
 */
export const harnessTabName = (harness: string) =>
  harness.charAt(0).toUpperCase() + harness.slice(1);
