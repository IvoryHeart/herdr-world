import { expect, test } from "bun:test";
import { skillCopyTargets } from "../../../shared/harnessAttachments";
import {
  type HostHarness,
  harnessSupports,
} from "../../../shared/hostHarnesses";
import {
  createSkillTeach,
  parseSkillTeachCommand,
  type SkillTeachCommand,
  teachRefusal,
} from "./skill-teach";
import { WorldLedger } from "./world-ledger";

const row = (
  harness: string,
  state: HostHarness["state"],
  skills: HostHarness["skills"] = [],
): HostHarness => ({
  harness,
  readiness: null,
  state,
  supports: harnessSupports(harness),
  skills,
  servers: [],
});

const harnesses: HostHarness[] = [
  row("claude", "ready", [{ name: "alpha", source: "user" }]),
  row("codex", "ready", [
    { name: "code-review", source: "shared" },
    { name: "alpha", source: "user" },
    { name: "repo-only", source: "repository" },
  ]),
  row("pi", "ready", [{ name: "code-review", source: "shared" }]),
  // Installed but signed out: its folder still takes a copy.
  row("grok", "logged-out"),
  // Not installed, or not checked yet: never offered.
  row("antigravity-cli", "not-installed"),
  row("kimi", "unknown"),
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
    parseSkillTeachCommand(command({ harness: "Not a harness!" as "codex" })),
  ).toThrow();
});

test("World copies a skill only to an installed harness whose registry folder does not already read it", () => {
  const read = { generation: 1, harnesses };
  expect(teachRefusal(command(), read)).toBeNull();
  // An installed harness the registry has no skill folder for, with why.
  const more = {
    generation: 1,
    harnesses: [...harnesses, row("omp", "ready"), row("zephyr", "ready")],
  };
  expect(teachRefusal(command({}, "omp"), more)).toStartWith(
    "World can't copy skills to Oh My Pi: ",
  );
  expect(teachRefusal(command({}, "zephyr"), more)).toBe(
    "World can't copy skills to Zephyr: World does not know Zephyr's skill folder.",
  );
  // Never between the shared folders of codex, pi and kimi.
  expect(teachRefusal(command({}, "pi"), read)).toContain("shared folder");
  expect(
    teachRefusal(command({ name: "alpha", source: "user" }, "pi"), read),
  ).toContain("shared folder");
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
    teachRefusal(
      command({ name: "alpha", source: "user" }, "antigravity-cli"),
      read,
    ),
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

test("Copy to… lists the other installed harnesses, each one World would copy to or why not, and the rest as not installed", () => {
  const read = { generation: 1, harnesses };
  const entity = (name: string, source: "user" | "shared") => ({
    harness: "codex" as const,
    source,
    name,
    generation: 1,
  });
  // Codex's shared code-review: Claude Code and Grok (installed, signed
  // out) take it; Pi reads the same shared folder; Antigravity is not
  // installed and Kimi Code not checked yet.
  expect(skillCopyTargets(entity("code-review", "shared"), read)).toEqual({
    installed: [
      { harness: "claude", refused: null },
      {
        harness: "pi",
        refused: "Pi already reads this skill from the shared folder.",
      },
      { harness: "grok", refused: null },
    ],
    notInstalled: ["antigravity-cli", "kimi"],
  });
  // Claude Code already has alpha: listed with that, never offered.
  expect(
    skillCopyTargets(entity("alpha", "user"), read).installed.find(
      (target) => target.harness === "claude",
    ),
  ).toEqual({
    harness: "claude",
    refused:
      "Claude Code already has a skill named alpha; World never overwrites one.",
  });
  // A host that reconnected, or a repository's skill: nothing to copy to.
  const none = (targets: ReturnType<typeof skillCopyTargets>) =>
    targets.installed.filter((each) => each.refused === null);
  expect(
    none(
      skillCopyTargets(entity("code-review", "shared"), {
        generation: 2,
        harnesses,
      }),
    ),
  ).toEqual([]);
  expect(
    none(
      skillCopyTargets(
        { ...entity("repo-only", "user"), source: "repository" },
        read,
      ),
    ),
  ).toEqual([]);
});

test("Copy to… with five installed harnesses, one made up: four take a Claude Code skill, the made-up one says why not", () => {
  const installed = (harness: string, skills: HostHarness["skills"] = []) =>
    row(harness, "ready", skills);
  const five = {
    generation: 1,
    harnesses: [
      installed("claude", [{ name: "review", source: "user" }]),
      installed("codex"),
      installed("kimi"),
      installed("grok"),
      installed("antigravity-cli"),
      installed("zephyr"),
    ],
  };
  const review = {
    harness: "claude" as const,
    source: "user" as const,
    name: "review",
    generation: 1,
  };
  expect(skillCopyTargets(review, five)).toEqual({
    installed: [
      { harness: "codex", refused: null },
      { harness: "kimi", refused: null },
      { harness: "grok", refused: null },
      { harness: "antigravity-cli", refused: null },
      {
        harness: "zephyr",
        refused:
          "World can't copy skills to Zephyr: World does not know Zephyr's skill folder.",
      },
    ],
    notInstalled: [],
  });
  // From Kimi Code's shared folder, Codex already reads it.
  const shared = {
    generation: 1,
    harnesses: [
      installed("claude"),
      installed("codex", [{ name: "review", source: "shared" }]),
      installed("kimi", [{ name: "review", source: "shared" }]),
      installed("grok"),
      installed("antigravity-cli"),
    ],
  };
  const targets = skillCopyTargets(
    { ...review, harness: "kimi", source: "shared" },
    shared,
  ).installed;
  expect(
    targets.filter((t) => t.refused === null).map((t) => t.harness),
  ).toEqual(["claude", "grok", "antigravity-cli"]);
  expect(targets.find((t) => t.harness === "codex")).toEqual({
    harness: "codex",
    refused: "Codex already reads this skill from the shared folder.",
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
