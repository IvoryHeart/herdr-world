/**
 * Workflow files GitHub would refuse to start. Such a run ends in
 * startup_failure before any step, often on an event the PR itself never
 * fires (pull_request_target, workflow_run, schedule), so nothing else in PR
 * CI notices. A change under .github/workflows/ selects the full unit gate,
 * so this runs on every PR that edits a workflow. Schema validation (keys,
 * permission levels, expressions) is actionlint's job in `check:workflows`
 * (scripts/check-workflows.ts); these cases cover what it cannot see: the
 * repository's own policies and the grants between local workflows.
 */
import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Permissions = string | Record<string, string> | undefined;
type Step = { uses?: string };
type Job = {
  uses?: string;
  "runs-on"?: unknown;
  needs?: string | string[];
  with?: Record<string, unknown>;
  permissions?: Permissions;
  steps?: Step[];
};
type Input = { required?: boolean; default?: unknown };
type Workflow = {
  on?: unknown;
  permissions?: Permissions;
  jobs?: Record<string, Job>;
};

const DIR = ".github/workflows";
const files = readdirSync(DIR)
  .filter((file) => /\.ya?ml$/.test(file))
  .sort();

function load(path: string): Workflow {
  return Bun.YAML.parse(readFileSync(path, "utf8")) as Workflow;
}

function events(on: unknown): Record<string, unknown> {
  if (typeof on === "string") return { [on]: null };
  if (Array.isArray(on))
    return Object.fromEntries(on.map((event) => [event, null]));
  return (on ?? {}) as Record<string, unknown>;
}

const LEVEL: Record<string, number> = { none: 0, read: 1, write: 2 };
const SCOPES = [
  "actions",
  "attestations",
  "checks",
  "contents",
  "deployments",
  "discussions",
  "id-token",
  "issues",
  "models",
  "packages",
  "pages",
  "pull-requests",
  "security-events",
  "statuses",
];

/** A permissions block as a level per scope; undefined when GitHub's default applies. */
function levels(permissions: Permissions): Record<string, number> | undefined {
  if (permissions === undefined) return undefined;
  if (permissions === "read-all" || permissions === "write-all")
    return Object.fromEntries(
      SCOPES.map((scope) => [scope, permissions === "read-all" ? 1 : 2]),
    );
  if (typeof permissions === "string")
    throw new Error(`unknown permissions ${permissions}`);
  return Object.fromEntries(
    Object.entries(permissions).map(([scope, level]) => {
      if (!SCOPES.includes(scope) || !(level in LEVEL))
        throw new Error(`invalid permission ${scope}: ${level}`);
      return [scope, LEVEL[level]!];
    }),
  );
}

/** Scopes a called workflow asks for beyond what its caller grants. */
function excess(
  granted: Record<string, number> | undefined,
  asked: Permissions,
): string[] {
  const wanted = levels(asked);
  if (!granted || !wanted) return [];
  return Object.entries(wanted)
    .filter(([scope, level]) => level > (granted[scope] ?? 0))
    .map(([scope]) => scope);
}

test("every workflow file parses with triggers and runnable jobs", () => {
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const workflow = load(join(DIR, file));
    expect(Object.keys(events(workflow.on)), file).not.toHaveLength(0);
    const jobs = Object.entries(workflow.jobs ?? {});
    expect(jobs.length, file).toBeGreaterThan(0);
    for (const [id, job] of jobs) {
      expect(
        Boolean(job.uses) !== Boolean(job["runs-on"]),
        `${file}:${id}`,
      ).toBe(true);
      if (job["runs-on"])
        expect(job.steps?.length ?? 0, `${file}:${id} steps`).toBeGreaterThan(
          0,
        );
      levels(job.permissions);
      for (const need of [job.needs ?? []].flat())
        expect(Object.keys(workflow.jobs!), `${file}:${id} needs`).toContain(
          need,
        );
    }
    levels(workflow.permissions);
  }
});

test("no workflow uses pull_request_target, which GitHub refuses on public repositories by default", () => {
  // Opting out is a repository Actions policy, not a workflow change; use
  // pull_request (write token for same-repository PRs) instead.
  const blocked = files.filter(
    (file) => "pull_request_target" in events(load(join(DIR, file)).on),
  );
  expect(blocked).toEqual([]);
});

test("every external action and reusable workflow is pinned to a full commit SHA", () => {
  const unpinned: string[] = [];
  for (const file of files)
    for (const [id, job] of Object.entries(load(join(DIR, file)).jobs ?? {}))
      for (const uses of [job.uses, ...(job.steps ?? []).map((s) => s.uses)])
        if (
          uses &&
          !uses.startsWith("./") &&
          !uses.startsWith("docker://") &&
          !/@[0-9a-f]{40}$/.test(uses)
        )
          unpinned.push(`${file}:${id} ${uses}`);
  expect(unpinned).toEqual([]);
});

test("local reusable workflows resolve, receive their inputs and ask for no more permissions than granted", () => {
  for (const file of files) {
    const caller = load(join(DIR, file));
    for (const [id, job] of Object.entries(caller.jobs ?? {})) {
      if (!job.uses?.startsWith("./")) continue;
      const where = `${file}:${id} -> ${job.uses}`;
      expect(existsSync(job.uses), where).toBe(true);
      const called = load(job.uses);
      const call = events(called.on).workflow_call as
        | { inputs?: Record<string, Input> }
        | null
        | undefined;
      expect(call !== undefined, `${where} has workflow_call`).toBe(true);
      const inputs = call?.inputs ?? {};
      for (const name of Object.keys(job.with ?? {}))
        expect(Object.keys(inputs), `${where} input`).toContain(name);
      for (const [name, input] of Object.entries(inputs))
        if (input.required && input.default === undefined)
          expect(Object.keys(job.with ?? {}), `${where} required`).toContain(
            name,
          );
      const granted = levels(job.permissions ?? caller.permissions);
      expect(excess(granted, called.permissions), where).toEqual([]);
      for (const [calledId, calledJob] of Object.entries(called.jobs ?? {}))
        expect(
          excess(granted, calledJob.permissions),
          `${where}:${calledId}`,
        ).toEqual([]);
    }
  }
});

test("the permission comparison refuses a nested request above the caller's grant and invalid levels", () => {
  expect(excess({ contents: 1 }, { contents: "write" })).toEqual(["contents"]);
  expect(excess({ contents: 2 }, { contents: "read" })).toEqual([]);
  expect(excess({ contents: 1 }, { issues: "read" })).toEqual(["issues"]);
  expect(excess(levels("read-all"), { actions: "write" })).toEqual(["actions"]);
  expect(excess(undefined, { contents: "write" })).toEqual([]);
  expect(() => levels({ contents: "banana" })).toThrow("contents: banana");
  expect(() => levels({ content: "read" })).toThrow("content: read");
  expect(events("push")).toEqual({ push: null });
  expect(events(["push", "pull_request_target"])).toHaveProperty(
    "pull_request_target",
  );
});
