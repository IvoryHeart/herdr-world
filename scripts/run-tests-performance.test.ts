import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { heldEnv } from "./check-lock";
import { localUnitEnvironment } from "./local-unit-capacity";
import {
  worldBrowserSuites,
  worldPerformanceSuites,
} from "./world-browser-suites";

test.each([
  "flags-only",
  "directory",
  "root",
  "mixed-files",
  "absolute-files",
  "custom-ignore",
])(
  "ordinary discovery excludes native budgets with %s selectors",
  async (selection) => {
    const root = mkdtempSync(join(tmpdir(), "test-performance-discovery-"));
    const behaviour = "web/src/world/behaviour.test.ts";
    try {
      for (const file of [behaviour, ...worldPerformanceSuites]) {
        mkdirSync(join(root, file, ".."), { recursive: true });
        writeFileSync(
          join(root, file),
          file === behaviour
            ? 'import { test } from "bun:test"; test("ordinary behaviour retained", () => {});\n'
            : 'throw new Error("Native budget escaped quiet performance admission");\n',
        );
      }
      if (selection === "custom-ignore")
        writeFileSync(
          join(root, "ignored.test.ts"),
          'throw new Error("Caller exclusion was lost");\n',
        );
      const args: Record<string, string[]> = {
        "flags-only": ["--parallel=1"],
        directory: ["web/src/world"],
        root: ["."],
        "mixed-files": [behaviour, ...worldPerformanceSuites],
        "absolute-files": [
          join(root, behaviour),
          ...worldPerformanceSuites.map((file) => join(root, file)),
        ],
        "custom-ignore": ["--path-ignore-patterns=ignored.test.ts"],
      };
      const child = Bun.spawn(
        [
          process.execPath,
          join(import.meta.dir, "run-tests.ts"),
          ...args[selection]!,
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            ...heldEnv("browser"),
            CI: "",
            HERDR_TEST_EXCLUDE_WORLD_BROWSER: "",
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      expect(stdout + stderr).not.toContain(
        "escaped quiet performance admission",
      );
      expect(code).toBe(0);
      expect(stderr).toContain("1 pass");
      expect(stderr).toContain("0 fail");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

test("direct World budget selection requires the dedicated performance admission", async () => {
  const child = Bun.spawn(
    [
      process.execPath,
      join(import.meta.dir, "run-world-tests.ts"),
      ...worldPerformanceSuites,
    ],
    {
      env: { ...process.env, HERDR_TEST_PERFORMANCE_ADMITTED: "" },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [code, , stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(code).not.toBe(0);
  expect(stderr).toContain(
    "Native budgets require quiet admission through bun run test:performance",
  );
});

test.each([false, true])(
  "admitted native budgets cross both real wrappers and preserve failure (fail=%s)",
  async (fail) => {
    const root = mkdtempSync(join(tmpdir(), "test-performance-admitted-"));
    const marker = join(root, "cases.jsonl");
    const preload = join(root, "ports.ts");
    // Town's budget runs as named cases; every other budget file as one.
    const casesOf = (file: string) =>
      file.endsWith("TownFrameBudget.browser.test.ts")
        ? ["composer", "desk-pan", "interaction", "zoom"].map(
            (phase) =>
              `Town frame budget (${phase}): display-rate pans, bounded zoom restyles and composer quiet`,
          )
        : [`${file} budget`];
    const names = worldPerformanceSuites.flatMap(casesOf);
    try {
      symlinkSync(import.meta.dir, join(root, "scripts"), "dir");
      for (const file of worldBrowserSuites) {
        mkdirSync(join(root, file, ".."), { recursive: true });
        writeFileSync(join(root, file), "// @world-browser-suite\n");
      }
      for (const file of worldPerformanceSuites) {
        mkdirSync(join(root, file, ".."), { recursive: true });
        writeFileSync(
          join(root, file),
          `// @world-browser-suite
import { test, expect } from "bun:test";
import { appendFileSync } from "node:fs";
for (const name of ${JSON.stringify(casesOf(file))}) test(name, () => {
  appendFileSync(${JSON.stringify(marker)}, JSON.stringify(name) + "\\n");
  expect(${fail} && name === ${JSON.stringify(names[0])}).toBe(false);
});`,
        );
      }
      // Fake only the native ports. Both wrappers, case selectors and Bun test
      // execution remain real, including the admitted suite's result propagation.
      writeFileSync(
        preload,
        `import { mock } from "bun:test";
mock.module(${JSON.stringify(join(import.meta.dir, "test-chrome.ts"))}, () => ({ localTestChrome: async () => process.execPath }));
mock.module(${JSON.stringify(join(import.meta.dir, "testing/browser-session.ts"))}, () => ({ browserSession: async () => ({ env: {}, close: async () => {} }) }));
mock.module(${JSON.stringify(join(import.meta.dir, "../web/src/world/testing/browserBundles.ts"))}, () => ({ buildWorldBrowserBundle: async () => {} }));`,
      );
      const child = Bun.spawn(
        [
          process.execPath,
          "--preload",
          preload,
          join(import.meta.dir, "run-world-tests.ts"),
          ...worldPerformanceSuites,
          "--parallel=1",
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            ...heldEnv("browser"),
            CI: "",
            HERDR_TEST_PERFORMANCE_ADMITTED: "1",
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      expect(code, stdout + stderr).toBe(fail ? 1 : 0);
      expect(
        readFileSync(marker, "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line))
          .sort(),
      ).toEqual([...names].sort());
      expect(stdout + stderr).not.toContain("did not match any test files");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

// Each independent runner journey gets its own fixture and unchanged case
// deadline; ten isolated process startups must not share one timeout under load.
test.each([
  [
    "local default",
    "",
    "1",
    [],
    "",
    false,
    Math.min(availableParallelism(), 8),
  ],
  [
    "CI default",
    "true",
    "1",
    [],
    "",
    false,
    Math.min(availableParallelism(), 8),
  ],
  [
    "browser default",
    "",
    "0",
    [],
    "",
    false,
    Math.min(availableParallelism(), 8),
  ],
  ["higher CLI capacity", "", "1", ["--parallel=20"], "", false, 20],
  ["lower CLI capacity", "", "1", ["--parallel=3"], "", false, 3],
  ["environment capacity", "", "1", [], "2", false, 2],
  [
    "local delivery",
    "",
    "1",
    [],
    "",
    true,
    Math.min(availableParallelism(), 8),
  ],
  [
    "CI delivery",
    "true",
    "1",
    [],
    "",
    true,
    Math.min(availableParallelism(), 8),
  ],
  ["delivery CLI capacity", "", "1", ["--parallel=3"], "", true, 3],
  ["delivery environment capacity", "", "1", [], "2", true, 2],
] as const)(
  "unit runner preserves its default capacity and explicit overrides: %s",
  async (_name, ci, excludeBrowser, args, override, delivery, count) => {
    const root = mkdtempSync(join(tmpdir(), "local-unit-capacity-"));
    try {
      const fixture = join(root, "capacity.test.ts");
      writeFileSync(
        fixture,
        'import { expect, test } from "bun:test"; test("selected case runs", () => expect(1).toBe(1));',
      );
      const child = Bun.spawn(
        [
          process.execPath,
          join(import.meta.dir, "run-tests.ts"),
          fixture,
          ...args,
        ],
        {
          cwd: join(import.meta.dir, ".."),
          env: {
            ...process.env,
            CI: ci,
            HERDR_TEST_EXCLUDE_WORLD_BROWSER: excludeBrowser,
            HERDR_TEST_PARALLEL: override,
            ...(delivery ? localUnitEnvironment() : {}),
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      const log = stdout + stderr;
      expect(code, log).toBe(0);
      expect(log).toContain(`--parallel=${count} `);
      expect(log).toContain("1 pass");
      expect(log).toContain("1 expect() calls");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);
