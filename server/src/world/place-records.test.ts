import { expect, test } from "bun:test";
import type { AgentsPort } from "../storage/agent-store";
import type { PlaceOperation } from "../storage/place-store";
import { createPlaceRecords, placeCopies } from "./place-records";

// Synthetic connection, rooms, tabs and terminals only.
const panes = [
  { terminal_id: "t1", workspace_id: "w1", tab_id: "tab-1", agent: "claude" },
  { terminal_id: "t2", workspace_id: "w1", tab_id: "tab-2", agent: "codex" },
  { terminal_id: "t3", workspace_id: "w1", tab_id: "tab-2", agent: "codex" },
  { terminal_id: "t4", workspace_id: "w2", tab_id: "tab-3" },
];
const tabs = [
  { workspace_id: "w1", tab_id: "tab-1" },
  { workspace_id: "w1", tab_id: "tab-2" },
  { workspace_id: "w2", tab_id: "tab-3" },
];
const layout = {
  colors: {
    "@host:studio": "teal",
    "studio:w1": "red",
    "studio:tab-1": "green",
    "studio:tab-2": "blue",
  },
  room_pins: { "studio:w2": { x: 1, y: 2 } },
} as never;

test("one listing's host, rooms and tabs carry the Board values they hold now", () => {
  expect(placeCopies("studio", panes, tabs, layout)).toEqual([
    {
      kind: "host",
      native_id: "studio",
      terminals: [],
      facts: { colour: "teal" },
    },
    {
      kind: "room",
      native_id: "w1",
      terminals: ["t1", "t2", "t3"],
      facts: { colour: "red", "town.spot": null },
    },
    {
      kind: "room",
      native_id: "w2",
      terminals: ["t4"],
      facts: { colour: null, "town.spot": { x: 1, y: 2 } },
    },
    // tab-1 seats exactly one agent: its colour is that agent's (task 7.3).
    {
      kind: "tab",
      native_id: "tab-2",
      terminals: ["t2", "t3"],
      facts: { colour: "blue" },
    },
    {
      kind: "tab",
      native_id: "tab-3",
      terminals: ["t4"],
      facts: { colour: null },
    },
  ]);
});

test("only a changed copy from the current runtime is written, in order", async () => {
  const sent: PlaceOperation[] = [];
  let current = true;
  const port = {
    places: async (operation: PlaceOperation) => sent.push(operation),
  } as unknown as AgentsPort;
  const records = createPlaceRecords({
    port: () => port,
    adapter: () => "herdr",
    isCurrent: () => current,
    layout: () => layout,
    log: () => undefined,
  });
  await records.observeComplete("studio", 1, panes, tabs);
  await records.observeComplete("studio", 1, panes, tabs);
  // A partial listing (no tabs) copies nothing.
  await records.observeComplete("studio", 1, panes);
  expect(sent.map((operation) => operation.type)).toEqual(["places"]);
  expect(sent[0]).toMatchObject({ adapter: "herdr", connection_id: "studio" });

  await records.closed("studio", "tab", "tab-2");
  expect(sent[1]).toEqual({
    type: "place-closed",
    connection_id: "studio",
    kind: "tab",
    native_id: "tab-2",
  });
  // A runtime that is no longer current writes nothing.
  current = false;
  await records.observeComplete("studio", 1, panes, tabs);
  expect(sent).toHaveLength(2);
});
