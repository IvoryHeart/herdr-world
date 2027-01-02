import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../scripts/testing/browser-session";
import { stopChrome, withBrowserDeadline } from "../browserChrome";
import { buildWorldBrowserBundle } from "./testing/browserBundles";

test("a screen-only desk reads its captured owner, offers no controls and retires stale text", async () => {
  const dir = await mkdtemp(join(tmpdir(), "runtime-screen-"));
  const { assets } = await buildWorldBrowserBundle("RuntimeScreen", dir);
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
          ? Bun.file(join(dir, "RuntimeScreen/index.html"))
          : assets.get(path);
      return asset
        ? new Response(asset)
        : new Response("Not found", { status: 404 });
    },
  });
  let browser: TestBrowser | undefined;
  try {
    const chrome =
      Bun.env.CHROME_BIN ?? Bun.which("google-chrome") ?? Bun.which("chromium");
    if (!chrome)
      throw new Error("The runtime screen browser check needs pinned Chrome");
    browser = await launchTestBrowser(
      [
        chrome,
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        `--user-data-dir=${join(dir, "profile")}`,
        server.url.href,
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    await browser.start();
    expect(
      await withBrowserDeadline(result.promise, "runtime screen", 45_000),
    ).toEqual([]);
  } finally {
    await stopChrome(browser);
    server.stop(true);
    await rm(dir, { recursive: true, force: true });
  }
}, 60_000);
