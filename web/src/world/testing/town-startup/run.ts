import { captureStartupViews } from "./capture";
import type { StartupSample } from "./types";
import { waitForPage } from "../browserEvents";
import { join } from "node:path";
import { launchTestBrowser } from "../../../../../scripts/testing/browser-session";
import {
  stopChrome,
  waitForChromePort,
  withBrowserDeadline,
} from "../../../browserChrome";
import { connectCapture } from "../connectCapture";
import { startupFixture } from "./fixture";
import { startupProbe } from "./probe";

export async function buildStartupAssets(root: string, outDir: string) {
  // Bun test sets NODE_ENV=test. Build in an isolated process so CI measures
  // production React without changing another browser fixture's environment.
  const child = Bun.spawn(
    [
      "bun",
      join(root, "web/node_modules/vite/bin/vite.js"),
      "build",
      "--outDir",
      outDir,
    ],
    {
      cwd: join(root, "web"),
      env: { ...process.env, NODE_ENV: "production" },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [status, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  if (status !== 0)
    throw new Error(
      `Production startup build failed: ${stdout.slice(-4000)}${stderr.slice(-4000)}`,
    );
}

/** Cold browser contexts, real production entry and HTTP/1.1 synthetic reads. */
export async function measureStartup(options: {
  chrome: string;
  assets: string;
  directory: string;
  rates: number[];
  runs: number;
  latencyMs?: number;
  onSample?: (sample: StartupSample) => Promise<void>;
  captureDirectory?: string;
  exerciseShell?: boolean;
  beforeEntry?: string;
}) {
  const fixture = startupFixture(options.assets, options.latencyMs);
  const browser = await launchTestBrowser(
    [
      options.chrome,
      "--headless=new",
      "--no-sandbox",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(options.directory, "profile")}`,
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  let cdp: Awaited<ReturnType<typeof connectCapture>> | undefined;
  const samples: StartupSample[] = [];
  try {
    await browser.start();
    const port = await waitForChromePort(
      browser,
      join(options.directory, "profile"),
      join(options.directory, "chrome.log"),
    );
    cdp = await connectCapture(port);
    await cdp.command("Page.enable");
    await cdp.command("Network.enable");
    await cdp.command("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.command("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.command("Page.addScriptToEvaluateOnNewDocument", {
      source: startupProbe + (options.beforeEntry ?? ""),
    });
    for (const rate of options.rates)
      for (let run = 0; run < options.runs; run++) {
        await cdp.command("Emulation.setCPUThrottlingRate", { rate });
        await cdp.command("Storage.clearDataForOrigin", {
          origin: fixture.server.url.origin,
          storageTypes: "all",
        });
        const result = fixture.reset();
        await cdp.command("Page.navigate", {
          url: new URL("/town", fixture.server.url).href,
        });
        const sample = await withBrowserDeadline(
          result,
          "Town startup did not complete",
          45_000,
        );
        samples.push({ ...sample, rate, run: run + 1 });
        await options.onSample?.(samples.at(-1)!);
        if (options.exerciseShell) {
          await cdp.command("Runtime.evaluate", {
            expression: `document.querySelector('.town-center-backdrop')?.click()`,
          });
          await waitForPage(
            cdp.command,
            "!!document.querySelector('.town-master-greeting')",
            "greeting still opens after startup",
          );
          await cdp.command("Runtime.evaluate", {
            expression: `document.querySelector('.town-master-figure').click();document.querySelector('.zen-island').click()`,
          });
          await waitForPage(
            cdp.command,
            "!!document.querySelector('[data-world-navigator-host]')",
            "lazy navigator shown",
          );
          await cdp.command("Runtime.evaluate", {
            expression: `document.querySelector('.menu-button').click()`,
          });
          await waitForPage(
            cdp.command,
            "!!document.querySelector('[aria-label=\"Application menu\"]')",
            "Menu shown",
          );
        }
        await cdp.command("Page.navigate", { url: "about:blank" });
      }
    if (options.captureDirectory)
      await captureStartupViews(cdp, fixture, options.captureDirectory);
    return samples;
  } finally {
    fixture.release();
    cdp?.close();
    fixture.server.stop(true);
    await stopChrome(browser);
  }
}
