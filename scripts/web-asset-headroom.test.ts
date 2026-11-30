import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  alignStackedBase,
  CONTEXT,
  judge,
  mainDescription,
  mainReport,
  parseDelta,
  parseMain,
  parsePRBudget,
  prReport,
  settleVerdict,
} from "./web-asset-headroom";

const MiB = 1024 * 1024;
const budget = { files: 150, bytes: 13.25 * MiB };

test("a PR is judged against current main plus its own delta", () => {
  // Fit the main it was tested on, but not the main it would merge into.
  const delta = { files: 1, bytes: 60 * 1024 };
  expect(judge({ files: 131, bytes: 13.1 * MiB }, delta, budget).state).toBe(
    "success",
  );
  const later = judge({ files: 144, bytes: 13.2 * MiB }, delta, budget);
  expect(later.state).toBe("failure");
  expect(later.description).toContain("over budget");
  expect(later.description.length).toBeLessThanOrEqual(140);
});

test("above 95% of a budget the status warns but passes", () => {
  const close = judge(
    { files: 120, bytes: 12.7 * MiB },
    { files: 0, bytes: 0 },
    budget,
  );
  expect(close.state).toBe("success");
  expect(close.description).toContain("warning: 96% of budget");
  // File count counts too.
  expect(
    judge({ files: 150, bytes: MiB }, { files: 1, bytes: 0 }, budget).state,
  ).toBe("failure");
});

test("the recorded delta round-trips through the status description", () => {
  const { description } = judge(
    { files: 140, bytes: 13 * MiB },
    { files: -2, bytes: -4096 },
    budget,
  );
  expect(parseDelta(description)).toEqual({ files: -2, bytes: -4096 });
  expect(parseDelta("something else")).toBeUndefined();
  // Main's own record is not a PR delta, and round-trips separately.
  const main = mainDescription({ files: 144, bytes: 13937949 });
  expect(parseDelta(main)).toBeUndefined();
  expect(parseMain(main)).toEqual({
    files: 144,
    bytes: 13937949,
    budget: expect.any(Object),
  });
  expect(parseMain("main 13937949 B 144 files")).toEqual({
    files: 144,
    bytes: 13937949,
  });
});

test("main publishes exact remaining headroom and retains its reviewed budget", () => {
  const size = { files: 148, bytes: budget.bytes - 17 };
  const description = mainDescription(size, budget);
  expect(description).toContain("headroom 17 B 2 files");
  expect(description.length).toBeLessThanOrEqual(140);
  expect(parseMain(description)).toEqual({ ...size, budget });
  expect(mainReport(size, budget)).toContain("17 bytes and 2 files");
  expect(mainReport(size, budget)).toContain("scripts/web-asset-budget.json");
  const over = { files: 151, bytes: budget.bytes + 9 };
  expect(parseMain(mainDescription(over, budget))).toEqual({ ...over, budget });
  expect(mainReport(over, budget)).toContain(
    "bytes: 13893632 -> 13893641 (+9)",
  );
});

test("projection boundaries and exact raise requests use both reviewed ceilings", () => {
  expect(judge(budget, { bytes: 0, files: 0 }, budget).state).toBe("success");
  const bytes = judge(budget, { bytes: 1, files: 0 }, budget);
  expect(bytes.state).toBe("failure");
  expect(bytes.request).toContain("(+1)");
  const files = judge(budget, { bytes: -100, files: 1 }, budget);
  expect(files.state).toBe("failure");
  expect(files.request).toContain("files: 150 -> 151 (+1)");
});

test("a budget-only main merge re-judges a feature against the new policy", async () => {
  for (const bytes of [90, 120]) {
    const currentBudget = { files: 10, bytes };
    const verdict = await settleVerdict({
      baseSha: "main-1",
      base: { files: 8, bytes: 95 },
      delta: { files: 0, bytes: 10 },
      budget: { files: 10, bytes: 100 },
      readTip: async () => "main-2",
      readMainSize: async () =>
        parseMain(mainDescription({ files: 8, bytes: 95 }, currentBudget)),
      post: async () => {},
    });
    expect(verdict.state).toBe(bytes === 120 ? "success" : "failure");
    if (bytes === 90)
      expect(verdict.request).toContain("bytes: 90 -> 105 (+15)");
  }
});

test("the workflow judges relevant PRs and main pushes with the same web inputs", async () => {
  const workflow = Bun.YAML.parse(
    await Bun.file(
      new URL("../.github/workflows/web-asset-headroom.yml", import.meta.url),
    ).text(),
  ) as any;
  expect(workflow.on.push.branches).toEqual(["main"]);
  expect(workflow.on.push.paths).toEqual(workflow.on.pull_request.paths);
  expect(workflow.on.push.paths).toContain("web/**");
  expect(workflow.on.push.paths).toContain("shared/**");
  expect(workflow.on.push.paths).not.toContain("server/**");
  expect(workflow.permissions.statuses).toBe("write");
  const runs = workflow.jobs.headroom.steps.map((step: any) => step.run);
  expect(runs).toContain("bun scripts/web-asset-headroom.ts pr");
  expect(runs).toContain("bun scripts/web-asset-headroom.ts main");
  // The PR job compares the merge with its first parent, the base, and needs
  // main's history to align a stacked base.
  expect(workflow.jobs.headroom.steps[0].with["fetch-depth"]).toBe(0);
  // The job must not share the status's name, or requiring that name could
  // be satisfied by a job that exited 0.
  expect(workflow.jobs.headroom.name).not.toBe(CONTEXT);
  const pr = workflow.jobs.headroom.steps.find(
    (step: any) => step.run === "bun scripts/web-asset-headroom.ts pr",
  );
  expect(pr.env.PR_FROM_FORK).toContain(
    "head.repo.full_name != github.repository",
  );
  expect(pr.env.PR_BASE_REF).toContain("pull_request.base.ref");
});

test("a stacked PR that merged newer main is measured without main's growth", async () => {
  const dir = await mkdtemp(join(tmpdir(), "headroom-stack-"));
  const run = async (...args: string[]) => {
    const child = Bun.spawn(
      [
        "git",
        "-c",
        "user.name=test",
        "-c",
        "user.email=test@example.invalid",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: dir, stdout: "pipe", stderr: "pipe" },
    );
    const out = await new Response(child.stdout).text();
    expect(await child.exited).toBe(0);
    return out.trim();
  };
  const commit = async (file: string, message: string) => {
    await Bun.write(join(dir, file), message);
    await run("add", file);
    await run("commit", "--quiet", "-m", message);
  };
  try {
    await run("init", "--quiet", "-b", "main");
    await commit("app.ts", "root");
    await run("checkout", "--quiet", "-b", "parent");
    await commit("parent.ts", "parent PR");
    await commit("app.ts", "parent edit");
    await run("checkout", "--quiet", "main");
    await commit("asset.ts", "main grows");
    // Both sides changed app.ts: alignment still succeeds, with main's side.
    await commit("app.ts", "main edit");
    await run("checkout", "--quiet", "-b", "stacked", "parent");
    await commit("test.ts", "stacked PR");
    await run("merge", "--quiet", "--no-edit", "-X", "theirs", "main");
    const prHead = await run("rev-parse", "HEAD");

    // The base branch lacks main's newer commit: it is merged in.
    await run("checkout", "--quiet", "--detach", "parent");
    expect(
      await alignStackedBase({ cwd: dir, prHead, mainRef: "main" }),
    ).toStartWith("base aligned with main");
    expect(await Bun.file(join(dir, "asset.ts")).exists()).toBe(true);
    expect(await Bun.file(join(dir, "test.ts")).exists()).toBe(false);
    expect(await Bun.file(join(dir, "app.ts")).text()).toBe("main edit");

    // A base that already has it, like a PR against main, is left alone.
    await run("checkout", "--quiet", "--detach", "main");
    const before = await run("rev-parse", "HEAD");
    expect(
      await alignStackedBase({ cwd: dir, prHead, mainRef: "main" }),
    ).toStartWith("base kept");
    expect(await run("rev-parse", "HEAD")).toBe(before);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("main advancing before the PR's last post cannot leave a stale pass", async () => {
  const delta = { files: 0, bytes: 100 * 1024 };
  const base = { files: 140, bytes: 13 * MiB };
  // Main moves twice while the PR run posts; each new tip's size is recorded
  // (its own run re-judged open PRs, which this run's posts could overwrite).
  const tips = ["main-2", "main-3", "main-3"];
  const sizes: Record<string, { files: number; bytes: number }> = {
    "main-2": { files: 142, bytes: 13.1 * MiB },
    "main-3": { files: 144, bytes: 13.24 * MiB },
  };
  const posts: string[] = [];
  const verdict = await settleVerdict({
    baseSha: "main-1",
    base,
    delta,
    budget,
    readTip: async () => tips.shift()!,
    readMainSize: async (sha) => sizes[sha],
    post: async (state) => {
      posts.push(state);
    },
  });
  expect(verdict.state).toBe("failure");
  // The last post is the verdict against the newest main.
  expect(posts.at(-1)).toBe("failure");
});

test("a new tip without a recorded size is left to main's own run", async () => {
  const posts: string[] = [];
  const verdict = await settleVerdict({
    baseSha: "main-1",
    base: { files: 140, bytes: 13 * MiB },
    delta: { files: 0, bytes: 0 },
    readTip: async () => "main-2",
    readMainSize: async () => undefined,
    post: async (state) => {
      posts.push(state);
    },
  });
  expect(verdict.state).toBe("success");
  expect(posts).toEqual(["success"]);
});

test("when main keeps moving, the newest verdict computed is the one posted last", async () => {
  let tick = 0;
  const posts: string[] = [];
  const verdict = await settleVerdict({
    baseSha: "main-0",
    base: { files: 140, bytes: 13 * MiB },
    delta: { files: 0, bytes: 0 },
    readTip: async () => `main-${++tick}`,
    readMainSize: async (sha) => ({
      files: 140,
      bytes: (13 + Number(sha.slice(5)) * 0.1) * MiB,
    }),
    post: async (_state, description) => {
      posts.push(description);
    },
    rounds: 3,
  });
  // Main was still moving when the rounds ran out: the check fails closed,
  // and the posted delta stays readable for main's own re-judging.
  expect(posts).toHaveLength(4);
  expect(posts.at(-1)).toBe(verdict.description);
  expect(verdict.state).toBe("failure");
  expect(verdict.description).toEndWith("main kept moving; re-run");
  expect(parseDelta(verdict.description)).toEqual({ files: 0, bytes: 0 });
});

test("PR summary shows exact growth and policy edits in either direction", () => {
  const base = { bytes: 1000, files: 10 },
    merged = { bytes: 1600, files: 12 };
  const report = prReport(base, merged, true, { bytes: 2000, files: 20 });
  expect(report).toContain("**+600 bytes** and **+2 files**");
  expect(report).toContain("Edits scripts/web-asset-budget.json: **yes**");
  expect(report).toContain("Budget: 2000 bytes, 20 files");
  expect(prReport(merged, base, false)).toContain(
    "**-600 bytes** and **-2 files**",
  );
  expect(prReport(merged, base, false)).toContain("**no**");
});

test("a budget raised in this PR survives main changes and recorded-delta rejudging", async () => {
  const proposed = { bytes: 200, files: 20 };
  const verdict = await settleVerdict({
    baseSha: "main-1",
    base: { bytes: 95, files: 8 },
    delta: { bytes: 10, files: 1 },
    budget: { bytes: 100, files: 10 },
    budgetOverride: proposed,
    readTip: async () => "main-2",
    readMainSize: async () => ({
      bytes: 110,
      files: 9,
      budget: { bytes: 100, files: 10 },
    }),
    post: async () => {},
  });
  expect(verdict.state).toBe("success");
  expect(verdict.description.length).toBeLessThanOrEqual(140);
  expect(parsePRBudget(verdict.description)).toEqual(proposed);
  expect(parseDelta(verdict.description)).toEqual({ bytes: 10, files: 1 });
  expect(
    judge(
      { bytes: 120, files: 10 },
      { bytes: 10, files: 1 },
      { bytes: 100, files: 10 },
      parsePRBudget(verdict.description),
    ).state,
  ).toBe("success");
  expect(parsePRBudget("legacy status")).toBeUndefined();
});
