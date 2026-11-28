import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { heldEnv } from "./check-lock";
import { worldPerformanceSuites } from "./world-browser-suites";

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
