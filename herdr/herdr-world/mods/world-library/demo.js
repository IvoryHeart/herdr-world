// Made-up books and readers for "See an example", in the shapes World
// answers with. None of it is real.
import { library } from "./model.js";

const DAY = 86_400_000;

const project = (id, label) => ({ id, label, path: `/work/${label}` });
const source = (id, kind, scope, path, projects = [], shape = "file") => ({
  id,
  kind,
  scope,
  path,
  shape,
  state: "available",
  project_ids: projects,
});
const reader = (agent_id, harness, files) => ({
  agent_id,
  harness,
  counts: {
    instructions: files.filter((one) => /^(you|gar|rec|wea)$/.test(one)).length,
    rules: files.filter((one) => one === "style").length,
    memory: files.filter((one) => /^m/.test(one)).length,
  },
  files: files.map((entry_id) => ({ entry_id, mode: "startup-candidate" })),
});

const TEXT = {
  you: "# How I like to work\n\n- Keep changes small and finish them.\n- Say what you checked, and what you did not.\n- Ask before you delete anything.\n",
  gar: "# garden-planner\n\nA calendar for what to sow and when.\n\n## Before you change dates\n\nFrost dates come from `data/frost.json`. **Never** hard-code a month.\n\n1. Run the calendar tests.\n2. Check a northern and a southern garden.\n",
  style:
    "# Plain words\n\nLabels name the thing: *Sow*, *Plant out*, *Harvest*.\n",
  rec: "# recipe-box\n\nRecipes keep the units they were written in.\n",
  wea: "# weather-station\n\nThe rain gauge reports every ten minutes.\n",
  m1: "# Frost dates\n\nThe hill garden is two weeks behind the valley.\n",
  m2: "# Seed supplier\n\nOrders ship on Tuesdays.\n",
};

const SHELF = {
  connection: "demo",
  label: "laptop",
  names: {
    d1: "Juniper",
    d2: "Rowan",
    d5: "Sorrel",
    d3: "Maple",
    d4: "Hazel",
    s1: "Aspen",
  },
  rooms: {},
};

export function demoLibrary(now) {
  const entry = (id, source_id, path, days, stale = false) => ({
    id,
    source_id,
    path,
    size: TEXT[id].length,
    modified_at: now - days * DAY,
    stale,
    state: "available",
  });
  const catalog = {
    projects: [
      project("garden", "garden-planner"),
      project("recipes", "recipe-box"),
      project("weather", "weather-station"),
    ],
    agents: [
      { id: "d1", project_id: "garden" },
      { id: "d2", project_id: "garden" },
      { id: "d5", project_id: "garden" },
      { id: "d3", project_id: "recipes" },
      { id: "d4", project_id: "recipes" },
      { id: "s1", project_id: "weather" },
    ],
    sources: [
      source("s-you", "instructions", "user", "/work/AGENTS.md"),
      source("s-gar", "instructions", "project", "/work/garden/AGENTS.md", [
        "garden",
      ]),
      source(
        "s-style",
        "rules",
        "project",
        "/work/garden/rules",
        ["garden"],
        "directory",
      ),
      source(
        "s-mem",
        "memory",
        "project",
        "/work/garden/memory",
        ["garden"],
        "directory",
      ),
      source("s-rec", "instructions", "project", "/work/recipes/AGENTS.md", [
        "recipes",
      ]),
      source("s-wea", "instructions", "project", "/work/weather/AGENTS.md", [
        "weather",
      ]),
    ],
    entries: [
      entry("you", "s-you", "AGENTS.md", 12),
      entry("gar", "s-gar", "AGENTS.md", 2),
      entry("style", "s-style", "plain-words.md", 40, true),
      entry("m1", "s-mem", "frost-dates.md", 5),
      entry("m2", "s-mem", "seed-supplier.md", 61, true),
      entry("rec", "s-rec", "AGENTS.md", 20),
      entry("wea", "s-wea", "AGENTS.md", 8),
    ],
    readers: [
      reader("d1", "claude", ["you", "gar", "style", "m1", "m2"]),
      reader("d2", "codex", ["you", "gar"]),
      reader("d5", "claude", ["you", "gar", "style", "m1", "m2"]),
      reader("d3", "claude", ["you", "rec"]),
      reader("d4", "claude", ["you", "rec"]),
      reader("s1", "claude", ["you", "wea"]),
    ],
    past_readers: [{}, {}],
    fixes: [],
  };
  return { shelves: [SHELF], view: library(catalog, SHELF) };
}

export const demoText = (id) => TEXT[id] ?? "";
