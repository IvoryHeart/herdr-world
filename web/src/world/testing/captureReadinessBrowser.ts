import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm, readFile, mkdir, readdir } from "node:fs/promises";
import { tmpdir, loadavg } from "node:os";
import { join, basename } from "node:path";
import {
  BROWSER_STARTUP_TIMEOUT_MS,
  stopChrome,
  waitForChromePort,
  withBrowserDeadline,
} from "../../browserChrome";
import { chromeRenderingFlags } from "./chromeRendering";
import { connectCapture } from "./connectCapture";
import { captureScene, resizeCapture } from "./captureScene";
import { captureResumeViewports } from "./resumeVisualCapture";
import { sharedBrowserBuild } from "./sharedBrowserBuild";

import { CAPTURE_CASES } from "./captureCases";
import { captureStarted } from "./captureStarted";

export function registerCaptureReadinessTests(
  family: keyof typeof CAPTURE_CASES = "assets",
) {
  const chrome =
    Bun.env.CHROME_BIN || Bun.which("google-chrome") || Bun.which("chromium");
  // A case Bun stops at its timeout never reaches its own catch: name the
  // phase it was in (#1750).
  let unfinished: (() => string) | null = null;
  afterEach(() => {
    if (unfinished)
      console.error(`capture readiness stopped in ${unfinished()}`);
    unfinished = null;
  });
  test.skipIf(!chrome).each(CAPTURE_CASES[family])(
    "capture readiness (%s): controlled assets, resize/view fences and negative controls",
    async (scenario) => {
      const dir = await mkdtemp(join(tmpdir(), "capture-readiness-"));
      const assets = new Map<string, Blob>();
      const mounted = Promise.withResolvers<{
        view?: string;
        error?: string;
      }>();
      const started = captureStarted();
      const image = Promise.withResolvers<void>(),
        font = Promise.withResolvers<void>();
      const requestedImage = Promise.withResolvers<void>(),
        requestedFont = Promise.withResolvers<void>();
      const never = Promise.withResolvers<void>();
      const unexpectedServices: string[] = [];
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          const path = new URL(request.url).pathname;
          if (path.startsWith("/api/")) {
            unexpectedServices.push(path);
            return new Response("Unplanned fixture service read", {
              status: 500,
            });
          }
          if (path === "/mounted") {
            mounted.resolve(await request.json());
            return new Response(null, { status: 204 });
          }
          if (path === "/waiting") {
            started.observe((await request.json()).id);
            return new Response(null, { status: 204 });
          }
          if (path === "/herdr-world-logo.svg")
            return new Response(
              Bun.file(
                join(import.meta.dir, "../../../public/herdr-world-logo.svg"),
              ),
            );
          if (assets.has(path)) return new Response(assets.get(path));
          if (path === "/")
            return new Response(
              '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/CaptureReadiness.browser.css"><div id="root" style="position:fixed;inset:0;display:flex;flex-direction:column"></div><script type="module" src="/CaptureReadiness.browser.js"></script>',
              { headers: { "Content-Type": "text/html" } },
            );
          return new Response("Not found", { status: 404 });
        },
      });
      let child: TestBrowser | undefined;
      let connection: Awaited<ReturnType<typeof connectCapture>> | undefined;
      let phase = "startup";
      unfinished = () => `${scenario} ${phase}`;
      const networkFailures: unknown[] = [];
      const resourceEvents: string[] = [];
      try {
        const build = await sharedBrowserBuild(import.meta.path, {
          entrypoints: [join(import.meta.dir, "CaptureReadiness.browser.tsx")],
          outdir: dir,
          target: "browser",
          plugins: [
            {
              name: "raw-svg",
              setup(builder) {
                builder.onResolve({ filter: /\?raw$/ }, (args) => ({
                  path: Bun.resolveSync(
                    args.path.slice(0, -4),
                    args.resolveDir,
                  ),
                  namespace: "raw",
                }));
                builder.onLoad(
                  { filter: /.*/, namespace: "raw" },
                  async (args) => ({
                    contents: await readFile(args.path, "utf8"),
                    loader: "text",
                  }),
                );
              },
            },
          ],
        });
        expect(build.success).toBe(true);
        for (const output of build.outputs)
          assets.set(`/${basename(output.path)}`, output);
        const log = join(dir, "chrome.log"),
          profile = join(dir, "profile");
        child = await launchTestBrowser(
          [
            chrome!,
            "--headless=new",
            "--remote-debugging-port=0",
            "--no-first-run",
            "--no-default-browser-check",
            `--user-data-dir=${profile}`,
            ...(await chromeRenderingFlags(chrome!)),
            server.url.href,
          ],
          { stdout: "ignore", stderr: Bun.file(log) },
          // Keep other software-rendered Town scenes outside the bounded
          // readiness/screenshot window; admission waits on the shared queue.
          { exclusive: true },
        );
        await child.start();
        const port = await waitForChromePort(child, profile, log);
        connection = await connectCapture(port);
        const command = connection.command;
        connection.on(
          "Network.loadingFailed",
          ({ errorText, canceled, type }) => {
            networkFailures.push({ errorText, canceled, type });
          },
        );
        await command("Network.enable");
        // Deliberately held resources belong to the fixture, not an HTTP
        // server's idle timer. Chrome still decodes and paints the real bytes.
        const resourceErrors: string[] = [];
        connection.on("Fetch.requestPaused", (request) => {
          void (async () => {
            const path = new URL(request.request.url).pathname;
            resourceEvents.push(`paused ${path}`);
            let body: string;
            let contentType: string;
            if (path === "/held-font") {
              requestedFont.resolve();
              await font.promise;
              body = (
                await readFile(
                  join(import.meta.dir, "town-golden/fonts/sans-400.woff2"),
                )
              ).toString("base64");
              contentType = "font/woff2";
            } else {
              if (path === "/held-image") {
                requestedImage.resolve();
                await image.promise;
              } else await never.promise;
              body = Buffer.from(
                '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="blue"/></svg>',
              ).toString("base64");
              contentType = "image/svg+xml";
            }
            await command("Fetch.fulfillRequest", {
              requestId: request.requestId,
              responseCode: 200,
              responseHeaders: [{ name: "Content-Type", value: contentType }],
              body,
            });
            resourceEvents.push(`fulfilled ${path}`);
          })().catch((error) => resourceErrors.push(String(error)));
        });
        await command("Fetch.enable", {
          patterns: ["held-image", "held-font", "never-image"].map((name) => ({
            urlPattern: `*/${name}`,
            requestStage: "Request",
          })),
        });
        const evaluate = async (expression: string) => {
          const r = await command("Runtime.evaluate", {
            expression,
            awaitPromise: true,
            returnByValue: true,
          });
          if (r.exceptionDetails)
            throw new Error(r.exceptionDetails.exception?.description);
          return r.result.value;
        };
        const startup = await withBrowserDeadline(
          mounted.promise,
          "capture fixture mounted",
          30000,
        );
        if (startup.error)
          throw new Error(`Capture fixture startup: ${startup.error}`);
        expect(startup.view).toBe("town");
        phase = "initial captures";
        await evaluate(
          `(()=>{const c=window.__HERDR_WORLD_CAPTURE__,wait=c.wait.bind(c);window.__captureWaitSequence=0;c.wait=(o)=>{const p=wait(o);void fetch('/waiting',{method:'POST',body:JSON.stringify({id:++window.__captureWaitSequence})});return p;};})()`,
        );
        await resizeCapture(command, 1512, 982);
        let current: Awaited<ReturnType<typeof captureScene>>;
        let resized: Awaited<ReturnType<typeof captureScene>>;
        if (scenario === "assets") {
          const waiting = started.expect(1);
          await evaluate(
            "captureFixture.asset('held-image');captureFixture.font()",
          );
          await Promise.all([requestedImage.promise, requestedFont.promise]);
          let screenshots = 0;
          const tracked = async (
            method: string,
            params?: Record<string, unknown>,
          ) => {
            if (method === "Page.captureScreenshot") screenshots++;
            return command(method, params);
          };
          const slow = captureScene(tracked, {
            view: "town",
            // The first capture includes cold renderer setup on shared CI CPUs.
            timeoutMs: BROWSER_STARTUP_TIMEOUT_MS,
            width: 1512,
            height: 982,
            content: { selector: "canvas[data-office-canvas]" },
          });
          await withBrowserDeadline(waiting, "capture wait begins");
          expect(screenshots).toBe(0);
          expect(
            await evaluate(
              "document.documentElement.dataset.worldDrawn ?? null",
            ),
          ).toBeNull();
          image.resolve();
          font.resolve();
          current = await slow;
          expect(current.receipt.view).toBe("town");
          expect(current.sanity.foreground).toBeGreaterThan(0.02);
          const old = current.receipt;
          await resizeCapture(command, 1280, 1440);
          expect(
            await evaluate(
              `window.__HERDR_WORLD_CAPTURE__.matches(${JSON.stringify(old)})`,
            ),
          ).toBe(false);
          resized = await captureScene(command, {
            view: "town",
            width: 1280,
            height: 1440,
          });
          expect(resized.receipt.revision).toBeGreaterThan(old.revision);
        } else {
          current = await captureScene(command, {
            view: "town",
            // The first capture includes cold renderer setup on shared CI CPUs.
            timeoutMs: BROWSER_STARTUP_TIMEOUT_MS,
            width: 1512,
            height: 982,
            content: { selector: "canvas[data-office-canvas]" },
          });
          await resizeCapture(command, 1280, 1440);
          resized = await captureScene(command, {
            view: "town",
            width: 1280,
            height: 1440,
          });
        }
        if (scenario === "materialization") {
          // Exhaust the per-frame work budget after the scene has been baked.
          // Budget exhaustion alone must not invent pending materialization.
          await evaluate("captureFixture.exhaustMaterializationBudget(true)");
          try {
            const loaded = await captureScene(command, {
              view: "town",
              width: 1280,
              height: 1440,
              timeoutMs: 5000,
              content: { selector: "canvas[data-office-canvas]" },
            });
            expect(loaded.receipt.revision).toBe(resized.receipt.revision);
            expect(loaded.sanity.foreground).toBeGreaterThan(0.02);
          } finally {
            await evaluate(
              "captureFixture.exhaustMaterializationBudget(false)",
            );
          }
          // Request-driven captures: all five sizes, the same synthetic topology.
          if (Bun.env.WORLD_CAPTURE_EVIDENCE_DIR)
            await captureResumeViewports(
              port,
              Bun.env.WORLD_CAPTURE_EVIDENCE_DIR,
              "town",
              { content: { selector: "canvas[data-office-canvas]" } },
            );
        }
        // A resize receipt covers the final camera/topology and its HUD,
        // rather than an intermediate materialized frame of that flight.
        expect(
          await evaluate(`(() => {
          const renderer = window.__HERDR_TOWN_RENDERER__;
          return !renderer?.flying && !renderer?.transitioning;
        })()`),
        ).toBe(true);
        if (scenario === "board" || scenario === "desk") {
          await evaluate("captureFixture.retainHiddenTown()");
          for (const view of [scenario] as const) {
            await evaluate(`captureFixture.mount(${JSON.stringify(view)})`);
            await resizeCapture(command, 1280, 1440);
            const size = { width: 1280, height: 1440 };
            const frame = await captureScene(command, {
              view: view as "board" | "desk",
              ...size,
            });
            expect(frame.receipt.view).toBe(view);
            let hidden = "";
            try {
              await captureScene(command, { view: "town", ...size });
            } catch (e) {
              hidden = String(e);
            }
            expect(hidden).toContain("found 0");
            expect(
              await evaluate(
                `window.__HERDR_WORLD_CAPTURE__.matches(${JSON.stringify(resized.receipt)})`,
              ),
            ).toBe(false);
            if (Bun.env.WORLD_CAPTURE_EVIDENCE_DIR)
              await captureResumeViewports(
                port,
                Bun.env.WORLD_CAPTURE_EVIDENCE_DIR,
                view,
                {
                  content: {
                    selector:
                      view === "board" ? ".board-workspace" : ".desk-card",
                  },
                },
              );
            await evaluate(
              `captureFixture.mount(${JSON.stringify(view)},true)`,
            );
            await resizeCapture(command, 1280, 1440);
            const dimensions = { width: 1280, height: 1440 };
            expect(
              (
                await captureScene(command, {
                  view: view as "board" | "desk",
                  ...dimensions,
                })
              ).receipt.view,
            ).toBe(view);
            let missing = "";
            try {
              await captureScene(command, {
                view: view as "board" | "desk",
                ...dimensions,
                content: { selector: ".does-not-exist" },
              });
            } catch (e) {
              missing = String(e);
            }
            expect(missing).toContain("expected content missing");
          }
        }
        if (scenario === "clock") {
          let advanced = "";
          try {
            await captureScene(
              async (method, params) => {
                const reply = await command(method, params);
                if (method === "Page.captureScreenshot")
                  await evaluate("captureFixture.retireAfter(30_000)");
                return reply;
              },
              { view: "town", width: 1280, height: 1440 },
            );
          } catch (error) {
            advanced = String(error);
          }
          expect(advanced).toContain("revision changed during screenshot");
        }
        if (scenario === "background") {
          await evaluate("captureFixture.mount('desk')");
          // A uniform output with a nominal DOM element must still fail sanity.
          await evaluate(
            `(()=>{const s=document.createElement('style');s.id='blank-control';s.textContent='.desk>*{visibility:hidden}.desk{background:#fff!important}';document.head.append(s);const el=document.createElement('div');el.className='capture-expected';el.style.cssText='visibility:visible;position:absolute;width:2px;height:2px';document.querySelector('.desk').append(el);})()`,
          );
          const blankSize = await evaluate(
            "({width:innerWidth,height:innerHeight})",
          );
          let background = "";
          try {
            await captureScene(command, {
              view: "desk",
              ...blankSize,
              content: { selector: ".capture-expected" },
            });
          } catch (e) {
            background = String(e);
          }
          expect(background).toContain("predominantly background");
          await evaluate(
            "document.getElementById('blank-control').remove();captureFixture.mount('town')",
          );
        }
        if (scenario === "revision") {
          const blankSize = await evaluate(
            "({width:innerWidth,height:innerHeight})",
          );
          let changed = "";
          try {
            await captureScene(
              async (method, params) => {
                const reply = await command(method, params);
                if (method === "Page.captureScreenshot")
                  await evaluate("captureFixture.mount('desk')");
                return reply;
              },
              { view: "town", ...blankSize },
            );
          } catch (e) {
            changed = String(e);
          }
          expect(changed).toContain("revision changed during screenshot");
        }
        if (scenario === "recovery") {
          phase = "unresolved image deadline";
          await evaluate(
            "captureFixture.mount('town');captureFixture.asset('never-image')",
          );
          const dimensions = await evaluate(
            "({width:innerWidth,height:innerHeight})",
          );
          let failed = "";
          try {
            await captureScene(command, {
              view: "town",
              ...dimensions,
              timeoutMs: 100,
            });
          } catch (e) {
            failed = String(e);
          }
          expect(failed).toContain("stage=assets");
          phase = "unresolved image artifact rejection";
          const failedDir = join(dir, "failed-capture");
          let neverArtifact = "";
          try {
            await captureResumeViewports(port, failedDir, "never", {
              timeoutMs: 100,
            });
          } catch (e) {
            neverArtifact = String(e);
          }
          expect(neverArtifact).toContain("stage=assets");
          expect(await readdir(failedDir)).toEqual([]);
          phase = "replacement viewport";
          // Recover on the same mounted owner without releasing /never-image.
          await resizeCapture(command, dimensions.width, dimensions.height);
          const ownerBeforeRemoval = await evaluate(
            "document.querySelector('#root .town-shell').dataset.worldCaptureOwner",
          );
          const waiting = started.expect(
            await evaluate("window.__captureWaitSequence + 1"),
          );
          const recovering = captureScene(command, {
            view: "town",
            ...dimensions,
            content: { selector: "canvas[data-office-canvas]" },
          }).then(
            (capture) => ({ capture }),
            (error: unknown) => ({ error }),
          );
          phase = "replacement wait begins";
          await withBrowserDeadline(
            waiting,
            "replacement capture waits on obsolete image",
          );
          phase = "remove obsolete asset";
          await evaluate("captureFixture.removeAssets()");
          phase = "replacement draw";
          const result = await recovering;
          if ("error" in result) throw result.error;
          const replacement = result.capture;
          expect(String(replacement.receipt.owner)).toBe(ownerBeforeRemoval);
          expect(replacement.sanity.foreground).toBeGreaterThan(0.02);
          const nextCapture = await captureScene(command, {
            view: "town",
            ...dimensions,
            content: { selector: "canvas[data-office-canvas]" },
          });
          expect(nextCapture.receipt.owner).toBe(replacement.receipt.owner);
          if (Bun.env.WORLD_CAPTURE_EVIDENCE_DIR) {
            await mkdir(Bun.env.WORLD_CAPTURE_EVIDENCE_DIR, {
              recursive: true,
            });
            await Bun.write(
              join(Bun.env.WORLD_CAPTURE_EVIDENCE_DIR, "controls.json"),
              JSON.stringify(
                {
                  controlledDelay:
                    "image and font held until capture pending with no marker or screenshot",
                  slow: current.receipt,
                  resize: resized.receipt,
                  neverReady: failed,
                  replacementAfterNeverReady: replacement.receipt,
                  obsoleteImageReleasedBeforeReplacement: false,
                  loadAverage: loadavg(),
                },
                null,
                2,
              ),
            );
          }
        }
        expect(
          await evaluate(
            "captureFixture.serviceCalls().filter((method) => !['world.asks.get', 'world.bin.list', 'world.usage.get', 'world.usage.analytics', 'world.ask.deliveries.get', 'world.apartments.list', 'world.focus.get', 'world.desk.get', 'world.profiles.get'].includes(method))",
          ),
        ).toEqual([]);
        expect(unexpectedServices).toEqual([]);
        expect(resourceErrors).toEqual([]);
        unfinished = null;
      } catch (error) {
        unfinished = null;
        throw new Error(
          `${scenario} ${phase}: ${String(error)}; resources=${JSON.stringify(resourceEvents)}; network=${JSON.stringify(networkFailures)}`,
          { cause: error },
        );
      } finally {
        image.resolve();
        font.resolve();
        never.resolve();
        connection?.close();
        await stopChrome(child);
        server.stop(true);
        await rm(dir, { recursive: true, force: true });
      }
    },
    90000,
  );
}
