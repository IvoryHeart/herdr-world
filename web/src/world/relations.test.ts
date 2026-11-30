import { expect, test } from "bun:test";
import {
  joinGroup,
  relationsOf,
  withInheritedColors,
} from "../../../shared/relations";
import { resolveTerminalColor } from "../../../shared/terminalColor";
import { relationsView, terminalsAreGrouped } from "./relations";
import {
  connectionObservations,
  connectionPlaces,
} from "./testing/relationsFixture";
import type { WorldRuntimeConnection } from "./runtimeStore";

/** One host: w1 holds t1 (parent), t2 (child) and t3 (grandchild); w2 holds t4. */
function connection(
  overrides: Partial<WorldRuntimeConnection> = {},
): WorldRuntimeConnection {
  const pane = (
    pane_id: string,
    terminal_id: string,
    tab_id: string,
    workspace_id = "w1",
    tokens?: Record<string, string>,
  ) => ({ pane_id, terminal_id, tab_id, workspace_id, tokens });
  return {
    connectionId: "studio",
    label: "Studio",
    source: "local",
    isDefault: true,
    state: "ready",
    generation: 1,
    snapshotGeneration: 1,
    stale: false,
    actionable: true,
    snapshot: {
      workspaces: [{ workspace_id: "w1" }, { workspace_id: "w2" }],
      tabs: [],
      panes: [
        pane("w1:p1", "term_1", "w1:t1"),
        pane("w1:p2", "term_2", "w1:t2", "w1", { spawned_by: "w1:p1" }),
        pane("w1:p3", "term_3", "w1:t3", "w1", { spawned_by: "w1:p2" }),
        pane("w2:p4", "term_4", "w2:t4", "w2", { spawned_by: "w1:p1" }),
      ],
      agents: [],
    },
    ...overrides,
  } as unknown as WorldRuntimeConnection;
}

const colorOf = (colors: Record<string, string>, tab: string, ws = "w1") =>
  resolveTerminalColor(colors, {
    connectionId: "studio",
    workspaceId: ws,
    tabId: tab,
    workspaceIds: new Set(["w1", "w2"]),
  });

function inherited(colors: Record<string, string>) {
  const connections = [connection()];
  return withInheritedColors(
    colors,
    relationsOf(
      { spawns: [], groups: [] },
      connectionObservations(connections),
    ),
    connectionPlaces(connections),
  );
}

test("a spawned tab shows its parent's colour, through generations and rooms", () => {
  const colors = inherited({ "studio:w1:t1": "teal", "studio:w2": "pink" });
  expect(colorOf(colors, "w1:t2")).toEqual({ color: "teal", own: false });
  expect(colorOf(colors, "w1:t3")).toEqual({ color: "teal", own: false });
  // The parent's colour wins over the child's room colour.
  expect(colorOf(colors, "w2:t4", "w2")).toEqual({
    color: "teal",
    own: false,
  });
});

test("a chosen colour is never overwritten by inheritance", () => {
  const colors = inherited({
    "studio:w1:t1": "teal",
    "studio:w1:t2": "red",
  });
  expect(colorOf(colors, "w1:t2")).toEqual({ color: "red", own: true });
  // The grandchild follows its own parent's chosen colour.
  expect(colorOf(colors, "w1:t3")).toEqual({ color: "red", own: false });
});

test("manual groups do not change colours", () => {
  const connections = [connection()];
  const groups = joinGroup(
    [],
    [{ connection_id: "studio", terminal_id: "term_4" }],
    [{ connection_id: "studio", terminal_id: "term_2" }],
    "g1",
    1,
  );
  const relations = relationsOf(
    { spawns: [], groups },
    connectionObservations(connections),
  ).filter((relation) =>
    relation.evidence.every((entry) => entry.kind === "manual"),
  );
  expect(
    withInheritedColors(
      { "studio:w1:t2": "red" },
      relations,
      connectionPlaces(connections),
    ),
  ).toEqual({ "studio:w1:t2": "red" });
});

const shown = (connections: WorldRuntimeConnection[]) =>
  ({
    hosts: connections.map((c) => ({
      connectionId: c.connectionId,
      spaces: c.snapshot!.workspaces.map((workspace) => ({
        nativeId: workspace.workspace_id,
        children: c
          .snapshot!.panes.filter(
            (pane) => pane.workspace_id === workspace.workspace_id,
          )
          .map((pane) => ({
            terminalId: pane.terminal_id,
            workspaceId: pane.workspace_id,
            tabId: pane.tab_id,
            nativeId: pane.pane_id,
          })),
      })),
    })),
  }) as unknown as Parameters<ReturnType<typeof relationsView>>[1];

const published = (connections: WorldRuntimeConnection[]) =>
  relationsOf({ spawns: [], groups: [] }, connectionObservations(connections));

test("published relations find their ends' places in the shown World, as the service's observations do", () => {
  const show = relationsView();
  const connections = [connection()];
  const { relations, places } = show(
    published(connections),
    shown(connections),
  );
  expect(relations.length).toBeGreaterThan(0);
  const expected = connectionPlaces(connections);
  for (const [key, place] of places)
    expect(place).toMatchObject({
      connectionId: expected.get(key)!.connectionId,
      workspaceId: expected.get(key)!.workspaceId,
      tabId: expected.get(key)!.tabId,
      paneId: expected.get(key)!.paneId,
    });
  expect([...places.keys()].sort()).toEqual([...expected.keys()].sort());
});

test("the shown relations keep their identity until something relevant changes", () => {
  const show = relationsView();
  const first = show(published([connection()]), shown([connection()]));
  // A new publication with the same relations and places.
  expect(show(published([connection()]), shown([connection()]))).toBe(first);
  const moved = connection();
  moved.snapshot!.panes[1]!.tab_id = "w1:t9";
  expect(show(published([moved]), shown([moved]))).not.toBe(first);
  // No published relation: nothing is looked up.
  expect(show([], shown([connection()])).relations).toEqual([]);
});

test("Pod membership never enables the magnetic Ungroup action", () => {
  const groups = [
    {
      id: "pod",
      kind: "pod" as const,
      name: "Reviewers",
      created_at: 1,
      members: [
        { ref: "agent://studio/reviewer", roles: ["reviewer"], joined_at: 1 },
      ],
    },
  ];
  expect(
    terminalsAreGrouped(
      [{ connection_id: "studio", terminal_id: "seat" }],
      groups,
    ),
  ).toBe(false);
});
