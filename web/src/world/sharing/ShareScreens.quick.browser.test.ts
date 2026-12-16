import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
import {
  BROWSER_STARTUP_TIMEOUT_MS,
  stopChrome,
  waitForBrowserFixture,
  waitForChromePort,
} from "../../browserChrome";
import { buildWorldBrowserBundle } from "../testing/browserBundles";
import { connectCapture } from "../testing/connectCapture";

const chrome =
  Bun.env.CHROME_BIN ||
  Bun.which("google-chrome") ||
  Bun.which("chromium") ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : undefined);

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 900, mobile: false },
  { name: "phone", width: 390, height: 844, mobile: true },
] as const;

/** Each screen of sharing, with the dialog it opens (ShareScreens.browser.tsx). */
const SCENES = [
  "panel",
  "panel&open=invite",
  "panel&open=invited",
  "panel&open=refused",
  "panel&open=accept",
  "panel&open=show",
  "panel&open=scopes",
  "panel&open=revoke",
  "panel&open=focus",
  "tasks",
  "tasks&open=start",
  "tasks&open=help",
  "chat",
  "terminal",
];

test.skipIf(!chrome)(
  "the share screens, Chat and a terminal with a shared gate fit a desktop and a phone and report nothing wrong",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "share-screens-"));
    const { assets } = await buildWorldBrowserBundle(
      "sharing/ShareScreens",
      dir,
    );
    let result = Promise.withResolvers<string[]>();
    let requested = Promise.withResolvers<void>();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/result") {
          result.resolve(await request.json());
          return new Response("ok");
        }
        if (path === "/") requested.resolve();
        const asset =
          path === "/"
            ? Bun.file(join(dir, "sharing/ShareScreens/index.html"))
            : assets.get(path);
        return asset
          ? new Response(asset)
          : new Response("Not found", { status: 404 });
      },
    });
    let child: TestBrowser | undefined;
    let connection: Awaited<ReturnType<typeof connectCapture>> | undefined;
    try {
      const profile = join(dir, "profile");
      const log = join(dir, "chrome.log");
      child = await launchTestBrowser(
        [
          chrome!,
          "--headless=new",
          "--disable-gpu",
          "--remote-debugging-port=0",
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${profile}`,
          "about:blank",
        ],
        { stdout: "ignore", stderr: Bun.file(log) },
      );
      await child.start();
      const exited = child.exited.then(async (code) => {
        throw new Error(`Chrome exited ${code}: ${await Bun.file(log).text()}`);
      });
      connection = await connectCapture(
        await waitForChromePort(child, profile, log),
      );
      const captures = Bun.env.SHARE_SCREENS_CAPTURES;
      if (captures) await mkdir(captures, { recursive: true });
      for (const viewport of VIEWPORTS)
        for (const scene of SCENES) {
          await connection.command("Emulation.setDeviceMetricsOverride", {
            width: viewport.width,
            height: viewport.height,
            deviceScaleFactor: 1,
            mobile: viewport.mobile,
          });
          result = Promise.withResolvers<string[]>();
          requested = Promise.withResolvers<void>();
          await connection.command("Page.navigate", {
            url: `${server.url.href}?scene=${scene}`,
          });
          expect(
            await waitForBrowserFixture(
              requested.promise,
              result.promise,
              exited,
              `${scene} at ${viewport.name}`,
              BROWSER_STARTUP_TIMEOUT_MS,
            ),
          ).toEqual([]);
          if (!captures) continue;
          const shot = await connection.command("Page.captureScreenshot", {
            format: "png",
          });
          await writeFile(
            join(
              captures,
              `${scene.replace("&open=", "-")}-${viewport.name}.png`,
            ),
            Buffer.from(shot.data, "base64"),
          );
        }
    } finally {
      connection?.close();
      await stopChrome(child);
      server.stop(true);
      await rm(dir, { recursive: true, force: true });
    }
  },
  180000,
);
