import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseJUnit, retryTests } from "./test-retry";
import { evidenceStore } from "./testing/browser-evidence";

// Real runner fixtures prove the second process executes only the failed scope.
test.each(["unit", "browser"] as const)(
  "%s recovery retries only failed scope and records file/case",
  async (kind) => {
    const root = mkdtempSync(join(tmpdir(), "test-retry-"));
    try {
      mkdirSync(join(root, "scripts"));
      writeFileSync(
        join(root, "scripts/transient.test.ts"),
        `
      import { test, expect, describe } from "bun:test";
      import { existsSync, writeFileSync, appendFileSync } from "node:fs";
      describe("nested [suite]", () => {
        describe("inner.*", () => {
        test("flaky (case) & quote", () => {
          appendFileSync("attempts", "f");
          const retried = existsSync("once"); writeFileSync("once", "yes");
          expect(retried).toBe(true);
        });
        test("healthy", () => { appendFileSync("attempts", "h"); });
        });
      });
    `,
      );
      writeFileSync(
        join(root, "scripts/healthy.test.ts"),
        `
      import { test } from "bun:test";
      import { appendFileSync } from "node:fs";
      test("other file", () => { appendFileSync("other", "h"); });
    `,
      );
      const result = await launch(root, kind);
      expect(result.code, result.stderr).toBe(0);
      expect(readFileSync(join(root, "other"), "utf8")).toBe("h");
      expect(readFileSync(join(root, "attempts"), "utf8")).toBe(
        kind === "unit" ? "fhfh" : "fhf",
      );
      const report = JSON.parse(
        readFileSync(join(root, "flakes.json"), "utf8"),
      );
      expect(report.flaky).toEqual([
        {
          file: "scripts/transient.test.ts",
          name: "nested [suite] inner.* flaky (case) & quote",
        },
      ]);
      expect(report.retried).toEqual(report.flaky);
      expect(report.files.sort()).toEqual([
        "scripts/healthy.test.ts",
        "scripts/transient.test.ts",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
  15000,
);

test.each(["permanent", "crash", "tripwire"])(
  "%s failure cannot become green",
  async (failure) => {
    const root = mkdtempSync(join(tmpdir(), "test-retry-failure-"));
    try {
      mkdirSync(join(root, "scripts"));
      writeFileSync(
        join(root, "scripts/transient.test.ts"),
        `
      import { test, expect } from "bun:test";
      import { existsSync, writeFileSync, appendFileSync } from "node:fs";
      import { spawnSync } from "node:child_process";
      test("failure", () => {
        appendFileSync("attempts", "f");
        const retried = existsSync("once"); writeFileSync("once", "yes");
        ${failure === "crash" ? "process.exit(1);" : failure === "tripwire" ? 'try { spawnSync("herdr", ["ls"]); } catch {} expect(retried).toBe(true);' : "expect(false).toBe(true);"}
      });
    `,
      );
      const result = await launch(root, "browser");
      expect(result.code).not.toBe(0);
      expect(
        JSON.parse(readFileSync(join(root, "flakes.json"), "utf8")).flaky,
      ).toEqual([]);
      if (failure === "permanent")
        expect(
          JSON.parse(readFileSync(join(root, "flakes.json"), "utf8")).retried,
        ).toEqual([{ file: "scripts/transient.test.ts", name: "failure" }]);
      expect(
        readFileSync(join(root, "attempts"), "utf8").length,
      ).toBeLessThanOrEqual(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
  15000,
);

test("malformed/missing JUnit cannot prove recovery", () => {
  expect(() => parseJUnit("truncated")).toThrow();
});

async function launch(root: string, kind: string, files = ["./scripts/"]) {
  const child = Bun.spawn(
    [
      process.execPath,
      join(import.meta.dir, "run-tests.ts"),
      ...files,
      "--parallel=1",
      "--max-concurrency=1",
      `--retry-flaky=${kind}`,
      "--flake-report=flakes.json",
      "--reporter=junit",
      "--reporter-outfile=first.xml",
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        CI: "false",
        HERDR_TEST_EXCLUDE_WORLD_BROWSER: "",
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [code, stderr] = await Promise.all([
    child.exited,
    new Response(child.stderr).text(),
    new Response(child.stdout).text(),
  ]);
  return { code, stderr };
}

test("a successful platform-only file with no cases stays green and records its selected file", async () => {
  const root = mkdtempSync(join(tmpdir(), "test-retry-empty-"));
  try {
    mkdirSync(join(root, "scripts"));
    writeFileSync(join(root, "scripts/empty.test.ts"), "export {};");
    const result = await launch(root, "unit", ["./scripts/empty.test.ts"]);
    expect(result.code, result.stderr).toBe(0);
    expect(JSON.parse(readFileSync(join(root, "flakes.json"), "utf8"))).toEqual(
      { files: ["scripts/empty.test.ts"], flaky: [], retried: [] },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 10000);

test("a failed file's browser evidence is kept before its case is retried, and even when it cannot be", async () => {
  const root = mkdtempSync(join(tmpdir(), "test-retry-evidence-"));
  try {
    const junit = join(root, "first.xml");
    const suite = (failures: number, cases: string) =>
      `<testsuites failures="${failures}" errors="0">${cases}</testsuites>`;
    const failing = `<testcase file="./web/src/a.browser.test.ts" classname="table" name="row 1"><failure/></testcase>
<testcase file="./web/src/a.browser.test.ts" classname="table" name="row 2"/>
<testcase file="./web/src/b.browser.test.ts" name="other"><failure/></testcase>`;
    for (const [firstCode, retries] of [
      [1, 2],
      [2, 0],
    ] as const) {
      const events: string[] = [];
      const code = await retryTests({
        kind: "browser",
        report: join(root, "flakes.json"),
        junit,
        command: ["bun", "test", "./web/src/", `--reporter-outfile=${junit}`],
        healthy: () => true,
        keepEvidence: async (file, cases) => {
          events.push(`keep ${file}: ${cases.join(", ")}`);
        },
        run: async (command) => {
          const retry = command.find((arg) => arg.startsWith("./web/"));
          events.push(retry && events.length ? `run ${retry}` : "run all");
          writeFileSync(
            command
              .find((arg) => arg.startsWith("--reporter-outfile="))
              ?.slice("--reporter-outfile=".length) ?? junit,
            events.length === 1
              ? suite(2, failing)
              : suite(
                  0,
                  failing
                    .split("\n")
                    .filter((line) => line.includes(`"${retry}"`))
                    .join("")
                    .replaceAll("<failure/>", ""),
                ),
          );
          return events.length === 1 ? firstCode : 0;
        },
      });
      expect(code).toBe(firstCode === 1 ? 0 : firstCode);
      expect(events.slice(0, 3)).toEqual([
        "run all",
        "keep web/src/a.browser.test.ts: table row 1",
        "keep web/src/b.browser.test.ts: other",
      ]);
      expect(events.slice(3)).toHaveLength(retries);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a run killed before Bun wrote JUnit keeps its abandoned browser contexts, and its verdict is unchanged", async () => {
  const root = mkdtempSync(join(tmpdir(), "test-retry-abandoned-"));
  try {
    const output = join(root, "evidence");
    const store = evidenceStore(output, join(output, ".staging-session"));
    const junit = join(root, "first.xml");
    const file = "web/src/world/a.browser.test.ts";
    const staged = (context: string, verdict: number) =>
      store.stage(context, {
        file,
        url: "http://127.0.0.1/fixture",
        console: { dropped: 0, entries: [] },
        verdict,
      });
    for (const [exit, abandoned] of [
      [124, true],
      [0, false],
    ] as const) {
      const notes: string[] = [];
      const runs: string[][] = [];
      const code = await retryTests({
        kind: "browser",
        report: join(root, "flakes.json"),
        junit,
        command: ["bun", "test", `./${file}`, `--reporter-outfile=${junit}`],
        healthy: () => true,
        keepEvidence: async () => {
          throw new Error("no case was named");
        },
        keepAbandonedEvidence: async (note) => {
          notes.push(note);
          store.keepAbandoned(note);
        },
        run: async (command) => {
          runs.push(command);
          // The file watchdog kills the worker mid-case: no JUnit is written,
          // and the session stages the context it left behind as abandoned.
          staged(`case-${exit}`, abandoned ? 1 : 0);
          return exit;
        },
      });
      expect(code).toBe(exit);
      expect(runs).toHaveLength(1);
      expect(notes).toEqual(
        abandoned
          ? [`${file} exited 124 before Bun wrote its JUnit report`]
          : [],
      );
    }
    store.discard();
    expect(
      readdirSync(join(output, file.replace(/[^\w.-]+/g, "_"))).sort(),
    ).toEqual(["00001-case-124"]);
    expect(readFileSync(join(output, "abandoned-runs.txt"), "utf8")).toBe(
      `${file} exited 124 before Bun wrote its JUnit report\n`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
