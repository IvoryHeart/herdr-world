// Made-up work for "See an example": the shape World answers with, none of it
// real. Times are relative, so the example always reads as recent.

import { hash } from "./colours.js";

const MINUTE = 60_000;
const DAY = 86_400_000;
const url = "https://example.com/";
const LOOKS = [
  {
    skin: "#f2c9a0",
    hair: "#5a3825",
    hair_style: "bun",
    shirt: "#59a86b",
    pants: "#2e3447",
  },
  {
    skin: "#8d5a3b",
    hair: "#2b2026",
    hair_style: "short",
    shirt: "#e0b33c",
    pants: "#30404a",
  },
  {
    skin: "#e3ad80",
    hair: "#c94f4f",
    hair_style: "long",
    shirt: "#4f7cc9",
    pants: "#4a3b2f",
  },
];

const pane = (pane_id, agent, name, status, title, extra = {}) => ({
  pane_id,
  agent,
  name,
  status,
  title,
  ...extra,
});
const shell = (pane_id, name) => ({ pane_id, name, status: "unknown" });
// `needs`: what World counts as needing you in the room (`needs_you`).
const room = (workspace_id, name, panes, colour, needs = 0) => ({
  workspace_id,
  name,
  colour,
  ...(needs ? { needs_you: needs } : {}),
  tabs: panes.map((one) => ({
    tab_id: `tab-${one.pane_id}`,
    name: one.name,
    panes: [one],
  })),
});
const runtime = (connection_id, workspaces) => ({
  connection_id,
  connection_generation: 1,
  runtime: "herdr-core",
  current: true,
  workspaces,
});
const wait = (kind, connection_id, pane_id, minutes, now) => ({
  kind,
  connection_id,
  pane_id,
  at: now - minutes * MINUTE,
});

const sections = (university, apartments) => [
  { place: "university", state: "live", count: university, needs_you: 0 },
  { place: "library", state: "live", count: null, needs_you: 0 },
  { place: "observatory", state: "live", count: null, needs_you: 0 },
  { place: "apartments", state: "live", count: apartments, needs_you: 0 },
];

export const demoWorld = (now) => ({
  harnesses: {
    claude: { name: "Claude Code", colour: "#e69f00" },
    codex: { name: "Codex", colour: "#56b4e9" },
    pi: { name: "Pi", colour: "#009e73" },
  },
  town: {
    rows: [
      {
        places: ["post", "center", "university", "library", "observatory"],
        right: ["warehouse"],
      },
      { places: ["hosts"], right: [] },
      { places: ["apartments"], right: [] },
    ],
    edge: ["shipyard"],
    buildings: [
      {
        key: "demo",
        label: "laptop",
        host: "demo",
        connection_ids: ["demo"],
        theme: 0,
        needs_you: 3,
        unreachable_rooms: 0,
      },
      {
        key: "demo-studio",
        label: "studio",
        host: "demo-studio",
        connection_ids: ["demo-studio"],
        theme: 1,
        needs_you: 1,
        unreachable_rooms: 0,
      },
    ],
    working: 4,
    finished: 3,
  },
  needs_you: 5,
  // Oldest first: one World placed on no terminal here, one from a plain
  // terminal (a watcher's `herdr-world ask`), one from an agent.
  asks: [
    { ask_id: "ask-demo-1", at: now - 40 * MINUTE },
    {
      ask_id: "ask-demo-2",
      at: now - 12 * MINUTE,
      connection_id: "demo",
      pane_id: "d6",
    },
    {
      ask_id: "ask-demo-3",
      at: now - 7 * MINUTE,
      connection_id: "demo",
      pane_id: "d4",
    },
  ],
  reception: [
    wait("blocked", "demo", "d2", 4, now),
    wait("blocked", "demo-studio", "s1", 2, now),
    wait("done", "demo", "d3", 26, now),
    wait("done", "demo", "d9", 31, now),
    wait("done", "demo-studio", "s3", 9, now),
  ],
  hosts: [
    { type: "local", connection_ids: ["demo"] },
    { type: "ssh", connection_ids: ["demo-studio"] },
  ],
  groups: [
    {
      key: "demo",
      label: "laptop",
      sections: sections(3, 128),
      runtimes: [
        runtime("demo", [
          room(
            "garden",
            "garden-planner",
            [
              pane("d1", "claude", "Juniper", "working", "Seed calendar view"),
              pane("d2", "codex", "Rowan", "blocked", "Migrate plant table"),
              pane("d5", "claude", "Sorrel", "working", "Frost warnings"),
              shell("d6", "dev server"),
            ],
            "green",
            2,
          ),
          room(
            "recipes",
            "recipe-box",
            [
              pane("d3", "claude", "Maple", "done", "Import from a photo", {
                finished: true,
              }),
              pane("d4", "claude", "Hazel", "working", "Shopping list sync", {
                needs_you: true,
              }),
            ],
            "orange",
            1,
          ),
          room(
            "notes",
            "notes",
            [
              pane("d7", "codex", "Clover", "idle", "Full-text search"),
              pane("d9", "claude", "Fern", "done", "Export to Markdown", {
                finished: true,
              }),
              shell("d8", "tests"),
            ],
            "purple",
          ),
        ]),
      ],
    },
    {
      key: "demo-studio",
      label: "studio",
      sections: sections(2, 41),
      runtimes: [
        runtime("demo-studio", [
          room(
            "weather",
            "weather-station",
            [
              pane("s1", "claude", "Aspen", "blocked", "Rain gauge driver"),
              pane("s2", "codex", "Birch", "working", "Nightly forecast job"),
              pane("s3", "codex", "Willow", "done", "Wind chart colours", {
                finished: true,
              }),
              pane("s4", "claude", "Linden", "idle", "Battery report"),
            ],
            "blue",
            1,
          ),
        ]),
      ],
    },
  ],
});

// ── Books ─────────────────────────────────────────────────────────────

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
    instructions: files.filter((one) => /^(you|gar|rec)$/.test(one)).length,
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
  m1: "# Frost dates\n\nThe hill garden is two weeks behind the valley.\n",
  m2: "# Seed supplier\n\nOrders ship on Tuesdays.\n",
};

function demoLibrary(now) {
  const entry = (id, source_id, path, days, stale = false) => ({
    id,
    source_id,
    path,
    size: TEXT[id].length,
    modified_at: now - days * DAY,
    stale,
    state: "available",
  });
  return {
    projects: [
      project("garden", "garden-planner"),
      project("recipes", "recipe-box"),
    ],
    agents: [
      { id: "d1", project_id: "garden" },
      { id: "d2", project_id: "garden" },
      { id: "d5", project_id: "garden" },
      { id: "d3", project_id: "recipes" },
      { id: "d4", project_id: "recipes" },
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
    ],
    entries: [
      entry("you", "s-you", "AGENTS.md", 12),
      entry("gar", "s-gar", "AGENTS.md", 2),
      entry("style", "s-style", "plain-words.md", 40, true),
      entry("m1", "s-mem", "frost-dates.md", 5),
      entry("m2", "s-mem", "seed-supplier.md", 61, true),
      entry("rec", "s-rec", "AGENTS.md", 20),
    ],
    readers: [
      reader("d1", "claude", ["you", "gar", "style", "m1", "m2"]),
      reader("d2", "codex", ["you", "gar"]),
      reader("d5", "claude", ["you", "gar", "style", "m1", "m2"]),
      reader("d3", "claude", ["you", "rec"]),
      reader("d4", "claude", ["you", "rec"]),
    ],
    past_readers: [{}, {}],
    fixes: [],
  };
}

export const demoText = (id) => TEXT[id] ?? "";

// ── Crates ────────────────────────────────────────────────────────────

function demoWarehouse(now) {
  const merged = (number, title, days) => ({
    number,
    title,
    mergedAt: now - days * DAY,
    url,
  });
  const release = (tag, days, channel = "stable") => ({
    id: tag,
    tag,
    channel,
    publishedAt: now - days * DAY,
    url,
  });
  const stored = (repo, health, pullRequests, items) => ({
    repo,
    state: "fresh",
    data: {
      main: { health, url },
      releases: { items },
      waiting: {
        state: "ready",
        baseline: { tag: items[0].tag },
        pullRequests,
        complete: true,
        compareUrl: url,
      },
    },
  });
  return {
    projects: [
      stored(
        "example-org/garden-planner",
        "pass",
        [
          merged(128, "Seed calendar for cold frames", 0.2),
          merged(126, "Frost warnings on the week view", 0.9),
          merged(125, "Remember the last garden you opened", 1.4),
          merged(121, "Print a sowing plan", 3),
        ],
        [release("v2.4.0", 6), release("v2.3.1", 19), release("v2.3.0", 27)],
      ),
      stored(
        "example-org/recipe-box",
        "fail",
        [
          merged(64, "Import a recipe from a photo", 0.5),
          merged(61, "Keep the units a recipe was written in", 2),
        ],
        [release("v1.9.0-rc.1", 4, "prerelease"), release("v1.8.2", 33)],
      ),
    ],
    list: {
      instances: {
        items: [
          {
            id: "a",
            version: "2.4.0",
            port: 9100,
            kind: "installed",
            state: "fresh",
            startedAt: now - 2 * DAY,
          },
          {
            id: "b",
            version: "dev",
            port: 9101,
            kind: "source",
            state: "fresh",
            startedAt: now - DAY / 12,
          },
        ],
      },
    },
  };
}

const demoPulls = (now) => {
  const pull = (number, title, bay, why) => ({
    number,
    title,
    url,
    author: null,
    bay,
    why,
    unknown: false,
    updated_at: now - number * MINUTE,
  });
  return {
    refreshing: false,
    github: { state: "connected", detail: "Signed in" },
    bays: [
      { id: "ready", label: "Ready" },
      { id: "your_review", label: "Your review" },
      { id: "failing", label: "Failing" },
      { id: "waiting", label: "Waiting" },
      { id: "changes", label: "Changes" },
      { id: "draft", label: "Draft" },
    ],
    projects: [
      {
        repo: "example-org/garden-planner",
        open: 3,
        pulls: [
          pull(131, "Sow by moon phase", "ready", "ready to merge"),
          pull(130, "Migrate the plant table", "failing", "1 check failing"),
          pull(127, "Watering reminders", "draft", "still a draft"),
        ],
      },
      {
        repo: "example-org/recipe-box",
        open: 1,
        pulls: [
          pull(66, "Sync the shopping list", "waiting", "waiting for CI"),
        ],
      },
    ],
  };
};

// ── Limits, use, colleges and flats ───────────────────────────────────

const DEMO_USE = [
  ["garden", "demo", 48_200_000, 312],
  ["weather", "demo-studio", 21_900_000, 140],
  ["recipes", "demo", 17_400_000, 96],
  ["notes", "demo", 6_300_000, 41],
];
const figure = (value) => ({ value, coverage: "complete" });
const measured = (tokens, minutes) => ({
  total_tokens: figure(tokens),
  active_ms: figure(minutes * MINUTE),
  waiting_on_you_ms: figure(Math.round(minutes * 0.12) * MINUTE),
  prs_opened: figure(7),
  prs_merged: figure(5),
  reported_cost_usd: figure(null),
  estimated_cost_usd: figure(null),
});

function demoUsage(now, by) {
  const pace = (
    connection_id,
    harness,
    window_minutes,
    used,
    even,
    hours,
    tone,
    text,
  ) => ({
    connection_id,
    harness,
    window_minutes,
    used_percent: used,
    even_percent: even,
    resets_at: now + hours * 60 * MINUTE,
    tone,
    text,
  });
  const names = {
    room: (id) => ({ workspace_id: id }),
    project: (id) => ({ project_id: id }),
    agent: (id, k) => ({ pane_id: ["d1", "s2", "d4", "d7"][k] }),
  };
  return {
    observed_at: now,
    total: measured(93_800_000, 589),
    projects: DEMO_USE.map(([id]) => ({
      id,
      label:
        {
          garden: "garden-planner",
          weather: "weather-station",
          recipes: "recipe-box",
        }[id] ?? id,
    })),
    rows: DEMO_USE.map(([id, connection_id, tokens, minutes], k) => ({
      key: id,
      identity: {
        connection_id,
        connection_generation: 1,
        ...names[by](id, k),
      },
      ...measured(tokens, minutes),
    })),
    limits: [
      { connection_id: "demo", harness: "claude", state: "available" },
      { connection_id: "demo", harness: "codex", state: "available" },
      {
        connection_id: "demo-studio",
        harness: "pi",
        state: "unavailable",
        reason: "no limits to read",
      },
    ],
    paces: [
      pace(
        "demo",
        "claude",
        300,
        62,
        48,
        2.6,
        "bad",
        "Too fast: runs out about 16:40",
      ),
      pace(
        "demo",
        "claude",
        10_080,
        31,
        44,
        94,
        "good",
        "On pace: about 70% by the reset",
      ),
      pace(
        "demo",
        "codex",
        10_080,
        18,
        20,
        134,
        "good",
        "On pace: about 90% by the reset",
      ),
    ],
    at_work: { claude: 2, codex: 1 },
  };
}

const demoHarnesses = () => {
  const one = (harness, state, skills = [], servers = []) => ({
    harness,
    state,
    skills: skills.map((name) => ({ name, source: "user" })),
    servers: servers.map((name) => ({ name })),
  });
  return {
    hosts: [
      {
        connection_id: "demo",
        harnesses: [
          one(
            "claude",
            "ready",
            ["frost-tables", "plain-words", "release-notes"],
            ["calendar"],
          ),
          one("codex", "ready", ["plain-words"]),
          one("pi", "not-installed"),
        ],
      },
      {
        connection_id: "demo-studio",
        harnesses: [
          one("claude", "ready", ["sensor-notes"]),
          one("codex", "needs-sign-in"),
        ],
      },
    ],
  };
};

const demoProfiles = () => ({
  profiles: [
    {
      id: "p1",
      name: "Gardener",
      harness: "claude",
      model: "opus",
      effort: "high",
      skills: ["frost-tables"],
      color: "green",
      look: LOOKS[0],
    },
    {
      id: "p2",
      name: "Reviewer",
      harness: "codex",
      model: null,
      effort: "medium",
      skills: [],
      color: "blue",
      look: LOOKS[1],
    },
    {
      id: "p3",
      name: "Scribe",
      harness: "claude",
      model: "haiku",
      effort: null,
      skills: ["plain-words"],
      color: "orange",
      look: LOOKS[2],
    },
  ],
});

function demoApartments(now) {
  const done = [
    [
      "Poppy",
      "garden-planner",
      "laptop",
      "claude",
      3,
      "Added the frost calendar",
    ],
    [
      "Bracken",
      "weather-station",
      "studio",
      "codex",
      7,
      "Fixed the wind chart's scale",
    ],
    [
      "Thistle",
      "recipe-box",
      "laptop",
      "claude",
      20,
      "Read units from old recipes",
    ],
    ["Yarrow", "notes", "laptop", "claude", 27, "Wrote the export tests"],
    [
      "Alder",
      "weather-station",
      "studio",
      "codex",
      49,
      "Calibrated the rain gauge",
    ],
    [
      "Sage",
      "garden-planner",
      "laptop",
      "claude",
      70,
      "Printed the sowing plan",
    ],
  ];
  return {
    counts: {
      total: 169,
      reading: false,
      harnesses: [
        { harness: "claude", total: 121 },
        { harness: "codex", total: 48 },
      ],
    },
    found: 169,
    offset: 0,
    residents: done.map(
      ([name, room, connection_label, harness, hours, summary], k) => ({
        id: `r${k}`,
        name,
        room,
        connection_label,
        connection_id: "demo",
        look_seed: hash(`old-${k}`),
        harness,
        summary,
        moved_out_at: now - hours * 60 * MINUTE,
        look: LOOKS[k % 3],
      }),
    ),
  };
}

const after = (args, flag) => args[args.indexOf(flag) + 1];

/** World's made-up answer to a command this window runs. */
export function demoReply(args, now) {
  const [command, action, repo] = args;
  const result = (value) => ({ ok: true, result: value });
  if (command === "ls") return result(demoWorld(now));
  if (command === "weather")
    return {
      weather: {
        state: "available",
        current: {
          condition: "cloudy",
          intensity: 0.3,
          temperatureC: 14,
          isDay: true,
        },
      },
    };
  if (command === "pulls") return result(demoPulls(now));
  if (command === "usage")
    return result(demoUsage(now, after(args, "--group-by")));
  if (command === "harnesses") return result(demoHarnesses());
  if (command === "profiles") return result(demoProfiles());
  if (command === "apartments") return result(demoApartments(now));
  if (command === "memory") return result(demoLibrary(now));
  const { projects, list } = demoWarehouse(now);
  return action === "list"
    ? { ...list, repositories: projects.map((one) => one.repo) }
    : projects.find((one) => one.repo === repo);
}
