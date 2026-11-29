import { expect, test } from "bun:test";
import { normalizeAgentName, SESSION_AGENTS } from "./chat-harnesses";
import { reportedSessionId, transcriptSessionId } from "./harness-session-id";
import { harnessSessionFixtures } from "./testing/harness-session-fixtures";

test("every harness World reads has a session row and a fixture", () => {
  expect(Object.keys(transcriptSessionId).sort()).toEqual(
    [...SESSION_AGENTS].sort(),
  );
  expect(harnessSessionFixtures.map((row) => row.harness).sort()).toEqual(
    [...SESSION_AGENTS].sort(),
  );
});

for (const row of harnessSessionFixtures)
  test(`${row.harness}: its session report names one ID, by ID or by path`, () => {
    expect(normalizeAgentName(row.reported)).toBe(row.harness);
    expect(reportedSessionId(row.harness, { kind: "id", value: row.id })).toBe(
      row.id,
    );
    expect(
      reportedSessionId(row.harness, { kind: "path", value: row.path }),
    ).toBe(row.id);
  });

test("no ID is guessed from a report World cannot read", () => {
  const [claude, codex] = harnessSessionFixtures;
  expect(reportedSessionId("claude", undefined)).toBeNull();
  expect(reportedSessionId("claude", { kind: "id", value: "" })).toBeNull();
  expect(reportedSessionId("claude", { kind: "title", value: "x" })).toBeNull();
  // A path outside the harness's layout, or a harness without a row.
  expect(
    reportedSessionId("codex", { kind: "path", value: claude!.path }),
  ).toBeNull();
  expect(
    reportedSessionId("kimi", { kind: "path", value: "/s/kimi-1/wire.jsonl" }),
  ).toBeNull();
  expect(
    reportedSessionId("opencode", { kind: "path", value: codex!.path }),
  ).toBeNull();
  // An ID never holds a path separator.
  expect(reportedSessionId("claude", { kind: "id", value: "a/b" })).toBeNull();
  expect(reportedSessionId("claude", { kind: "id", value: ".." })).toBeNull();
  expect(
    reportedSessionId("claude", { kind: "id", value: "a\u0000b" }),
  ).toBeNull();
});

test("a new harness's reported ID needs no identity rule", () => {
  expect(
    reportedSessionId("future-harness", { kind: "id", value: "session-1" }),
  ).toBe("session-1");
});
