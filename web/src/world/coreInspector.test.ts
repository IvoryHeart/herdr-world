import { expect, test } from "bun:test";
import { store } from "../store";
import { publishedWorldObject } from "./testing/publishedNames";
import type { WorldRuntimeConnection } from "./runtimeStore";
import { conversationForWorldNode } from "./worldInspectorSelection";
import { observedInspectorConversation } from "./coreInspector";

test("a focused list cannot retire a presented window until native focus settles", () => {
  const connection: WorldRuntimeConnection = {
    connectionId: "fixture",
    label: "Fixture",
    source: "test",
    isDefault: true,
    state: "ready",
    generation: 7,
    snapshotGeneration: 7,
    stale: false,
    actionable: true,
    snapshot: {
      workspaces: [
        {
          workspace_id: "w",
          number: 1,
          label: "Example",
          focused: true,
          pane_count: 1,
          tab_count: 1,
          agent_status: "idle",
        },
      ],
      tabs: [
        {
          tab_id: "t",
          workspace_id: "w",
          number: 1,
          label: "Builder",
          focused: true,
          pane_count: 1,
          agent_status: "idle",
        },
      ],
      panes: [
        {
          pane_id: "p",
          workspace_id: "w",
          tab_id: "t",
          terminal_id: "terminal",
          focused: true,
          agent: "codex",
          agent_status: "idle",
          revision: 1,
        },
      ],
      agents: [],
    },
  };
  const world = publishedWorldObject([connection], "fixture");
  const observed = conversationForWorldNode(
    world.leaves[0]!,
    "terminal",
    world,
  )!;
  const pending = {
    ...observed,
    focusPending: true,
    focusedListAdmissionAt: 1,
  };
  const state = {
    ...store.get(),
    activeConnectionId: "fixture",
    serverRuntimeGeneration: 7,
    status: "connected" as const,
    connections: [
      {
        id: "fixture",
        label: "Fixture",
        source: "test",
        is_default: true,
        state: "ready" as const,
        generation: 7,
      },
    ],
    tabs: [],
    workspaces: [],
    lastTopologyObservationStartedAt: 100,
  };
  expect(observedInspectorConversation(world, state, pending)).toHaveLength(1);
  expect(
    observedInspectorConversation(world, state, {
      ...pending,
      focusPending: false,
      focusedListAdmissionAt: 101,
    }),
  ).toHaveLength(1);
  expect(
    observedInspectorConversation(world, state, {
      ...pending,
      focusPending: false,
    }),
  ).toEqual([]);
  expect(
    observedInspectorConversation(
      world,
      { ...state, connections: [{ ...state.connections[0]!, generation: 8 }] },
      pending,
    ),
  ).toEqual([]);
});
