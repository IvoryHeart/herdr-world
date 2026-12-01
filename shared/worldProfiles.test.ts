import { expect, test } from "bun:test";
import {
  type ProfilesConnection,
  legacyTownMasterTarget,
  parseWorldProfiles,
  publishedProfiles,
} from "./worldProfiles";

const pane = (id: string, extra: Record<string, unknown> = {}) => ({
  pane_id: `pane-${id}`,
  terminal_id: `terminal-${id}`,
  agent: "claude",
  agent_name: "lead",
  name: "lead",
  ...extra,
});
const connection = (
  panes: Record<string, unknown>[],
  extra: Partial<ProfilesConnection> = {},
): ProfilesConnection => ({
  connection_id: "alpha",
  generation: 7,
  stale: false,
  actionable: true,
  snapshot: { panes },
  ...extra,
});

test("World picks the one current agent a legacy Town master name names", () => {
  expect(legacyTownMasterTarget(" LEAD ", [connection([pane("a")])])).toEqual({
    connection_id: "alpha",
    connection_generation: 7,
    terminal_id: "terminal-a",
    pane_id: "pane-a",
  });
  // A herdr-core runtime is controllable without a TUI lease.
  expect(
    legacyTownMasterTarget("lead", [
      connection([pane("a")], { actionable: false, runtime: "herdr-core" }),
    ])?.terminal_id,
  ).toBe("terminal-a");
});

test.each([
  "missing",
  "stale",
  "unactionable",
  "duplicate",
  "shell",
  "unloaded",
])("%s observations match nothing and never guess", (mode) => {
  const connections =
    mode === "missing"
      ? [connection([])]
      : mode === "unloaded"
        ? [{ ...connection([]), snapshot: null }]
        : mode === "duplicate"
          ? [
              connection([pane("a")]),
              connection([pane("b")], { connection_id: "beta" }),
            ]
          : [
              connection(
                [pane("a", mode === "shell" ? { agent: null } : {})],
                mode === "stale"
                  ? { stale: true }
                  : mode === "unactionable"
                    ? { actionable: false }
                    : {},
              ),
            ];
  expect(legacyTownMasterTarget("lead", connections)).toBeNull();
});

test.each([null, "", "  ", 42, "x".repeat(65)])(
  "invalid name %j matches nothing",
  (name) => {
    expect(legacyTownMasterTarget(name, [connection([pane("a")])])).toBeNull();
  },
);

test("the agent's own name takes priority over its World name; a unique World name also matches", () => {
  for (const native of [true, false]) {
    const panes = [pane("label", { agent_name: null, name: "Lead" })];
    if (native) panes.push(pane("native"));
    expect(
      legacyTownMasterTarget("lead", [connection(panes)])?.terminal_id,
    ).toBe(native ? "terminal-native" : "terminal-label");
  }
});

test("published profiles round-trip through the browser's parser", () => {
  const published = publishedProfiles(
    {
      profiles: [
        { id: "designer", name: "Designer", chime: "glass", town_master: true },
      ],
      assignments: [
        {
          connection_id: "alpha",
          terminal_id: "terminal-a",
          profile_id: "designer",
        },
      ],
      town_master: { connection_id: "alpha", terminal_id: "terminal-a" },
    },
    [connection([pane("a")])],
  );
  expect(published.agents).toEqual([
    {
      connection_id: "alpha",
      terminal_id: "terminal-a",
      profile_id: "designer",
      name: "Designer",
      known: true,
      chime: "glass",
      offers_town_master: true,
    },
  ]);
  expect(parseWorldProfiles(JSON.parse(JSON.stringify(published)))).toEqual(
    published,
  );
  expect(parseWorldProfiles({ agents: [{ chime: "nope" }] })).toEqual({
    town_master: null,
    agents: [],
  });
});
