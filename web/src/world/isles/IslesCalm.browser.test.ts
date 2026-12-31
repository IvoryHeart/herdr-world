import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stopChrome, withBrowserDeadline } from "../../browserChrome";
import { buildWorldBrowserBundle } from "../testing/browserBundles";

const chrome =
  Bun.env.CHROME_BIN ||
  Bun.which("google-chrome") ||
  Bun.which("chromium") ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : undefined);

// IslesCalm.browser.tsx: the World view's CSS under calm and reduced motion
// (design D10, task 7.1), against the same parts under default motion.
test.skipIf(!chrome)(
  "under calm or reduced motion nothing in the World view's CSS loops or eases",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "isles-calm-"));
    const { assets } = await buildWorldBrowserBundle("isles/IslesCalm", dir);
    const result = Promise.withResolvers<string[]>();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/result") {
          result.resolve(await request.json());
          return new Response("ok");
        }
        const asset =
          path === "/"
            ? Bun.file(join(dir, "isles/IslesCalm/index.html"))
            : assets.get(path);
        return asset
          ? new Response(asset)
          : new Response("Not found", { status: 404 });
      },
    });
    let child: TestBrowser | undefined;
    try {
      child = await launchTestBrowser(
        [
          chrome!,
          "--headless=new",
          "--disable-gpu",
          "--window-size=1300,800",
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${join(dir, "profile")}`,
          server.url.href,
        ],
        { stdout: "ignore", stderr: "ignore" },
      );
      await child.start();
      expect(
        await withBrowserDeadline(result.promise, "isles calm", 45_000),
      ).toEqual([]);
    } finally {
      await stopChrome(child);
      server.stop(true);
      await rm(dir, { recursive: true, force: true });
    }
  },
  60_000,
);
