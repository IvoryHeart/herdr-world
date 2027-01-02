import { expect, test } from "bun:test";
import {
  type NeedsYouAsk,
  type NeedsYouConnection,
  needsYou,
} from "./needsYou";

// The service hashes with Node and a fixture with the browser's SHA-256; the
// rule only compares prints, so a readable stand-in serves here.
const fingerprint = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? `print:${JSON.stringify(value)}`
    : undefined;

const session = { source: "herdr", agent: "claude", kind: "id", value: "s-1" };
const agentPane = (extra: Record<string, unknown> = {}) => ({
  pane_id: "w1:p1",
  terminal_id: "terminal-a",
  agent: "claude",
  agent_session: session,
  status: "idle",
  ...extra,
});
const host = (
  panes: Record<string, unknown>[],
  extra: Partial<NeedsYouConnection> = {},
): NeedsYouConnection => ({
  connection_id: "alpha",
  state: "ready",
  generation: 2,
  snapshot_generation: 2,
  stale: false,
  actionable: true,
  snapshot: { panes, agents: [] },
  ...extra,
});
const ask: NeedsYouAsk = {
  id: "q-example",
  at: 10,
  actor: {
    connection_id: "alpha",
    connection_generation: 2,
    pane_id: "w1:p1",
    terminal_id: "terminal-a",
    agent_session_fingerprint: fingerprint(session),
  },
};
const placedOn = (
  asks: readonly NeedsYouAsk[],
  connections: readonly NeedsYouConnection[],
) =>
  needsYou(asks, connections, fingerprint).entries.map((entry) =>
    entry.kind === "ask" ? (entry.pane_id ?? null) : entry,
  );

test("a question is placed on its original occupant's pane and counted there", () => {
  const set = needsYou([ask], [host([agentPane()])], fingerprint);
  expect(set.entries).toEqual([
    {
      kind: "ask",
      ask_id: "q-example",
      at: 10,
      connection_id: "alpha",
      pane_id: "w1:p1",
    },
  ]);
  expect(set.count).toBe(1);
  expect(set.by_connection).toEqual({ alpha: { asks: 1, blocked: 0 } });
});

test("a nested question stays on its original seat and suppresses duplicate inner attention", () => {
  const outer = host([
    agentPane({
      agent: "",
      linked_desk: { connection_id: "inner", terminal_id: "inside" },
    }),
  ]);
  const inner = host(
    [
      agentPane({
        pane_id: "inside",
        terminal_id: "inside",
        status: "blocked",
      }),
    ],
    { connection_id: "inner", runtime: "tmux" },
  );
  const result = needsYou([ask], [outer, inner], fingerprint);
  expect(result.entries).toEqual([
    {
      kind: "ask",
      ask_id: ask.id,
      at: ask.at,
      connection_id: "alpha",
      pane_id: "w1:p1",
    },
  ]);
  expect(result.count).toBe(1);
  expect(result.by_connection).toEqual({ alpha: { asks: 1, blocked: 0 } });
  for (const changed of [
    { ...outer, stale: true },
    { ...outer, generation: 3, snapshot_generation: 3 },
    host([
      agentPane({
        agent: "",
        agent_session: { ...session, value: "another" },
        linked_desk: { connection_id: "inner", terminal_id: "inside" },
      }),
    ]),
  ]) {
    const replacement = needsYou([ask], [changed, inner], fingerprint);
    expect(replacement.entries).toHaveLength(2);
    expect(replacement.entries[0]).not.toHaveProperty("connection_id");
  }
  const offline = needsYou(
    [ask],
    [outer, { ...inner, stale: true }],
    fingerprint,
  );
  expect(offline).toEqual(result);
  expect(needsYou([ask], [outer], fingerprint)).toEqual(result);
  const noQuestion = needsYou([], [outer, inner], fingerprint);
  expect(noQuestion.entries).toEqual([
    { kind: "blocked", connection_id: "inner", pane_id: "inside" },
  ]);
});

test("a question loses its pane when the runtime, terminal or session changed", () => {
  for (const connections of [
    [host([agentPane()], { connection_id: "beta" })],
    [host([agentPane()], { generation: 3, snapshot_generation: 3 })],
    [host([agentPane({ terminal_id: "replacement" })])],
    [host([agentPane({ agent_session: { ...session, value: "s-2" } })])],
    // The agent listing disagrees with the pane's session.
    [
      host([agentPane()], {
        snapshot: {
          panes: [agentPane()],
          agents: [
            {
              pane_id: "w1:p1",
              agent_session: { ...session, value: "s-2" },
            },
          ],
        },
      }),
    ],
    // A host World does not read now places nothing.
    [host([agentPane()], { stale: true })],
    [host([agentPane()], { actionable: false })],
    [host([agentPane()], { state: "offline" })],
    [host([agentPane()], { snapshot_generation: 1 })],
    [host([agentPane()], { snapshot: null })],
  ]) {
    const set = needsYou([ask], connections, fingerprint);
    expect(set.entries).toEqual([{ kind: "ask", ask_id: "q-example", at: 10 }]);
    expect(set.count).toBe(1);
    expect(set.by_connection).toEqual({});
  }
  // A question that named its session keeps to that session.
  expect(
    placedOn(
      [{ ...ask, actor: { ...ask.actor, agent_session_id: "s-other" } }],
      [host([agentPane()])],
    ),
  ).toEqual([null]);
  expect(
    placedOn(
      [{ ...ask, actor: { ...ask.actor, agent_session_id: "s-1" } }],
      [host([agentPane()])],
    ),
  ).toEqual(["w1:p1"]);
});

test("a claim the service placed reaches its pane; a bare pane ID never does", () => {
  // Placed: the service resolved the claim to that terminal and generation.
  const claim: NeedsYouAsk = {
    ...ask,
    actor: { ...ask.actor, agent_session_fingerprint: undefined },
  };
  expect(placedOn([claim], [host([agentPane()])])).toEqual(["w1:p1"]);
  expect(
    placedOn([claim], [host([agentPane({ terminal_id: "later" })])]),
  ).toEqual([null]);
  // Bare: a pane ID alone never picks a connection.
  const bare: NeedsYouAsk = { ...ask, actor: { pane_id: "w1:p1" } };
  expect(placedOn([bare], [host([agentPane()])])).toEqual([null]);
});

test("a herdr-core question stays with the program that asked", () => {
  const program = "c".repeat(64);
  const coreAsk: NeedsYouAsk = {
    id: "q-core",
    at: 1,
    actor: {
      connection_id: "box",
      connection_generation: 4,
      pane_id: "t3",
      terminal_id: "t3",
      agent_session_fingerprint: program,
    },
  };
  const core = (pane: Record<string, unknown>, extra = {}) =>
    host([pane], {
      connection_id: "box",
      runtime: "herdr-core",
      generation: 4,
      snapshot_generation: 4,
      ...extra,
    });
  const corePane = {
    pane_id: "t3",
    terminal_id: "t3",
    agent: "claude",
    status: "working",
    core_occupant_fingerprint: program,
  };
  expect(placedOn([coreAsk], [core(corePane)])).toEqual(["t3"]);
  // A replaced program (a shell left at the address) never inherits it.
  expect(
    placedOn(
      [coreAsk],
      [core({ ...corePane, core_occupant_fingerprint: "d".repeat(64) })],
    ),
  ).toEqual([null]);
  // No occupant print on the row, or none on the question: unplaced.
  const unprinted = { ...corePane, core_occupant_fingerprint: undefined };
  expect(placedOn([coreAsk], [core(unprinted)])).toEqual([null]);
  expect(
    placedOn(
      [
        {
          ...coreAsk,
          actor: { ...coreAsk.actor, agent_session_fingerprint: undefined },
        },
      ],
      [core(corePane)],
    ),
  ).toEqual([null]);
  expect(placedOn([coreAsk], [core(corePane, { stale: true })])).toEqual([
    null,
  ]);
  // A Herdr (TUI) pane with the same IDs is not the program that asked.
  expect(
    placedOn(
      [coreAsk],
      [
        host([corePane], {
          connection_id: "box",
          generation: 4,
          snapshot_generation: 4,
        }),
      ],
    ),
  ).toEqual([null]);
});

test("questions come first, oldest first; then blocked agents on live hosts", () => {
  const later = { ...ask, id: "q-later", at: 30 };
  const earlier = {
    ...ask,
    id: "q-earlier",
    at: 20,
    actor: { connection_id: "beta" },
  };
  const blocked = (id: string, at?: number) =>
    agentPane({
      pane_id: id,
      terminal_id: `terminal-${id}`,
      status: "blocked",
      ...(at === undefined ? {} : { last_activity_at: at }),
    });
  const set = needsYou(
    [later, earlier],
    [
      host([agentPane(), blocked("late", 50), blocked("early", 40)]),
      // A stale host's blocked agent: World cannot tell what it does now.
      host([blocked("stale", 1)], { connection_id: "gamma", stale: true }),
      // A blocked shell is no agent waiting.
      host([{ pane_id: "shell", terminal_id: "t-shell", status: "blocked" }], {
        connection_id: "delta",
      }),
    ],
    fingerprint,
  );
  expect(set.entries).toEqual([
    { kind: "ask", ask_id: "q-earlier", at: 20 },
    {
      kind: "ask",
      ask_id: "q-later",
      at: 30,
      connection_id: "alpha",
      pane_id: "w1:p1",
    },
    { kind: "blocked", connection_id: "alpha", pane_id: "early", at: 40 },
    { kind: "blocked", connection_id: "alpha", pane_id: "late", at: 50 },
  ]);
  expect(set.count).toBe(4);
  expect(set.by_connection).toEqual({ alpha: { asks: 1, blocked: 2 } });
});
