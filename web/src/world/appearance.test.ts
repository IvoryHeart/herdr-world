import { expect, test } from "bun:test";
import {
  applyAppearance,
  appearanceFor,
  appearanceKey,
  type AppearanceDocument,
} from "../../../shared/appearance";
import { resolveWorldAppearance } from "../../../shared/worldAppearance";
import { fixtureHost, fixtureWorld } from "./board/boardFixture";
import { worldWithAppearance } from "./appearance";
import { projectBoard } from "./board/boardModel";
import { projectWorldOffice } from "./herdrOfficeProjection";
import { townDeskColors } from "./town/townModel";
import { resolveTerminalByKeys } from "./terminalColor";
import { publishedAppearance } from "./testing/publishedAppearance";

const empty = (): AppearanceDocument => ({
  appearance: {},
  layout: { colors: {} },
});

test("one tab's appearance projects consistently with independent pane avatars and runtime badges", () => {
  const world = fixtureWorld([
    fixtureHost("alpha", [
      {
        label: "Workspace",
        tabs: [{ label: "Native tab", panes: [["working"], ["blocked"]] }],
      },
    ]),
  ]);
  const [one, two] = world.leaves;
  const document = empty();
  const tab = {
    connection_id: "alpha",
    kind: "tab" as const,
    native_id: one!.tabId,
    color_key: `alpha:${one!.tabId}`,
    witness: [one!.terminalId],
  };
  applyAppearance(document, tab, {
    status: "Shared manual status",
    color: "pink",
  });
  applyAppearance(
    document,
    {
      connection_id: "alpha",
      kind: "pane",
      native_id: one!.nativeId,
      witness: [one!.terminalId],
    },
    { avatar: "builder" },
  );
  applyAppearance(
    document,
    {
      connection_id: "alpha",
      kind: "pane",
      native_id: two!.nativeId,
      witness: [two!.terminalId],
    },
    { avatar: "designer" },
  );
  const connections = world.hosts.map((host) => host.connection);
  const shown = worldWithAppearance(
    world,
    publishedAppearance(document, connections),
  );
  const board = projectBoard(shown),
    town = projectWorldOffice(shown, 0);
  expect(shown.leaves.map((leaf) => leaf.status)).toEqual([
    "working",
    "blocked",
  ]);
  expect(shown.leaves.map((leaf) => leaf.appearance?.status)).toEqual([
    "Shared manual status",
    "Shared manual status",
  ]);
  expect(
    board.tabs[0]?.panes.map((pane) => pane.leaf.appearance?.avatar),
  ).toEqual(["builder", "designer"]);
  expect(town.rooms[0]?.desks[0]?.appearanceStatus).toBe(
    "Shared manual status",
  );
  expect(
    [
      ...town.rooms[0]!.roomAgents,
      ...town.receptions.flatMap((reception) => reception.waitingAgents),
    ]
      .map((agent) => agent.appearance?.avatar)
      .sort(),
  ).toEqual(["builder", "designer"]);
  const replacement = { ...one!, terminalId: "replacement" };
  const old = structuredClone(document);
  expect(
    appearanceFor(old.appearance, {
      ...tab,
      witness: [replacement.terminalId],
    }),
  ).toBeNull();
  // The colour World publishes is the one every view paints.
  const colours = resolveWorldAppearance(
    { board: document, profileOf: () => null },
    connections.map((connection) => ({
      connection_id: connection.connectionId,
      generation: connection.generation,
      snapshot: connection.snapshot as never,
    })),
  ).colours;
  expect([...townDeskColors(town, colours).values()]).toEqual(["pink"]);
  expect(
    board.tabs.map(
      (each) =>
        resolveTerminalByKeys(colours, each.key, each.workspaceKey).color,
    ),
  ).toEqual(["pink"]);
  expect(Object.keys(document.appearance ?? {})).toContain(appearanceKey(tab));
});
