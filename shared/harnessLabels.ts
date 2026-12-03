/**
 * Each harness's full product name, keyed by Herdr's agent id: what
 * Integrations lists and what World's search matches ("Claude Code" finds a
 * Claude agent, #1329).
 */
export const HARNESS_LABELS: Readonly<Record<string, string>> = {
  claude: "Claude Code",
  codex: "Codex",
  pi: "Pi",
  omp: "Oh My Pi",
  copilot: "GitHub Copilot",
  devin: "Devin",
  droid: "Droid",
  kimi: "Kimi Code",
  opencode: "OpenCode",
  kilo: "Kilo Code",
  hermes: "Hermes",
  qodercli: "Qoder",
  qwen: "Qwen Code",
  letta: "Letta",
  cursor: "Cursor",
  mastracode: "Mastra Code",
  "antigravity-cli": "Antigravity",
  grok: "Grok",
};

/**
 * Each harness's colour wherever World tells harnesses apart (the
 * observatory's name plates, its split bars and day stacks): one mapping for
 * every view, never a view's own. A harness without one is grey-blue.
 */
const HARNESS_COLOURS: Readonly<Record<string, string>> = {
  claude: "#e8875c",
  codex: "#6cc4ee",
  pi: "#b48cf0",
  gemini: "#f2cf55",
  kimi: "#5fcf95",
  "antigravity-cli": "#ee78b4",
  grok: "#d8dce6",
  omp: "#c79a5e",
  opencode: "#7fd8c8",
  copilot: "#8fa8ff",
  cursor: "#a6b0c0",
  qwen: "#9d8cff",
  devin: "#5fb0a0",
  droid: "#e0a040",
  kilo: "#c0e070",
  hermes: "#f09090",
  qodercli: "#70c0f0",
  letta: "#d0a0e0",
  mastracode: "#90d070",
};

export const harnessColour = (harness: string) =>
  HARNESS_COLOURS[harness] ?? "#8f9ab8";
