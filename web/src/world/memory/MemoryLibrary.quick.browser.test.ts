import { sharedBrowserBuild } from "../testing/sharedBrowserBuild";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { stopChrome } from "../../browserChrome";
import { assetUrlImports } from "../testing/assetUrlImports";

const chrome =
  Bun.env.CHROME_BIN ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : Bun.which("google-chrome") || Bun.which("chromium"));

// Town's Library opened in place (#1593) on its synthetic host, as
// MemoryLibrary.browser.tsx drives it: a laptop shows cards beside the
// building, a phone shows them as bottom sheets with short count chips; with
// reduced motion only search and its still glow are checked.
test.skipIf(!chrome).each([
  ["a laptop", 1300, 800, false],
  ["a phone", 390, 844, false],
  ["a laptop with reduced motion", 1300, 800, true],
] as const)(
  "the Library browses, edits, conflicts, deletes, adds and searches on %s",
  async (_, width, height, reduced) => {
    const dir = await mkdtemp(join(tmpdir(), "memory-library-test-"));
    const { promise, resolve } = Promise.withResolvers<unknown>();
    const assets = new Map<string, Blob>();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/result" && request.method === "POST") {
          resolve(await request.json());
          return new Response("ok");
        }
        const asset = assets.get(path);
        if (asset) return new Response(asset);
        if (path === "/") {
          return new Response(
            '<head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/MemoryLibrary.browser.css"></head><body><script type="module" src="/MemoryLibrary.browser.js"></script></body>',
            { headers: { "Content-Type": "text/html" } },
          );
        }
        return new Response("Not found", { status: 404 });
      },
    });
    let child: TestBrowser | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const build = await sharedBrowserBuild(import.meta.path, {
        entrypoints: [join(import.meta.dir, "MemoryLibrary.browser.tsx")],
        outdir: dir,
        target: "browser",
        // The Library's reader can show a PDF (#1327), so PDF.js's worker
        // URL is in the bundle.
        plugins: [assetUrlImports],
      });
      if (!build.success) throw new Error(build.logs.join("\n"));
      for (const asset of build.outputs)
        assets.set(`/${basename(asset.path)}`, asset);
      const errorOutput = join(dir, "browser.log");
      child = await launchTestBrowser(
        [
          chrome!,
          "--headless",
          "--disable-gpu",
          `--window-size=${width},${height}`,
          ...(reduced ? ["--force-prefers-reduced-motion"] : []),
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${join(dir, "profile")}`,
          server.url.href,
        ],
        { stdout: "ignore", stderr: Bun.file(errorOutput) },
      );
      await child.start();
      const failures = await Promise.race([
        promise,
        child.exited.then(async (code) => {
          throw new Error(
            `Browser exited (${code}): ${await readFile(errorOutput, "utf8")}`,
          );
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("The Library checks timed out")),
            40_000,
          );
        }),
      ]);
      expect(failures).toEqual([]);
    } finally {
      clearTimeout(timer);
      server.stop(true);
      await stopChrome(child);
      await rm(dir, { recursive: true, force: true });
    }
  },
  60_000,
);
