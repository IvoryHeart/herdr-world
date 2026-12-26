import { sharedBrowserBuild } from "./testing/sharedBrowserBuild";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../scripts/testing/browser-session";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  BROWSER_STARTUP_TIMEOUT_MS,
  stopChrome,
  waitForBrowserFixture,
} from "../browserChrome";

const chrome =
  Bun.env.CHROME_BIN ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : Bun.which("google-chrome") || Bun.which("chromium"));

test.skipIf(!chrome)(
  "Spaces arrangement keeps terminal windows scoped and hands focus to the right owner",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "spaces-arrangement-test-"));
    const assets = new Map<string, Blob>();
    const result = Promise.withResolvers<unknown>();
    const pageRequested = Promise.withResolvers<void>();
    const progress: unknown[] = [];
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/progress" && request.method === "POST") {
          progress.push(await request.json());
          if (progress.length > 5) progress.shift();
          return new Response("ok");
        }
        if (path === "/result" && request.method === "POST") {
          result.resolve(await request.json());
          return new Response("ok");
        }
        const asset = assets.get(path);
        if (asset) return new Response(asset);
        if (path === "/") {
          pageRequested.resolve();
          return new Response(
            '<head><link rel="stylesheet" href="/useSpacesTabWindowArrangement.browser.css"></head><body><div id="root"></div><script type="module" src="/useSpacesTabWindowArrangement.browser.js"></script></body>',
            { headers: { "Content-Type": "text/html" } },
          );
        }
        return new Response("Not found", { status: 404 });
      },
    });
    let child: TestBrowser | undefined;
    try {
      const build = await sharedBrowserBuild(import.meta.path, {
        entrypoints: [
          join(import.meta.dir, "useSpacesTabWindowArrangement.browser.tsx"),
        ],
        outdir: dir,
        target: "browser",
        plugins: [
          {
            name: "spaces-arrangement-store-fixture",
            setup(builder) {
              builder.onResolve(
                {
                  filter:
                    /^\.\.\/(store|layoutPreferences|components\/TabBar)$/,
                },
                (args) =>
                  args.importer.endsWith("/useSpacesTabWindowArrangement.tsx")
                    ? {
                        path: join(
                          import.meta.dir,
                          "useSpacesTabWindowArrangement.browserMock.ts",
                        ),
                      }
                    : undefined,
              );
            },
          },
        ],
      });
      expect(build.success).toBe(true);
      for (const output of build.outputs) {
        assets.set(`/${basename(output.path)}`, output);
      }
      const errorOutput = join(dir, "browser.log");
      child = await launchTestBrowser(
        [
          chrome!,
          "--headless",
          "--disable-gpu",
          "--window-size=1200,900",
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${join(dir, "profile")}`,
          server.url.href,
        ],
        { stdout: "ignore", stderr: Bun.file(errorOutput) },
      );
      await child.start();
      const failures = await waitForBrowserFixture(
        pageRequested.promise,
        result.promise,
        child.exited.then(async (code) => {
          throw new Error(
            `Browser exited (${code}): ${await readFile(errorOutput, "utf8")}`,
          );
        }),
        "Spaces arrangement browser check",
        30_000,
      );
      expect(failures).toEqual([]);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.startsWith("Spaces arrangement browser check")
      ) {
        error.message += `; latest progress: ${JSON.stringify(progress)}`;
        const stderr = await readFile(join(dir, "browser.log"), "utf8").catch(
          (readError) => `Could not read Chrome stderr: ${String(readError)}`,
        );
        error.message += `\n${stderr}`;
      }
      throw error;
    } finally {
      server.stop(true);
      await stopChrome(child);
      await rm(dir, { recursive: true, force: true });
    }
  },
  45_000 + BROWSER_STARTUP_TIMEOUT_MS,
);
