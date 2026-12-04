// @world-browser-suite
import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { launchTestBrowser } from "../../../scripts/testing/browser-session";
import { stopChrome, withBrowserDeadline } from "../browserChrome";
import { buildWorldBrowserBundle } from "./testing/browserBundles";

const chrome =
  Bun.env.CHROME_BIN || Bun.which("google-chrome") || Bun.which("chromium");
if (!chrome) throw new Error("Ground image check requires Chrome");
const directory = await mkdtemp(join(process.cwd(), ".agents/town-ground-"));
const result = Promise.withResolvers<{
  mismatches: string[];
  reused: boolean;
  tileDraws: { native: number; copied: number }[];
  error?: string;
  exported?: Record<string, string>;
}>();
// Admission can wait behind an exclusive capture. Complete fixture setup
// before the case starts; its five-second budget still includes navigation,
// every native pixel comparison and teardown. The file deadline bounds setup.
const browser = await (async () => {
  const { assets, directory: bundle } = await buildWorldBrowserBundle(
    "TownGroundImages",
    directory,
  );
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/result") {
        result.resolve(await request.json());
        return new Response("ok");
      }
      return new Response(
        path === "/" ? Bun.file(join(bundle, "index.html")) : assets.get(path),
      );
    },
  });
  try {
    const context = await launchTestBrowser(
      [
        chrome,
        "--headless=new",
        "--no-first-run",
        `--user-data-dir=${directory}/profile`,
        server.url.href +
          (process.env.TOWN_GROUND_IMAGES_EXPORT === "1" ? "?export" : ""),
      ],
      { stdout: "ignore", stderr: "ignore" },
    );
    return { context, server };
  } catch (error) {
    server.stop(true);
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
})();
let closing: Promise<void> | undefined;
const close = () =>
  (closing ??= (async () => {
    browser.server.stop(true);
    await stopChrome(browser.context);
    await rm(directory, { recursive: true, force: true });
  })());
// Also retire the context if the runner filters the case or aborts its body.
afterAll(close);
test("fixed Town ground images match every painter pixel and are reused", async () => {
  try {
    await browser.context.start();
    const report = await withBrowserDeadline(
      result.promise,
      "Ground image comparison",
      20_000,
    );
    if (process.env.TOWN_GROUND_IMAGES_EXPORT === "1") {
      const out = join(process.cwd(), ".agents/town-ground-painters");
      await mkdir(out, { recursive: true });
      for (const [name, png] of Object.entries(report.exported ?? {}))
        await Bun.write(join(out, `${name}.png`), Buffer.from(png, "base64"));
    }
    expect(report.error).toBeUndefined();
    expect(report.mismatches).toEqual([]);
    expect(report.reused).toBe(true);
    expect(report.tileDraws).toHaveLength(3);
    for (const draws of report.tileDraws)
      expect(draws.copied).toBeLessThan(draws.native);
  } finally {
    await close();
  }
});
