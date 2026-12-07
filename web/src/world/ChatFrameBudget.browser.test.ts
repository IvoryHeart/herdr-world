import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../scripts/testing/browser-session";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  BROWSER_STARTUP_TIMEOUT_MS,
  stopChrome,
  waitForBrowserFixture,
  waitForChromePort,
} from "../browserChrome";
import { casePhases } from "./testing/casePhases";
import { SWIFTSHADER_FLAGS } from "./testing/chromeRendering";
import { connectCapture } from "./testing/connectCapture";
import { gestureTrace } from "./testing/frameTrace";
import { sharedBrowserBuild } from "./testing/sharedBrowserBuild";

/*
 * Chat's frame budget for a new message (#1741), on the chat-frame page
 * (testing/chat-frame/ChatFrame.browser.tsx: the real AgentChat over a full
 * 200-entry history window, built as production React). Each appended
 * assistant message makes the window drop its oldest entries. Before #1741 a
 * new message cost a 56–65 ms long animation frame here (93–223 ms in the
 * owner's browser), with 19–22 ms of layout forced by Chat's commit, and
 * replaced every row. Now no frame from the append until the message shows
 * is a long animation frame (LoAF, 50 ms and over), and no script forces
 * style or layout: Chat follows and keeps the reader's place after layout,
 * in its resize observer. A frame also lasts while it waits for the GPU to
 * raster the last one, so a new message must not repaint more than it shows:
 * until #1746 the conversation minimap eased the marks a new message brings
 * into view, which gave the rail layers of its own for 120 ms and re-rastered
 * 20–24 page tiles per message, a 51–69 ms frame on two CPUs. The minimap
 * also read its track in an effect, which forced a layout whenever React ran
 * it before the browser had laid out the new message; it now reads after
 * layout. Until #1795 the conversation painted into the page's own layer, so
 * each new message re-rastered the full page width, 52–75 ms on two CPUs;
 * the list and the rail now keep composited layers of their own.
 */

const chrome =
  Bun.env.CHROME_BIN ||
  Bun.which("google-chrome") ||
  Bun.which("chromium") ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : undefined);

type TraceEvent = {
  name: string;
  ph: string;
  ts: number;
  dur?: number;
  tid: number;
  pid: number;
};

type Append = {
  shown: number;
  frames: number;
  rows: number;
  long: {
    duration: number;
    blocking: number;
    forced: number;
    scripts: string[];
  }[];
};

/** New messages per case, each traced on its own. */
const APPENDS = 6;
/** The longest frame a new message may cost: LoAF's own threshold. */
const LONG_FRAME_MS = 50;
const MEASURE_DEADLINE_MS = 30000;
/** Trace events that run script: style or layout inside one was forced. */
const SCRIPT_EVENTS = new Set([
  "FunctionCall",
  "EvaluateScript",
  "v8.callFunction",
  "v8.run",
  "TimerFire",
  "FireAnimationFrame",
  "EventDispatch",
  "RunMicrotasks",
  "V8.Execute",
]);

/** Style and layout run inside script on the same thread: forced by it. */
function forcedLayouts(events: TraceEvent[]) {
  const scripts = events.filter(
    (event) => SCRIPT_EVENTS.has(event.name) && event.ph === "X",
  );
  return events.filter(
    (event) =>
      (event.name === "Layout" || event.name === "UpdateLayoutTree") &&
      event.ph === "X" &&
      scripts.some(
        (script) =>
          script.pid === event.pid &&
          script.tid === event.tid &&
          event.ts >= script.ts &&
          event.ts < script.ts + (script.dur ?? 0),
      ),
  ).length;
}

test.skipIf(!chrome)(
  "Chat frame budget: a new message in a full window costs no long frame and forces no layout",
  async () => {
    const phases = casePhases("ChatFrameBudget");
    const dir = await mkdtemp(join(tmpdir(), "chat-frame-budget-"));
    const build = await sharedBrowserBuild(import.meta.path, {
      entrypoints: [
        join(import.meta.dir, "testing/chat-frame/ChatFrame.browser.tsx"),
      ],
      outdir: join(dir, "assets"),
      target: "browser",
      // The React users run: development React checks every render twice
      // over and would measure that instead.
      define: { "process.env.NODE_ENV": JSON.stringify("production") },
    });
    expect(build.success).toBe(true);
    const assets = new Map(
      build.outputs.map((asset) => [`/${basename(asset.path)}`, asset]),
    );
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
            '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/ChatFrame.browser.css"></head><body><script type="module" src="/ChatFrame.browser.js"></script><script type="module">await window.chatFrame.ready; fetch("/loaded");</script></body></html>',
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
          ...SWIFTSHADER_FLAGS,
          "--window-size=1512,982",
          "--force-device-scale-factor=1",
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${profile}`,
          server.url.href,
        ],
        { stdout: "ignore", stderr: Bun.file(log) },
        { exclusive: true },
      );
      await child.start();
      await waitForBrowserFixture(
        requested.promise,
        loaded.promise,
        child.exited.then(async (code) => {
          throw new Error(
            `Chrome exited ${code}: ${await Bun.file(log).text()}`,
          );
        }),
        "Chat frame budget",
        30000,
      );
      connection = await connectCapture(
        await waitForChromePort(child, profile, log),
      );
      phases.mark("load");
      const { command, on } = connection;
      const evaluate = async (expression: string) => {
        const reply = await command(
          "Runtime.evaluate",
          { expression, awaitPromise: true, returnByValue: true },
          MEASURE_DEADLINE_MS,
        );
        if (reply.exceptionDetails)
          throw new Error(JSON.stringify(reply.exceptionDetails));
        return reply.result.value;
      };
      const events: TraceEvent[] = [];
      on("Tracing.dataCollected", (params) => events.push(...params.value));
      const appendTraced = async () => {
        events.length = 0;
        const complete = Promise.withResolvers<void>();
        on("Tracing.tracingComplete", () => complete.resolve());
        await command("Tracing.start", {
          categories: [
            "devtools.timeline",
            "disabled-by-default-devtools.timeline",
            "blink.user_timing",
          ].join(","),
          transferMode: "ReportEvents",
        });
        await evaluate(
          'performance.clearMarks(); performance.mark("world-gesture-start")',
        );
        const result = (await evaluate("window.chatFrame.append()")) as Append;
        await evaluate('performance.mark("world-gesture-end")');
        await command("Tracing.end");
        await complete.promise;
        return {
          ...result,
          forced: forcedLayouts(
            gestureTrace(
              [...events],
              "world-gesture-start",
              "world-gesture-end",
            ),
          ),
        };
      };
      const appends = [];
      for (let step = 0; step < APPENDS; step++)
        appends.push(await appendTraced());
      phases.mark("measure");
      console.log(
        `Chat frame budget: ${appends
          .map(
            (append) =>
              `shown ${append.shown} ms (${append.frames} frames), ${append.long.length} long frames${append.long.length ? ` [${append.long.map((frame) => `${frame.duration} ms, forced ${frame.forced} ms: ${frame.scripts.join(", ")}`).join("; ")}]` : ""}, ${append.forced} forced layouts`,
          )
          .join(" | ")}`,
      );
      for (const append of appends) {
        // The window stays full: the new message shows, the oldest leaves.
        expect(append.rows).toBe(200);
        expect(
          append.long.filter((frame) => frame.duration >= LONG_FRAME_MS),
        ).toEqual([]);
        expect(append.forced).toBe(0);
      }
      phases.mark("steps");
    } finally {
      connection?.close();
      await stopChrome(child);
      server.stop(true);
      await rm(dir, { recursive: true, force: true });
      phases.done();
    }
  },
  120000 + BROWSER_STARTUP_TIMEOUT_MS,
);
