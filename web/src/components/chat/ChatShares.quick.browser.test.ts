import { sharedBrowserBuild } from "../../world/testing/sharedBrowserBuild";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const chrome =
  Bun.env.CHROME_BIN ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : Bun.which("google-chrome") || Bun.which("chromium"));

/** The shared picture World serves: 1200 × 800, larger than a phone. */
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#4a7"/></svg>`;

for (const [layout, viewport] of [
  ["desktop", { width: 1280, height: 800 }],
  ["phone", { width: 390, height: 844 }],
] as const)
  test.skipIf(!chrome)(
    `Chat shows a shared picture inline and full size, a PDF in its viewer, a download and an expired file (${layout})`,
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "chat-shares-test-"));
      const assets = new Map<string, Blob>();
      const result = Promise.withResolvers<unknown>();
      const served: string[] = [];
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          const url = new URL(request.url);
          if (url.pathname === "/result" && request.method === "POST") {
            result.resolve(await request.json());
            return new Response("ok");
          }
          if (url.pathname.startsWith("/api/world/shares/")) {
            served.push(url.pathname + url.search);
            return url.pathname.endsWith("aaaaaaaaaaaaaaaaaaaa")
              ? new Response(PICTURE, {
                  headers: { "content-type": "image/svg+xml" },
                })
              : new Response("%PDF-1.4", {
                  headers: { "content-type": "application/pdf" },
                });
          }
          const asset = assets.get(url.pathname);
          if (asset) return new Response(asset);
          return new Response(
            '<head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/ChatShares.browser.css"><script type="module" src="/ChatShares.browser.js"></script></head><body><div id="root"></div></body>',
            { headers: { "Content-Type": "text/html" } },
          );
        },
      });
      let browser: TestBrowser | undefined;
      try {
        const build = await sharedBrowserBuild(import.meta.path, {
          entrypoints: [join(import.meta.dir, "ChatShares.browser.tsx")],
          outdir: dir,
          target: "browser",
        });
        expect(build.success).toBe(true);
        for (const output of build.outputs)
          assets.set(`/${basename(output.path)}`, output);
        const browserLog = join(dir, "browser.log");
        browser = await launchTestBrowser(
          [
            chrome!,
            "--headless=new",
            "--disable-gpu",
            "--disable-background-networking",
            "--no-first-run",
            "--no-default-browser-check",
            `--user-data-dir=${join(dir, "profile")}`,
            server.url.href,
          ],
          { stdout: "ignore", stderr: Bun.file(browserLog) },
          { viewport },
        );
        await browser.start();
        const observed = (await Promise.race([
          result.promise,
          browser.exited.then(async (code) => {
            throw new Error(
              `Browser exited (${code}): ${await readFile(browserLog, "utf8")}`,
            );
          }),
          new Promise<never>((_, reject) =>
            setTimeout(
              () => reject(new Error("Chat shares page timed out")),
              15_000,
            ),
          ),
        ])) as Record<string, unknown>;
        expect(observed.error).toBeUndefined();
        expect(observed).toMatchObject({
          width: layout === "phone" ? 390 : 1280,
          // The picture and PDF of one share are one card; the download and
          // the expired picture each their own.
          groups: 3,
          caption: "Before vs after",
          inlineLoaded: true,
          inlineFits: true,
          noSideScroll: true,
          download: "/api/world/shares/share-cccccccccccccccccccc?download=1",
          expired: true,
          viewer: {
            natural: 1200,
            fits: true,
            fullWidth: true,
            focused: "Close",
            pdf: {
              src: "/api/world/shares/share-bbbbbbbbbbbbbbbbbbbb",
              // Chrome shows no PDF in a sandboxed frame.
              sandboxed: false,
            },
          },
        });
        // Every control can be tapped on a phone.
        expect(observed.smallestTarget as number).toBeGreaterThanOrEqual(36);
        // The expired copy is never asked for.
        expect(
          served.some((path) => path.includes("dddddddddddddddddddd")),
        ).toBe(false);
      } finally {
        browser?.kill();
        server.stop(true);
        await rm(dir, { recursive: true, force: true });
      }
    },
    25_000,
  );
