import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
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
} from "../../browserChrome";
import { buildWorldBrowserBundle } from "./browserBundles";
import { connectCapture } from "./connectCapture";

// Cases of ShipyardPier.{phone,desktop}.browser.test.ts, one file per screen
// so each stays within the browser file budget. Town's harbour in real Chrome
// with its real CSS and Town's own camera insets (#1594): the Shipyard sign
// opens the harbour with every lane's full board read whole, framed clear of
// Town's zoom controls, and its Close standing just outside the building's
// top-right corner as Town pans and zooms (#1802), then the first
// lane's pier is walked; its close-up lamp shows above its ships, every
// control on a phone is a 44 px target apart from the others, and a release
// shipped by a second read launches from the slipway, or with reduced
// motion is only marked. The fixture is ShipyardLighthouse.browser.tsx with
// `walk`; synthetic projects from the Shipyard fixture only.

const chrome =
  Bun.env.CHROME_BIN ||
  Bun.which("google-chrome") ||
  Bun.which("chromium") ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : undefined);

const SCREENS = {
  // The narrowest phone a walked pier supports (TOWN_PIER_PHONE_WIDTH), and
  // the usual one.
  phone: [
    { width: 360, height: 780 },
    { width: 390, height: 844 },
  ],
  desktop: [{ width: 1512, height: 982 }],
} as const;
// A full harbour with its +N lane, and the usual few projects; the ready
// large town (eight hosts, six rooms each) runs with reduced motion.
const SCENES = [
  { mode: "many", large: false, reduce: false },
  { mode: "ready", large: false, reduce: false },
  { mode: "ready", large: true, reduce: true },
] as const;

export function shipyardPierCases(screen: keyof typeof SCREENS) {
  test.skipIf(!chrome)(
    `the Shipyard sign opens the harbour and a walked pier's controls, lamp and launch hold on a ${screen} (#1594)`,
    async () => {
      const dir = await mkdtemp(join(tmpdir(), "shipyard-pier-"));
      const { assets } = await buildWorldBrowserBundle(
        "ShipyardLighthouse",
        dir,
      );
      let result = Promise.withResolvers<string[]>(),
        requested = Promise.withResolvers<void>();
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
              ? Bun.file(join(dir, "ShipyardLighthouse/index.html"))
              : assets.get(path);
          return asset
            ? new Response(asset)
            : new Response("Not found", { status: 404 });
        },
      });
      let child: TestBrowser | undefined;
      let connection: Awaited<ReturnType<typeof connectCapture>> | undefined;
      const completed: string[] = [];
      try {
        const log = join(dir, "chrome.log");
        const profile = join(dir, "profile");
        child = await launchTestBrowser(
          [
            chrome!,
            "--headless=new",
            "--disable-gpu",
            "--remote-debugging-port=0",
            "--window-size=1512,982",
            "--no-first-run",
            "--no-default-browser-check",
            `--user-data-dir=${profile}`,
            "about:blank",
          ],
          { stdout: "ignore", stderr: Bun.file(log) },
        );
        await child.start();
        const exited = child.exited.then(async (code) => {
          throw new Error(
            `Chrome exited ${code}: ${await Bun.file(log).text()}`,
          );
        });
        connection = await connectCapture(
          await waitForChromePort(child, profile, log),
        );
        for (const { width, height } of SCREENS[screen])
          for (const { mode, large, reduce } of SCENES) {
            // Leave the last scene's page before the screen and motion
            // change, so only this scene's page can answer.
            await connection.command("Page.navigate", { url: "about:blank" });
            await connection.command("Emulation.setEmulatedMedia", {
              features: [
                {
                  name: "prefers-reduced-motion",
                  value: reduce ? "reduce" : "no-preference",
                },
              ],
            });
            await connection.command("Emulation.setDeviceMetricsOverride", {
              width,
              height,
              deviceScaleFactor: 1,
              mobile: false,
            });
            result = Promise.withResolvers<string[]>();
            requested = Promise.withResolvers<void>();
            await connection.command("Page.navigate", {
              url: `${server.url.href}?mode=${mode}&walk${screen === "phone" ? "&phone" : ""}${large ? "&large" : ""}${reduce ? "&reduce" : ""}`,
            });
            const scene = `${mode}-${large ? "large" : "usual"}-${width}${reduce ? "-reduce" : ""}`;
            expect({
              scene,
              failures: await waitForBrowserFixture(
                requested.promise,
                result.promise,
                exited,
                `Shipyard pier ${scene}`,
                BROWSER_STARTUP_TIMEOUT_MS,
              ),
            }).toEqual({ scene, failures: [] });
            completed.push(scene);
          }
        expect(completed.length).toBe(SCREENS[screen].length * SCENES.length);
      } finally {
        connection?.close();
        await stopChrome(child);
        server.stop(true);
        await rm(dir, { recursive: true, force: true });
      }
    },
    120000,
  );
}
