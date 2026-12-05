import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { heldEnv } from "./check-lock";
import {
  worldBrowserSuites,
  worldPerformanceSuites,
} from "./world-browser-suites";

test.each(["batch", "case plan"])(
  "World runner exits after a file watchdog SIGKILL (%s)",
  async (mode) => {
    const planned = mode === "case plan";
    const root = mkdtempSync(join(tmpdir(), "world-killed-file-"));
    const file = "web/src/world/AnswerDeliveries.quick.browser.test.ts";
    const preload = join(root, "ports.ts");
    const sibling = "web/src/world/ApartmentsAvatars.quick.browser.test.ts";
    const blocked = join(root, "blocked.ts");
    const pidFile = join(root, "blocked.pid");
    let forced = false;
    const killSibling = () => {
      try {
        const pid = Number(readFileSync(pidFile, "utf8"));
        if (Number.isSafeInteger(pid) && pid > 1) process.kill(pid, "SIGKILL");
      } catch (error) {
        if (
          !["ENOENT", "ESRCH"].includes(
            (error as NodeJS.ErrnoException).code || "",
          )
        )
          throw error;
      }
    };
    try {
      symlinkSync(import.meta.dir, join(root, "scripts"), "dir");
      for (const path of [...worldBrowserSuites, ...worldPerformanceSuites]) {
        mkdirSync(join(root, path, ".."), { recursive: true });
        writeFileSync(join(root, path), "// @world-browser-suite\n");
      }
      writeFileSync(
        join(root, file),
        `// @world-browser-suite
import { test } from "bun:test";
test("synthetic killed file", () => new Promise(() => {}));`,
      );
      // Keep the real planner, both wrappers, loader, watchdog and Bun executor.
      // Chrome/bundle ports and the pre-loader stall are synthetic.
      writeFileSync(
        blocked,
        `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
console.info("synthetic sibling waiting before file load");
await new Promise(() => {});`,
      );
      writeFileSync(
        preload,
        `import { mock } from "bun:test";
mock.module(${JSON.stringify(join(import.meta.dir, "test-chrome.ts"))}, () => ({ localTestChrome: async () => process.execPath }));
mock.module(${JSON.stringify(join(import.meta.dir, "testing/browser-session.ts"))}, () => ({ browserSession: async () => ({ env: {}, close: async () => console.info("synthetic session closed") }) }));
mock.module(${JSON.stringify(join(import.meta.dir, "../web/src/world/testing/browserBundles.ts"))}, () => ({ buildWorldBrowserBundle: async () => {} }));
// A sibling waiting before its loader has no file marker. Its completion must
// not keep the shared runner alive after another file's fatal watchdog kill.
const spawn = Bun.spawn;
Bun.spawn = ((command, options) => spawn(command.includes(${JSON.stringify(`./${sibling}`)}) ? [command[0], "--preload", ${JSON.stringify(blocked)}, ...command.slice(1)] : command, options)) as typeof Bun.spawn;`,
      );
      const child = Bun.spawn(
        [
          process.execPath,
          "--preload",
          preload,
          join(import.meta.dir, "run-world-tests.ts"),
          file,
          ...(planned ? [sibling, "--parallel=2"] : ["--parallel=1"]),
          ...(!planned ? ["--test-name-pattern=synthetic"] : []),
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            ...heldEnv("browser"),
            CI: "",
            HERDR_TEST_FILE_TIMEOUT_MS: "100",
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const supervisor = setTimeout(() => {
        forced = true;
        killSibling();
        child.kill("SIGTERM");
      }, 1500);
      try {
        const [code, stdout, stderr] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ]);
        expect(stderr).toContain(
          `[test-file-timeout] ${join(root, file)} exceeded 100 ms`,
        );
        expect(code).toBe(124);
        expect(stdout).toContain("synthetic session closed");
        if (planned)
          expect(stdout).toContain(
            "synthetic sibling waiting before file load",
          );
        expect(forced).toBe(false);
      } finally {
        clearTimeout(supervisor);
        killSibling();
        child.kill("SIGKILL");
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);
