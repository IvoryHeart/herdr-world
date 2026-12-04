/**
 * Each harness's one display name and one colour, keyed by Herdr's agent id
 * (#1690). Every view (Apartments' plates and resident cards, the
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
type HarnessDisplay = { readonly name: string; readonly colour: string };

/** The harnesses Herdr runs that World supports, in Integrations' order. */
const HERDR_HARNESSES: Readonly<Record<string, HarnessDisplay>> = {
  claude: { name: "Claude Code", colour: "#e69f00" },
  codex: { name: "Codex", colour: "#56b4e9" },
  pi: { name: "Pi", colour: "#009e73" },
  omp: { name: "Oh My Pi", colour: "#c79a5e" },
  copilot: { name: "GitHub Copilot", colour: "#8fa8ff" },
  devin: { name: "Devin", colour: "#5fb0a0" },
  droid: { name: "Droid", colour: "#d55e00" },
  kimi: { name: "Kimi Code", colour: "#5fcf95" },
  opencode: { name: "OpenCode", colour: "#7fd8c8" },
  kilo: { name: "Kilo Code", colour: "#c0e070" },
  hermes: { name: "Hermes", colour: "#f09090" },
  qodercli: { name: "Qoder", colour: "#5b7fd6" },
  qwen: { name: "Qwen Code", colour: "#9d8cff" },
  letta: { name: "Letta", colour: "#d0a0e0" },
  cursor: { name: "Cursor", colour: "#a6b0c0" },
  mastracode: { name: "Mastra Code", colour: "#90d070" },
  "antigravity-cli": { name: "Antigravity", colour: "#ee78b4" },
  grok: { name: "Grok", colour: "#d8dce6" },
};

/** Harnesses World reads usage of that Herdr does not list. */
const READ_ONLY_HARNESSES: Readonly<Record<string, HarnessDisplay>> = {
  gemini: { name: "Gemini", colour: "#f2cf55" },
};

/** A harness without an entry: its id, capitalised, in grey-blue. */
const UNKNOWN_COLOUR = "#8f9ab8";

const own = (table: Readonly<Record<string, HarnessDisplay>>, id: string) =>
  Object.prototype.hasOwnProperty.call(table, id) ? table[id] : undefined;

const display = (harness: string) =>
  own(HERDR_HARNESSES, harness) ?? own(READ_ONLY_HARNESSES, harness);

/**
 * The harnesses World supports (what Integrations lists and usage's "Not
 * used this window" counts), in Integrations' order.
 */
export const WORLD_HARNESSES: readonly string[] = Object.keys(HERDR_HARNESSES);

/** "Claude Code", "Codex", "Pi": a harness's one display name. */
export const harnessName = (harness: string) =>
  display(harness)?.name ?? harness.charAt(0).toUpperCase() + harness.slice(1);

/** A harness's one colour; one without an entry is grey-blue. */
export const harnessColour = (harness: string) =>
  display(harness)?.colour ?? UNKNOWN_COLOUR;

/**
 * A new agent's default tab name when the launch names none: its harness id,
 * capitalised ("Claude", "Kimi"), so its agent name stays the id (`claude`,
 * `claude-2`). It names a new tab, not the harness; views show harnessName.
 */
export const harnessTabName = (harness: string) =>
  harness.charAt(0).toUpperCase() + harness.slice(1);
