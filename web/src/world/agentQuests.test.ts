import { expect, test } from "bun:test";
import type { ConnectionClient } from "../api";
import type { AgentQuest, Quest } from "../../../server/src/agent/quest";
import {
  AgentDeskReader,
  AgentQuestReads,
  QUEST_MIN_GAP_MS,
  QUEST_REFRESH_MS,
} from "./agentQuests";
import type { WorldLeafObject } from "./worldObject";

const quest = (title: string): Quest => ({
  quest_version: 1,
  source: "todo",
  tool: "TodoWrite",
  title,
  status: "active",
  steps: [],
  progress: { done: 0, total: 1 },
  started_at: "2026-10-22T10:00:00.000Z",
  updated_at: "2026-10-22T10:00:01.000Z",
  set_by: null,
  helpers: 0,
});

const leaf = (session?: string) =>
  ({
    id: "leaf-1",
    kind: "agent",
    connectionId: "example",
    generation: 1,
    status: "idle",
    pane: { pane_id: "w1:p1" },
    agentSessionFingerprint: session,
  }) as unknown as WorldLeafObject;

const entry = (
  fields: Partial<AgentQuest> & Pick<AgentQuest, "quest">,
): AgentQuest => ({
  pane_id: "w1:p1",
  agent: "claude",
  session_binding: "reported",
  session_fingerprint: "session-a",
  ...fields,
});

/** A client whose answers the test hands out, one call at a time. */
function fakeClient() {
  const pending: ((reply: unknown) => void)[] = [];
  const failures: (() => void)[] = [];
  const client = {
    connectionId: "example",
    generation: 1,
    isCurrent: () => true,
    call: () =>
      new Promise((resolve, reject) => {
        pending.push(resolve);
        failures.push(() => reject(new Error("offline")));
      }),
  } as unknown as ConnectionClient;
  return { client, pending, failures };
}

const titleOf = (reads: AgentQuestReads) =>
  reads.quests().get("leaf-1")?.title ?? null;

test("an older read that answers last does not replace a newer one", async () => {
  const { client, pending } = fakeClient();
  const reads = new AgentQuestReads(() => client);
  const older = reads.read([leaf("L1")]);
  const newer = reads.read([leaf("L1")]);
  pending[1]!({ quests: [entry({ quest: quest("Newer") })] });
  expect(await newer).toEqual({ changed: true, working: false });
  expect(titleOf(reads)).toBe("Newer");
  pending[0]!({ quests: [entry({ quest: quest("Older") })] });
  expect(await older).toBeNull();
  expect(titleOf(reads)).toBe("Newer");
});

test("a failed read keeps the last quest only for the same session", async () => {
  const { client, pending, failures } = fakeClient();
  const reads = new AgentQuestReads(() => client);
  const answer = async (
    shown: WorldLeafObject,
    settle: (index: number) => void,
  ) => {
    const read = reads.read([shown]);
    settle(pending.length - 1);
    await read;
    return titleOf(reads);
  };
  const first = await answer(leaf("L1"), (index) =>
    pending[index]!({ quests: [entry({ quest: quest("Session A") })] }),
  );
  expect(first).toBe("Session A");

  // The transcript is unreadable for a moment; the service names the same
  // session, so the quest stays.
  expect(
    await answer(leaf("L1"), (index) =>
      pending[index]!({
        quests: [entry({ quest: null, read_failed: true })],
      }),
    ),
  ).toBe("Session A");

  // The connection fails outright; the World still shows the same session.
  expect(await answer(leaf("L1"), (index) => failures[index]!())).toBe(
    "Session A",
  );

  // The service reports another session in the pane: never keep A's quest.
  expect(
    await answer(leaf("L1"), (index) =>
      pending[index]!({
        quests: [
          entry({
            quest: null,
            read_failed: true,
            session_fingerprint: "session-b",
          }),
        ],
      }),
    ),
  ).toBeNull();
});

test("a pane reused by another session drops the last quest on failure", async () => {
  const { client, pending, failures } = fakeClient();
  const reads = new AgentQuestReads(() => client);
  let read = reads.read([leaf("L1")]);
  pending[0]!({ quests: [entry({ quest: quest("Session A") })] });
  await read;
  expect(titleOf(reads)).toBe("Session A");
  // The World now sees another session in the pane and the read fails.
  read = reads.read([leaf("L2")]);
  failures[1]!();
  await read;
  expect(titleOf(reads)).toBeNull();
});

test("without a session fingerprint a failed read keeps nothing", async () => {
  const { client, pending, failures } = fakeClient();
  const reads = new AgentQuestReads(() => client);
  let read = reads.read([leaf()]);
  pending[0]!({
    quests: [entry({ quest: quest("Unbound"), session_fingerprint: null })],
  });
  await read;
  expect(titleOf(reads)).toBe("Unbound");
  read = reads.read([leaf()]);
  failures[1]!();
  await read;
  expect(titleOf(reads)).toBeNull();
});

test("a usage-limit stop is read with the quest, without one, and ends with the next read", async () => {
  const { client, pending } = fakeClient();
  const reads = new AgentQuestReads(() => client);
  const stop = { harness: "codex" as const, at: 1, resets_at: 2 };
  const first = reads.read([leaf("L1")]);
  pending[0]!({ quests: [entry({ quest: null, usage_stop: stop })] });
  expect(await first).toEqual({ changed: true, working: false });
  expect(reads.quests().size).toBe(0);
  expect(reads.stops().get("leaf-1")).toEqual(stop);
  // A session found only by guessing may be another agent's.
  const guessed = reads.read([leaf("L1")]);
  pending[1]!({
    quests: [
      entry({ quest: null, usage_stop: stop, session_binding: "guessed" }),
    ],
  });
  expect(await guessed).toEqual({ changed: true, working: false });
  expect(reads.stops().size).toBe(0);
  const again = reads.read([leaf("L1")]);
  pending[2]!({ quests: [entry({ quest: quest("Next"), usage_stop: null })] });
  expect(await again).toEqual({ changed: true, working: false });
  expect(reads.stops().size).toBe(0);
  expect(titleOf(reads)).toBe("Next");
});

test("a herdr-core agent is asked through its own core connection, as a Herdr agent is", async () => {
  // Core answers agent_quest.list (shared/coreHostMethods.ts), so Desk and
  // Town show core agents' quests and artefacts too.
  const calls: [string, string[]][] = [];
  const clientOf = (connectionId: string) =>
    ({
      connectionId,
      generation: 1,
      isCurrent: () => true,
      call: async (_method: string, params: { pane_ids: string[] }) => {
        calls.push([connectionId, params.pane_ids]);
        return { quests: [] };
      },
    }) as unknown as ConnectionClient;
  const core = {
    ...leaf("L1"),
    id: "core-1",
    connectionId: "core",
    pane: { pane_id: "w1:p2", runtime: "herdr-core" },
  } as unknown as WorldLeafObject;
  const asked: string[] = [];
  const reads = new AgentQuestReads((candidate) => {
    asked.push(candidate.id);
    return clientOf(candidate.connectionId);
  });
  await reads.read([core, leaf("L1")]);
  expect(asked).toEqual(["core-1", "leaf-1"]);
  expect(calls).toEqual([
    ["core", ["w1:p2"]],
    ["example", ["w1:p1"]],
  ]);
});

test("artefacts are read with the quest, kept per agent, and a deleted file reads as gone", async () => {
  const { client, pending } = fakeClient();
  const reads = new AgentQuestReads(() => client);
  const report = {
    id: "artefact-0000000000000001",
    title: "weekly-report.md",
    kind: "report",
    where: { type: "file", path: "/work/example/weekly-report.md" },
    made_at: "2026-11-23T10:00:00.000Z",
    evidence: "file_write",
    exists: true,
    made_by: {
      connection_id: "example",
      pane_id: "w1:p1",
      agent: "claude",
      workspace_id: "w1",
      session: "d".repeat(64),
    },
  };
  const first = reads.read([leaf("L1")]);
  pending[0]!({
    quests: [
      entry({
        quest: null,
        // A malformed record is dropped; the valid one is kept.
        artefacts: [report, { id: "broken" }] as AgentQuest["artefacts"],
      }),
    ],
  });
  expect(await first).toEqual({
    changed: true,
    working: false,
    artefacts: true,
  });
  expect(reads.artefacts().get("leaf-1")).toEqual([report] as never);
  const second = reads.read([leaf("L1")]);
  pending[1]!({
    quests: [
      entry({
        quest: null,
        artefacts: [{ ...report, exists: false }] as AgentQuest["artefacts"],
      }),
    ],
  });
  expect(await second).toEqual({
    changed: true,
    working: false,
    artefacts: true,
  });
  expect(reads.artefacts().get("leaf-1")?.[0]?.exists).toBe(false);
});

/** A clock whose timers run only when the test moves time on. */
function fakeTime(start = 1_000_000) {
  let now = start;
  let next = 1;
  const timers = new Map<number, { at: number; run: () => void }>();
  return {
    now: () => now,
    setTimeout(run: () => void, delay = 0) {
      const id = next++;
      timers.set(id, { at: now + delay, run });
      return id;
    },
    clearTimeout(id: number | undefined) {
      if (id !== undefined) timers.delete(id);
    },
    /** Move time on, running every timer that comes due on the way. */
    advance(ms: number) {
      const until = now + ms;
      for (;;) {
        const due = [...timers].sort(([, a], [, b]) => a.at - b.at)[0];
        if (!due || due[1].at > until) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].run();
      }
      now = until;
    },
  };
}

function fakePage() {
  let hidden = false;
  const shown = new Set<() => void>();
  return {
    hidden: () => hidden,
    onShown(callback: () => void) {
      shown.add(callback);
      return () => shown.delete(callback);
    },
    hide() {
      hidden = true;
    },
    show() {
      hidden = false;
      for (const callback of shown) callback();
    },
  };
}

const agent = (
  id: string,
  status: string,
  session = `session-${id}`,
): WorldLeafObject =>
  ({
    id,
    kind: "agent",
    connectionId: "example",
    generation: 1,
    status,
    pane: { pane_id: `w1:${id}` },
    agentSessionFingerprint: session,
  }) as unknown as WorldLeafObject;

/** A desk reader over a client that answers every pane with a quest. */
function deskReader(
  answer: (pane: string) => Partial<AgentQuest> = () => ({}),
) {
  const asked: string[][] = [];
  let offline = false;
  const client = {
    connectionId: "example",
    generation: 1,
    isCurrent: () => true,
    call: async (_method: string, params: { pane_ids: string[] }) => {
      asked.push(params.pane_ids);
      if (offline) throw new Error("offline");
      return {
        quests: params.pane_ids.map((pane_id) =>
          entry({ pane_id, quest: quest(pane_id), ...answer(pane_id) }),
        ),
      };
    },
  } as unknown as ConnectionClient;
  const time = fakeTime();
  const page = fakePage();
  const reader = new AgentDeskReader(
    new AgentQuestReads(() => client),
    time,
    page,
  );
  return {
    reader,
    time,
    page,
    asked,
    setOffline(value: boolean) {
      offline = value;
    },
    /** The panes asked since the last call. */
    take() {
      return asked.splice(0).map((panes) => [...panes].sort());
    },
  };
}

test("two views on one page share one desk read of their agents", async () => {
  const { reader, take } = deskReader();
  const town = Symbol("town");
  const made = Symbol("made");
  let published = 0;
  reader.subscribe(() => published++);
  reader.show(town, [agent("a", "idle"), agent("b", "idle")]);
  reader.show(made, [agent("b", "idle"), agent("c", "idle")]);
  await reader.settled();
  // The first view's read was under way; the second waits for the gap.
  expect(take()).toEqual([["w1:a", "w1:b"]]);
  expect([...reader.current().quests.keys()].sort()).toEqual(["a", "b"]);
  expect(published).toBe(1);
});

test("a desk sweep asks only about agents whose pane, session or status changed, once per change", async () => {
  const { reader, time, take } = deskReader();
  const view = Symbol("town");
  reader.show(view, [agent("a", "idle"), agent("b", "idle")]);
  await reader.settled();
  expect(take()).toEqual([["w1:a", "w1:b"]]);
  // A works a quick turn within the gap: its key is back where it was read,
  // but the turn may have changed its quest, so A is asked once.
  reader.show(view, [agent("a", "working"), agent("b", "idle")]);
  reader.show(view, [agent("a", "idle"), agent("b", "idle")]);
  time.advance(QUEST_MIN_GAP_MS);
  await reader.settled();
  expect(take()).toEqual([["w1:a"]]);
  time.advance(QUEST_REFRESH_MS);
  await reader.settled();
  expect(take()).toEqual([]);
  // A new leaves array with the same agents asks nothing.
  reader.show(view, [agent("a", "idle"), agent("b", "idle")]);
  time.advance(QUEST_MIN_GAP_MS);
  await reader.settled();
  expect(take()).toEqual([]);
  // B finishes and A's pane is reused by another session: only those.
  reader.show(view, [agent("a", "idle", "other"), agent("b", "done")]);
  await reader.settled();
  expect(take()).toEqual([["w1:a", "w1:b"]]);
  // Several changes within the gap are asked together, once.
  reader.show(view, [agent("a", "done", "other"), agent("b", "done")]);
  reader.show(view, [
    agent("a", "done", "other"),
    agent("b", "done"),
    agent("c", "idle"),
  ]);
  await reader.settled();
  expect(take()).toEqual([]);
  time.advance(QUEST_MIN_GAP_MS);
  await reader.settled();
  expect(take()).toEqual([["w1:a", "w1:c"]]);
});

test("a turn that ends within the gap still reads the finished quest", async () => {
  let title = "Before";
  const { reader, time, take } = deskReader(() => ({ quest: quest(title) }));
  const view = Symbol("town");
  reader.show(view, [agent("a", "done")]);
  await reader.settled();
  expect(take()).toEqual([["w1:a"]]);
  expect(reader.current().quests.get("a")?.title).toBe("Before");
  // done -> working -> done before the gap allows another read.
  reader.show(view, [agent("a", "working")]);
  title = "After";
  reader.show(view, [agent("a", "done")]);
  await reader.settled();
  expect(take()).toEqual([]);
  time.advance(QUEST_MIN_GAP_MS);
  await reader.settled();
  expect(take()).toEqual([["w1:a"]]);
  expect(reader.current().quests.get("a")?.title).toBe("After");
});

test("working agents are reread on their refresh, makers on theirs, idle ones not", async () => {
  const { reader, time, take } = deskReader((pane) =>
    pane === "w1:m"
      ? {
          quest: null,
          artefacts: [
            {
              id: "artefact-0000000000000002",
              title: "notes.md",
              kind: "document",
              where: { type: "file", path: "/work/example/notes.md" },
              made_at: "2026-11-23T10:00:00.000Z",
              evidence: "file_write",
              exists: true,
              made_by: {
                connection_id: "example",
                pane_id: pane,
                agent: "claude",
                workspace_id: "w1",
                session: "e".repeat(64),
              },
            },
          ] as AgentQuest["artefacts"],
        }
      : {},
  );
  reader.show(Symbol("town"), [
    agent("w", "working"),
    agent("m", "idle"),
    agent("i", "idle"),
  ]);
  await reader.settled();
  expect(take()).toEqual([["w1:i", "w1:m", "w1:w"]]);
  expect(reader.current().artefacts.has("m")).toBe(true);
  time.advance(QUEST_REFRESH_MS);
  await reader.settled();
  expect(take()).toEqual([["w1:w"]]);
  time.advance(QUEST_REFRESH_MS);
  await reader.settled();
  // 30 s on: the maker's artefacts are rechecked with the working agent.
  expect(take()).toEqual([["w1:m", "w1:w"]]);
});

test("a hidden page reads nothing until it is shown again", async () => {
  const { reader, page, time, take } = deskReader();
  const view = Symbol("town");
  page.hide();
  reader.show(view, [agent("a", "working")]);
  time.advance(QUEST_REFRESH_MS * 2);
  await reader.settled();
  expect(take()).toEqual([]);
  page.show();
  await reader.settled();
  expect(take()).toEqual([["w1:a"]]);
  reader.leave(view);
  time.advance(QUEST_REFRESH_MS * 2);
  await reader.settled();
  expect(take()).toEqual([]);
});

test("an unanswered agent is asked again on the working pace; an agent that left goes without a read", async () => {
  const { reader, time, take, setOffline } = deskReader();
  const view = Symbol("town");
  setOffline(true);
  reader.show(view, [agent("a", "idle"), agent("b", "idle")]);
  await reader.settled();
  expect(take()).toEqual([["w1:a", "w1:b"]]);
  setOffline(false);
  time.advance(QUEST_REFRESH_MS);
  await reader.settled();
  expect(take()).toEqual([["w1:a", "w1:b"]]);
  expect([...reader.current().quests.keys()].sort()).toEqual(["a", "b"]);
  reader.show(view, [agent("a", "idle")]);
  expect([...reader.current().quests.keys()]).toEqual(["a"]);
  time.advance(QUEST_REFRESH_MS * 4);
  await reader.settled();
  expect(take()).toEqual([]);
});
