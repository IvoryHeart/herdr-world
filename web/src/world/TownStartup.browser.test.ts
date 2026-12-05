// @world-browser-suite
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { launchTestBrowser } from "../../../scripts/testing/browser-session";
import {
  stopChrome,
  waitForChromePort,
  withBrowserDeadline,
} from "../browserChrome";
import { fixtureManyResidents } from "./testing/apartmentsFixture";
import { waitForPage } from "./testing/browserEvents";
import { connectCapture } from "./testing/connectCapture";
import { startupFixture } from "./testing/town-startup/fixture";
import { startupProbe } from "./testing/town-startup/probe";
import { buildStartupAssets, measureStartup } from "./testing/town-startup/run";

const chrome =
  Bun.env.CHROME_BIN || Bun.which("google-chrome") || Bun.which("chromium");
for (const negativeControl of [false, true])
  test(`cold Town first-frame counts: ${negativeControl ? "injected heavy read" : "ordinary load and reveal"}`, async () => {
    if (!chrome) throw new Error("Town startup requires Chrome");
    const directory = await mkdtemp(
      join(process.cwd(), ".agents/town-startup-"),
    );
    try {
      const assets = join(directory, "assets");
      await buildStartupAssets(process.cwd(), assets);
      const [sample] = await measureStartup({
        chrome,
        assets,
        directory,
        rates: [1],
        runs: 1,
        exerciseShell: !negativeControl,
        ...(negativeControl
          ? { beforeEntry: "void fetch('/api/world/sources');" }
          : {}),
      });
      console.log(
        JSON.stringify({
          requests: sample.resources.filter((r) => r.start <= sample.firstDraw)
            .length,
          bytes: sample.resources
            .filter((r) => r.start <= sample.firstDraw)
            .reduce((n, r) => n + r.bytes, 0),
        }),
      );
      await Bun.write(
        ".agents/town-startup-probe.json",
        JSON.stringify(sample, null, 2),
      );
      expect(sample.errors).toEqual([]);
      if (negativeControl) {
        expect(
          sample.before.requests.some((r) => r.path === "/api/world/sources"),
        ).toBe(true);
        return;
      }
      expect(
        sample.before.requests.filter((r) =>
          /sources|shipyard|observability/.test(r.path),
        ),
      ).toEqual([]);
      expect(
        sample.before.rpcs.filter((r) =>
          /apartments.list|terminal.attach/.test(r.method),
        ),
      ).toEqual([]);
      expect(sample.hiddenSidebarNodes).toBe(0);
      expect(sample.terminals).toBe(0);
      expect(sample.before.requests.length).toBeLessThanOrEqual(5);
      expect(sample.before.rpcs.length).toBeLessThanOrEqual(30);
      expect(
        sample.resources.filter((r) => r.start <= sample.firstDraw).length,
      ).toBeLessThanOrEqual(65);
      expect(
        sample.resources
          .filter((r) => r.start <= sample.firstDraw)
          .reduce((n, r) => n + r.bytes, 0),
      ).toBeLessThanOrEqual(4_000_000);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 60_000);

// In this file, after the startup counts: each case builds the production
// entry, and Vite refuses a second build of the project at once.
/** No Apartments reply may come near what stalls a shared connection. */
const MB = 1_000_000;

/**
 * Notices the page received, and the page's own connection, so the test
 * can make the next read Chat would make on it.
 */
const noticeProbe = `(() => {
  window.__apartmentsNotices = 0;
  window.__probeReplies = {};
  window.__apartmentsReplies = 0;
  const asked = new Map();
  const Socket = window.WebSocket;
  window.WebSocket = class extends Socket {
    constructor(...args) {
      super(...args);
      window.__worldSocket = this;
      this.addEventListener('message', (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.control?.type === 'world_apartments_changed') window.__apartmentsNotices += 1;
          if (String(asked.get(message.id) ?? '').startsWith('world.apartments.')) window.__apartmentsReplies += 1;
          if (typeof message.id === 'string' && message.id.startsWith('probe-')) window.__probeReplies[message.id] = true;
        } catch {}
      });
    }
    send(data) {
      try {
        const request = JSON.parse(data);
        if (request.id !== undefined) asked.set(request.id, request.method);
      } catch {}
      return super.send(data);
    }
  };
})();`;

test("with 5,500 residents, Town connects and an agent ends without reading the whole Apartments list (#1740)", async () => {
  if (!chrome) throw new Error("Town Apartments load requires Chrome");
  const directory = await mkdtemp(
    join(process.cwd(), ".agents/town-apartments-load-"),
  );
  const assets = join(directory, "assets");
  await buildStartupAssets(process.cwd(), assets);
  const residents = fixtureManyResidents(Date.now());
  expect(residents.length).toBeGreaterThanOrEqual(5_500);
  const fixture = startupFixture(assets, undefined, residents);
  const browser = await launchTestBrowser(
    [
      chrome,
      "--headless=new",
      "--no-sandbox",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(directory, "profile")}`,
      "about:blank",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  let cdp: Awaited<ReturnType<typeof connectCapture>> | undefined;
  const apartments = (from: number) =>
    fixture.replies
      .slice(from)
      .filter((reply) => reply.method.startsWith("world.apartments."));
  const bytes = (replies: { bytes: number }[]) =>
    replies.reduce((sum, reply) => sum + reply.bytes, 0);
  try {
    await browser.start();
    const port = await waitForChromePort(
      browser,
      join(directory, "profile"),
      join(directory, "chrome.log"),
    );
    cdp = await connectCapture(port);
    await cdp.command("Page.enable");
    await cdp.command("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.command("Page.addScriptToEvaluateOnNewDocument", {
      source: noticeProbe + startupProbe,
    });
    const result = fixture.reset();
    await cdp.command("Page.navigate", {
      url: new URL("/town", fixture.server.url).href,
    });
    const sample = await withBrowserDeadline(
      result,
      "Town did not become usable",
      45_000,
    );
    expect(sample.errors).toEqual([]);
    // Connecting: the counts come with world.snapshot, so Town is usable
    // with no Apartments list read at all, let alone 5 MB of it.
    expect(fixture.replies.some((r) => r.method === "world.snapshot")).toBe(
      true,
    );
    expect(bytes(apartments(0))).toBeLessThan(MB);
    expect(
      sample.rpcs.filter((r) => r.method === "world.apartments.list"),
    ).toEqual([]);
    // The sign shows World's published count.
    await waitForPage(
      cdp.command,
      `document.querySelector('.town-apartments-sign')?.dataset.count === '${residents.length}'`,
      "Apartments' sign shows the published count",
    );

    // An agent ends: the service publishes a new Apartments revision to
    // every tab. Nothing on screen shows a page, so the tab reads nothing.
    const mark = fixture.replies.length;
    fixture.push({ type: "world_apartments_changed", revision: 2 });
    await waitForPage(
      cdp.command,
      "window.__apartmentsNotices >= 1",
      "the tab hears the Apartments notice",
    );
    // Chat's next read on the same connection: nothing queued before it.
    await cdp.command("Runtime.evaluate", {
      expression: `window.__worldSocket.send(JSON.stringify({ id: 'probe-chat', method: 'agent.chat.read', params: {} }))`,
    });
    await waitForPage(
      cdp.command,
      "window.__probeReplies['probe-chat'] === true",
      "Chat's read is answered",
    );
    const after = fixture.replies.slice(mark);
    const chat = after.findIndex((r) => r.method === "agent.chat.read");
    expect(chat).toBeGreaterThanOrEqual(0);
    expect(apartments(mark).filter((r) => r.bytes > MB)).toEqual([]);
    expect(
      after
        .slice(0, chat)
        .filter((r) => r.method.startsWith("world.apartments.")),
    ).toEqual([]);

    // Opening Apartments in place asks for the floors it shows: bounded
    // replies, never the list.
    const opened = fixture.replies.length;
    await cdp.command("Runtime.evaluate", {
      expression: "document.querySelector('.town-apartments-sign').click()",
    });
    await waitForPage(
      cdp.command,
      "window.__apartmentsReplies >= 1",
      "Apartments in place reads its floors",
    );
    const read = apartments(opened);
    expect(read.length).toBeGreaterThan(0);
    expect(read.filter((r) => r.bytes > MB)).toEqual([]);

    // An agent ends while Apartments is open: the shown floors are read
    // again, each reply still bounded.
    const shown = fixture.replies.length;
    fixture.push({ type: "world_apartments_changed", revision: 3 });
    await waitForPage(
      cdp.command,
      `window.__apartmentsReplies >= ${read.length + 1}`,
      "Apartments in place re-reads the floors it shows",
    );
    const again = apartments(shown);
    expect(again.length).toBeGreaterThan(0);
    expect(again.filter((r) => r.bytes > MB)).toEqual([]);
  } finally {
    fixture.release();
    cdp?.close();
    fixture.server.stop(true);
    await stopChrome(browser);
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);
