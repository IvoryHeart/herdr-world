import { execFileSync } from "node:child_process";
import { unchangedMovedImports } from "./unchanged-renames";
import { expect, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  approvedBudget,
  budgetPolicyProblems,
  DEFAULT_BUDGETS,
  parseBudgets,
  parseTimings,
  reportTimings,
  selectsNoTests,
  timingProblems,
} from "./test-file-budgets";

const unit = "scripts/example.test.ts",
  browserFile = "web/src/world/Scene.test.ts";
const browser = new Set([browserFile]);
const policy = () => structuredClone(DEFAULT_BUDGETS);
const noApproval = async () => null;
const xml = (file: string, time: number) =>
  `<testsuites><testsuite file="${file}" time="${time}"><testcase file="${file}" name="case" time="0.1"/><testsuite name="nested" time="100"><testcase file="${file}" name="nested" time="100"/></testsuite></testsuite></testsuites>`;

test("unit/browser ceilings include equality; only changed files must answer for slowness", () => {
  expect(
    timingProblems(
      [unit, browserFile],
      { [unit]: 20_000, [browserFile]: 60_000 },
      policy(),
      browser,
    ),
  ).toEqual([]);
  expect(
    timingProblems(
      [unit, browserFile],
      { [unit]: 20_001, [browserFile]: 60_001 },
      policy(),
      browser,
    ),
  ).toHaveLength(2);
  expect(timingProblems([], { [unit]: 99_000 }, policy(), browser)).toEqual([]);
});

test("a reasoned file ceiling is enforced and never auto-raised by timing data", () => {
  const budgets = policy();
  budgets.files[unit] = {
    milliseconds: 21_000,
    reason: "Native process boundary",
    approval: 42,
  };
  expect(timingProblems([unit], { [unit]: 21_000 }, budgets, browser)).toEqual(
    [],
  );
  expect(
    timingProblems([unit], { [unit]: 21_001 }, budgets, browser)[0],
  ).toContain("21000 ms");
  for (const entry of [
    { milliseconds: 21_000 },
    { milliseconds: -1, reason: "bad" },
    { milliseconds: 1, reason: "two\nlines" },
  ]) {
    budgets.files[unit] = entry;
    expect(() => parseBudgets(JSON.stringify(budgets))).toThrow();
  }
});

test("new exceptions, lane raises and removal of tighter ceilings require exact owner approval", async () => {
  const before = policy(),
    after = policy();
  after.files[unit] = {
    milliseconds: 21_000,
    reason: "Native process boundary",
    approval: 42,
  };
  expect(
    await budgetPolicyProblems(after, before, browser, noApproval),
  ).toHaveLength(1);
  const owner = async () => ({
    user: { login: "IvoryHeart" },
    body: `Test budget: ${unit} = 21000 ms`,
  });
  expect(await budgetPolicyProblems(after, before, browser, owner)).toEqual([]);
  before.files[unit] = { milliseconds: 10_000, reason: "Ratchet" };
  expect(
    await budgetPolicyProblems(policy(), before, browser, noApproval),
  ).toHaveLength(1);
  const raised = policy();
  raised.lanes.unit.milliseconds++;
  expect(
    await budgetPolicyProblems(raised, policy(), browser, noApproval),
  ).toHaveLength(1);
});

test("budgets may shrink and inherited exceptions need no new approval", async () => {
  const before = policy(),
    after = policy();
  before.files[unit] = {
    milliseconds: 30_000,
    reason: "Reviewed native boundary",
  };
  after.files[unit] = {
    milliseconds: 25_000,
    reason: "Faster native boundary",
  };
  after.lanes.unit.milliseconds = 19_000;
  expect(
    await budgetPolicyProblems(after, before, browser, () => {
      throw new Error("No API needed");
    }),
  ).toEqual([]);
  expect(
    await budgetPolicyProblems(before, before, browser, noApproval),
  ).toEqual([]);
});

test("forged approvals, wrong scope and stale amounts do not authorize a raise", () => {
  const body = `Test budget: ${unit} = 21000 ms`;
  expect(
    approvedBudget({ user: { login: "contributor" }, body }, unit, 21_000),
  ).toBe(false);
  expect(
    approvedBudget({ user: { login: "untrusted[bot]" }, body }, unit, 21_000),
  ).toBe(false);
  expect(
    approvedBudget(
      { user: { login: "IvoryHeart" }, body },
      browserFile,
      21_000,
    ),
  ).toBe(false);
  expect(
    approvedBudget({ user: { login: "IvoryHeart" }, body }, unit, 22_000),
  ).toBe(false);
  expect(
    approvedBudget(
      { user: { login: "IvoryHeart" }, body: `Approved\n${body}\nReason` },
      unit,
      21_000,
    ),
  ).toBe(true);
});

test("observations require a real CI run reference and valid file times", () => {
  const data = {
    version: 1,
    sourceRuns: ["https://github.com/IvoryHeart/herdr-world/actions/runs/42"],
    files: { [unit]: 12 },
  };
  expect(parseTimings(JSON.stringify(data)).files[unit]).toBe(12);
  for (const invalid of [
    { ...data, sourceRuns: [] },
    { ...data, files: { [unit]: -1 } },
    { ...data, files: { "../outside.test.ts": 1 } },
  ])
    expect(() => parseTimings(JSON.stringify(invalid))).toThrow();
});

test("file timings retain setup, sum disjoint browser batches, max retries and stability passes", () => {
  const reports = new Map([
    ["unit-1-of-4.xml", xml(unit, 3)],
    ["unit-1-of-4.xml.retry-0.xml", xml(unit, 2)],
    ["world-shard-1-of-6-pass-1-worker-1-file-1.xml", xml(browserFile, 10)],
    ["world-shard-2-of-6-pass-1-worker-1-file-1.xml", xml(browserFile, 20)],
    ["world-shard-1-of-6-pass-2-worker-1-file-1.xml", xml(browserFile, 25)],
    ["unit-comparison/other.xml", "not evidence"],
  ]);
  expect(reportTimings(reports)).toEqual({
    [unit]: 3000,
    [browserFile]: 30_000,
  });
  expect(
    reportTimings(
      new Map([
        ["web-browser-1-of-2-batch-1.xml", xml(browserFile, 31)],
        ["web-browser-2-of-2-batch-1.xml", xml(browserFile, 30)],
      ]),
    )[browserFile],
  ).toBe(61_000);
});

test("missing, truncated and duplicate evidence fails instead of hiding a slow file", () => {
  expect(() => reportTimings(new Map())).toThrow("Missing CI JUnit");
  expect(() =>
    reportTimings(new Map([["unit-1-of-4.xml", "<testsuites>"]])),
  ).toThrow();
  expect(() =>
    reportTimings(
      new Map([
        ["a/unit-1-of-4.xml", xml(unit, 1)],
        ["b/unit-1-of-4.xml", xml(unit, 1)],
      ]),
    ),
  ).toThrow("Duplicate");
});

test("unit reruns use the newest numeric attempt per shard without reviving old retries", () => {
  const other = "scripts/other.test.ts";
  const reports = new Map([
    ["runner-evidence/unit-evidence-1-10/unit-1-of-4.xml", xml(unit, 3)],
    ["runner-evidence/unit-evidence-1-2/unit-1-of-4.xml", xml(unit, 21)],
    [
      "runner-evidence/unit-evidence-1-2/unit-1-of-4.xml.retry-0.xml",
      xml("scripts/stale.test.ts", 30),
    ],
    ["runner-evidence/unit-evidence-1-1/unit-1-of-4.xml", "truncated"],
    ["runner-evidence/unit-evidence-2-1/unit-2-of-4.xml", xml(other, 4)],
  ]);
  const expected = { [unit]: 3000, [other]: 4000 };
  expect(reportTimings(reports)).toEqual(expected);
  expect(reportTimings(new Map([...reports].reverse()))).toEqual(expected);
});

test.each([false, true])(
  "browser reruns keep each shard's newest attempt, including earlier passed shards (all rerun: %s)",
  (all) => {
    const web = "web/src/Scene.test.ts";
    const reports = new Map([
      [
        "browser-evidence/web-browser-1-attempt-1/web-browser-1-of-2-batch-1.xml",
        xml(web, 30),
      ],
      [
        "browser-evidence/web-browser-1-attempt-1/web-browser-1-of-2-batch-2.xml",
        xml(web, 30),
      ],
      [
        "browser-evidence/web-browser-1-attempt-2/web-browser-1-of-2-batch-1.xml",
        xml(web, 2),
      ],
      [
        "browser-evidence/web-browser-1-attempt-2/web-browser-1-of-2-batch-1.xml.retry-0.xml",
        xml(web, 5),
      ],
      [
        "browser-evidence/web-browser-2-attempt-1/web-browser-2-of-2-batch-1.xml",
        xml(web, 3),
      ],
      [
        "browser-evidence/world-browser-1-attempt-1/world-shard-1-of-6-pass-1-worker-1-file-1.xml",
        xml(browserFile, 30),
      ],
      [
        "browser-evidence/world-browser-1-attempt-1/world-shard-1-of-6-pass-2-worker-1-file-1.xml",
        xml(browserFile, 30),
      ],
      [
        "browser-evidence/world-browser-1-attempt-2/world-shard-1-of-6-pass-1-worker-1-file-1.xml",
        xml(browserFile, 7),
      ],
      [
        "browser-evidence/world-browser-2-attempt-1/world-shard-2-of-6-pass-1-worker-1-file-1.xml",
        xml(browserFile, 8),
      ],
    ]);
    if (all) {
      reports.set(
        "browser-evidence/web-browser-2-attempt-2/web-browser-2-of-2-batch-1.xml",
        xml(web, 4),
      );
      reports.set(
        "browser-evidence/world-browser-2-attempt-2/world-shard-2-of-6-pass-1-worker-1-file-1.xml",
        xml(browserFile, 9),
      );
    }
    const expected = {
      [web]: all ? 9000 : 8000,
      [browserFile]: all ? 16_000 : 15_000,
    };
    expect(reportTimings(reports)).toEqual(expected);
    expect(reportTimings(new Map([...reports].reverse()))).toEqual(expected);
  },
);

test("the newest attempt must still supply valid, unique reports", () => {
  expect(() =>
    reportTimings(
      new Map([
        ["unit-evidence-1-1/unit-1-of-4.xml", xml(unit, 1)],
        ["unit-evidence-1-2/unit-1-of-4.xml", "truncated"],
      ]),
    ),
  ).toThrow();
  expect(() =>
    reportTimings(
      new Map([
        ["a/unit-evidence-1-2/unit-1-of-4.xml", xml(unit, 1)],
        ["b/unit-evidence-1-2/unit-1-of-4.xml", xml(unit, 1)],
      ]),
    ),
  ).toThrow("Duplicate");
});

test.each([false, true])(
  "real CLI enforces current JUnit with fast committed history and publishes refresh data (rerun: %s)",
  (rerun) => {
    const root = mkdtempSync(join(tmpdir(), "test-budgets-"));
    const script = join(import.meta.dir, "check-test-budgets.ts");
    try {
      const git = (...args: string[]) => {
        const child = Bun.spawnSync(["git", "-C", root, ...args], {
          stdout: "pipe",
          stderr: "pipe",
        });
        expect(child.exitCode).toBe(0);
      };
      git("init", "--quiet");
      mkdirSync(join(root, "scripts"));
      const reports = join(root, "reports");
      const current = rerun ? join(reports, "unit-evidence-1-2") : reports;
      mkdirSync(current, { recursive: true });
      const earlier = join(reports, "unit-evidence-1-1");
      if (rerun) {
        mkdirSync(earlier);
        writeFileSync(join(earlier, "unit-1-of-4.xml"), xml(unit, 1));
      }
      writeFileSync(
        join(root, "scripts/test-file-budgets.json"),
        JSON.stringify(policy()),
      );
      writeFileSync(
        join(root, "scripts/test-file-timings.json"),
        JSON.stringify({
          version: 1,
          sourceRuns: [
            "https://github.com/IvoryHeart/herdr-world/actions/runs/42",
          ],
          files: { [unit]: 1 },
        }),
      );
      git("add", ".");
      git(
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "--quiet",
        "-m",
        "baseline",
      );
      writeFileSync(join(root, unit), "// New test\n");
      mkdirSync(join(root, "web/src/world"), { recursive: true });
      writeFileSync(join(root, browserFile), "// Changed browser test\n");
      const browserReports = join(reports, "world-browser-1-attempt-1");
      mkdirSync(browserReports);
      writeFileSync(
        join(browserReports, "world-shard-1-of-6-worker-1-file-1.xml"),
        xml(browserFile, 7),
      );
      writeFileSync(join(current, "unit-1-of-4.xml"), xml(unit, 21));
      const run = Bun.spawnSync(
        [
          process.execPath,
          script,
          "--reports",
          "reports",
          "--write",
          "observed.json",
          "--run-url",
          "https://github.com/IvoryHeart/herdr-world/actions/runs/43",
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            HERDR_WORLD_RATCHET_TARGET: "HEAD",
            HERDR_CI_SELECTION: JSON.stringify({
              unit: [unit],
              web: [],
              world: [browserFile],
            }),
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      expect(run.exitCode).toBe(1);
      expect(run.stderr.toString()).toContain(
        "21000 ms exceeds unit budget 20000 ms",
      );
      expect(run.stderr.toString()).not.toContain(
        "missing current-run JUnit timing",
      );
      expect(
        JSON.parse(readFileSync(join(root, "observed.json"), "utf8")).files[
          unit
        ],
      ).toBe(21_000);
      expect(
        JSON.parse(readFileSync(join(root, "observed.json"), "utf8")).files[
          browserFile
        ],
      ).toBe(7000);
      expect(
        JSON.parse(
          readFileSync(join(root, "scripts/test-file-budgets.json"), "utf8"),
        ),
      ).toEqual(policy());
      writeFileSync(
        join(current, "unit-1-of-4.xml"),
        xml("scripts/another.test.ts", 1),
      );
      const missing = Bun.spawnSync(
        [process.execPath, script, "--reports", "reports"],
        {
          cwd: root,
          env: {
            ...process.env,
            HERDR_WORLD_RATCHET_TARGET: "HEAD",
            HERDR_CI_SELECTION: JSON.stringify({
              unit: [unit],
              web: [],
              world: [browserFile],
            }),
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      expect(missing.exitCode).toBe(1);
      expect(missing.stderr.toString()).toContain(
        `${unit}: missing current-run JUnit timing`,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

test("only a scoped selection without unit, web or World tests needs no JUnit", () => {
  const empty = { full: false, unit: [], web: [], world: [] };
  expect(selectsNoTests(empty)).toBe(true);
  expect(selectsNoTests(null)).toBe(false);
  expect(selectsNoTests({ ...empty, full: true })).toBe(false);
  expect(selectsNoTests({ ...empty, unit: [unit] })).toBe(false);
  expect(selectsNoTests({ ...empty, web: [browserFile] })).toBe(false);
  expect(selectsNoTests({ ...empty, world: [browserFile] })).toBe(false);
  expect(selectsNoTests({ full: false })).toBe(false);
});

test("real CLI passes a scoped run that selected no tests and stays closed otherwise", () => {
  const root = mkdtempSync(join(tmpdir(), "test-budgets-empty-"));
  const script = join(import.meta.dir, "check-test-budgets.ts");
  try {
    const git = (...args: string[]) => {
      const child = Bun.spawnSync(["git", "-C", root, ...args], {
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(child.exitCode).toBe(0);
    };
    git("init", "--quiet");
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "docs/design/images"), { recursive: true });
    writeFileSync(
      join(root, "scripts/test-file-budgets.json"),
      JSON.stringify(policy()),
    );
    const committed = {
      version: 1,
      sourceRuns: ["https://github.com/IvoryHeart/herdr-world/actions/runs/42"],
      files: { [unit]: 1 },
    };
    writeFileSync(
      join(root, "scripts/test-file-timings.json"),
      JSON.stringify(committed),
    );
    git("add", ".");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "--quiet",
      "-m",
      "baseline",
    );
    writeFileSync(join(root, "docs/design/style-guide.md"), "# Style\n");
    writeFileSync(join(root, "docs/design/images/sample.png"), "png");
    const run = (selection: object) =>
      Bun.spawnSync(
        [
          process.execPath,
          script,
          "--reports",
          "runner-evidence",
          "--reports",
          "browser-evidence",
          "--write",
          "observed.json",
          "--run-url",
          "https://github.com/IvoryHeart/herdr-world/actions/runs/43",
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            HERDR_WORLD_RATCHET_TARGET: "HEAD",
            HERDR_CI_SELECTION: JSON.stringify(selection),
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
    const empty = { full: false, unit: [], web: [], world: [] };
    const none = run(empty);
    expect(none.stderr.toString()).toBe("");
    expect(none.exitCode).toBe(0);
    expect(none.stdout.toString()).toContain("no tests selected");
    expect(
      JSON.parse(readFileSync(join(root, "observed.json"), "utf8")),
    ).toEqual(committed);
    rmSync(join(root, "observed.json"));
    for (const selection of [
      { ...empty, unit: [unit] },
      { ...empty, world: [browserFile] },
      { ...empty, full: true },
    ]) {
      const missing = run(selection);
      expect(missing.exitCode).not.toBe(0);
      expect(missing.stderr.toString()).toContain(
        "Missing CI JUnit file timings",
      );
      expect(existsSync(join(root, "observed.json"))).toBe(false);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("workflow gates current JUnit and static checks without adding a PR runner", () => {
  const ci = Bun.YAML.parse(
    readFileSync(
      new URL("../.github/workflows/ci.yml", import.meta.url),
      "utf8",
    ),
  ) as any;
  const steps = ci.jobs.delivery.steps;
  const browserDownload = steps.find(
    (step: any) => step.name === "Download browser JUnit for file budgets",
  );
  expect(browserDownload.with.pattern).toBe(
    "{world-browser,web-browser}-*-attempt-*",
  );
  expect(browserDownload.with["merge-multiple"]).not.toBe(true);
  const guard = steps.find((step: any) =>
    step.run?.includes("bun scripts/check-test-budgets.ts"),
  );
  expect(guard.if).toContain("mode == 'full'");
  expect(guard.if).toContain("mode == 'scoped'");
  expect(guard.run).toContain("--reports .agents/delivery/runner-evidence");
  expect(guard.run).toContain("--reports .agents/delivery/browser-evidence");
  expect(guard["continue-on-error"]).toBeUndefined();
  expect(
    readFileSync(new URL("./check-delivery.ts", import.meta.url), "utf8"),
  ).toContain('"check:test-budgets"');
});

test("owner bot approvals have the same authority as the owner's account", () => {
  expect(
    approvedBudget(
      {
        user: { login: "socialvibing[bot]" },
        body: `Test budget: ${unit} = 21000 ms`,
      },
      unit,
      21_000,
    ),
  ).toBe(true);
});

test("cached timing identity permits only imports of byte-identical moved modules", () => {
  const moves = new Map([["server/old/module.ts", "server/new/module.ts"]]);
  const before =
    'import { value } from "./old/module";\nexpect(value()).toBe(1);\n';
  const after = before.replace("./old/module", "./new/module");
  expect(
    unchangedMovedImports(before, after, "server/case.test.ts", moves),
  ).toBe(true);
  expect(
    unchangedMovedImports(
      before,
      after.replace("toBe(1)", "toBe(2)"),
      "server/case.test.ts",
      moves,
    ),
  ).toBe(false);
  expect(
    unchangedMovedImports(before, after, "server/case.test.ts", new Map()),
  ).toBe(false);
  const fixture = "const text = 'import { value } from \"./old/module\";';";
  expect(
    unchangedMovedImports(
      fixture,
      fixture.replace("./old/module", "./new/module"),
      "server/case.test.ts",
      moves,
    ),
  ).toBe(false);
  expect(
    unchangedMovedImports(
      "invalid source {{",
      "invalid source {{",
      "server/case.test.ts",
      moves,
    ),
  ).toBe(false);
  // Every file in the measured change scope retains the unit/browser ceiling.
  expect(
    timingProblems([unit], { [unit]: 20_001 }, policy(), browser),
  ).toHaveLength(1);
});

test.each([false, true])(
  "CLI retains proven move identity with cached/current timings and rejects changed source (rename: %s)",
  (rename) => {
    const root = mkdtempSync(join(tmpdir(), "timing-moves-"));
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: root,
        encoding: "utf8",
        stdio: "pipe",
      }).trim();
    const file = "server/case.test.ts";
    const before =
      'import { value } from "./old/module";\nexpect(value).toBe(1);\n';
    try {
      mkdirSync(join(root, "scripts"));
      mkdirSync(join(root, "server/old"), { recursive: true });
      mkdirSync(join(root, "server/new"), { recursive: true });
      writeFileSync(
        join(root, "server/old/module.ts"),
        "export const value = 1;\n",
      );
      writeFileSync(join(root, file), before);
      writeFileSync(
        join(root, "scripts/test-file-budgets.json"),
        JSON.stringify(policy()),
      );
      writeFileSync(
        join(root, "scripts/test-file-timings.json"),
        JSON.stringify({
          version: 1,
          sourceRuns: [
            "https://github.com/IvoryHeart/herdr-world/actions/runs/1",
          ],
          files: { [file]: 20_001, "server/renamed.test.ts": 20_001 },
        }),
      );
      git("init", "--quiet");
      git("config", "user.name", "Fixture");
      git("config", "user.email", "fixture@example.invalid");
      git("add", ".");
      git("commit", "--quiet", "-m", "fixture base");
      const base = git("rev-parse", "HEAD");
      if (!rename) git("mv", "server/old/module.ts", "server/new/module.ts");
      const after = before.replace("./old/module", "./new/module");
      const currentFile = rename ? "server/renamed.test.ts" : file;
      if (rename) git("mv", file, currentFile);
      // A renamed test remains byte-identical; the import-only variant proves
      // both the test body and the moved dependency retain their source identity.
      writeFileSync(join(root, currentFile), rename ? before : after);
      const run = (...args: string[]) =>
        Bun.spawnSync(
          [
            process.execPath,
            new URL("./check-test-budgets.ts", import.meta.url).pathname,
            ...args,
          ],
          {
            cwd: root,
            env: {
              ...process.env,
              HERDR_WORLD_RATCHET_TARGET: base,
              HERDR_CI_SELECTION: JSON.stringify({
                full: false,
                unit: [currentFile],
                web: [],
                world: [],
              }),
            },
            stdout: "pipe",
            stderr: "pipe",
          },
        );
      const cached = run();
      expect(cached.exitCode, cached.stderr.toString()).toBe(0);
      mkdirSync(join(root, "reports"));
      const report = join(root, "reports/unit-1-of-4.xml");
      writeFileSync(report, xml(currentFile, 20.001));
      const fresh = run(
        "--reports",
        "reports",
        "--write",
        "observed.json",
        "--run-url",
        "https://github.com/IvoryHeart/herdr-world/actions/runs/2",
      );
      expect(fresh.exitCode, fresh.stderr.toString()).toBe(0);
      expect(
        JSON.parse(readFileSync(join(root, "observed.json"), "utf8")).files[
          currentFile
        ],
      ).toBe(20_001);
      writeFileSync(report, xml("scripts/another.test.ts", 1));
      const missing = run("--reports", "reports");
      expect(missing.exitCode).toBe(1);
      expect(missing.stderr.toString()).toContain(
        `${currentFile}: missing current-run JUnit timing`,
      );
      writeFileSync(report, xml(currentFile, 20.001));
      if (rename) {
        const copy = "server/copied.test.ts";
        writeFileSync(join(root, copy), before);
        writeFileSync(
          report,
          xml(currentFile, 20.001).replace(
            "</testsuites>",
            xml(copy, 20.001).replace("<testsuites>", ""),
          ),
        );
        const copied = run("--reports", "reports");
        expect(copied.exitCode).toBe(1);
        expect(copied.stderr.toString()).toContain(
          `${copy}: 20001 ms exceeds unit budget 20000 ms`,
        );
        rmSync(join(root, copy));
        writeFileSync(report, xml(currentFile, 20.001));
      }
      writeFileSync(
        join(root, currentFile),
        (rename ? before : after).replace("toBe(1)", "toBe(2)"),
      );
      const freshChanged = run("--reports", "reports");
      expect(freshChanged.exitCode).toBe(1);
      expect(freshChanged.stderr.toString()).toContain(
        "20001 ms exceeds unit budget 20000 ms",
      );
      const changed = run();
      expect(changed.exitCode).toBe(1);
      expect(changed.stderr.toString()).toContain(
        "20001 ms exceeds unit budget 20000 ms",
      );
      if (!rename) {
        writeFileSync(join(root, currentFile), after);
        writeFileSync(
          join(root, "server/new/module.ts"),
          "export const value = 2;\n",
        );
        const changedModule = run("--reports", "reports");
        expect(changedModule.exitCode).toBe(1);
        expect(changedModule.stderr.toString()).toContain(
          "20001 ms exceeds unit budget 20000 ms",
        );
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);
