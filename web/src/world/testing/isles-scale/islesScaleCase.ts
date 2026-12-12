import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../../scripts/testing/browser-session";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BROWSER_STARTUP_TIMEOUT_MS,
  stopChrome,
  waitForBrowserFixture,
  waitForChromePort,
} from "../../../browserChrome";
import { casePhases } from "../casePhases";
import { worldBrowserBundle } from "../worldBrowserBundle";
import { SWIFTSHADER_FLAGS } from "../chromeRendering";
import { connectCapture } from "../connectCapture";
import type { IslesScaleFixture } from "./islesScaleFixture";

/*
 * The World view's scale lane (world-view design D2), GPU-free: Chrome on
 * software GL (SwiftShader) renders the production stage with the scale
 * fixtures (IslesScale.browser.tsx) through the test-only probe override.
 * It checks counts software GL measures honestly (draw calls at rest,
 * visible labels, live WebGL contexts, and three.js's geometry and texture
 * counts after 20 view switches) and records the JS heap; never frame time,
 * which is measured on a real GPU. Without the override the hardware probe
 * fails on software GL, and the view shows its fallback with Town and
 * Retry. Each case runs from a fresh fixture in a file of its own
 * (web/src/world/isles/Isles*.browser.test.ts): the counts at rest, the
 * view switches, the places opened and closed, and the fallback, so each
 * file stays within the browser file budget on CI.
 */

const chrome =
  Bun.env.CHROME_BIN ||
  Bun.which("google-chrome") ||
  Bun.which("chromium") ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : undefined);

/** The window the counts at rest are measured in (D2). */
const WINDOW = [1280, 800] as const;
/**
 * The switches' window: the same aspect, so the camera frames the same
 * islands and draws the same calls, at a quarter of the pixels. What the
 * switches check (contexts, geometries, textures, shaders, draw calls
 * against their own rest) does not depend on its size; software GL's time
 * per frame does.
 */
const SWITCH_WINDOW = [640, 400] as const;

/** The design's thresholds (D2), per fixture. */
const DRAW_CALLS_AT_REST = { town: 350, thirty: 900 } as const;
const VISIBLE_LABELS = 120;
const SWITCHES = 20;

type Counts = {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  islands: number;
  visibleIslands: number;
  bridges: number;
  figures: number;
  labels: number;
  contexts: number;
  heap: number | null;
};

async function scaleCase(
  query: string,
  run: (evaluate: (expression: string) => Promise<any>) => Promise<void>,
  window: readonly [number, number] = WINDOW,
) {
  const phases = casePhases(`IslesScale ${query}`);
  const dir = await mkdtemp(join(tmpdir(), "isles-scale-"));
  const { assets } = await worldBrowserBundle("testing/isles-scale/IslesScale");
  const requested = Promise.withResolvers<void>();
  const loaded = Promise.withResolvers<void>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/loaded") {
        loaded.resolve();
        return new Response("ok");
      }
      if (path === "/") {
        requested.resolve();
        return new Response(
          '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/IslesScale.browser.css"></head><body><div id="root"></div><script type="module" src="/IslesScale.browser.js"></script><script type="module">await window.islesScale.ready; fetch("/loaded");</script></body></html>',
          { headers: { "Content-Type": "text/html" } },
        );
      }
      const asset = assets.get(path);
      return asset
        ? new Response(asset)
        : new Response("Not found", { status: 404 });
    },
  });
  let child: TestBrowser | undefined;
  let connection: Awaited<ReturnType<typeof connectCapture>> | undefined;
  try {
    const profile = join(dir, "profile"),
      log = join(dir, "chrome.log");
    phases.mark("setup");
    child = await launchTestBrowser(
      [
        chrome!,
        "--headless=new",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--remote-debugging-port=0",
        "--enable-webgl",
        "--enable-precise-memory-info",
        ...SWIFTSHADER_FLAGS,
        `--window-size=${window[0]},${window[1]}`,
        "--force-device-scale-factor=1",
        "--no-first-run",
        "--no-default-browser-check",
        `--user-data-dir=${profile}`,
        `${server.url.href}?${query}`,
      ],
      { stdout: "ignore", stderr: Bun.file(log) },
      { exclusive: true },
    );
    await child.start();
    await waitForBrowserFixture(
      requested.promise,
      loaded.promise,
      child.exited.then(async (code) => {
        throw new Error(`Chrome exited ${code}: ${await Bun.file(log).text()}`);
      }),
      "World view scale",
      60000,
    );
    connection = await connectCapture(
      await waitForChromePort(child, profile, log),
    );
    phases.mark("load");
    const { command } = connection;
    const evaluate = async (expression: string) => {
      const reply = await command(
        "Runtime.evaluate",
        { expression, awaitPromise: true, returnByValue: true },
        120000,
      );
      if (reply.exceptionDetails)
        throw new Error(JSON.stringify(reply.exceptionDetails));
      return reply.result.value;
    };
    await run(evaluate);
    phases.mark("measure");
  } finally {
    connection?.close();
    await stopChrome(child);
    server.stop(true);
    await rm(dir, { recursive: true, force: true });
    phases.done();
  }
}

/** Times each place opens and closes in the places step. */
const PLACE_CYCLES = 3;
/** An open place's draw calls: shell, front, inside, second level (D7). */
const PLACE_DRAW_CALLS = 4;

/** One scale case: `fixture` at rest. */
export function islesScaleTest(fixture: IslesScaleFixture) {
  test.skipIf(!chrome)(
    `World view scale (${fixture}): draw calls and labels at rest, one context`,
    () =>
      scaleCase(`fixture=${fixture}`, async (evaluate) => {
        const ready = await evaluate("window.islesScale.ready");
        const rest = (await evaluate("window.islesScale.rest()")) as Counts;
        expect(rest.islands).toBe(ready.islands);
        // One island per group, and one for the machine with no runtime.
        expect(rest.islands).toBe(fixture === "town" ? 4 : 31);
        expect(rest.visibleIslands).toBe(rest.islands);
        // Every island's road leads home; every agent has a figure.
        expect(rest.bridges).toBe(rest.islands - 1);
        expect(ready.agents).toBe(ready.roster);
        expect(rest.figures).toBe(ready.agents);
        expect(rest.calls).toBeGreaterThan(rest.islands);
        expect(rest.calls).toBeLessThanOrEqual(DRAW_CALLS_AT_REST[fixture]);
        // Labels the view really shows (not hidden ones): some, never more
        // than the cap.
        expect(rest.labels).toBeGreaterThan(0);
        expect(rest.labels).toBeLessThanOrEqual(VISIBLE_LABELS);
        expect(rest.contexts).toBe(1);
        // Recorded for the checkpoint report: the counts and the heap.
        console.log(
          `World view scale (${fixture}) ${JSON.stringify({ rest })}`,
        );
      }),
    180000 + BROWSER_STARTUP_TIMEOUT_MS,
  );
}

/**
 * One switches case, from a fresh fixture of its own: the view switched
 * away and back `SWITCHES` times keeps one context and steady memory, and
 * draws what it drew at rest.
 */
export function islesSwitchesTest(fixture: IslesScaleFixture) {
  test.skipIf(!chrome)(
    `World view switches (${fixture}): one context and steady memory after ${SWITCHES} switches`,
    () =>
      scaleCase(
        `fixture=${fixture}`,
        async (evaluate) => {
          await evaluate("window.islesScale.ready");
          const rest = (await evaluate("window.islesScale.rest()")) as Counts;
          expect(rest.contexts).toBe(1);
          const { first, last } = (await evaluate(
            `window.islesScale.switches(${SWITCHES})`,
          )) as { first: Counts; last: Counts };
          expect(last.contexts).toBe(1);
          expect(last.geometries).toBe(first.geometries);
          expect(last.textures).toBe(first.textures);
          expect(last.programs).toBe(first.programs);
          expect(last.calls).toBe(rest.calls);
          // Recorded for the checkpoint report: the counts and the heap.
          console.log(
            `World view switches (${fixture}) ${JSON.stringify({ rest, first, last })}`,
          );
        },
        SWITCH_WINDOW,
      ),
    180000 + BROWSER_STARTUP_TIMEOUT_MS,
  );
}

/**
 * One places case, from a fresh fixture of its own: each place opened in
 * place and closed again, `PLACE_CYCLES` times.
 */
export function islesPlacesTest(fixture: IslesScaleFixture) {
  test.skipIf(!chrome)(
    `World view places (${fixture}): each place opened ${PLACE_CYCLES} times within its draw calls and no new shader, and back to rest when closed`,
    () =>
      scaleCase(`fixture=${fixture}`, async (evaluate) => {
        await evaluate("window.islesScale.ready");
        const places = (await evaluate(
          `window.islesScale.places(${PLACE_CYCLES})`,
        )) as { rest: Counts; open: Counts[]; closed: Counts[] };
        expect(places.open).toHaveLength(PLACE_CYCLES * 3);
        for (const open of places.open) {
          // At most the open place's own draw calls (design D7), and no
          // shader compiled for it: the room light never changes the count.
          expect(open.calls).toBeGreaterThan(places.rest.calls);
          expect(open.calls).toBeLessThanOrEqual(
            places.rest.calls + PLACE_DRAW_CALLS,
          );
          expect(open.programs).toBe(places.rest.programs);
          expect(open.contexts).toBe(1);
        }
        // Closed again, everything is back as it was at rest.
        for (const closed of places.closed) {
          expect(closed.calls).toBe(places.rest.calls);
          expect(closed.geometries).toBe(places.rest.geometries);
          expect(closed.textures).toBe(places.rest.textures);
          expect(closed.programs).toBe(places.rest.programs);
        }
      }),
    180000 + BROWSER_STARTUP_TIMEOUT_MS,
  );
}

/** The fallback without hardware WebGL2. */
export function islesFallbackTest() {
  test.skipIf(!chrome)(
    "World view fallback: without hardware WebGL2 it offers Town and Retry and makes no context",
    () =>
      scaleCase("fixture=town&probe=hardware", async (evaluate) => {
        const gate = await evaluate("window.islesScale.ready");
        expect(gate.text).toContain("needs hardware graphics");
        expect(gate.buttons).toEqual(["Open Town", "Retry"]);
        expect(gate.stage).toBe(false);
        expect(gate.contexts).toBe(0);
        // Retry probes again and, on software GL, stays on the fallback.
        const retried = await evaluate(
          `(async () => {
            document.querySelectorAll(".isles-gate button")[1].click();
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            return { text: document.querySelector(".isles-gate")?.textContent ?? "", stage: !!document.querySelector(".isles-stage") };
          })()`,
        );
        expect(retried.text).toContain("needs hardware graphics");
        expect(retried.stage).toBe(false);
      }),
    60000 + BROWSER_STARTUP_TIMEOUT_MS,
  );
}
