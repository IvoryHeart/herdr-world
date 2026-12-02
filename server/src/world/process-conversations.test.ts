import { expect, test } from "bun:test";
import {
  CODEX_NO_THREAD,
  CODEX_SEVERAL_THREADS,
} from "../agent/process-transcript";
import type { AgentSessionFileAccess } from "../agent/session-file-access";
import {
  createProcessConversations,
  publishedConversation,
  readTuiProcessClaim,
  withProcessSessions,
  type ProcessClaim,
} from "./process-conversations";
import type { WorldAgentEntry } from "./snapshot-types";

const ID = "019a0000-0000-7000-8000-000000000001";
const rollout = `/home/example/.codex/sessions/2026/11/30/rollout-2026-11-30T09-00-00-${ID}.jsonl`;

type Read =
  | { kind: "id" | "path"; value: string }
  | { kind: "unknown"; reason: string }
  | null;

const host = (
  foreground: unknown[],
  session: Read,
  claude: string | null = null,
) => {
  const calls: string[] = [];
  const files = {
    findClaudeSessionForProcess: async (pid: number) => {
      calls.push(`record ${pid}`);
      return claude;
    },
    findAgentSessionForProcess: async (agent: string, pid: number) => {
      calls.push(`files ${agent} ${pid}`);
      return session;
    },
  } as unknown as AgentSessionFileAccess;
  const call = async (method: string, params: Record<string, unknown>) => {
    calls.push(`${method} ${String(params.pane_id)}`);
    return { process_info: { foreground_processes: foreground } };
  };
  return { calls, files, call };
};

test("a TUI pane's foreground harness process names its conversation, or World says why not", async () => {
  // Codex with its rollout: known; with only its lock: empty.
  let fake = host([{ pid: 4242, name: "codex" }], {
    kind: "path",
    value: rollout,
  });
  expect(
    await readTuiProcessClaim(fake.call, fake.files, "w1:p1", "codex"),
  ).toEqual({
    state: "known",
    session: { kind: "path", value: rollout },
  });
  expect(fake.calls).toEqual(["pane.process_info w1:p1", "files codex 4242"]);
  fake = host([{ pid: 4242, name: "codex" }], { kind: "id", value: ID });
  expect(
    await readTuiProcessClaim(fake.call, fake.files, "w1:p1", "codex"),
  ).toEqual({
    state: "empty",
    session: { kind: "id", value: ID },
  });
  // Claude's own session record comes first.
  fake = host([{ pid: 4243, name: "claude" }], null, ID);
  expect(
    await readTuiProcessClaim(fake.call, fake.files, "w1:p1", "claude"),
  ).toEqual({
    state: "known",
    session: { kind: "id", value: ID },
  });
  expect(fake.calls).toEqual(["pane.process_info w1:p1", "record 4243"]);

  const unknown = async (
    harness: string,
    foreground: unknown[],
    session: Read = null,
    files = true,
  ) => {
    const fake = host(foreground, session);
    return readTuiProcessClaim(
      fake.call,
      files ? fake.files : undefined,
      "w1:p1",
      harness,
    );
  };
  expect(await unknown("kimi", [{ pid: 4242, name: "kimi" }])).toEqual({
    state: "unknown",
    reason: "kimi keeps no process record World reads",
  });
  expect(await unknown("codex", [{ pid: 4242, name: "zsh" }])).toEqual({
    state: "unknown",
    reason: "no codex process in front",
  });
  expect(
    await unknown("codex", [
      { pid: 4242, name: "codex" },
      { pid: 4244, name: "codex" },
    ]),
  ).toEqual({ state: "unknown", reason: "several codex processes in front" });
  // A gone or reused pid: nothing read.
  expect(await unknown("codex", [{ pid: 4242, name: "codex" }])).toEqual({
    state: "unknown",
    reason: "the process could not be read",
  });
  // Codex keeps every thread it took (evidence.md, 2.4): several with none
  // written last, or none held by the TUI itself (a shared app-server), are
  // the reader's own reason.
  for (const reason of [CODEX_SEVERAL_THREADS, CODEX_NO_THREAD])
    expect(
      await unknown("codex", [{ pid: 4242, name: "codex" }], {
        kind: "unknown",
        reason,
      }),
    ).toEqual({ state: "unknown", reason });
  expect(await unknown("claude", [{ pid: 4242, name: "claude" }])).toEqual({
    state: "unknown",
    reason: "the process names no conversation",
  });
  expect(
    await unknown("codex", [{ pid: 4242, name: "codex" }], null, false),
  ).toEqual({
    state: "unknown",
    reason: "the host cannot be read",
  });
  const failing = await readTuiProcessClaim(
    async () => {
      throw new Error("gone");
    },
    host([], null).files,
    "w1:p1",
    "codex",
  );
  expect(failing).toEqual({
    state: "unknown",
    reason: "the runtime did not list the process",
  });
});

test("claims are read on a changed listing or after 5 s, kept per generation, and come before Herdr's report", async () => {
  let now = 0;
  const reads: string[] = [];
  const landed: Promise<unknown>[] = [];
  const changed: string[] = [];
  let current = 1;
  let answer: ProcessClaim = {
    state: "known",
    session: { kind: "id", value: ID },
  };
  const conversations = createProcessConversations({
    now: () => now,
    reader: (id, generation) => (paneId, harness) => {
      reads.push(`${id}@${generation} ${paneId} ${harness}`);
      const read = Promise.resolve(answer);
      landed.push(read.then(() => undefined));
      return read;
    },
    isCurrent: (_id, generation) => generation === current,
    changed: (id, generation) => changed.push(`${id}@${generation}`),
  });
  const pane = (fields: Record<string, unknown> = {}) => ({
    pane_id: "w1:p1",
    terminal_id: "t1",
    agent: "codex",
    agent_status: "idle",
    ...fields,
  });
  const settle = async () => {
    await Promise.all(landed.splice(0));
  };
  expect(conversations.claims("tui", 1, [pane()]).size).toBe(0);
  await settle();
  expect(changed).toEqual(["tui@1"]);
  expect(conversations.claims("tui", 1, [pane()])).toEqual(
    new Map([["t1", answer]]),
  );
  expect(reads).toEqual(["tui@1 w1:p1 codex"]);
  // A new status reads again; the same claim is no change.
  conversations.claims("tui", 1, [pane({ agent_status: "working" })]);
  await settle();
  expect([reads.length, changed.length]).toEqual([2, 1]);
  now += 5_000;
  answer = { state: "unknown", reason: "no codex process in front" };
  conversations.claims("tui", 1, [pane({ agent_status: "working" })]);
  await settle();
  expect([reads.length, changed]).toEqual([3, ["tui@1", "tui@1"]]);
  expect(conversations.claim("tui", "t1")).toEqual(answer);
  // A harness without process records is never read; its report stands.
  expect(conversations.claims("tui", 1, [pane({ agent: "kimi" })]).size).toBe(
    0,
  );
  expect(reads).toHaveLength(3);
  // A read from a replaced generation is dropped.
  now += 5_000;
  conversations.claims("tui", 1, [pane()]);
  current = 2;
  await settle();
  expect(changed).toHaveLength(2);
  expect(withProcessSessions([pane()], new Map([["t1", answer]]))).toEqual([
    pane(),
  ]);
  // The process's own record stands in for Herdr's report when they agree.
  expect(
    withProcessSessions(
      [pane({ agent_session: { kind: "id", value: ID, source: "herdr" } })],
      new Map([["t1", { state: "empty", session: { kind: "id", value: ID } }]]),
    ),
  ).toEqual([
    pane({ agent_session: { kind: "id", value: ID, source: "process" } }),
  ]);
  // They disagree: the terminal reports no conversation, so the agent binds
  // neither until they agree.
  expect(
    withProcessSessions(
      [pane({ agent_session: { kind: "id", value: "reported" } })],
      new Map([["t1", { state: "empty", session: { kind: "id", value: ID } }]]),
    ),
  ).toEqual([pane()]);
});

test("each agent's published conversation carries its source or the reason World cannot tell", () => {
  const seat = { connection_id: "tui", terminal_id: "t1" };
  const agent = (
    state: WorldAgentEntry["state"],
    item: string | null,
    conversation: WorldAgentEntry["conversation"]["state"] = item
      ? "known"
      : "unknown",
  ): WorldAgentEntry => ({
    agent_id: "a-00000001",
    state,
    harness: "codex",
    folder: "/work/demo",
    name: null,
    conversation: { state: conversation, item },
    seat: state === "live" || state === "unresolved" ? seat : null,
  });
  const connections = (session?: Record<string, unknown>) =>
    [
      {
        connection_id: "tui",
        snapshot: {
          panes: [
            {
              terminal_id: "t1",
              ...(session ? { agent_session: session } : {}),
            },
          ],
        },
      },
    ] as never;
  const empty: ProcessClaim = {
    state: "empty",
    session: { kind: "id", value: ID },
  };
  expect(
    publishedConversation(
      agent("live", `codex/${ID}`),
      connections({ kind: "id", value: ID, source: "herdr:codex" }),
      () => ({ state: "unknown", reason: "no codex process in front" }),
    ).conversation,
  ).toEqual({ state: "known", item: `codex/${ID}`, source: "herdr:codex" });
  expect(
    publishedConversation(
      agent("live", `codex/${ID}`),
      connections(),
      () => empty,
    ).conversation,
  ).toEqual({ state: "empty", item: `codex/${ID}`, source: "process" });
  expect(
    publishedConversation(agent("live", null), connections(), () => ({
      state: "unknown",
      reason: "several codex processes in front",
    })).conversation,
  ).toEqual({
    state: "unknown",
    item: null,
    reason: "several codex processes in front",
  });
  expect(
    publishedConversation(agent("away", null), connections(), () => null)
      .conversation.reason,
  ).toBe("no terminal runs it now");
  expect(
    publishedConversation(agent("unresolved", null), connections(), () => null)
      .conversation.reason,
  ).toBe("World cannot tell which terminal runs it");
  // Herdr names one conversation and the process another: both are shown,
  // the conversation is in conflict and no offer stands.
  const other = "019a0000-0000-7000-8000-000000000002";
  expect(
    publishedConversation(
      { ...agent("live", null), offer: { agent_id: "a-2", name: null } },
      connections({ kind: "id", value: other, source: "herdr:codex" }),
      () => ({ state: "known", session: { kind: "id", value: ID } }),
    ),
  ).toEqual({
    ...agent("live", null),
    conversation: {
      state: "conflict",
      item: null,
      reason: "Herdr and the agent's process name different conversations",
      sources: [
        { source: "herdr:codex", item: `codex/${other}` },
        { source: "process", item: `codex/${ID}` },
      ],
    },
  });
  // After Codex `/new` the process holds both threads and none was written
  // last: the recorded conversation is not shown as the current one.
  expect(
    publishedConversation(agent("live", `codex/${ID}`), connections(), () => ({
      state: "unknown",
      reason: CODEX_SEVERAL_THREADS,
    })).conversation,
  ).toEqual({ state: "unknown", item: null, reason: CODEX_SEVERAL_THREADS });
  // An away agent keeps its last conversation; a conflict stays as it is.
  for (const entry of [
    agent("away", `codex/${ID}`),
    agent("live", `codex/${ID}`, "conflict"),
  ])
    expect(publishedConversation(entry, connections(), () => empty)).toBe(
      entry,
    );
});
