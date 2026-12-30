// @web-browser-suite
import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stopChrome, withBrowserDeadline } from "../web/src/browserChrome";
import { addSiteAnalytics } from "./pages-analytics";
import { pagesBuildConfig } from "./site-bundles";
import { launchTestBrowser, type TestBrowser } from "./testing/browser-session";
import { sharedBrowserTLS } from "./testing/browser-tls";

// Observe native fetch completion without replacing the browser's networking.
const harness = `
const pending = [], nativeFetch = window.fetch.bind(window);
window.fetch = (...args) => {
  const request = nativeFetch(...args);
  pending.push(request.then(() => null, error => String(error)));
  return request;
};
document.cookie = "fixture=present; SameSite=None; Secure; Path=/";
Object.defineProperty(document, "referrer", { value: "https://example.net/private?secret=value" });
Object.defineProperty(navigator, "doNotTrack", { value: new URL(location.href).searchParams.get("dnt") });
window.addEventListener("load", async () => {
  document.addEventListener("click", event => event.preventDefault());
  for (const element of document.querySelectorAll("button, a")) element.click();
  const errors = (await Promise.all(pending)).filter(Boolean);
  await nativeFetch("/result", { method: "POST", body: JSON.stringify({
    errors, cookie: document.cookie, local: localStorage.length, session: sessionStorage.length,
  }) });
});`;

for (const [name, code, dnt, expected] of [
  ["configured", "example", "0", 6],
  ["Do Not Track", "example", "1", 0],
  ["unconfigured", undefined, "0", 0],
] as const) {
  test(`site analytics reaches a cross-origin counter without cookies (${name})`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "pages-analytics-browser-"));
    const tls = await sharedBrowserTLS();
    const hits: {
      params: Record<string, string>;
      cookie: string | null;
      referrer: string | null;
      mode: string | null;
    }[] = [];
    const counter = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      tls,
      fetch(request) {
        const url = new URL(request.url);
        if (url.pathname !== "/count")
          return new Response(null, { status: 404 });
        hits.push({
          params: Object.fromEntries(url.searchParams),
          cookie: request.headers.get("cookie"),
          referrer: request.headers.get("referer"),
          mode: request.headers.get("sec-fetch-mode"),
        });
        // A counter response must not be able to set a visitor cookie either.
        return new Response(null, {
          status: 204,
          headers: {
            "Set-Cookie": "counter=ignored; SameSite=None; Secure; Path=/",
          },
        });
      },
    });
    const report = Promise.withResolvers<{
      errors: string[];
      cookie: string;
      local: number;
      session: number;
    }>();
    let child: TestBrowser | undefined;
    const site = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      tls,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/result" && request.method === "POST") {
          report.resolve(await request.json());
          return new Response(null, { status: 204 });
        }
        if (path === "/fixture.js")
          return new Response(harness, {
            headers: { "Content-Type": "text/javascript" },
          });
        if (path === "/analytics.js")
          return new Response(Bun.file(join(directory, "analytics.js")));
        if (path === "/")
          return new Response(Bun.file(join(directory, "index.html")));
        return new Response(null, { status: 404 });
      },
    });
    try {
      expect(site.url.origin).not.toBe(counter.url.origin);
      await writeFile(
        join(directory, "index.html"),
        `<!doctype html><html><head>
        <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; connect-src 'self'">
        <script src="/fixture.js"></script></head><body>
        <button data-copy-command="homebrew">Copy Homebrew</button>
        <button data-copy-command="npm">Copy npm</button>
        <button data-copy-command="standalone">Copy standalone</button>
        <a href="https://github.com/IvoryHeart/herdr-world/releases/latest">Release</a>
        <a href="https://github.com/IvoryHeart/herdr-world/releases/latest/download/file.zip">Download</a>
        </body></html>`,
      );
      await addSiteAnalytics(directory, code);
      const html = await readFile(join(directory, "index.html"), "utf8");
      // Only the fixture destination changes; the shipped client and browser
      // enforce the generated script/CSP and real cross-origin fetch rules.
      await writeFile(
        join(directory, "index.html"),
        html.replaceAll(
          "https://example.goatcounter.com/count",
          `${counter.url.origin}/count`,
        ),
      );
      const build = await Bun.build({
        ...pagesBuildConfig,
        entrypoints: [join(import.meta.dir, "../site/analytics.js")],
      });
      expect(build.success).toBe(true);
      await writeFile(
        join(directory, "analytics.js"),
        await build.outputs[0]!.text(),
      );
      child = await launchTestBrowser([
        process.env.CHROME_BIN!,
        "--headless",
        `--user-data-dir=${join(directory, "profile")}`,
        `${site.url}?dnt=${dnt}`,
      ]);
      await child.start();
      const result = await withBrowserDeadline(
        report.promise,
        "Analytics native fetch completion",
      );
      expect(result.errors).toEqual([]);
      expect(result.cookie).toBe("fixture=present");
      expect(result.local).toBe(0);
      expect(result.session).toBe(0);
      expect(hits).toHaveLength(expected);
      if (expected) {
        expect(
          hits
            .map(({ params }) => params)
            .sort((a, b) => a.p!.localeCompare(b.p!)),
        ).toEqual([
          { p: "/", r: "example.net", e: "false", ns: "true" },
          ...[
            "download",
            "install-copy-homebrew",
            "install-copy-npm",
            "install-copy-standalone",
            "release",
          ].map((p) => ({ p, r: "/", e: "true", ns: "true" })),
        ]);
        for (const hit of hits) {
          expect(hit.cookie).toBeNull();
          expect(hit.referrer).toBeNull();
          expect(hit.mode).toBe("no-cors");
        }
      }
    } finally {
      await stopChrome(child);
      await site.stop(true);
      await counter.stop(true);
      await rm(directory, { recursive: true, force: true });
    }
  });
}
