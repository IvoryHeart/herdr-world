import { test, expect } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { launchTestBrowser } from "../../../scripts/testing/browser-session";
import { stopChrome, waitForChromePort } from "../browserChrome";
import { sharedBrowserBuild } from "./testing/sharedBrowserBuild";
import { connectCapture } from "./testing/connectCapture";

for (const width of [1280, 390])
  test(`Chat message box arrives with the first messages of a long conversation at ${width}px`, async () => {
    const dir = await mkdtemp(join(tmpdir(), "chat-long-"));
    const result = Promise.withResolvers<any>();
    const assets = new Map<string, Blob>();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/result") {
          result.resolve(await request.json());
          return new Response("ok");
        }
        if (assets.has(path)) return new Response(assets.get(path));
        return new Response(
          '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/ChatLongConversation.browser.css"><script type="module" src="/ChatLongConversation.browser.js"></script>',
          { headers: { "Content-Type": "text/html" } },
        );
      },
    });
    let browser: Awaited<ReturnType<typeof launchTestBrowser>> | undefined;
    let cdp: Awaited<ReturnType<typeof connectCapture>> | undefined;
    try {
      const build = await sharedBrowserBuild(import.meta.path, {
        entrypoints: [
          join(import.meta.dir, "ChatLongConversation.browser.tsx"),
        ],
        outdir: dir,
        target: "browser",
      });
      expect(build.success).toBe(true);
      for (const asset of build.outputs)
        assets.set(`/${basename(asset.path)}`, asset);
      browser = await launchTestBrowser(
        [
          process.env.CHROME_BIN!,
          "--headless",
          "--disable-gpu",
          "--no-first-run",
          "--remote-debugging-port=0",
          `--user-data-dir=${dir}/profile`,
          "about:blank",
        ],
        { stdout: "ignore", stderr: "ignore" },
      );
      await browser.start();
      const port = await waitForChromePort(
        browser,
        join(dir, "profile"),
        join(dir, "browser.log"),
      );
      cdp = await connectCapture(String(port));
      await cdp.command("Runtime.enable");
      cdp.on("Runtime.exceptionThrown", (event) =>
        result.reject(
          new Error(
            event.exceptionDetails.exception?.description ??
              event.exceptionDetails.text,
          ),
        ),
      );
      await cdp.command("Emulation.setDeviceMetricsOverride", {
        width,
        height: 844,
        deviceScaleFactor: 1,
        mobile: width === 390,
      });
      await cdp.command("Page.navigate", { url: server.url.href });
      const report = await result.promise;
      console.log(JSON.stringify(report.measurement));
      expect(report.failures).toEqual([]);
    } finally {
      cdp?.close();
      server.stop(true);
      await stopChrome(browser);
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);
