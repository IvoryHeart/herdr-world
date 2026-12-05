import { sharedBrowserBuild } from "./world/testing/sharedBrowserBuild";
import { waitForPage } from "./world/testing/browserEvents";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../scripts/testing/browser-session";
import { build as viteBuild } from "vite";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { assetUrlImports } from "./world/testing/assetUrlImports";
import {
  stopChrome,
  waitForChromePort,
  withBrowserDeadline,
} from "./browserChrome";

const chrome =
  Bun.env.CHROME_BIN ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : Bun.which("google-chrome") || Bun.which("chromium"));

test.skipIf(!chrome).concurrent.each([
  [1300, 1, "uiScale", 800, 100],
  [500, 1.25, "uiScale", 800, 100],
  [1300, 1, "paneJump", 800, 100],
  [390, 1, "paneJump", 800, 100],
  [390, 1, "updateNotification", 844, 100],
  [1512, 1, "updateNotification", 982, 100],
  [1280, 1, "updateNotification", 1440, 100],
  [2560, 1, "updateNotification", 1440, 100],
  [1440, 1, "updateNotification", 2560, 100],
  [1300, 1, "taskPush", 800, 100],
  [390, 1, "taskPush", 800, 100],
  [1300, 1, "connectionProfiles", 800, 100],
  [390, 1, "connectionProfiles", 800, 100],
  [390, 1, "connectionProfiles", 844, 100],
  [1512, 1, "connectionProfiles", 982, 100],
  [1280, 1, "connectionProfiles", 1440, 100],
  [2560, 1, "connectionProfiles", 1440, 100],
  [1440, 1, "connectionProfiles", 2560, 100],
  [1300, 1, "configuration", 800, 100],
  [390, 1.25, "configuration", 800, 100],
  [320, 1.5, "configuration", 800, 100],
  [320, 1.5, "configuration", 800, 150],
  [740, 1, "configuration", 360, 100],
  [1300, 1, "terminalLoading", 800, 100],
  [1300, 1, "terminalHiddenAttach", 800, 100],
  [1512, 1, "terminalKeyboard", 982, 100],
  [390, 1, "terminalKeyboard", 844, 100],
  [1300, 1, "terminalLinks", 800, 100],
  [500, 1.25, "terminalLinks", 800, 100],
  [390, 1, "terminalLinks", 800, 100],
  [320, 1.5, "terminalLinks", 800, 100],
  [1512, 1, "terminalLinksTown", 982, 100],
  [1280, 1, "terminalLinksTown", 1440, 100],
  [390, 1, "terminalLinksTown", 844, 100],
  [2560, 1, "terminalLinksBoard", 1440, 100],
  [1440, 1, "terminalLinksBoard", 2560, 100],
  [390, 1, "terminalLinksBoard", 844, 100],
  [1300, 1, "terminalLinkProvider", 800, 100],
  [1300, 1, "diffViewer", 800, 100],
  [390, 1, "diffViewer", 800, 100],
  [390, 1, "systemBack", 800, 100],
])(
  "browser interactions preserve layout and input (width %d, DPR %d, %s, height %d, UI %d%%)",
  async (width, deviceScale, fixture, height, scale) => {
    const surface =
      fixture === "terminalLinksTown"
        ? "town"
        : fixture === "terminalLinksBoard"
          ? "board"
          : null;
    const entry = surface ? "terminalLinks" : fixture;
    const menuOnly =
      fixture === "configuration" && (height < 800 || scale > 100);
    const viewportSmoke =
      width === 320 &&
      (fixture === "terminalLinks" ||
        (fixture === "configuration" && !menuOnly));
    const dir = await mkdtemp(join(tmpdir(), "ui-scale-test-"));
    const { promise, resolve } = Promise.withResolvers<unknown>();
    const assets = new Map<string, Blob>();
    const heldChunks = new Map<
      string,
      ReturnType<typeof Promise.withResolvers<void>>
    >();
    // The page's progress as this process sees it: each trusted input it asks
    // for, and its request for each held dialog's chunk (#1750).
    let pageInput = Promise.withResolvers<void>();
    const chunkRequests = new Map<
      string,
      ReturnType<typeof Promise.withResolvers<void>>
    >();
    let cdp: (method: string, params?: Record<string, unknown>) => Promise<any>;
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (
          path === "/capture/update-notification" &&
          request.method === "POST"
        ) {
          if (Bun.env.WORLD_UPDATE_CAPTURE_DIR) {
            const shot = await cdp("Page.captureScreenshot", { format: "png" });
            await Bun.write(
              join(
                Bun.env.WORLD_UPDATE_CAPTURE_DIR,
                `${new URL(request.url).searchParams.get("state") === "blocked" ? "blocked-" : ""}${width}x${height}.png`,
              ),
              Buffer.from(shot.data, "base64"),
            );
          }
          return new Response("ok");
        }
        if (path === "/result" && request.method === "POST") {
          resolve(await request.json());
          return new Response("ok");
        }
        if (
          path === "/capture/connection-version" &&
          request.method === "POST"
        ) {
          if (Bun.env.WORLD_CONNECTION_CAPTURE_DIR) {
            const image = await cdp("Page.captureScreenshot", {
              format: "webp",
            });
            await Bun.write(
              join(
                Bun.env.WORLD_CONNECTION_CAPTURE_DIR,
                `${width}x${height}.webp`,
              ),
              Buffer.from(image.data, "base64"),
            );
          }
          return new Response("ok");
        }
        if (path === "/capture/terminal-links" && request.method === "POST") {
          const directory = Bun.env.WORLD_TERMINAL_LINK_CAPTURE_DIR;
          if (directory && surface) {
            const image = await cdp("Page.captureScreenshot", {
              format: "png",
            });
            await Bun.write(
              join(directory, `${surface}-${width}x${height}.png`),
              Buffer.from(image.data, "base64"),
            );
          }
          return new Response("ok");
        }
        if (path === "/input" && request.method === "POST") {
          const { method, params } = await request.json();
          await cdp(method, params);
          pageInput.resolve();
          pageInput = Promise.withResolvers<void>();
          return new Response("ok");
        }
        if (
          fixture === "updateNotification" &&
          path === "/herdr-world-logo.svg"
        )
          return new Response(
            Bun.file(join(import.meta.dir, "../public/herdr-world-logo.svg")),
          );
        const asset = assets.get(path);
        if (asset) {
          chunkRequests.get(path)?.resolve();
          await heldChunks.get(path)?.promise;
          return new Response(asset);
        }
        if (path === "/")
          return new Response(
            `<head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/${entry}.browser.css"></head><body><script type="module" src="/${entry}.browser.js"></script></body>`,
            { headers: { "Content-Type": "text/html" } },
          );
        return new Response("Not found", { status: 404 });
      },
    });
    let child: TestBrowser | undefined;
    let socket: WebSocket | undefined;
    try {
      if (fixture === "diffViewer") {
        // Exercise the production aliases and real diff worker, which Bun's
        // fixture bundler cannot resolve from new URL(..., import.meta.url).
        await viteBuild({
          root: join(import.meta.dir, ".."),
          configFile: join(import.meta.dir, "../vite.config.ts"),
          logLevel: "silent",
          build: {
            outDir: dir,
            manifest: false,
            rolldownOptions: {
              input: join(import.meta.dir, "diffViewer.browser.tsx"),
              // A standalone fixture has a different eager graph from the app.
              onLog(level, log, handler) {
                handler(level, log);
              },
              output: {
                entryFileNames: "[name].js",
                assetFileNames: "[name][extname]",
              },
            },
          },
        });
        for await (const path of new Bun.Glob("**/*").scan(dir))
          assets.set(`/${path}`, Bun.file(join(dir, path)));
      } else {
        const build = await sharedBrowserBuild(import.meta.path, {
          entrypoints: [
            join(
              import.meta.dir,
              `${entry}.browser.${fixture === "terminalLinkProvider" ? "ts" : "tsx"}`,
            ),
          ],
          outdir: dir,
          target: "browser",
          splitting: true,
          plugins: [
            assetUrlImports,
            {
              name: "vite-raw-test-assets",
              setup(build) {
                build.onResolve({ filter: /\?raw$/ }, (args) => ({
                  path: Bun.resolveSync(
                    args.path.slice(0, -4),
                    args.resolveDir,
                  ),
                  namespace: "raw-text",
                }));
                build.onLoad(
                  { filter: /.*/, namespace: "raw-text" },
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
        for (const asset of build.outputs) {
          const path = `/${basename(asset.path)}`;
          assets.set(path, asset);
          if (
            fixture === "configuration" &&
            !menuOnly &&
            !viewportSmoke &&
            asset.kind === "chunk" &&
            /function (SettingsHome|MobileLayoutDialog)\(/.test(
              await asset.text(),
            )
          ) {
            heldChunks.set(path, Promise.withResolvers<void>());
            chunkRequests.set(path, Promise.withResolvers<void>());
          }
        }
      }
      const errorOutput = join(dir, "browser.log");
      child = await launchTestBrowser(
        [
          chrome!,
          "--headless",
          "--disable-gpu",
          "--remote-debugging-port=0",
          "--window-size=500,800",
          "--no-first-run",
          "--no-default-browser-check",
          // Temporary test profiles must not wait on the desktop credential store.
          "--password-store=basic",
          `--user-data-dir=${join(dir, "profile")}`,
          "about:blank",
        ],
        { stdout: "ignore", stderr: Bun.file(errorOutput) },
      );
      await child.start();
      const port = await waitForChromePort(
        child,
        join(dir, "profile"),
        errorOutput,
      );
      const targets = (await withBrowserDeadline(
        fetch(`http://127.0.0.1:${port}/json/list`, {
          signal: AbortSignal.timeout(10_000),
        }).then((response) => response.json()),
        "Chrome debugger discovery",
      )) as { type: string; webSocketDebuggerUrl: string }[];
      socket = new WebSocket(
        targets.find((target) => target.type === "page")!.webSocketDebuggerUrl,
      );
      await withBrowserDeadline(
        new Promise<void>((resolve, reject) => {
          socket!.onopen = () => resolve();
          socket!.onerror = () => reject(new Error("CDP connection failed"));
          socket!.onclose = () => reject(new Error("CDP connection closed"));
        }),
        "CDP connection",
      );
      let id = 0;
      const pending = new Map<
        number,
        { resolve: (value: any) => void; reject: (error: Error) => void }
      >();
      socket.onclose = socket.onerror = () => {
        for (const request of pending.values())
          request.reject(new Error("CDP connection closed"));
        pending.clear();
      };
      socket.onmessage = (event) => {
        const response = JSON.parse(String(event.data));
        const request = pending.get(response.id);
        if (!request) return;
        pending.delete(response.id);
        if (response.error)
          request.reject(new Error(JSON.stringify(response.error)));
        else request.resolve(response.result);
      };
      cdp = (method, params = {}) => {
        const requestId = ++id;
        return withBrowserDeadline(
          new Promise((resolve, reject) => {
            pending.set(requestId, { resolve, reject });
            socket!.send(JSON.stringify({ id: requestId, method, params }));
          }),
          `CDP ${method}${params.expression ? `: ${String(params.expression).slice(0, 180)}` : ""}`,
          params.awaitPromise ? 25_000 : undefined,
        ).finally(() => pending.delete(requestId));
      };
      const evaluate = async (expression: string) => {
        const result = await cdp("Runtime.evaluate", {
          expression,
          returnByValue: true,
          awaitPromise: true,
        });
        if (result.exceptionDetails)
          throw new Error(JSON.stringify(result.exceptionDetails));
        return result.result.value;
      };
      // Where the page stands when a wait expires.
      const pageState = () =>
        evaluate(`({
          ready: document.readyState,
          visible: document.visibilityState,
          focused: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName,
          dialogs: [...document.querySelectorAll('[role="dialog"]')].map((dialog) => dialog.getAttribute("aria-label")),
          menu: !!document.getElementById("herdr-world-config-menu"),
        })`).catch((error: Error) => error.message);
      // A page that already posted its result (an earlier step failed) can
      // never meet the condition: say so with its failures (#1750).
      const waitFor = async (expression: string) => {
        const finished = await Promise.race([
          waitForPage(cdp, expression).then(
            () => null,
            async (error: Error) => {
              throw new Error(
                `${error.message.split(": {")[0]} (page: ${JSON.stringify(await pageState())})`,
              );
            },
          ),
          promise.then((failures) => ({ failures })),
        ]);
        if (finished)
          throw new Error(
            `The page finished before ${expression}: ${JSON.stringify(finished.failures)}`,
          );
      };
      // Before it opens a held dialog, and before it posts its result, the
      // page runs its own checks: as many trusted inputs as they need, each a
      // round trip through this process and CDP. A loaded machine spaces
      // them out, so the limit counts from the page's latest input: a page
      // that stops asking for input has stalled, and says where (#1750).
      const untilPage = async <T>(
        event: Promise<T>,
        what: string,
        limitMs: number,
      ): Promise<T> => {
        for (;;) {
          const next = await withBrowserDeadline(
            Promise.race([
              event.then((value) => ({ value })),
              pageInput.promise.then(() => null),
            ]),
            `${what}, with no input from the page,`,
            limitMs,
          ).catch(async (error: Error) => {
            throw new Error(
              `${error.message} (page: ${JSON.stringify(await pageState())})`,
            );
          });
          if (next) return next.value;
        }
      };
      // The page asks for a held dialog's chunk when it opens that dialog.
      const dialogRequested = async (name: string) => {
        for (const [path, requested] of chunkRequests) {
          if (!(await assets.get(path)!.text()).includes(`function ${name}(`))
            continue;
          const finished = await untilPage(
            Promise.race([
              requested.promise.then(() => null),
              promise.then((failures) => ({ failures })),
            ]),
            `Waiting for the page to open ${name}`,
            20_000,
          );
          if (finished)
            throw new Error(
              `The page finished before it opened ${name}: ${JSON.stringify(finished.failures)}`,
            );
          return;
        }
        throw new Error(`No held chunk defines ${name}`);
      };
      const key = async (value: string, code: number, shift = false) => {
        for (const type of ["keyDown", "keyUp"])
          await cdp("Input.dispatchKeyEvent", {
            type,
            key: value,
            windowsVirtualKeyCode: code,
            modifiers: shift ? 8 : 0,
          });
      };
      await cdp("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: deviceScale,
        mobile: entry === "terminalLinks" && width < 400,
      });
      if (
        (entry === "terminalLinks" && width < 400) ||
        (fixture === "configuration" && width <= 768)
      )
        await cdp("Emulation.setTouchEmulationEnabled", {
          enabled: true,
          maxTouchPoints: 5,
        });
      const url = new URL(server.url);
      if (surface) url.searchParams.set("surface", surface);
      if (menuOnly) {
        url.searchParams.set("menuOnly", "1");
        url.searchParams.set("scale", String(scale));
      }
      if (viewportSmoke) url.searchParams.set("viewportSmoke", "1");
      await cdp("Page.navigate", { url: url.href });
      // Navigation can acknowledge before the new document's viewport is parsed.
      await waitFor(
        `location.href === ${JSON.stringify(url.href)} && document.readyState !== "loading"`,
      );
      expect(await evaluate("innerWidth")).toBe(width);
      if (fixture === "configuration" && !menuOnly && !viewportSmoke) {
        expect(heldChunks.size).toBe(2);
        for (const detail of [false, true]) {
          const selector = '[aria-label="Loading Settings"]';
          await dialogRequested(detail ? "MobileLayoutDialog" : "SettingsHome");
          await waitFor(`!!document.querySelector('${selector}')`);
          await waitFor(
            `document.querySelector('${selector}').contains(document.activeElement)`,
          );
          await key("Tab", 9);
          expect(
            await evaluate(
              `document.querySelector('${selector}').contains(document.activeElement)`,
            ),
          ).toBe(true);
          await key("Tab", 9, true);
          expect(
            await evaluate(
              `document.querySelector('${selector}').contains(document.activeElement)`,
            ),
          ).toBe(true);
          await key("Escape", 27);
          await waitFor(`!document.querySelector('${selector}')`);
          if (detail) {
            await waitFor(
              'document.activeElement.getAttribute("aria-label") === "Open Layout"',
            );
            await evaluate('configurationTest.click("Open Layout")');
          } else {
            await waitFor(
              'document.activeElement.getAttribute("aria-label") === "Menu"',
            );
            await evaluate(
              'configurationTest.click("Menu"); configurationTest.click("Settings")',
            );
          }
          await waitFor(`!!document.querySelector('${selector}')`);
          const raceDismissal = width === 390;
          if (raceDismissal) {
            await evaluate("configurationTest.loadingRace = true");
            await evaluate(
              `Promise.all(document.querySelector('${selector}').getAnimations().map(a => a.finished))`,
            );
            const { x, y } = await evaluate(`(() => {
              const r = document.querySelector('${selector} .mobile-sheet-handle').getBoundingClientRect();
              return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
            })()`);
            await cdp("Input.dispatchTouchEvent", {
              type: "touchStart",
              touchPoints: [{ x, y }],
            });
            for (let step = 1; step <= 4; step++) {
              await cdp("Input.dispatchTouchEvent", {
                type: "touchMove",
                touchPoints: [{ x, y: y + step * 16 }],
              });
              await evaluate(
                "new Promise(resolve => window.__herdrTestFrame(() => window.__herdrTestFrame(resolve)))",
              );
            }
            await cdp("Input.dispatchTouchEvent", {
              type: "touchEnd",
              touchPoints: [],
            });
            // Hold the accepted exit open until lazy resolution replaces its fallback.
            expect(
              await evaluate(`(() => {
              const exit = document.querySelector('${selector}').getAnimations().find(a => a.constructor.name === 'Animation');
              exit?.pause();
              return !!exit;
            })()`),
            ).toBe(true);
          }
          // Release the requested dialog only; its nested editor remains delayed.
          for (const [path, gate] of heldChunks) {
            const source = await assets.get(path)!.text();
            if (
              source.includes(
                `function ${detail ? "MobileLayoutDialog" : "SettingsHome"}(`,
              )
            ) {
              gate.resolve();
              heldChunks.delete(path);
              break;
            }
          }
          await waitFor(`!document.querySelector('${selector}')`);
          if (raceDismissal) {
            const loadedSelector = detail
              ? '[aria-label="Layout Preferences"]'
              : ".settings-home";
            await waitFor(`!document.querySelector('${loadedSelector}')`);
            await waitFor(
              detail
                ? 'document.activeElement.getAttribute("aria-label") === "Open Layout"'
                : 'document.activeElement.getAttribute("aria-label") === "Menu"',
            );
            await evaluate(
              detail
                ? 'configurationTest.click("Open Layout")'
                : 'configurationTest.click("Menu"); configurationTest.click("Settings")',
            );
            await waitFor(`!!document.querySelector('${loadedSelector}')`);
            await evaluate("configurationTest.loadingRace = false");
          }
        }
      }
      const failures = await Promise.race([
        untilPage(
          promise,
          "Browser regression checks",
          entry === "terminalLinks" && width < 400 ? 40000 : 30000,
        ),
        child.exited.then(async (code) => {
          throw new Error(
            `Browser exited (${code}): ${await readFile(errorOutput, "utf8")}`,
          );
        }),
      ]);
      expect(failures).toEqual([]);
    } finally {
      for (const gate of heldChunks.values()) gate.resolve();
      socket?.close();
      server.stop(true);
      await stopChrome(child);
      await rm(dir, { recursive: true, force: true });
    }
  },
  45000,
);
