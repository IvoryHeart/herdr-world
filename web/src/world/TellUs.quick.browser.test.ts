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
  waitForBrowserFixture,
} from "../browserChrome";

const chrome =
  Bun.env.CHROME_BIN ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : Bun.which("google-chrome") || Bun.which("chromium"));

test.skipIf(!chrome)(
  "Tell us (Discord first, Discussions second) shows in Help and What's new until dismissed, sending nothing",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "world-tell-us-"));
    const assets = new Map<string, Blob>();
    const result = Promise.withResolvers<Record<string, unknown>>();
    const pageRequested = Promise.withResolvers<void>();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/") pageRequested.resolve();
        if (path === "/result" && request.method === "POST") {
          result.resolve(await request.json());
          return new Response("ok");
        }
        const asset = assets.get(path);
        if (asset) return new Response(asset);
        if (path !== "/") return new Response("not found", { status: 404 });
        return new Response(
          '<head><link rel="stylesheet" href="/TellUs.browser.css"><script type="module" src="/TellUs.browser.js"></script></head><body></body>',
          { headers: { "Content-Type": "text/html" } },
        );
      },
    });
    let browser: TestBrowser | undefined;
    try {
      const build = await sharedBrowserBuild(import.meta.path, {
        entrypoints: [join(import.meta.dir, "TellUs.browser.tsx")],
        outdir: dir,
        target: "browser",
      });
      expect(build.success).toBe(true);
      for (const output of build.outputs) {
        assets.set(`/${basename(output.path)}`, output);
      }
      const browserLog = join(dir, "browser.log");
      browser = await launchTestBrowser(
        [
          chrome!,
          "--headless=new",
          "--window-size=1280,900",
          "--disable-gpu",
          "--disable-background-networking",
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${join(dir, "profile")}`,
          server.url.href,
        ],
        { stdout: "ignore", stderr: Bun.file(browserLog) },
      );
      await browser.start();
      const observed = await waitForBrowserFixture(
        pageRequested.promise,
        result.promise,
        browser.exited.then(async (code) => {
          throw new Error(
            `Browser exited (${code}): ${await readFile(browserLog, "utf8")}`,
          );
        }),
        "Tell us link",
        15_000,
      );
      const each = { newTab: true, noOpener: true, visible: true };
      const tellUs = {
        text: "Using World? Tell us on Discord or in Discussions",
        links: [
          { name: "Tell us on Discord", to: "discord", ...each },
          { name: "Tell us in Discussions", to: "discussions", ...each },
        ],
      };
      expect(observed).toEqual({
        before: { help: tellUs, helpLeads: true, news: tellUs },
        dismissLabel: "Dismiss Tell us you use World",
        afterDismiss: { help: null, helpLeads: false, news: null },
        stored: "1",
        nextVisit: { help: null, helpLeads: false, news: null },
        sent: [],
      });
    } finally {
      browser?.kill();
      server.stop(true);
      await rm(dir, { recursive: true, force: true });
    }
  },
  25_000 + BROWSER_STARTUP_TIMEOUT_MS,
);
