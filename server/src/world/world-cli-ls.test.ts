import { expect, test } from "bun:test";
import type { AgentLook } from "../../../shared/agentProfile";
import { terminalKey } from "../../../shared/relations";
import { cardKey, tabCardKey } from "../../../shared/terminalColor";
import type { WorldSnapshotResult } from "./snapshot";
import { worldLs } from "./world-cli-ls";

const look: AgentLook = {
  skin: "#f2c9a0",
  hair: "#2b2026",
  hair_style: "bun",
  outfit: "coat",
  shirt: "#4f7cc9",
  pants: "#2e3447",
  accessory: "none",
};

test("ls gives rooms, tabs and terminals the colours and looks World resolved", () => {
  const rooms = new Set(["w1", "w2"]);
  const key = terminalKey({ connection_id: "alpha", terminal_id: "t1" });
  const snapshot = {
    connections: [
      {
        connection_id: "alpha",
        generation: 1,
        label: "alpha",
        actionable: true,
        stale: false,
        state: "ready",
        snapshot: {
          workspaces: [
            { workspace_id: "w1", label: "garden" },
            { workspace_id: "w2", label: "recipes" },
          ],
          tabs: [{ tab_id: "w1:t1", workspace_id: "w1", label: "one" }],
          panes: [
            {
              pane_id: "p1",
              tab_id: "w1:t1",
              workspace_id: "w1",
              terminal_id: "t1",
            },
            {
              pane_id: "p2",
              tab_id: "w1:t1",
              workspace_id: "w1",
              terminal_id: "t2",
            },
          ],
        },
      },
    ],
    hosts: [],
    appearance: {
      colours: {
        [cardKey("alpha", "w1")]: "teal",
        [`~${tabCardKey("alpha", "w1:t1", rooms)}`]: "pink",
      },
      terminals: { [key]: { colour: "pink", look } },
    },
  } as unknown as WorldSnapshotResult;
  const listed = JSON.parse(JSON.stringify(worldLs(snapshot)));
  const [garden, recipes] = listed.connections[0].workspaces;
  expect([garden.colour, recipes.colour]).toEqual(["teal", undefined]);
  const [tab] = garden.tabs;
  expect(tab.colour).toBe("pink");
  expect(tab.panes[0]).toMatchObject({
    terminal_id: "t1",
    colour: "pink",
    look,
  });
  // Without one, the view draws World's default for that terminal's key.
  expect(tab.panes[1].terminal_id).toBe("t2");
  expect(tab.panes[1]).not.toHaveProperty("look");
});
