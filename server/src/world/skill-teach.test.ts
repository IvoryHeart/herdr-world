import { expect, test } from "bun:test";
import type { HostHarness } from "../../../shared/hostHarnesses";
import {
  createSkillTeach,
  parseSkillTeachCommand,
  type SkillTeachCommand,
  teachRefusal,
} from "./skill-teach";
import { WorldLedger } from "./world-ledger";

const harnesses: HostHarness[] = [
  {
    harness: "claude",
    readiness: null,
    state: "unknown",
    skills: [{ name: "alpha", source: "user" }],
    servers: [],
  },
  {
    harness: "codex",
    readiness: null,
    state: "unknown",
    skills: [
      { name: "code-review", source: "shared" },
      { name: "alpha", source: "user" },
      { name: "repo-only", source: "repository" },
    ],
    servers: [],
  },
  {
    harness: "pi",
    readiness: null,
    state: "unknown",
    skills: [{ name: "code-review", source: "shared" }],
    servers: [],
  },
];

const command = (
  entity: Partial<SkillTeachCommand["entity"]> = {},
  value = "claude",
): SkillTeachCommand => ({
  id: "cmd-1",
  entity: {
    kind: "skill",
    connection_id: "host-a",
    generation: 1,
    harness: "codex",
    source: "shared",
    name: "code-review",
    ...entity,
  },
  field: "teach",
  value,
});

test("a teach command is parsed only for a skill entity, and only when valid", () => {
  expect(parseSkillTeachCommand({ entity: { kind: "tab" } })).toBeNull();
  expect(parseSkillTeachCommand(command())).toEqual(command());
  expect(() => parseSkillTeachCommand(command({ name: "../x" }))).toThrow();
  expect(() =>
    parseSkillTeachCommand(command({ harness: "nope" as "codex" })),
  ).toThrow();
});

test("World offers teaching only where the registry has a folder that does not already read the skill", () => {
  const read = { generation: 1, harnesses };
  expect(teachRefusal(command(), read)).toBeNull();
  // Planned for omp and muse, with the reason.
  expect(teachRefusal(command({}, "omp"), read)).toContain("planned");
  expect(teachRefusal(command({}, "muse"), read)).toContain("planned");
  // Never between the shared folders of codex, pi and kimi.
  expect(teachRefusal(command({}, "pi"), read)).toContain("same shared");
  expect(
    teachRefusal(command({ name: "alpha", source: "user" }, "kimi"), read),
  ).toContain("same shared");
  // Claude already reads alpha; a repository skill stays put.
  expect(
    teachRefusal(command({ name: "alpha", source: "user" }, "grok"), read),
  ).toBeNull();
  expect(
    teachRefusal(
      command({ harness: "codex", name: "alpha", source: "user" }, "claude"),
      read,
    ),
  ).toContain("already reads");
  expect(
    teachRefusal(command({ name: "repo-only", source: "repository" }), read),
  ).toContain("repository");
  expect(teachRefusal(command({}, "codex"), read)).toContain("own harness");
  expect(teachRefusal(command({ name: "gone" }), read)).toContain("no longer");
  // A host that reconnected since the view looked.
  expect(teachRefusal(command({ generation: 2 }), read)).toContain(
    "reconnected",
  );
  expect(teachRefusal(command(), null)).toContain("not read");
});

function harness(answer: () => Promise<Record<string, unknown> | null>) {
  let now = 100;
  const ledger = new WorldLedger("/nonexistent/ledger.json", {
    persist: false,
    now: () => now,
  });
  const runs: unknown[] = [];
  const refreshed: string[] = [];
  const teach = createSkillTeach({
    now: () => now++,
    ledger: () => ledger,
    read: (id) => (id === "host-a" ? { generation: 1, harnesses } : null),
    teach: async (target, input) => {
      runs.push({ target, input });
      return answer();
    },
    refresh: (id) => refreshed.push(id),
    log: () => {},
  });
  return { teach, ledger, runs, refreshed };
}

test("a taught skill is one skill.teach entry, copied on the connection's own host, and re-reads it", async () => {
  const h = harness(async () => ({ taught: true }));
  expect(await h.teach.submit(command())).toEqual({
    id: "cmd-1",
    state: "taught",
  });
  expect(h.runs).toEqual([
    {
      target: { connection_id: "host-a", generation: 1 },
      input: {
        mode: "teach",
        skill: "code-review",
        from: { harness: "codex", source: "shared" },
        to: "~/.claude/skills",
      },
    },
  ]);
  expect(h.refreshed).toEqual(["host-a"]);
  const changes = h.ledger.get().changes;
  expect(changes.length).toBe(1);
  expect(changes[0]?.command).toBe("skill.teach");
  expect(changes[0]?.summary).toBe(
    "Taught skill “code-review” from Codex to Claude Code",
  );
});

test("a refusal before the copy records nothing; the host's refusal and a failure settle the entry", async () => {
  const refused = harness(async () => ({ taught: true }));
  expect((await refused.teach.submit(command({}, "pi"))).state).toBe("refused");
  expect(refused.runs).toEqual([]);
  expect(refused.ledger.get().changes).toEqual([]);

  const exists = harness(async () => ({
    refused: "That hostHarness already has a skill of this name.",
  }));
  expect(await exists.teach.submit(command())).toEqual({
    id: "cmd-1",
    state: "refused",
    detail: "That hostHarness already has a skill of this name.",
  });
  expect(exists.refreshed).toEqual([]);
  expect(exists.ledger.get().changes.map((c) => c.summary)).toEqual([
    "Did not teach skill “code-review” from Codex to Claude Code: That hostHarness already has a skill of this name.",
  ]);

  const gone = harness(async () => null);
  expect((await gone.teach.submit(command())).detail).toContain("reconnected");

  const failed = harness(async () => {
    throw new Error("ssh: connection refused");
  });
  const result = await failed.teach.submit(command());
  expect(result.state).toBe("failed");
  expect(failed.ledger.get().changes[0]?.summary).toContain(
    "connection refused",
  );
});
