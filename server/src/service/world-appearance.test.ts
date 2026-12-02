import { expect, test } from "bun:test";
import { STARTER_PROFILES } from "../../../shared/agentProfile";
import { terminalKey } from "../../../shared/relations";
import { resolveWorldAppearance } from "../../../shared/worldAppearance";
import { appearanceInputs, savedBoardRows } from "./world-appearance";

test("World republishes only when its saved pins, colours or looks change", () => {
  let document = {
    layout: { desk_pins: {} as Record<string, unknown>, colors: {} },
    relations: { spawns: [], groups: [] },
  } as Record<string, unknown>;
  const saved = savedBoardRows(() => ({ get: () => document as never }));
  expect(saved.saved()).toEqual({});
  expect(saved.refresh()).toBe(false);
  document = {
    ...document,
    layout: { desk_pins: { "tui:t1": { cell: null } }, colors: {} },
  };
  expect(saved.refresh()).toBe(true);
  expect(saved.saved() as Record<string, unknown>).toEqual({
    "tui:t1": { cell: null },
  });
  expect(saved.refresh()).toBe(false);
  document = {
    ...document,
    layout: { desk_pins: { "tui:t1": { cell: null } }, colors: { a: "red" } },
  };
  expect(saved.refresh()).toBe(true);
  expect(saved.appearance().layout.colors).toEqual({ a: "red" });
  expect(saved.refresh()).toBe(false);
});

const profile = STARTER_PROFILES[0]!;
const pane = (terminal: string, tokens?: Record<string, unknown>) => ({
  pane_id: `p-${terminal}`,
  terminal_id: terminal,
  workspace_id: "w1",
  tab_id: "t1",
  ...(tokens ? { tokens } : {}),
});

test("a terminal's profile is World's assignment, else its pane's World tokens", () => {
  const inputs = appearanceInputs(
    { layout: { colors: {} } },
    {
      profiles: [profile],
      assignments: [
        { connection_id: "tui", terminal_id: "a", profile_id: profile.id },
      ],
    },
  );
  const result = resolveWorldAppearance(inputs, [
    {
      connection_id: "tui",
      state: "ready",
      generation: 1,
      snapshot_generation: 1,
      stale: false,
      actionable: true,
      snapshot: {
        workspaces: [{ workspace_id: "w1" }],
        tabs: [{ tab_id: "t1", workspace_id: "w1" }],
        panes: [
          pane("a"),
          pane("b", {
            world_terminal: "b",
            world_profile: profile.id,
            world_profile_name: profile.name,
          }),
          pane("c"),
        ],
      },
    },
  ]);
  const at = (terminal: string) =>
    result.terminals[
      terminalKey({ connection_id: "tui", terminal_id: terminal })
    ];
  expect(at("a")).toMatchObject({ profile_id: profile.id, look: profile.look });
  expect(at("b")).toMatchObject({ profile_id: profile.id, look: profile.look });
  expect(at("c")).toMatchObject({ profile_id: null, look: null });
});
