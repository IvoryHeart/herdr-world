import { expect, test } from "bun:test";
import type { AgentsPort } from "../storage/agent-store";
import type { AgentCopyOperation } from "../storage/agent-copy-store";
import type { AgentRecord } from "./agent-resolver";
import { analyticsAgentId } from "../usage/activity";
import { agentCopies, createAgentCopies } from "./agent-copies";
import { emptyBoardDocument } from "./board-store";

// Synthetic connection, rooms, tabs, terminals and agents only.
const panes = [
  {
    terminal_id: "t1",
    workspace_id: "w1",
    tab_id: "tab-1",
    pane_id: "p1",
    agent: "claude",
    agent_session: { kind: "id", value: "s-1", source: "runtime:claude" },
    tokens: {
      world_terminal: "t1",
      world_profile: "builder",
      world_profile_name: "Builder",
      world_master: "4",
    },
  },
  {
    terminal_id: "t2",
    workspace_id: "w1",
    tab_id: "tab-2",
    pane_id: "p2",
    agent: "codex",
  },
  {
    terminal_id: "t3",
    workspace_id: "w1",
    tab_id: "tab-2",
    pane_id: "p3",
    agent: "codex",
  },
  { terminal_id: "t4", workspace_id: "w1", tab_id: "tab-1", pane_id: "p4" },
];
const tabs = [
  { workspace_id: "w1", tab_id: "tab-1" },
  { workspace_id: "w1", tab_id: "tab-2" },
];
const agent = (id: string, terminal: string): AgentRecord => ({
  id,
  created_at: 1000,
  ended_at: null,
  harness: "claude",
  folder: null,
  conversation: null,
  seat: {
    connection_id: "studio",
    generation: 1,
    terminal_id: terminal,
    binding_id: `b-${terminal}`,
  } as AgentRecord["seat"],
});
const agents = [agent("a1", "t1"), agent("a2", "t2"), agent("a3", "t3")];
function board() {
  const document = emptyBoardDocument();
  document.layout.colors = { "studio:tab-1": "red", "studio:tab-2": "blue" };
  document.layout.desk_pins = {
    "studio:tab-1": { cell: null, rank: 1 },
    "studio:tab-2": { cell: null },
  } as never;
  document.layout.pinned = { "studio:tab-1": { x: 4, y: 5 } };
  document.layout.interest = {
    "studio:terminal:t2": "focused",
  } as never;
  document.appearance = {
    '["studio","tab","tab-1"]': {
      connection_id: "studio",
      kind: "tab",
      native_id: "tab-1",
      witness: ["t1"],
      color_key: "studio:tab-1",
      status: "Reviewing",
    },
    // A look whose witness is another terminal waits.
    '["studio","pane","p2"]': {
      connection_id: "studio",
      kind: "pane",
      native_id: "p2",
      witness: ["t9"],
      avatar: "builder",
    },
    '["studio","pane","p3"]': {
      connection_id: "studio",
      kind: "pane",
      native_id: "p3",
      witness: ["t3"],
      avatar: "designer",
    },
  } as never;
  document.relations.groups = [
    {
      id: "crew",
      kind: "team",
      name: "Crew",
      members: [
        {
          ref: { connection_id: "studio", terminal_id: "t2" },
          roles: [],
          joined_at: 1,
        },
        // An address ref names no terminal: it waits.
        { ref: "agent://studio/a3", roles: ["lead"], joined_at: 1 },
      ],
    },
  ] as never;
  return document;
}

test("a tab's values copy only onto its one agent; a terminal's onto the agent seated in it", () => {
  expect(
    agentCopies("studio", { generation: 1, panes, tabs }, agents, board()),
  ).toEqual([
    {
      agent: "a1",
      facts: {
        colour: "red",
        status_text: "Reviewing",
        "town.desk": { rank: 1 },
        "board.card": { pinned: { x: 4, y: 5 } },
        look: null,
        interest: null,
        profile: { id: "builder", name: "Builder" },
        "town.master": 4,
      },
      groups: {},
      seat: { connection_id: "studio", terminal_id: "t1" },
      // Its usage rows' key, as usage-activity computes it.
      usage: analyticsAgentId("studio", 1, panes[0]!),
    },
    // tab-2 seats two agents: its colour and pin stay pending on the tab.
    {
      agent: "a2",
      facts: {
        look: null,
        interest: "focused",
        profile: null,
        "town.master": null,
      },
      groups: { crew: { roles: [] } },
      seat: { connection_id: "studio", terminal_id: "t2" },
      usage: null,
    },
    {
      agent: "a3",
      facts: {
        look: "designer",
        interest: null,
        profile: null,
        "town.master": null,
      },
      groups: {},
      seat: { connection_id: "studio", terminal_id: "t3" },
      usage: null,
    },
  ]);
  // An agent that owns its colour, look and status keeps them: a row it
  // left behind on a native move never overwrites them (8.2).
  const [owner] = agentCopies(
    "studio",
    { generation: 1, panes, tabs },
    [
      {
        ...agent("a1", "t1"),
        appearance: { colour: "pink", look: null, status_text: "Fixing" },
      },
    ],
    board(),
  );
  expect(owner!.facts).toEqual({
    "town.desk": { rank: 1 },
    "board.card": { pinned: { x: 4, y: 5 } },
    interest: null,
    profile: { id: "builder", name: "Builder" },
    "town.master": 4,
  });
  // An agent on another connection, or no longer in a listed terminal, waits.
  expect(
    agentCopies(
      "studio",
      { generation: 1, panes, tabs },
      [
        {
          ...agent("a5", "t1"),
          seat: { ...agent("a5", "t1").seat!, connection_id: "other" },
        },
        agent("a6", "t8"),
      ],
      board(),
    ),
  ).toEqual([]);
});

test("each changed copy is written once, only for a current listing, and agents arriving later are copied", async () => {
  const writes: AgentCopyOperation[] = [];
  let held: AgentRecord[] = [];
  let current = true;
  const document = board();
  const port = {
    list: () => held,
    copy: async (operation: AgentCopyOperation) => {
      writes.push(operation);
    },
  } as unknown as AgentsPort;
  const copies = createAgentCopies({
    port: () => port,
    isCurrent: () => current,
    board: () => document,
    log: () => {},
  });
  // No agents yet: nothing to copy. A listing without tabs is incomplete.
  await copies.observeComplete("studio", 1, panes, tabs);
  await copies.observeComplete("studio", 1, panes);
  expect(writes).toEqual([]);

  held = agents;
  await copies.agentsChanged();
  expect(writes.map((write) => write.copies.map((each) => each.agent))).toEqual(
    [["a1", "a2", "a3"]],
  );
  // The same values again write nothing.
  await copies.observeComplete("studio", 1, panes, tabs);
  await copies.agentsChanged();
  expect(writes).toHaveLength(1);

  // A change from a listing that is no longer current is dropped.
  document.layout.colors["studio:tab-1"] = "green";
  current = false;
  await copies.observeComplete("studio", 1, panes, tabs);
  expect(writes).toHaveLength(1);
  current = true;
  await copies.observeComplete("studio", 2, panes, tabs);
  expect(writes).toHaveLength(2);
  expect(writes[1]!.copies[0]!.facts.colour).toBe("green");
});
