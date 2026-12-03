import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { validationProofFromLog } from "./ci-validation-proof";

const root = resolve(import.meta.dir, "..");
const scopeScript = join(root, "scripts/ci-reuse-full-check.ts");
const deliveryScript = join(root, "scripts/ci-delivery-result.ts");
const workflow = Bun.YAML.parse(
  readFileSync(join(root, ".github/workflows/ci.yml"), "utf8"),
) as {
  jobs: Record<
    string,
    { outputs?: Record<string, string>; env?: Record<string, string> }
  >;
};

function createEvidenceFixture() {
  const directory = mkdtempSync(join(tmpdir(), "ci-proof-recovery-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: directory,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();
  const api: Record<string, unknown> = {};
  const jobs: Record<number, unknown[]> = {};
  const logs: Record<number, string> = {};
  const run = (id: number, attempt = 1) => ({
    id,
    run_attempt: attempt,
    run_number: id,
    head_sha: "b".repeat(40),
    conclusion: "success",
    pull_requests: [],
    path: ".github/workflows/ci.yml",
  });
  try {
    git("init", "-b", "main");
    git("config", "user.name", "CI Fixture");
    git("config", "user.email", "ci@example.invalid");
    mkdirSync(join(directory, "verification/coverage"), { recursive: true });
    writeFileSync(
      join(directory, "verification/coverage/_meta.json"),
      '{"schemaVersion":1}',
    );
    writeFileSync(join(directory, "README.md"), "base\n");
    mkdirSync(join(directory, ".github/workflows"), { recursive: true });
    writeFileSync(
      join(directory, ".github/workflows/ci.yml"),
      "jobs:\n  verification:\n    uses: ./.github/workflows/behavioral-verification.yml\n",
    );
    git("add", ".");
    git("commit", "-m", "base");
    const base = git("rev-parse", "HEAD");
    writeFileSync(join(directory, "README.md"), "candidate\n");
    git("commit", "-am", "candidate");
    const head = git("rev-parse", "HEAD");
    const tree = git("rev-parse", "HEAD^{tree}");
    const merge = git(
      "commit-tree",
      tree,
      "-p",
      base,
      "-p",
      head,
      "-m",
      "tested merge",
    );
    const baseUpdate = git(
      "commit-tree",
      git("rev-parse", `${base}^{tree}`),
      "-p",
      base,
      "-m",
      "base update",
    );
    const updatedHead = git(
      "commit-tree",
      tree,
      "-p",
      head,
      "-p",
      baseUpdate,
      "-m",
      "update main",
    );
    const updatedMerge = git(
      "commit-tree",
      tree,
      "-p",
      baseUpdate,
      "-p",
      updatedHead,
      "-m",
      "updated tested merge",
    );
    const squash = git("commit-tree", tree, "-p", baseUpdate, "-m", "squash");
    expect(
      new Set(
        [merge, updatedMerge, squash].map((sha) =>
          git("rev-parse", `${sha}^{tree}`),
        ),
      ).size,
    ).toBe(1);
    const preload = join(directory, "github.ts");
    const data = join(directory, "api.json");
    writeFileSync(
      preload,
      `import { appendFileSync, readFileSync } from "node:fs";
const data = JSON.parse(readFileSync(${JSON.stringify(data)}, "utf8"));
globalThis.fetch = async input => {
 const path = new URL(String(input)).pathname + new URL(String(input)).search;
 appendFileSync(${JSON.stringify(join(directory, "requests.jsonl"))}, JSON.stringify(path) + "\\n");
 if (!(path in data)) throw new Error("Unexpected API path: " + path);
 const value = data[path];
 return typeof value === "string" ? new Response(value) : Response.json(value);
};`,
    );
    const outputs = join(directory, "outputs");
    const select = (
      event: string,
      sha: string,
      context: {
        base?: string;
        head?: string;
        action?: string;
        runId?: number;
      } = {},
    ) => {
      writeFileSync(data, JSON.stringify(api));
      writeFileSync(outputs, "");
      const eventFile = join(directory, "event.json");
      writeFileSync(eventFile, "{}");
      const result = spawnSync(
        process.execPath,
        ["--preload", preload, scopeScript],
        {
          cwd: directory,
          encoding: "utf8",
          env: {
            PATH: process.env.PATH,
            GITHUB_EVENT_NAME: event,
            GITHUB_SHA: sha,
            GITHUB_REF:
              event === "pull_request"
                ? "refs/pull/42/merge"
                : "refs/heads/main",
            GITHUB_REPOSITORY: "example/world",
            GITHUB_TOKEN: "synthetic",
            GITHUB_RUN_ID: String(context.runId ?? 99),
            GITHUB_OUTPUT: outputs,
            GITHUB_EVENT_PATH: eventFile,
            REQUIRED_JOB_NAME: "Delivery checks",
            REQUIRED_FULL_STEP: "Run full repository check",
            PR_NUMBER: "42",
            PR_BASE_SHA: context.base ?? baseUpdate,
            PR_HEAD_SHA: context.head ?? updatedHead,
            PR_HEAD_REF: "candidate",
            PR_ACTION: context.action ?? "synchronize",
          },
        },
      );
      expect(result.status, result.stderr).toBe(0);
      return Object.fromEntries(
        readFileSync(outputs, "utf8")
          .trim()
          .split("\n")
          .map((line) => [
            line.slice(0, line.indexOf("=")),
            line.slice(line.indexOf("=") + 1),
          ]),
      );
    };
    const produce = (plan: Record<string, string>, event: string) => {
      const reused = plan.mode === "reuse";
      const result = spawnSync(process.execPath, [deliveryScript], {
        cwd: root,
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          VALIDATION_MODE: plan.mode,
          HERDR_CI_SELECTION: plan.selection,
          HERDR_CI_ORIGIN: plan.origin,
          GITHUB_EVENT_NAME: event,
          SCOPE_RESULT: "success",
          DESCRIPTION_RESULT: event === "pull_request" ? "success" : "skipped",
          ...Object.fromEntries(
            [
              "SECURITY",
              "STATIC",
              "UNIT",
              "COMBINED",
              "WORLD",
              "WEB",
              "BEHAVIORAL",
            ].map((lane) => [
              `${lane}_RESULT`,
              reused ||
              (plan.mode === "docs" && !["SECURITY", "STATIC"].includes(lane))
                ? "skipped"
                : "success",
            ]),
          ),
        },
      });
      expect(result.status, result.stderr).toBe(0);
      expect(validationProofFromLog(result.stdout)).toBeDefined();
      return result.stdout;
    };
    const installRun = (
      id: number,
      sha: string,
      proofLog: string,
      mode: string,
    ) => {
      const checkout = `##[group]Run actions/checkout@synthetic\n[command]/usr/bin/git log -1 --format=%H\n${sha}\n`;
      const commit = JSON.parse(
        git(
          "show",
          "--no-patch",
          '--format={"sha":"%H","tree":{"sha":"%T"},"parents":"%P"}',
          sha,
        ),
      );
      api[`/repos/example/world/git/commits/${sha}`] = {
        ...commit,
        parents: commit.parents
          .split(" ")
          .filter(Boolean)
          .map((sha: string) => ({ sha })),
      };
      jobs[id] = ["Validation scope", "Delivery checks"].map((name, index) => ({
        id: id * 10 + index,
        run_id: id,
        run_attempt: 1,
        name,
        conclusion: "success",
        steps: [
          { name: "Determine validation scope", conclusion: "success" },
          {
            name: "Run full repository check",
            conclusion: mode === "full" ? "success" : "skipped",
          },
          {
            name: "Verify applicable or reused results",
            conclusion: mode === "full" ? "skipped" : "success",
          },
        ],
      }));
      logs[id * 10] = checkout;
      logs[id * 10 + 1] = checkout + proofLog;
      api[`/repos/example/world/actions/runs/${id}/jobs?per_page=100`] = {
        jobs: jobs[id],
      };
      for (const [jobId, log] of Object.entries(logs))
        api[`/repos/example/world/actions/jobs/${jobId}/logs`] = log;
      api[`/repos/example/world/actions/runs/${id}`] = run(id);
    };
    return {
      directory,
      api,
      logs,
      run,
      git,
      base,
      baseUpdate,
      head,
      tree,
      merge,
      updatedMerge,
      squash,
      select,
      produce,
      installRun,
      cleanup: () => rmSync(directory, { recursive: true, force: true }),
    };
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}

const branch =
  "/repos/example/world/actions/workflows/ci.yml/runs?event=pull_request&branch=candidate&per_page=30";
const history =
  "/repos/example/world/actions/workflows/ci.yml/runs?per_page=100&page=";

test("new PR trees exclude immutable unrelated candidates before downloading history and job logs", () => {
  const fixture = createEvidenceFixture();
  const { api, run, base, updatedMerge, directory, select, cleanup } = fixture;
  try {
    const references = [
      {
        path: `example/world/.github/workflows/behavioral-verification.yml@${base}`,
        sha: base,
      },
    ];
    api[branch] = {
      workflow_runs: [{ ...run(10), referenced_workflows: references }],
    };
    api[`/repos/example/world/git/commits/${base}`] = {
      sha: base,
      tree: { sha: fixture.git("rev-parse", `${base}^{tree}`) },
    };
    expect(select("pull_request", updatedMerge).mode).toBe("docs");
    const paths = readFileSync(join(directory, "requests.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(paths).toEqual([branch, `/repos/example/world/git/commits/${base}`]);
  } finally {
    cleanup();
  }
});

test("#1595: squash main accepts full PR proof behind a reuse alias, a skipped run and unrelated cancellations", () => {
  const {
    api,
    run,
    merge,
    baseUpdate,
    squash,
    select,
    produce,
    installRun,
    cleanup,
  } = createEvidenceFixture();
  try {
    const fullId = 46788219851;
    const aliasId = 46788221030;
    const cancelledId = 46790190148;
    const mainId = 46790839386;
    const skippedId = 46790840594;
    const full = select("workflow_dispatch", merge);
    installRun(fullId, merge, produce(full, "pull_request"), "full");
    installRun(
      aliasId,
      merge,
      produce(
        {
          ...full,
          mode: "reuse",
          origin: JSON.stringify({ runId: fullId, attempt: 1 }),
        },
        "pull_request",
      ),
      "reuse",
    );
    const ids = [
      fullId,
      aliasId,
      46788245429,
      46788382053,
      46788427711,
      46788428072,
      46788507576,
      46788507887,
      46788660330,
      46788660402,
      46789575447,
      46789580282,
      cancelledId,
      46790191893,
      46790600639,
      mainId,
      skippedId,
    ];
    const rows = ids.map((id, index) => ({
      ...run(id),
      run_number: 5364 + index,
      conclusion:
        id === skippedId
          ? "skipped"
          : id === cancelledId
            ? "cancelled"
            : "success",
    }));
    for (const id of ids.slice(2)) {
      if ([mainId, skippedId, cancelledId].includes(id)) {
        api[`/repos/example/world/actions/runs/${id}/jobs?per_page=100`] = {
          jobs: [],
        };
      } else installRun(id, baseUpdate, "", "full");
    }
    const cancelled = rows.find(({ id }) => id === cancelledId)!;
    const references = [
      {
        path: `example/world/.github/workflows/behavioral-verification.yml@${baseUpdate}`,
        sha: baseUpdate,
      },
    ];
    Object.assign(cancelled, { referenced_workflows: references });
    api[branch] = { workflow_runs: [rows.at(-1), rows[0], rows[1]] };
    api[`/repos/example/world/commits/${squash}/pulls`] = [
      {
        merged_at: "2026-12-02",
        merge_commit_sha: squash,
        base: { ref: "main" },
        head: { ref: "candidate" },
      },
    ];
    api[
      "/repos/example/world/actions/workflows/ci.yml/runs?event=workflow_dispatch&branch=candidate&per_page=30"
    ] = { workflow_runs: [] };
    api[
      "/repos/example/world/actions/workflows/ci.yml/runs?event=workflow_dispatch&branch=main&per_page=30"
    ] = { workflow_runs: [] };
    // GitHub can reverse rows created in the same second (#1595's 5364/5365).
    const ordered = [...rows].reverse();
    const shuffled = [...ordered.slice(0, -2), rows[0], rows[1]];
    for (const workflow_runs of [ordered, shuffled]) {
      api[history + "1"] = { workflow_runs };
      const main = select("push", squash, { runId: mainId });
      expect(main.mode).toBe("reuse");
      expect(JSON.parse(main.origin)).toEqual({ runId: fullId, attempt: 1 });
    }
    // Unavailable checkout logs are unknown identity, never success. The sealed
    // local workflow resolutions can still exclude this different-tree run.
    installRun(cancelledId, baseUpdate, "", "full");
    delete api[`/repos/example/world/actions/jobs/${cancelledId * 10}/logs`];
    delete api[
      `/repos/example/world/actions/jobs/${cancelledId * 10 + 1}/logs`
    ];
    expect(select("push", squash, { runId: mainId }).mode).toBe("reuse");
    // An observed same-tree checkout remains authoritative over references.
    installRun(cancelledId, merge, "", "full");
    expect(select("push", squash, { runId: mainId }).mode).toBe("hold");
    api[`/repos/example/world/actions/runs/${cancelledId}/jobs?per_page=100`] =
      { jobs: [] };
    // Missing identity, a same-tree cancellation, or missing history still holds.
    for (const sha of [undefined, merge]) {
      Object.assign(cancelled, {
        referenced_workflows: sha
          ? [
              {
                ...references[0],
                path: `example/world/.github/workflows/behavioral-verification.yml@${sha}`,
                sha,
              },
            ]
          : [],
      });
      expect(select("push", squash, { runId: mainId }).mode).toBe("hold");
    }
    Object.assign(cancelled, { referenced_workflows: references });
    api[history + "1"] = {
      workflow_runs: shuffled.filter(({ id }) => id !== cancelledId),
    };
    expect(select("push", squash, { runId: mainId }).mode).toBe("hold");
    // #1615: cancelled PR runs supply no passing evidence.
    for (const id of [fullId, aliasId])
      Object.assign(rows.find((row) => row.id === id)!, {
        conclusion: "cancelled",
      });
    api[history + "1"] = { workflow_runs: shuffled };
    expect(select("push", squash, { runId: mainId }).mode).toBe("hold");
  } finally {
    cleanup();
  }
});

const recoveryPath =
  "/repos/example/world/actions/workflows/ci.yml/runs?event=workflow_dispatch&branch=main&per_page=30";
const originPath = "/repos/example/world/actions/runs/10";
const recent =
  "/repos/example/world/actions/workflows/ci.yml/runs?event=pull_request&per_page=30";

/**
 * The real producer and selector carry a full PR proof through a base update
 * to squash main and its recovery. Each scenario below is its own test that
 * starts from a fresh fixture: the real proofs come from this producer, and the
 * state the earlier scenarios left is replayed without spawning the selector.
 */
function aliasFixture() {
  const fixture = createEvidenceFixture();
  const { api, run, merge, updatedMerge, squash, select, produce, installRun } =
    fixture;
  try {
    // Fresh full proof, then the new PR merge reuses the identical tested tree.
    const full = select("workflow_dispatch", merge);
    expect(full.mode).toBe("full");
    expect(JSON.parse(full.selection).full).toBe(true);
    installRun(10, merge, produce(full, "pull_request"), "full");
    api[branch] = { workflow_runs: [run(10)] };
    const prHistory = () =>
      Array.from({ length: 90 }, (_, index) => ({
        ...run(99 - index),
        conclusion: index === 89 ? "success" : (null as string | null),
      }));
    api[history + "1"] = { workflow_runs: prHistory() };
    const reused = select("pull_request", updatedMerge);
    expect(reused.mode).toBe("reuse");
    expect(JSON.parse(reused.origin)).toEqual({ runId: 10, attempt: 1 });
    installRun(20, updatedMerge, produce(reused, "pull_request"), "reuse");
    // Only the alias remains in discovery. Its pinned origin is fetched directly.
    api[branch] = { workflow_runs: [run(20)] };
    api[`/repos/example/world/commits/${squash}/pulls`] = [
      {
        merged_at: "2026-01-01",
        merge_commit_sha: squash,
        base: { ref: "main" },
        head: { ref: "candidate" },
      },
    ];
    api[
      "/repos/example/world/actions/workflows/ci.yml/runs?event=workflow_dispatch&branch=candidate&per_page=30"
    ] = { workflow_runs: [] };
    api[recoveryPath] = { workflow_runs: [] };
    api[history + "1"] = {
      workflow_runs: Array.from({ length: 100 }, (_, index) =>
        run(119 - index),
      ),
    };
    const completeSecondPage = () =>
      Array.from({ length: 10 }, (_, index) => ({
        ...run(19 - index),
        conclusion: index === 9 ? "success" : null,
      }));
    api[history + "2"] = { workflow_runs: completeSecondPage() };
    // Discovery is branch-filtered: a dispatch on another branch must still
    // override the alias when it tests this tree after the alias was green.
    installRun(25, updatedMerge, "", "full");
    const cleanFirstPage = () =>
      Array.from({ length: 100 }, (_, index) => ({
        ...run(119 - index),
        conclusion: index === 99 ? "success" : (null as string | null),
      }));
    return { ...fixture, completeSecondPage, cleanFirstPage };
  } catch (error) {
    fixture.cleanup();
    throw error;
  }
}
type AliasFixture = ReturnType<typeof aliasFixture>;

/** What the squash-main scenario leaves: dispatch 25 tested another tree. */
function afterSquashMain(fixture: AliasFixture) {
  fixture.installRun(25, fixture.baseUpdate, "", "full");
  fixture.api[history + "1"] = { workflow_runs: fixture.cleanFirstPage() };
}

/** What the second-page scenario leaves: run 15 tested another tree. */
function afterSecondPage(fixture: AliasFixture) {
  afterSquashMain(fixture);
  fixture.installRun(15, fixture.baseUpdate, "", "full");
  fixture.api[history + "2"] = { workflow_runs: fixture.completeSecondPage() };
}

/** What the origin scenario leaves: a failed newer run 30 and no PR link. */
function afterOrigin(fixture: AliasFixture) {
  afterSecondPage(fixture);
  const { api, run, squash } = fixture;
  api[branch] = {
    workflow_runs: [{ ...run(30), conclusion: "failure" }, run(20)],
  };
  fixture.installRun(30, fixture.updatedMerge, "", "full");
  api[`/repos/example/world/commits/${squash}/pulls`] = [];
  api[recent] = { workflow_runs: [] };
}

/** What the recovery scenario leaves: main's recovery dispatch 40 failed. */
function afterRecovery(fixture: AliasFixture) {
  afterOrigin(fixture);
  const { api, run } = fixture;
  fixture.installRun(40, fixture.squash, "", "full");
  api[recoveryPath] = {
    workflow_runs: [{ ...run(40), conclusion: "failure" }],
  };
  api[history + "1"] = {
    workflow_runs: fixture
      .cleanFirstPage()
      .map((entry) =>
        entry.id === 40 ? { ...run(40), conclusion: "failure" } : entry,
      ),
  };
}

test("real proof producer and selector: squash main reuses the PR alias's full proof unless a newer same-tree run failed", () => {
  const fixture = aliasFixture();
  const {
    api,
    run,
    baseUpdate,
    squash,
    select,
    produce,
    installRun,
    cleanFirstPage,
    cleanup,
  } = fixture;
  try {
    for (const conclusion of ["failure", "cancelled", "timed_out"]) {
      api[history + "1"] = {
        workflow_runs: cleanFirstPage().map((entry) =>
          entry.id === 25 ? { ...entry, conclusion } : entry,
        ),
      };
      expect(select("push", squash).mode).toBe("hold");
    }
    api[history + "1"] = { workflow_runs: cleanFirstPage() };
    // A fresh unrelated-tree failure does not override this tree's verdict.
    installRun(25, baseUpdate, "", "full");
    api[history + "1"] = {
      workflow_runs: cleanFirstPage().map((entry) =>
        entry.id === 25 ? { ...entry, conclusion: "failure" } : entry,
      ),
    };
    expect(select("push", squash).mode).toBe("reuse");
    api[history + "1"] = { workflow_runs: cleanFirstPage() };
    // A lagged newest page predating this main run cannot prove its suffix.
    api[history + "1"] = {
      workflow_runs: Array.from({ length: 89 }, (_, index) => ({
        ...run(98 - index),
        conclusion: [20, 10].includes(98 - index) ? "success" : null,
      })),
    };
    expect(select("push", squash).mode).toBe("hold");
    api[history + "1"] = { workflow_runs: cleanFirstPage() };
    // Do not require reaching an old unrelated recovery after valid recent proof.
    api[recoveryPath] = { workflow_runs: [run(1)] };
    expect(select("push", squash).mode).toBe("reuse");
    api[recoveryPath] = { workflow_runs: [] };
    const main = select("push", squash);
    expect(main.mode).toBe("reuse");
    expect(JSON.parse(main.origin)).toEqual({ runId: 10, attempt: 1 });
    expect(validationProofFromLog(produce(main, "push"))?.origin).toEqual({
      runId: 10,
      attempt: 1,
    });
  } finally {
    cleanup();
  }
});

test("real proof producer and selector: squash main reads the whole history beyond the first page", () => {
  const fixture = aliasFixture();
  const {
    api,
    baseUpdate,
    updatedMerge,
    squash,
    select,
    installRun,
    completeSecondPage,
    cleanup,
  } = fixture;
  try {
    afterSquashMain(fixture);
    // The alias is discoverable but both its origin and a newer same-tree
    // failure sit beyond the first workflow-history page. Fetching just the
    // origin would incorrectly turn this failed tree green on main.
    installRun(15, updatedMerge, "", "full");
    for (const conclusion of ["failure", "cancelled", "timed_out"]) {
      api[history + "2"] = {
        workflow_runs: completeSecondPage().map((entry) =>
          entry.id === 15 ? { ...entry, conclusion } : entry,
        ),
      };
      expect(select("push", squash).mode).toBe("hold");
    }
    delete api[history + "2"];
    expect(select("push", squash).mode).toBe("hold");
    api[history + "2"] = { workflow_runs: [] };
    expect(select("push", squash).mode).toBe("hold");
    api[history + "2"] = { workflow_runs: completeSecondPage() };
    expect(select("push", squash).mode).toBe("reuse");
    // Offset-page deletion can skip the failure while keeping IDs strictly
    // decreasing. A complete workflow sequence is required; endpoints alone
    // cannot prove that this apparently green interval is safe to reuse.
    api[history + "2"] = {
      workflow_runs: completeSecondPage().filter((entry) => entry.id !== 15),
    };
    expect(select("push", squash).mode).toBe("hold");
    api[history + "2"] = { workflow_runs: completeSecondPage() };
    // A failed unrelated tree is not a verdict on this one.
    installRun(15, baseUpdate, "", "full");
    api[history + "2"] = {
      workflow_runs: completeSecondPage().map((entry) =>
        entry.id === 15 ? { ...entry, conclusion: "failure" } : entry,
      ),
    };
    expect(select("push", squash).mode).toBe("reuse");
  } finally {
    cleanup();
  }
});

test("real proof producer and selector: squash main holds on any origin failure and finds the alias across recent runs", () => {
  const fixture = aliasFixture();
  const {
    api,
    logs,
    run,
    git,
    base,
    merge,
    updatedMerge,
    squash,
    select,
    installRun,
    cleanFirstPage,
    cleanup,
  } = fixture;
  try {
    afterSecondPage(fixture);
    // Every origin failure is a hold, never an old-success fallback.
    for (const altered of [
      { ...run(10), conclusion: "failure" },
      { ...run(10), run_attempt: 2 },
      { ...run(10), path: ".github/workflows/other.yml" },
    ]) {
      api[originPath] = altered;
      expect(select("push", squash).mode).toBe("hold");
    }
    api[originPath] = run(10);
    api["/repos/example/world/actions/jobs/101/logs"] = logs[101].replace(
      merge,
      base,
    );
    api[`/repos/example/world/git/commits/${base}`] = {
      sha: base,
      tree: { sha: git("rev-parse", `${base}^{tree}`) },
      parents: [],
    };
    expect(select("push", squash).mode).toBe("hold");
    api["/repos/example/world/actions/jobs/101/logs"] = logs[101];
    api[branch] = {
      workflow_runs: [{ ...run(30), conclusion: "failure" }, run(20)],
    };
    installRun(30, updatedMerge, "", "full");
    api[history + "1"] = {
      workflow_runs: cleanFirstPage().map((entry) =>
        entry.id === 30 ? { ...entry, conclusion: "failure" } : entry,
      ),
    };
    expect(select("push", squash).mode).toBe("hold");
    api[history + "1"] = { workflow_runs: cleanFirstPage() };
    // Mutable PR associations may lag the main push. The same immutable
    // alias/origin proof is sufficient when discovered across recent CI runs.
    api[`/repos/example/world/commits/${squash}/pulls`] = [];
    api[recent] = { workflow_runs: [run(20)] };
    expect(select("push", squash).mode).toBe("reuse");
    api[recent] = { workflow_runs: [] };
    expect(select("push", squash).mode).toBe("hold");
  } finally {
    cleanup();
  }
});

test("real proof producer and selector: an unfiltered dispatch on main supplies recovery without PR metadata", () => {
  const fixture = aliasFixture();
  const {
    api,
    run,
    squash,
    select,
    produce,
    installRun,
    cleanFirstPage,
    cleanup,
  } = fixture;
  try {
    afterOrigin(fixture);
    api[`/repos/example/world/commits/${squash}/pulls`] = [];
    const fresh = select("workflow_dispatch", squash);
    expect(fresh.mode).toBe("full");
    expect(fresh.world).toBe("true");
    expect(fresh.verification).toBe("true");
    installRun(40, squash, produce(fresh, "workflow_dispatch"), "full");
    api[recoveryPath] = { workflow_runs: [run(40)] };
    api[history + "1"] = {
      workflow_runs: cleanFirstPage().map((entry) =>
        entry.id === 40 ? run(40) : entry,
      ),
    };
    expect(select("push", squash).mode).toBe("reuse");
    // Recovery may be newer than the held run being rerun (its ID stays 99).
    installRun(110, squash, produce(fresh, "workflow_dispatch"), "full");
    api[recoveryPath] = { workflow_runs: [run(110)] };
    api[history + "1"] = {
      workflow_runs: cleanFirstPage().map((entry) =>
        entry.id === 110 ? run(110) : entry,
      ),
    };
    expect(select("push", squash).mode).toBe("reuse");
    api[history + "1"] = {
      workflow_runs: cleanFirstPage().map((entry) =>
        entry.id === 40 ? { ...run(40), conclusion: "failure" } : entry,
      ),
    };
    api[recoveryPath] = {
      workflow_runs: [{ ...run(40), conclusion: "failure" }],
    };
    expect(select("push", squash).mode).toBe("hold");
  } finally {
    cleanup();
  }
});

test("real proof producer and selector: a base update that changes the tree needs fresh scoped proof", () => {
  const fixture = aliasFixture();
  const {
    directory,
    api,
    run,
    git,
    base,
    baseUpdate,
    head,
    tree,
    select,
    produce,
    installRun,
    cleanFirstPage,
    cleanup,
  } = fixture;
  try {
    afterRecovery(fixture);
    // A real base update that changes the tree requires fresh scoped evidence;
    // the old full run cannot authorize either the new PR tree or squash main.
    git("read-tree", `${base}^{tree}`);
    writeFileSync(join(directory, "base.txt"), "new base input\n");
    git("add", "base.txt");
    const changedBase = git(
      "commit-tree",
      git("write-tree"),
      "-p",
      baseUpdate,
      "-m",
      "changed base",
    );
    git("read-tree", tree);
    git("add", "base.txt");
    const changedTree = git("write-tree");
    const changedHead = git(
      "commit-tree",
      changedTree,
      "-p",
      head,
      "-p",
      changedBase,
      "-m",
      "update changed main",
    );
    const changedMerge = git(
      "commit-tree",
      changedTree,
      "-p",
      changedBase,
      "-p",
      changedHead,
      "-m",
      "changed tested merge",
    );
    const changedSquash = git(
      "commit-tree",
      changedTree,
      "-p",
      changedBase,
      "-m",
      "changed squash",
    );
    expect(changedTree).not.toBe(tree);
    api[branch] = { workflow_runs: [run(20), run(10)] };
    const scoped = select("pull_request", changedMerge, {
      base: changedBase,
      head: changedHead,
    });
    expect(scoped.mode).toBe("docs");
    api[recent] = { workflow_runs: [run(20), run(10)] };
    expect(select("push", changedSquash).mode).toBe("hold");
    installRun(60, changedMerge, produce(scoped, "pull_request"), scoped.mode);
    api[recent] = { workflow_runs: [run(60), run(20), run(10)] };
    api[history + "1"] = {
      workflow_runs: cleanFirstPage().map((entry) =>
        entry.id === 60 ? run(60) : entry,
      ),
    };
    const changedMain = select("push", changedSquash);
    expect(changedMain.mode).toBe("reuse");
    expect(JSON.parse(changedMain.origin)).toEqual({ runId: 60, attempt: 1 });
    // Fresh scoped proof needs the same suffix protection as an alias.
    installRun(80, changedMerge, "", "full");
    const scopedHistory = api[history + "1"] as {
      workflow_runs: ReturnType<typeof run>[];
    };
    for (const conclusion of ["failure", "cancelled", "timed_out"]) {
      api[history + "1"] = {
        workflow_runs: scopedHistory.workflow_runs.map((entry) =>
          entry.id === 80 ? { ...entry, conclusion } : entry,
        ),
      };
      expect(select("push", changedSquash).mode).toBe("hold");
    }
    api[history + "1"] = {
      workflow_runs: scopedHistory.workflow_runs.filter(({ id }) => id !== 80),
    };
    expect(select("push", changedSquash).mode).toBe("hold");
    delete api[history + "1"];
    expect(select("push", changedSquash).mode).toBe("hold");
    api[history + "1"] = scopedHistory;
    expect(select("push", changedSquash).mode).toBe("reuse");
    expect(workflow.jobs["validation-scope"].outputs?.origin).toBe(
      "${{ steps.scope.outputs.origin }}",
    );
    expect(workflow.jobs.delivery.env?.HERDR_CI_ORIGIN).toBe(
      "${{ needs.validation-scope.outputs.origin }}",
    );
  } finally {
    cleanup();
  }
});

for (const action of ["synchronize", "reopened"]) {
  for (const conclusion of ["failure", "cancelled", "timed_out"]) {
    test(`PR ${action} refuses newer cross-branch ${conclusion} after fresh full/scoped proof`, () => {
      const {
        api,
        run,
        merge,
        updatedMerge,
        select,
        produce,
        installRun,
        cleanup,
      } = createEvidenceFixture();
      try {
        api[branch] = { workflow_runs: [] };
        const scoped = select("pull_request", updatedMerge, { action });
        expect(scoped.mode).toBe("docs");
        const full = select("workflow_dispatch", merge);
        const rows = Array.from({ length: 90 }, (_, index) => ({
          ...run(99 - index),
          conclusion:
            index === 89 ? "success" : index === 84 ? conclusion : null,
        }));
        api[history + "1"] = { workflow_runs: rows };
        installRun(15, updatedMerge, "", "full");
        for (const proof of [full, scoped]) {
          installRun(10, merge, produce(proof, "pull_request"), proof.mode);
          api[branch] = { workflow_runs: [run(10)] };
          const refused = select("pull_request", updatedMerge, { action });
          expect(refused.mode).toBe("docs");
          expect(refused.origin).toBe("");
        }
        const jobsPath =
          "/repos/example/world/actions/runs/15/jobs?per_page=100";
        const execution = (api[jobsPath] as { jobs: object[] }).jobs.slice(1);
        for (const jobs of [
          [],
          execution.map((job) => ({ ...job, conclusion })),
        ]) {
          api[jobsPath] = { jobs };
          expect(select("pull_request", updatedMerge, { action }).mode).toBe(
            "docs",
          );
        }
      } finally {
        cleanup();
      }
    });
  }
}

test("PR fresh proof reuse refuses incomplete, stale or unreadable suffixes and retains unrelated-tree verdicts", () => {
  const {
    api,
    run,
    baseUpdate,
    merge,
    updatedMerge,
    select,
    produce,
    installRun,
    cleanup,
  } = createEvidenceFixture();
  try {
    const full = select("workflow_dispatch", merge);
    installRun(10, merge, produce(full, "pull_request"), "full");
    api[branch] = { workflow_runs: [run(10)] };
    const rows = Array.from({ length: 90 }, (_, index) => ({
      ...run(99 - index),
      conclusion: index === 89 ? "success" : null,
    }));
    for (const action of ["synchronize", "reopened"]) {
      api[history + "1"] = { workflow_runs: rows };
      expect(select("pull_request", updatedMerge, { action }).mode).toBe(
        "reuse",
      );
      for (const incomplete of [
        rows.filter(({ id }) => id !== 15),
        rows.slice(1),
        rows.slice(0, -1),
        rows.map((row) => (row.id === 15 ? { ...row, run_number: 0 } : row)),
        [],
      ]) {
        api[history + "1"] = { workflow_runs: incomplete };
        expect(select("pull_request", updatedMerge, { action }).mode).toBe(
          "docs",
        );
      }
      delete api[history + "1"];
      expect(select("pull_request", updatedMerge, { action }).mode).toBe(
        "docs",
      );
      installRun(15, baseUpdate, "", "full");
      api[history + "1"] = {
        workflow_runs: rows.map((row) =>
          row.id === 15 ? { ...row, conclusion: "failure" } : row,
        ),
      };
      expect(select("pull_request", updatedMerge, { action }).mode).toBe(
        "reuse",
      );
    }
  } finally {
    cleanup();
  }
});
