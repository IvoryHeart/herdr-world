import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archiveChanges } from "./archive-changes";

test("batch uses main dates, skips incomplete work and restores a conflict before stopping", () => {
  const root = mkdtempSync(join(tmpdir(), "archive-batch-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, stdio: "pipe" });
  try {
    git("init", "-q");
    git("config", "user.name", "Example");
    git("config", "user.email", "example@example.invalid");
    mkdirSync(join(root, "openspec/specs/example"), { recursive: true });
    writeFileSync(join(root, "openspec/specs/example/spec.md"), "original");
    for (const [index, name] of [
      "z-first",
      "a-conflict",
      "later",
      "unfinished",
    ].entries()) {
      mkdirSync(join(root, "openspec/changes", name), { recursive: true });
      writeFileSync(
        join(root, "openspec/changes", name, "tasks.md"),
        name === "unfinished" ? "- [ ] pending" : "- [x] done",
      );
      git("add", ".");
      execFileSync("git", ["commit", "-qm", name], {
        cwd: root,
        env: {
          ...process.env,
          GIT_COMMITTER_DATE:
            index === 0
              ? "2026-01-01T14:00:00+14:00"
              : `2026-01-01T0${index}:00:00Z`,
        },
      });
    }
    writeFileSync(
      join(root, "openspec/changes/z-first/proposal.md"),
      "Later clarification",
    );
    git("add", ".");
    git("commit", "-qm", "Clarify oldest change without reordering it");
    const attempted: string[] = [];
    const result = archiveChanges(root, (name) => {
      attempted.push(name);
      writeFileSync(join(root, "openspec/specs/example/spec.md"), name);
      if (name === "a-conflict") throw new Error("conflicting delta");
      mkdirSync(join(root, "openspec/changes/archive"), { recursive: true });
      renameSync(
        join(root, "openspec/changes", name),
        join(root, "openspec/changes/archive", name),
      );
    });
    expect(attempted).toEqual(["z-first", "a-conflict"]);
    expect(result.stopped).toBe("a-conflict");
    expect(result.archived).toEqual(["z-first"]);
    expect(
      readFileSync(join(root, "openspec/specs/example/spec.md"), "utf8"),
    ).toBe("z-first");
    expect(existsSync(join(root, "openspec/changes/a-conflict"))).toBe(true);
    expect(archiveChanges(root, () => {}).skipped).toEqual(["unfinished"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("pinned CLI archives a valid delta and stops at a real requirement conflict", () => {
  const root = mkdtempSync(join(tmpdir(), "archive-cli-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, stdio: "pipe" });
  const requirement = (name: string) =>
    `### Requirement: ${name}\n\nWorld SHALL expose ${name}.\n\n#### Scenario: Available\n\n- **WHEN** requested\n- **THEN** it is available\n`;
  try {
    git("init", "-q");
    git("config", "user.name", "Example");
    git("config", "user.email", "example@example.invalid");
    mkdirSync(join(root, "openspec/specs/example"), { recursive: true });
    writeFileSync(
      join(root, "openspec/specs/example/spec.md"),
      `# Example\n\n## Purpose\n\nProvide synthetic observable behavior for the archive regression.\n\n## Requirements\n\n${requirement("Existing")}`,
    );
    for (const [name, added] of [
      ["first", "Fresh"],
      ["second", "Missing"],
    ]) {
      const change = join(root, "openspec/changes", name);
      mkdirSync(join(change, "specs/example"), { recursive: true });
      writeFileSync(
        join(change, "tasks.md"),
        "- [x] Implemented and verified\n",
      );
      writeFileSync(
        join(change, "proposal.md"),
        "## Why\n\nExercise validated archive integration.\n\n## What Changes\n\n- Add a synthetic requirement.\n\n## Impact\n\n- Affected specs: example\n",
      );
      writeFileSync(
        join(change, "specs/example/spec.md"),
        `## ${name === "second" ? "MODIFIED" : "ADDED"} Requirements\n\n${requirement(added)}`,
      );
    }
    git("add", ".");
    git("commit", "-qm", "merged changes");
    const receipt = Bun.spawnSync(
      [process.execPath, join(import.meta.dir, "archive-changes.ts")],
      { cwd: root },
    );
    expect(receipt.exitCode).toBe(1);
    expect(receipt.stderr.toString()).toContain("Stopped at second");
    const result = JSON.parse(receipt.stdout.toString());
    expect(result.archived).toEqual(["first"]);
    expect(result.stopped).toBe("second");
    expect(
      readFileSync(join(root, "openspec/specs/example/spec.md"), "utf8"),
    ).toContain("Requirement: Fresh");
    expect(existsSync(join(root, "openspec/changes/second"))).toBe(true);
    const empty = Bun.spawnSync(
      [process.execPath, join(import.meta.dir, "archive-changes.ts")],
      { cwd: root },
    );
    expect(empty.exitCode).toBe(1);
    expect(empty.stderr.toString()).toContain("Stopped at second");
    expect(JSON.parse(empty.stdout.toString())).toEqual({
      archived: [],
      skipped: [],
      stopped: "second",
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the retired archive bot cannot restart a broken branch on main pushes", () => {
  expect(
    existsSync(
      new URL("../.github/workflows/openspec-archive.yml", import.meta.url),
    ),
  ).toBe(false);
});

// This launches the pinned CLI for every completed delta, so its work grows
// with the repository and exceeds Bun's five-second default under the full lane.
test("repository completed changes archive past the legacy already-synced baseline", () => {
  const root = mkdtempSync(join(tmpdir(), "archive-baseline-"));
  try {
    cpSync(join(import.meta.dir, "../openspec"), join(root, "openspec"), {
      recursive: true,
      // The CLI consumes specs/configuration, not design screenshots. Copying
      // those binaries also commits and backs them up for every archived delta.
      filter: (source) =>
        statSync(source).isDirectory() || /\.(?:md|ya?ml|json)$/.test(source),
    });
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: root, stdio: "pipe" });
    git("init", "-q");
    git("config", "user.name", "Example");
    git("config", "user.email", "example@example.invalid");
    const completed = [
      ...new Bun.Glob("openspec/changes/*/tasks.md").scanSync({
        cwd: join(import.meta.dir, ".."),
      }),
    ]
      .filter((p) => {
        const tasks = readFileSync(join(import.meta.dir, "..", p), "utf8");
        return /- \[x\]/i.test(tasks) && !/- \[ \]/.test(tasks);
      })
      .map((p) => p.split("/")[2])
      .sort();
    // A single baseline commit gives every delta the same merge date. Its
    // alphabetical order can apply a later MODIFIED block before an earlier
    // one, making the CLI correctly refuse to discard the newer scenarios.
    git("add", ".");
    if (completed.length)
      git(
        "rm",
        "--cached",
        "-qr",
        "--",
        ...completed.map((name) => `openspec/changes/${name}`),
      );
    git("commit", "-qm", "Current specs and incomplete changes");
    for (const name of completed) {
      const path = `openspec/changes/${name}`;
      const mergedAt = execFileSync(
        "git",
        ["log", "--first-parent", "--reverse", "--format=%ct", "--", path],
        { cwd: join(import.meta.dir, ".."), encoding: "utf8" },
      )
        .trim()
        .split("\n")[0];
      expect(mergedAt).toMatch(/^\d+$/);
      git("add", "--", path);
      execFileSync("git", ["commit", "-qm", name], {
        cwd: root,
        stdio: "pipe",
        env: { ...process.env, GIT_COMMITTER_DATE: `${mergedAt} +0000` },
      });
    }
    const result = archiveChanges(root);
    expect(result.stopped).toBeUndefined();
    expect(result.archived.sort()).toEqual(completed);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);
