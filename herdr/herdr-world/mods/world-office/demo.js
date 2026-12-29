// Made-up work for "See an example": the shape World answers with, none of it
// real. Times are relative, so the example always reads as recent.

const MINUTE = 60_000;

const pane = (pane_id, agent, name, status, title, extra = {}) => ({
  pane_id,
  agent,
  name,
  status,
  title,
  ...extra,
});
const shell = (pane_id, name) => ({ pane_id, name, status: "unknown" });
const room = (workspace_id, name, panes, colour) => ({
  workspace_id,
  name,
  colour,
  tabs: panes.map((one) => ({
    tab_id: `tab-${one.pane_id}`,
    name: one.name,
    panes: [one],
  })),
});
const runtime = (connection_id, workspaces) => ({
  connection_id,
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

export const demoWorld = (now) => ({
  needs_you: 3,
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
          ),
        ]),
      ],
    },
  ],
});
