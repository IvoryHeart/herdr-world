import { expect, test } from "bun:test";
import { conversationMessages } from "./conversation";
import {
  allHistoryEntriesFromTrajectory,
  historyEntriesBefore,
  historyEntriesFromTrajectory,
} from "./session-history";
import { conversationMessagesFromTrajectory } from "./session-messages";
import { projectAgentTrajectory } from "./session-trajectory";

const file = { path: "/synthetic/session.jsonl", mtimeMs: 0 };
const reply = (text: string) => ({
  type: "response_item",
  payload: {
    type: "message",
    role: "assistant",
    content: [{ type: "output_text", text }],
  },
});

test("older Codex messages retain their own turn folder after worktree changes", () => {
  const trajectory = projectAgentTrajectory("codex", file, [
    { type: "session_meta", payload: { cwd: "/project/start" } },
    reply("[Starting file](README.md)"),
    { type: "turn_context", payload: { cwd: "/project/topic/src" } },
    reply("[Older file](main.ts:12)"),
    { type: "turn_context", payload: { cwd: "/project/later" } },
    ...Array.from({ length: 201 }, (_, i) =>
      reply(`Later ${i}: [file](main.ts)`),
    ),
  ]);
  const all = allHistoryEntriesFromTrajectory(file, trajectory);
  const window = historyEntriesFromTrajectory(file, trajectory);
  const older = historyEntriesBefore(all, window[0]!.id, 200)!.entries;
  expect(older.map((entry) => entry.cwd)).toEqual([
    "/project/start",
    "/project/topic/src",
    "/project/later",
  ]);
  expect(window.every((entry) => entry.cwd === "/project/later")).toBe(true);
  expect(conversationMessages(all)[1]).toMatchObject({
    cwd: "/project/topic/src",
  });
  expect(conversationMessagesFromTrajectory(file, trajectory)[1]).toMatchObject(
    { cwd: "/project/topic/src" },
  );
});

test("Claude messages use their own native cwd, never another branch's folder", () => {
  const trajectory = projectAgentTrajectory("claude", file, [
    {
      type: "assistant",
      cwd: "/project/start",
      message: { role: "assistant", content: "[start](main.ts)" },
    },
    {
      type: "assistant",
      cwd: "/project/topic/src",
      message: { role: "assistant", content: "[older](main.ts)" },
    },
    {
      type: "assistant",
      cwd: "/other/sidechain",
      isSidechain: true,
      message: { role: "assistant", content: "hidden" },
    },
    {
      type: "assistant",
      message: { role: "assistant", content: "[unknown](main.ts)" },
    },
  ]);
  expect(
    allHistoryEntriesFromTrajectory(file, trajectory).map((entry) => entry.cwd),
  ).toEqual(["/project/start", "/project/topic/src", undefined]);
});

for (const agent of ["pi", "omp"]) {
  test(`${agent} retains its native session folder`, () => {
    const trajectory = projectAgentTrajectory(agent, file, [
      { type: "session", cwd: "/project/start" },
      {
        type: "message",
        message: {
          role: "assistant",
          content: [{ type: "text", text: "[file](main.ts)" }],
        },
      },
    ]);
    expect(allHistoryEntriesFromTrajectory(file, trajectory)[0]).toMatchObject({
      cwd: "/project/start",
    });
  });
}

for (const agent of ["grok", "agy"]) {
  test(`${agent} retains native session evidence when messages omit their folder`, () => {
    const sessionFile = { ...file, cwd: "/project/start" };
    const trajectory = projectAgentTrajectory(agent, sessionFile, [
      { type: "assistant", content: "[file](src/main.ts:3)" },
      {
        type: "assistant",
        cwd: "/project/topic",
        content: "[explicit folder](main.ts)",
      },
      {
        type: "assistant",
        cwd: "relative",
        content: "[invalid folder](main.ts)",
      },
    ]);
    const expected = ["/project/start", "/project/topic", undefined];
    expect(
      allHistoryEntriesFromTrajectory(sessionFile, trajectory).map(
        (entry) => entry.cwd,
      ),
    ).toEqual(expected);
    expect(
      conversationMessagesFromTrajectory(sessionFile, trajectory).map(
        (message) => message.cwd,
      ),
    ).toEqual(expected);
  });

  for (const cwd of ["relative", "/project/invalid\nfolder"]) {
    test(`${agent} rejects invalid native session folder ${JSON.stringify(cwd)}`, () => {
      const trajectory = projectAgentTrajectory(agent, { ...file, cwd }, [
        { type: "assistant", content: "[file](src/main.ts:3)" },
      ]);
      expect(
        allHistoryEntriesFromTrajectory(file, trajectory)[0]!.cwd,
      ).toBeUndefined();
    });
  }
}

test("missing and invalid Codex turn folders do not borrow a later or starting folder", () => {
  const trajectory = projectAgentTrajectory("codex", file, [
    reply("[no context](main.ts)"),
    { type: "session_meta", payload: { cwd: "/project/start" } },
    { type: "turn_context", payload: { cwd: "relative" } },
    reply("[invalid context](main.ts)"),
    { type: "turn_context", payload: { cwd: "/project/later" } },
    reply("[known](main.ts)"),
  ]);
  expect(
    allHistoryEntriesFromTrajectory(file, trajectory).map((entry) => entry.cwd),
  ).toEqual([undefined, undefined, "/project/later"]);
});

test("Muse uses recorded workspace metadata in transcript order", () => {
  const metadata = (workspace_root: string) => ({
    payload_type: "runtime.session.metadata",
    payload: { record: { workspace_root } },
  });
  const message = {
    payload_type: "runtime.user_intent.accepted",
    payload: {
      model_messages: [
        { content: [{ kind: "text", text: "[file](main.ts)" }] },
      ],
    },
  };
  const trajectory = projectAgentTrajectory("muse", file, [
    metadata("/project/start"),
    message,
    metadata("/project/topic"),
    message,
  ]);
  expect(
    allHistoryEntriesFromTrajectory(file, trajectory).map((entry) => entry.cwd),
  ).toEqual(["/project/start", "/project/topic"]);
});

for (const [agent, record] of [
  [
    "kimi",
    {
      type: "context.append_message",
      message: { role: "user", content: "[file](main.ts)" },
    },
  ],
  ["grok", { type: "assistant", content: "[file](main.ts)" }],
  ["agy", { type: "assistant", content: "[file](main.ts)" }],
] as const) {
  test(`${agent} leaves message folders unknown without native folder evidence`, () => {
    const entries = allHistoryEntriesFromTrajectory(
      file,
      projectAgentTrajectory(agent, file, [record]),
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]!.cwd).toBeUndefined();
  });
}

test("Kimi does not substitute a session lookup folder for native evidence", () => {
  const sessionFile = { ...file, cwd: "/project/start" };
  const trajectory = projectAgentTrajectory("kimi", sessionFile, [
    {
      type: "context.append_message",
      message: { role: "user", content: "[file](src/main.ts:3)" },
    },
  ]);
  expect(
    allHistoryEntriesFromTrajectory(sessionFile, trajectory)[0]!.cwd,
  ).toBeUndefined();
});
