import { expect, test } from "bun:test";
import type { ConnectionSummary } from "../api";
import type { WorldObjectNode } from "./worldObject";
import { ownerReady } from "./worldInspectorSelection";

/*
 * Whose selection is still current (ownerReady, the Inspector's intent
 * lease): a Herdr TUI node's owner is its bridge connection, ready at the
 * node's generation; a live herdr-core node World opens (its watched
 * terminal, Files or Changes) is read through its own core client, which
 * the bridge's connection list never holds.
 */
const bridge = (generation = 1, state = "ready") =>
  [{ id: "tui", state, generation }] as unknown as ConnectionSummary[];

const tuiAgent = {
  id: "tui-agent",
  kind: "agent",
  connectionId: "tui",
  generation: 1,
  stale: false,
  actionable: true,
  capabilities: { files: true, changes: true },
} as unknown as WorldObjectNode;

const coreAgent = {
  id: "core-agent",
  kind: "agent",
  connectionId: "core-local",
  generation: 1,
  stale: false,
  actionable: true,
  coreControl: true,
  viewOnly: "core",
  watch: { terminal: "t1" },
  capabilities: { files: true, changes: true },
} as unknown as WorldObjectNode;

test("a Herdr TUI node is current while its bridge connection is ready at its generation", () => {
  expect(ownerReady(tuiAgent, { connections: bridge() })).toBe(true);
  expect(ownerReady(tuiAgent, { connections: bridge(2) })).toBe(false);
  expect(ownerReady(tuiAgent, { connections: bridge(1, "reconnecting") })).toBe(
    false,
  );
  expect(ownerReady(tuiAgent, { connections: [] })).toBe(false);
  expect(ownerReady(null, { connections: bridge() })).toBe(false);
});

test("a live herdr-core node is current without a bridge connection; a stale one is not", () => {
  // Opening a core agent's terminal must not be cut short as superseded.
  expect(ownerReady(coreAgent, { connections: bridge() })).toBe(true);
  expect(
    ownerReady({ ...coreAgent, stale: true } as WorldObjectNode, {
      connections: bridge(),
    }),
  ).toBe(false);
  // A core node World only lists (no watched terminal, Files or Changes)
  // opens nothing, so it holds no lease either.
  expect(
    ownerReady(
      {
        ...coreAgent,
        watch: undefined,
        capabilities: { files: false, changes: false },
      } as unknown as WorldObjectNode,
      { connections: bridge() },
    ),
  ).toBe(false);
});
