import { expect, test } from "bun:test";
import {
  type HostHarness,
  skillCopyTargets,
} from "../../../shared/hostHarnesses";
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
    state: "ready",
    skills: [{ name: "alpha", source: "user" }],
    servers: [],
  },
  {
    harness: "codex",
    readiness: null,
    state: "ready",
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
    state: "ready",
    skills: [{ name: "code-review", source: "shared" }],
    servers: [],
  },
  // Installed but signed out: its folder still takes a copy.
  {
    harness: "grok",
    readiness: null,
    state: "logged-out",
    skills: [],
    servers: [],
  },
  // Not installed, and not known to be: never offered.
  {
    harness: "agy",
    readiness: null,
    state: "not-installed",
    skills: [],
    servers: [],
  },
  {
    harness: "kimi",
    readiness: null,
    state: "unknown",
    skills: [],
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

test("a copy command is parsed only for a skill entity, and only when valid", () => {
  expect(parseSkillTeachCommand({ entity: { kind: "tab" } })).toBeNull();
  expect(parseSkillTeachCommand(command())).toEqual(command());
  expect(() => parseSkillTeachCommand(command({ name: "../x" }))).toThrow();
  expect(() =>
    parseSkillTeachCommand(command({ harness: "nope" as "codex" })),
  ).toThrow();
});

test("World copies a skill only to an installed harness whose registry folder does not already read it", () => {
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
  ).toBe(
    "Claude Code already has a skill named alpha; World never overwrites one.",
  );
  // Only an installed harness takes a copy.
  expect(
    teachRefusal(command({ name: "alpha", source: "user" }, "agy"), read),
  ).toBe("Antigravity is not installed on this host.");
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

test("Copy to… lists every other published harness: the ones World would copy to, and why not for the rest", () => {
  const read = { generation: 1, harnesses };
  const entity = (name: string, source: "user" | "shared") => ({
    harness: "codex" as const,
    source,
    name,
    generation: 1,
  });
  // Codex's shared code-review: Claude Code and Grok (installed, signed
  // out) take it; Pi and Kimi Code read the same shared folder; Antigravity
  // is not installed.
  expect(skillCopyTargets(entity("code-review", "shared"), read)).toEqual([
    { harness: "claude", refused: null },
    {
      harness: "pi",
      refused: "Codex and Pi read the same shared skill folder.",
    },
    { harness: "grok", refused: null },
    { harness: "agy", refused: "Antigravity is not installed on this host." },
    {
      harness: "kimi",
      refused: "Codex and Kimi Code read the same shared skill folder.",
    },
  ]);
  // Claude Code already has alpha: listed with that, never offered.
  expect(
    skillCopyTargets(entity("alpha", "user"), read).find(
      (target) => target.harness === "claude",
    ),
  ).toEqual({
    harness: "claude",
    refused:
      "Claude Code already has a skill named alpha; World never overwrites one.",
  });
  // A host that reconnected, or a repository's skill: no chooser at all.
  expect(
    skillCopyTargets(entity("code-review", "shared"), {
      generation: 2,
      harnesses,
    }),
  ).toEqual([]);
  expect(
    skillCopyTargets(
      { ...entity("repo-only", "user"), source: "repository" },
      read,
    ),
  ).toEqual([]);
});

test("Copy to… offers all four installed harnesses that can take a Claude Code skill, and leaves out one reading the same folder", () => {
  const installed = (
    harness: HostHarness["harness"],
    skills: HostHarness["skills"] = [],
  ): HostHarness => ({
    harness,
    readiness: null,
    state: "ready",
    skills,
    servers: [],
  });
  const four = {
    generation: 1,
    harnesses: [
      installed("claude", [{ name: "review", source: "user" }]),
      installed("codex"),
      installed("kimi"),
      installed("grok"),
      installed("agy"),
    ],
  };
  const review = {
    harness: "claude" as const,
    source: "user" as const,
    name: "review",
    generation: 1,
  };
  expect(skillCopyTargets(review, four)).toEqual([
    { harness: "codex", refused: null },
    { harness: "kimi", refused: null },
    { harness: "grok", refused: null },
    { harness: "agy", refused: null },
  ]);
  // From Kimi Code's shared folder, Codex already reads it.
  const shared = {
    generation: 1,
    harnesses: [
      installed("claude"),
      installed("codex", [{ name: "review", source: "shared" }]),
      installed("kimi", [{ name: "review", source: "shared" }]),
      installed("grok"),
      installed("agy"),
    ],
  };
  const targets = skillCopyTargets(
    { ...review, harness: "kimi", source: "shared" },
    shared,
  );
  expect(
    targets.filter((t) => t.refused === null).map((t) => t.harness),
  ).toEqual(["claude", "grok", "agy"]);
  expect(targets.find((t) => t.harness === "codex")).toEqual({
    harness: "codex",
    refused: "Kimi Code and Codex read the same shared skill folder.",
  });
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

test("a copied skill is one skill.teach entry, copied on the connection's own host, and re-reads it", async () => {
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
    "Copied skill “code-review” from Codex to Claude Code",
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
    "Did not copy skill “code-review” from Codex to Claude Code: That hostHarness already has a skill of this name.",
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
