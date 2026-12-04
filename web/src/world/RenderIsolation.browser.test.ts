// @world-browser-suite
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launchTestBrowser } from "../../../scripts/testing/browser-session";
import { stopChrome, waitForChromePort } from "../browserChrome";
import { buildWorldBrowserBundle } from "./testing/browserBundles";
import { connectCapture } from "./testing/connectCapture";

const chrome =
  Bun.env.CHROME_BIN || Bun.which("google-chrome") || Bun.which("chromium");

// Each view is its own fresh page: Town, Board and Desk under one agent
// window, at a desktop and a phone width.
for (const view of ["town", "board", "desk"])
  for (const width of [1440, 390])
    test(`an agent window renders without the ${view} view under it at ${width}px`, async () => {
      if (!chrome) throw new Error("World browser tests require Chrome");
      const dir = await mkdtemp(join(tmpdir(), "render-isolation-"));
      const result = Promise.withResolvers<{
        failures: string[];
        report: unknown;
      }>();
      const { directory, assets } = await buildWorldBrowserBundle(
        "RenderIsolation",
        dir,
      );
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
            path === `/${view}`
              ? Bun.file(join(directory, "index.html"))
              : assets.get(path);
          return asset
            ? new Response(asset)
            : new Response("Not found", { status: 404 });
        },
      });
      let browser: Awaited<ReturnType<typeof launchTestBrowser>> | undefined;
      let cdp: Awaited<ReturnType<typeof connectCapture>> | undefined;
      try {
        browser = await launchTestBrowser(
          [
            chrome,
            "--headless=new",
            "--disable-gpu",
            "--no-first-run",
            "--no-default-browser-check",
            "--remote-debugging-port=0",
            `--user-data-dir=${dir}/profile`,
            "about:blank",
          ],
          { stdout: "ignore", stderr: "ignore" },
        );
        await browser.start();
        cdp = await connectCapture(
          await waitForChromePort(
            browser,
            join(dir, "profile"),
            join(dir, "browser.log"),
          ),
        );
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
          height: 900,
          deviceScaleFactor: 1,
          mobile: width < 600,
        });
        // Chrome's own startup about:blank can commit after this navigation
        // on a loaded machine and replace the fixture page. Watch main-frame
        // commits and navigate again when that startup page wins.
        const url = `${server.url}${view}`;
        await cdp.command("Page.enable");
        cdp.on("Page.frameNavigated", ({ frame }) => {
          if (!frame.parentId && frame.url === "about:blank")
            void cdp!.command("Page.navigate", { url }).catch(result.reject);
        });
        await cdp.command("Page.navigate", { url });
        const deadline = setTimeout(
          () =>
            void cdp!
              .command("Runtime.evaluate", {
                expression:
                  "JSON.stringify({stage: window.__renderIsolationStage, scripts: [...document.scripts].map(s => s.src), now: performance.now(), body: document.body.innerText.slice(0, 600)})",
                returnByValue: true,
              })
              .then((reply) =>
                result.reject(
                  new Error(`Fixture stalled: ${reply.result.value}`),
                ),
              ),
          45_000,
        );
        const { failures, report } = await result.promise.finally(() =>
          clearTimeout(deadline),
        );
        console.log(JSON.stringify({ view, width, report }));
        expect(failures).toEqual([]);
      } finally {
        cdp?.close();
        server.stop(true);
        await stopChrome(browser);
        await rm(dir, { recursive: true, force: true });
      }
    }, 60_000);
