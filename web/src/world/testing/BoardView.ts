import { sharedBrowserBuild } from "./sharedBrowserBuild";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
import { captureScene } from "./captureScene";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  BROWSER_STARTUP_TIMEOUT_MS,
  stopChrome,
  waitForChromePort,
  waitForBrowserFixture,
  withBrowserDeadline,
} from "../../browserChrome";
import { chromeRenderingFlags } from "./chromeRendering";
import { boardJourneyParts, scenariosForBoardPart } from "./boardJourneys";

const chrome =
  Bun.env.CHROME_BIN ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : Bun.which("google-chrome") || Bun.which("chromium"));

const unavailableObservability = {
  health: "unavailable",
  providerId: null,
  sourceCount: 0,
  configuredSourceCount: 0,
  failedSourceCount: 0,
  observedAt: 0,
  windowSeconds: null,
  models: [],
  totalCostUsd: null,
  totalUsage: 0,
};

export function registerBoardJourney(part: keyof typeof boardJourneyParts) {
  test.skipIf(!chrome).each(
    (
      [
        [1440, 900, "", ""],
        [1440, 900, " live settings", "Settings change the open Board"],
        [390, 844, "", ""],
        // A narrow desktop: Board's controls share the bottom row with the dock.
        [
          800,
          900,
          " with the bin's dock",
          "Board's hub stands with the bin, clear of Board's controls",
        ],
        // Reduced motion: moves land at once, and still reach their places.
        [1440, 900, " with reduced motion", ""],
        [
          320,
          900,
          " controls",
          "Work stays labelled and note actions survive mobile overflow",
        ],
        [
          360,
          900,
          " controls",
          "Work stays labelled and note actions survive mobile overflow",
        ],
        [
          430,
          900,
          " controls",
          "Work stays labelled and note actions survive mobile overflow",
        ],
        ...(
          [
            [1512, 982],
            [1280, 1440],
            [2560, 1440],
            [1440, 2560],
          ] as const
        ).map(
          ([width, height]) =>
            [
              width,
              height,
              " controls",
              "Work stays labelled and note actions survive mobile overflow",
            ] as const,
        ),
      ] as [number, number, string, string][]
    ).flatMap(([width, height, motion, scenario]) =>
      scenario
        ? part === "layout"
          ? [[width, height, motion, scenario] as const]
          : []
        : scenariosForBoardPart(part).map(
            (name, index) =>
              [
                width,
                height,
                part === "layout" && index === 0
                  ? motion
                  : `${motion} (${part}-${index + 1})`,
                name,
              ] as const,
          ),
    ),
  )(
    "Board renders, settles, folds, tidies and zooms at %ix%ipx%s",
    async (width, height, motion, scenario) => {
      const dir = await mkdtemp(join(tmpdir(), "board-test-"));
      const assets = new Map<string, Blob>();
      const result = Promise.withResolvers<{
        failures: string[];
        completed: string[];
      }>();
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
          if (path.startsWith("/api/world/observability"))
            return Response.json(unavailableObservability);
          if (path === "/herdr-world-logo.svg")
            return new Response(
              Bun.file(
                join(import.meta.dir, "../../../public/herdr-world-logo.svg"),
              ),
            );
          const asset = assets.get(path);
          if (asset) return new Response(asset);
          if (path === "/")
            return new Response(
              '<head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/BoardView.browser.css"></head><body><script type="module" src="/BoardView.browser.js"></script></body>',
              { headers: { "Content-Type": "text/html" } },
            );
          return new Response("Not found", { status: 404 });
        },
      });
      let browser: TestBrowser | undefined;
      let socket: WebSocket | undefined;
      let fixtureUrl: string | undefined;
      const navigations: string[] = [];
      const lateBlank = part === "followups" && width === 390;
      let cdp:
        | ((
            method: string,
            params?: object,
          ) => Promise<Record<string, unknown>>)
        | undefined;
      try {
        const build = await sharedBrowserBuild(import.meta.path, {
          entrypoints: [join(import.meta.dir, "../BoardView.browser.tsx")],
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
            "--remote-debugging-port=0",
            `--window-size=${width},${height}`,
            ...(motion.startsWith(" with reduced motion")
              ? ["--force-prefers-reduced-motion"]
              : []),
            "--enable-webgl",
            ...(await chromeRenderingFlags(chrome!)),
            "--disable-background-networking",
            "--no-first-run",
            "--no-default-browser-check",
            `--user-data-dir=${join(dir, "profile")}`,
            "about:blank",
          ],
          { stdout: "ignore", stderr: Bun.file(browserLog) },
        );
        await browser.start();
        // Headless Chrome clamps a narrow window to 500 CSS px. Set the actual
        // viewport before navigation; all setup remains in the startup deadline.
        const requested = (async () => {
          const port = await waitForChromePort(
            browser!,
            join(dir, "profile"),
            browserLog,
          );
          const targets = (await withBrowserDeadline(
            fetch(`http://127.0.0.1:${port}/json/list`).then((response) =>
              response.json(),
            ),
            "Board debugger discovery",
          )) as { type: string; webSocketDebuggerUrl: string }[];
          socket = new WebSocket(
            targets.find((target) => target.type === "page")!
              .webSocketDebuggerUrl,
          );
          await withBrowserDeadline(
            new Promise<void>((resolve, reject) => {
              socket!.onopen = () => resolve();
              socket!.onerror = () =>
                reject(new Error("Board CDP connection failed"));
            }),
            "Board CDP connection",
          );
          let id = 0;
          const pending = new Map<
            number,
            {
              resolve(value: Record<string, unknown>): void;
              reject(reason: Error): void;
            }
          >();
          socket.onmessage = (event) => {
            const response = JSON.parse(String(event.data));
            if (response.method === "Page.frameNavigated") {
              const { frame } = response.params;
              if (!frame.parentId) {
                navigations.push(frame.url);
                // Chrome's startup page can commit after our navigation and
                // replace the fixture. Restore it on that event, as the
                // render-isolation fixture does; never retry a failed journey.
                if (frame.url === "about:blank" && fixtureUrl)
                  void cdp!("Page.navigate", { url: fixtureUrl }).catch(
                    result.reject,
                  );
              }
              return;
            }
            const request = pending.get(response.id);
            if (!request) return;
            pending.delete(response.id);
            if (response.error)
              request.reject(new Error(response.error.message));
            else request.resolve(response.result);
          };
          cdp = (method, params = {}) =>
            withBrowserDeadline(
              new Promise((resolve, reject) => {
                pending.set(++id, { resolve, reject });
                socket!.send(JSON.stringify({ id, method, params }));
              }),
              `Board CDP ${method}`,
            );
          await cdp("Emulation.setDeviceMetricsOverride", {
            width,
            height,
            deviceScaleFactor: 1,
            mobile: width <= 720,
          });
          await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
          if (width <= 720)
            await cdp("Emulation.setTouchEmulationEnabled", {
              enabled: true,
              maxTouchPoints: 1,
            });
          // BOARD_SCENARIO="<name>[|<name>…]" selects focused diagnostics.
          const chosen = Bun.env.BOARD_SCENARIO || scenario;
          fixtureUrl = `${server.url.href}?mode=test&width=${width}&height=${height}${chosen ? `&scenario=${encodeURIComponent(chosen)}` : ""}`;
          await cdp("Page.enable");
          await cdp("Page.navigate", { url: fixtureUrl });
          await pageRequested.promise;
          // Reproduce the startup-page race while retaining the complete
          // phone follow-ups journey and its original deadline/assertions.
          if (lateBlank) await cdp("Page.navigate", { url: "about:blank" });
        })();
        const { failures, completed } = await waitForBrowserFixture(
          requested,
          result.promise,
          browser.exited.then(async (code) => {
            throw new Error(
              `Browser exited (${code}): ${await readFile(browserLog, "utf8")}`,
            );
          }),
          "Board browser check",
          // Each independent journey keeps the original deadline. All scenarios
          // and viewport/motion coverage remain, split at fresh-board boundaries.
          30_000,
        );
        expect(failures).toEqual([]);
        expect(completed).toEqual(
          (Bun.env.BOARD_SCENARIO || scenario).split("|"),
        );
        if (lateBlank) expect(navigations).toContain("about:blank");
        if (cdp) {
          const command = cdp;
          const writeCapture = async (filename: string) => {
            const capture = await captureScene(command, {
              view: "board",
              width,
              height,
              content: { selector: ".board-card:not(.board-note)" },
            });
            await Bun.write(filename, capture.bytes);
          };
          if (width === 1440 && height === 900 && motion === "") {
            await command("Runtime.evaluate", {
              expression: `(()=>{const s=document.createElement('style');s.id='missing-capture-content';s.textContent='.board-card{visibility:hidden!important}';document.head.append(s);})()`,
            });
            const missing = join(dir, "missing-content.png");
            let failure = "";
            try {
              await writeCapture(missing);
            } catch (error) {
              failure = String(error);
            } finally {
              await command("Runtime.evaluate", {
                expression:
                  "document.getElementById('missing-capture-content').remove()",
              });
            }
            expect(failure).toContain("Capture expected content missing");
            expect(existsSync(missing)).toBe(false);
          }
          if (Bun.env.BOARD_CAPTURE_DIR) {
            await mkdir(Bun.env.BOARD_CAPTURE_DIR, { recursive: true });
            await command("Runtime.evaluate", {
              expression:
                "document.querySelector('.board-tray button[aria-label=Close]')?.click()",
            });
            await writeCapture(
              join(
                Bun.env.BOARD_CAPTURE_DIR,
                `board-work-${width}x${height}${motion.startsWith(" with reduced motion") ? "-reduced" : ""}${motion.includes(" (") ? `-${motion.split(" (")[1]!.replace(")", "")}` : ""}.png`,
              ),
            );
          }
        }
      } catch (error) {
        const detail = await cdp?.("Runtime.evaluate", {
          expression:
            "JSON.stringify({progress: window.__boardTestProgress, url: location.href, ready: document.readyState})",
          returnByValue: true,
        }).catch(() => undefined);
        throw new Error(
          `${error}; state=${JSON.stringify(detail?.result)}; navigations=${JSON.stringify(navigations)}`,
          { cause: error },
        );
      } finally {
        socket?.close();
        await stopChrome(browser);
        server.stop(true);
        await rm(dir, { recursive: true, force: true });
      }
    },
    45_000 + BROWSER_STARTUP_TIMEOUT_MS,
  );
}
