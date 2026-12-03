import { expect, test } from "bun:test";
import {
  LINKED_SOURCE,
  PUBLISHED_FIELD,
  WORLD_NOT_PUBLISHED,
  readingPublishedConversations,
  withPublishedSession,
  type PublishedConversation,
} from "./published-conversation";
import { PROCESS_UNKNOWN_FIELD } from "./process-transcript";
import { createPublishedConversations } from "../service/world-agents";
import type {
  WorldAgentEntry,
  WorldConnectionSnapshot,
} from "../world/snapshot-types";

/**
 * Chat reads the conversation World published for a seat (connection,
 * generation, terminal), never the runtime's own report.
 */

const ID = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const OTHER = "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f";

const fixed = (
  entries: Record<string, PublishedConversation>,
  generation = 3,
) => ({
  at: ({
    connectionId,
    generation: asked,
    terminalId,
  }: {
    connectionId: string;
    generation: number;
    terminalId?: string | null;
  }) =>
    asked === generation && connectionId === "conn-a" && terminalId
      ? (entries[terminalId] ?? null)
      : null,
  watch: () => () => {},
});

test("a row carries World's conversation, not the runtime's report", () => {
  const world = fixed({
    t1: {
      harness: "claude",
      state: "known",
      item: `claude/${ID}`,
      source: "process",
    },
  });
  const row = {
    terminal_id: "t1",
    agent: "claude",
    agent_session: { kind: "path", value: `/work/${OTHER}.jsonl` },
  };
  expect(withPublishedSession(row, "conn-a", 3, world)).toEqual({
    terminal_id: "t1",
    agent: "claude",
    [PUBLISHED_FIELD]: true,
    agent_session: {
      kind: "id",
      value: ID,
      source: "process",
      agent: "claude",
    },
  });
});

test("the runtime's report of the same conversation stays as it is, and World's locator fills in otherwise", () => {
  const report = { kind: "path", value: `/work/${ID}.jsonl`, source: "hook" };
  const world = fixed({
    t1: { harness: "claude", state: "known", item: `claude/${ID}` },
    t2: {
      harness: "claude",
      state: "known",
      item: `claude/${ID}`,
      source: "launch",
      session: { kind: "path", value: `/work/${ID}.jsonl` },
    },
  });
  expect(
    withPublishedSession(
      { terminal_id: "t1", agent: "claude", agent_session: report },
      "conn-a",
      3,
      world,
    ).agent_session,
  ).toBe(report);
  expect(
    withPublishedSession(
      { terminal_id: "t2", agent: "claude" },
      "conn-a",
      3,
      world,
    ).agent_session,
  ).toEqual({
    kind: "path",
    value: `/work/${ID}.jsonl`,
    source: "launch",
    agent: "claude",
  });
});

test("no conversation comes from another generation, connection or harness, and World's reason reaches Chat", () => {
  const world = fixed({
    t1: { harness: "claude", state: "known", item: `claude/${ID}` },
    t2: {
      harness: "codex",
      state: "unknown",
      item: null,
      reason: "codex runs several threads",
    },
    t3: {
      harness: "claude",
      state: "conflict",
      item: null,
    },
  });
  const row = {
    terminal_id: "t1",
    agent: "claude",
    agent_session: { kind: "id", value: ID },
  };
  for (const [connection, generation] of [
    ["conn-a", 4],
    ["conn-b", 3],
  ] as const)
    expect(withPublishedSession(row, connection, generation, world)).toEqual({
      terminal_id: "t1",
      agent: "claude",
      [PUBLISHED_FIELD]: true,
      [PROCESS_UNKNOWN_FIELD]: WORLD_NOT_PUBLISHED,
    });
  expect(
    withPublishedSession({ ...row, agent: "codex" }, "conn-a", 3, world)[
      PROCESS_UNKNOWN_FIELD
    ],
  ).toBe(WORLD_NOT_PUBLISHED);
  expect(
    withPublishedSession(
      { terminal_id: "t2", agent: "codex" },
      "conn-a",
      3,
      world,
    ),
  ).toEqual({
    terminal_id: "t2",
    agent: "codex",
    [PUBLISHED_FIELD]: true,
    [PROCESS_UNKNOWN_FIELD]: "codex runs several threads",
  });
  const conflict = withPublishedSession(
    { terminal_id: "t3", agent: "claude" },
    "conn-a",
    3,
    world,
  );
  expect(conflict.agent_session).toBeUndefined();
  expect(conflict[PROCESS_UNKNOWN_FIELD]).toBeString();
});

test("a Codex session the person linked for reading stands", () => {
  const linked = {
    terminal_id: "t1",
    agent: "codex",
    agent_session: { kind: "id", value: OTHER, source: LINKED_SOURCE },
  };
  expect(withPublishedSession(linked, "conn-a", 3, fixed({}))).toBe(linked);
});

test("only agent rows are rewritten; a pane's own report passes through", async () => {
  const world = fixed({
    t1: { harness: "claude", state: "empty", item: `claude/${ID}` },
  });
  const raw = {
    terminal_id: "t1",
    agent: "claude",
    agent_session: { kind: "id", value: OTHER },
  };
  const call = readingPublishedConversations(
    async (method) =>
      method === "agent.list"
        ? { agents: [raw] }
        : method === "agent.get"
          ? { agent: raw }
          : { pane: raw },
    { connectionId: "conn-a", generation: 3 },
    world,
  );
  const listed = (await call("agent.list", {})) as {
    agents: { agent_session: { value: string } }[];
  };
  const got = (await call("agent.get", {})) as {
    agent: { agent_session: { value: string } };
  };
  expect(listed.agents[0]?.agent_session.value).toBe(ID);
  expect(got.agent.agent_session.value).toBe(ID);
  expect(await call("pane.get", {})).toEqual({ pane: raw });
});

const connection = (
  patch: Partial<WorldConnectionSnapshot> = {},
): WorldConnectionSnapshot => ({
  connection_id: "conn-a",
  label: "local",
  source: "test",
  is_default: true,
  state: "ready",
  generation: 3,
  snapshot_generation: 3,
  stale: false,
  actionable: true,
  snapshot: {
    workspaces: [],
    tabs: [],
    panes: [
      {
        terminal_id: "t1",
        agent_session: { kind: "path", value: `/work/${ID}.jsonl` },
      },
    ],
    agents: [],
    coverage: {
      workspaces: 0,
      tabs: 0,
      panes: 0,
      agent_panes: 0,
      status: {} as never,
      by_workspace: [],
    },
    watch_admission: {
      revision: 0,
      registered: 0,
      missing: 0,
      unresolved: 0,
      matched: 0,
      admitted: 0,
      admission_failed: 0,
    },
  },
  ...patch,
});

const agent = (patch: Partial<WorldAgentEntry> = {}): WorldAgentEntry => ({
  agent_id: "a1",
  state: "live",
  harness: "claude",
  folder: null,
  name: null,
  conversation: { state: "known", item: `claude/${ID}`, source: "hook" },
  seat: { connection_id: "conn-a", terminal_id: "t1", pane_id: "p1" },
  ...patch,
});

test("World publishes each live seat under its connection's current generation, with the report's locator", () => {
  const world = createPublishedConversations();
  world.published([agent()], [connection()]);
  const expected: PublishedConversation = {
    harness: "claude",
    state: "known",
    item: `claude/${ID}`,
    source: "hook",
    session: { kind: "path", value: `/work/${ID}.jsonl` },
  };
  expect(
    world.port.at({ connectionId: "conn-a", generation: 3, terminalId: "t1" }),
  ).toEqual(expected);
  expect(
    world.port.at({ connectionId: "conn-a", generation: 3, paneId: "p1" }),
  ).toEqual(expected);
  expect(
    world.port.at({ connectionId: "conn-a", generation: 2, terminalId: "t1" }),
  ).toBeNull();
});

test("a stale, offline or not yet re-read connection and an away agent publish nothing", () => {
  const seat = { connectionId: "conn-a", generation: 3, terminalId: "t1" };
  for (const patch of [
    { stale: true },
    { state: "offline" },
    { snapshot_generation: 2 },
  ] as Partial<WorldConnectionSnapshot>[]) {
    const world = createPublishedConversations();
    world.published([agent()], [connection(patch)]);
    expect(world.port.at(seat)).toBeNull();
  }
  const world = createPublishedConversations();
  world.published([agent({ state: "away" })], [connection()]);
  expect(world.port.at(seat)).toBeNull();
});

test("World's own read supplies the locator when the runtime reports nothing, and watchers hear only changes", () => {
  const world = createPublishedConversations();
  let heard = 0;
  const stop = world.port.watch(() => heard++);
  const bare = connection();
  bare.snapshot!.panes = [{ terminal_id: "t1" }];
  const launched = agent({
    conversation: { state: "known", item: `claude/${ID}`, source: "launch" },
  });
  const found = () => ({ kind: "path", value: `/work/${ID}.jsonl` });
  world.published([launched], [bare], found);
  world.published([launched], [bare], found);
  expect(heard).toBe(1);
  expect(
    world.port.at({ connectionId: "conn-a", generation: 3, terminalId: "t1" })
      ?.session,
  ).toEqual({ kind: "path", value: `/work/${ID}.jsonl` });
  world.published([], [bare], found);
  expect(heard).toBe(2);
  stop();
  world.published([launched], [bare], found);
  expect(heard).toBe(2);
});
