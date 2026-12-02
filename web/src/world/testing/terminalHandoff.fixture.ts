import { sharedBrowserBuild } from "./sharedBrowserBuild";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
import { connectCapture } from "./connectCapture";
import { captureScene, resizeCapture } from "./captureScene";
import { captureResumeViewports } from "./resumeVisualCapture";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { assetUrlImports } from "./assetUrlImports";
import {
  BROWSER_STARTUP_TIMEOUT_MS,
  waitForBrowserFixture,
} from "../../browserChrome";
import { chromeRenderingFlags } from "./chromeRendering";

const chrome =
  Bun.env.CHROME_BIN ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : Bun.which("google-chrome") || Bun.which("chromium"));

// Each registered case retains its own server, profile and result boundary.
export function terminalHandoffTest(
  scenario:
    | "shell"
    | "windows"
    | "admission"
    | "resources"
    | "resume"
    | "authority"
    | "shared-inspector",
) {
  test.skipIf(!chrome)(
    `rendering, focus, geometry and terminal lifecycle: World navigator and managed windows (${scenario})`,
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "world-terminal-handoff-"));
      const assets = new Map<string, Blob>();
      const captureDir = Bun.env.WORLD_WINDOW_CAPTURE_DIR;
      const resumeCaptureDir = Bun.env.WORLD_RESUME_CAPTURE_DIR;
      const result = Promise.withResolvers<unknown>();
      const publicDir = join(import.meta.dir, "..", "..", "..", "public");
      const pageRequested = Promise.withResolvers<void>();
      const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          const path = new URL(request.url).pathname;
          if (path === "/town") pageRequested.resolve();
          if (
            path === "/api/connections/local/terminal-upload" &&
            request.method === "POST"
          ) {
            const url = new URL(request.url);
            if (
              url.searchParams.get("filename") !== "example.txt" ||
              (await request.text()) !== "example upload"
            )
              return new Response("Unexpected upload payload", { status: 400 });
            return Response.json(
              { path: "/tmp/example.txt" },
              {
                headers: {
                  "X-Herdr-Connection-Id": "local",
                  "X-Herdr-Connection-Generation":
                    url.searchParams.get("connection_generation") ?? "",
                },
              },
            );
          }

          if (path === "/result" && request.method === "POST") {
            result.resolve(await request.json());
            return new Response("ok");
          }
          if (
            path === "/capture/resume-disconnected" ||
            path === "/capture/resume-recovery"
          ) {
            if (resumeCaptureDir) {
              const [port] = (
                await readFile(
                  join(dir, "profile", "DevToolsActivePort"),
                  "utf8",
                )
              ).split("\n");
              await captureResumeViewports(
                port!,
                resumeCaptureDir,
                path.endsWith("disconnected") ? "disconnected" : "recovery",
                {
                  view: "board",
                  content: {
                    selector:
                      ".workspace-inspector .workspace-inspector-tabs, .workspace-inspector .workspace-inspector-view-select",
                    scope: "document",
                  },
                },
              );
            }
            return new Response(null, { status: 204 });
          }
          if (path === "/capture/desktop" || path === "/capture/mobile") {
            if (captureDir) {
              const [port] = (
                await readFile(
                  join(dir, "profile", "DevToolsActivePort"),
                  "utf8",
                )
              ).split("\n");
              const { command, close } = await connectCapture(port!);
              try {
                const original = await command("Runtime.evaluate", {
                  expression: "({width:innerWidth,height:innerHeight})",
                  returnByValue: true,
                });
                const dimensions = path.endsWith("mobile")
                  ? { width: 390, height: 844 }
                  : original.result.value;
                if (path.endsWith("mobile"))
                  await resizeCapture(
                    command,
                    dimensions.width,
                    dimensions.height,
                  );
                const screenshot = await captureScene(command, {
                  ...dimensions,
                  content: {
                    selector:
                      ".workspace-inspector .workspace-inspector-tabs, .workspace-inspector .workspace-inspector-view-select",
                    scope: "document",
                  },
                });
                await Bun.write(
                  join(captureDir, `${path.split("/").pop()}.png`),
                  screenshot.bytes,
                );
                if (path.endsWith("mobile")) {
                  await resizeCapture(
                    command,
                    original.result.value.width,
                    original.result.value.height,
                  );
                  await command("Runtime.evaluate", {
                    expression: `window.__HERDR_WORLD_CAPTURE__.wait(${JSON.stringify({ ...original.result.value, timeoutMs: 15000 })})`,
                    awaitPromise: true,
                  });
                }
              } finally {
                close();
              }
            }
            return new Response(null, { status: 204 });
          }
          const asset = assets.get(path);
          if (asset) return new Response(asset);
          if (path.startsWith("/world/") || path.endsWith(".svg")) {
            const file = Bun.file(join(publicDir, path.slice(1)));
            if (await file.exists()) return new Response(file);
          }
          return new Response(
            '<head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/WorldTerminalHandoff.browser.css"></head><body><script type="module" src="/WorldTerminalHandoff.browser.js"></script></body>',
            { headers: { "Content-Type": "text/html" } },
          );
        },
      });
      let browser: TestBrowser | undefined;
      try {
        const build = await sharedBrowserBuild(import.meta.path, {
          entrypoints: [
            join(import.meta.dir, "..", "WorldTerminalHandoff.browser.tsx"),
          ],
          outdir: dir,
          target: "browser",
          define: { __HERDR_WORLD_VERSION__: JSON.stringify("9.8.7-test") },
          plugins: [
            assetUrlImports,
            {
              name: "created-opener-clock-and-completion",
              setup(builder) {
                builder.onLoad(
                  { filter: /useWorldInspectorController\.ts$/ },
                  async (args) => {
                    let source = await Bun.file(args.path).text();
                    for (const [name, after] of [
                      [
                        "applySelection",
                        "  /**\n   * A window opened in the background",
                      ],
                      [
                        "openFloatingInspector",
                        "  // Preview an agent in the Desk's reading pane",
                      ],
                    ]) {
                      const declaration = `const ${name} = async (`;
                      if (
                        source.split(declaration).length !== 2 ||
                        source.split(after).length !== 2
                      )
                        throw new Error(
                          `Inspector activation boundary changed: ${name}`,
                        );
                      source = source
                        .replace(declaration, `const ${name}Impl = async (`)
                        .replace(
                          after,
                          `  const ${name} = trackInspectorActivation(${name}Impl);\n${after}`,
                        );
                    }
                    return {
                      contents:
                        'import { trackInspectorActivation } from "./testing/handoffAdmissionClock";\n' +
                        source,
                      loader: "ts",
                    };
                  },
                );
                builder.onLoad(
                  { filter: /createdTerminalAdmission\.ts$/ },
                  async (args) => {
                    const source = await Bun.file(args.path).text();
                    if (
                      !source.includes("const timer = setTimeout(") ||
                      !source.includes("clearTimeout(timer);")
                    )
                      throw new Error("Created-terminal timer port changed");
                    return {
                      contents:
                        'import { admissionTimers } from "./testing/handoffAdmissionClock";\n' +
                        source
                          .replace(
                            "const timer = setTimeout(",
                            "const timer = admissionTimers.setTimeout(",
                          )
                          .replace(
                            "clearTimeout(timer);",
                            "admissionTimers.clearTimeout(timer);",
                          ),
                      loader: "ts",
                    };
                  },
                );
                builder.onLoad(
                  { filter: /useWorldCreatedTerminal\.ts$/ },
                  async (args) => {
                    const source = await Bun.file(args.path).text();
                    if (source.split("await opening;").length !== 2)
                      throw new Error(
                        "Created-terminal opener completion changed",
                      );
                    return {
                      contents:
                        'import { createdOpenerCompleted } from "./testing/handoffAdmissionClock";\n' +
                        source.replace(
                          "await opening;",
                          "try { await opening; } finally { createdOpenerCompleted(node.id); }",
                        ),
                      loader: "ts",
                    };
                  },
                );
              },
            },
            {
              name: "vite-raw-svg",
              setup(builder) {
                builder.onResolve({ filter: /\.svg\?raw$/ }, (args) => ({
                  path: Bun.resolveSync(
                    args.path.slice(0, -"?raw".length),
                    dirname(args.importer),
                  ),
                  namespace: "vite-raw-svg",
                }));
                builder.onLoad(
                  { filter: /.*/, namespace: "vite-raw-svg" },
                  async (args) => ({
                    contents: `export default ${JSON.stringify(await Bun.file(args.path).text())}`,
                    loader: "js",
                  }),
                );
              },
            },
          ],
        });
        expect(build.success).toBe(true);
        for (const output of build.outputs) {
          assets.set(`/${basename(output.path)}`, output);
        }
        const browserLog = join(dir, "browser.log");
        browser = await launchTestBrowser(
          [
            chrome!,
            "--headless=new",
            ...(captureDir || resumeCaptureDir
              ? ["--remote-debugging-port=0"]
              : []),
            "--window-size=1440,1000",
            "--enable-webgl",
            ...(await chromeRenderingFlags(chrome!)),
            "--disable-dev-shm-usage",
            "--disable-background-networking",
            "--no-first-run",
            "--no-default-browser-check",
            `--user-data-dir=${join(dir, "profile")}`,
            `${server.url.href}town?scenario=${scenario}${resumeCaptureDir ? "&resume-gallery" : ""}`,
          ],
          { stdout: "ignore", stderr: Bun.file(browserLog) },
        );
        await browser.start();
        const observed = await waitForBrowserFixture(
          pageRequested.promise,
          result.promise,
          browser.exited.then(async (code) => {
            throw new Error(
              `Browser exited (${code}): ${await readFile(browserLog, "utf8")}`,
            );
          }),
          "World terminal handoff",
          // Independent phases keep the original per-step bounds and hang guard.
          // Measured case weights schedule work; they are not runtime deadlines.
          resumeCaptureDir ? 220_000 : 180_000,
        );
        if (Array.isArray(observed) && observed.length)
          console.info(
            "World handoff failure detail",
            JSON.stringify(observed),
          );
        expect(observed).toEqual([]);
      } finally {
        browser?.kill();
        if (browser) await browser.exited;
        server.stop(true);
        await rm(dir, { recursive: true, force: true });
      }
    },
    250_000 + BROWSER_STARTUP_TIMEOUT_MS,
  );
}
