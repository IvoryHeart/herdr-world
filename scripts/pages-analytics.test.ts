import { afterEach, expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInContext } from "node:vm";
import { JSDOM } from "jsdom";
import { addSiteAnalytics } from "./pages-analytics";
import { pagesBuildConfig } from "./site-bundles";

const directories: string[] = [];
const windows: JSDOM[] = [];
const endpoint = "https://example.goatcounter.com/count";
const policy =
  "default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self'; frame-src https://www.youtube-nocookie.com";
const build = await Bun.build({
  ...pagesBuildConfig,
  entrypoints: [join(import.meta.dir, "../site/analytics.js")],
});
if (!build.success) throw new Error("Analytics test bundle failed");
const client = await build.outputs[0]!.text();

afterEach(async () => {
  for (const dom of windows.splice(0)) dom.window.close();
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "pages-analytics-"));
  directories.push(directory);
  for (const path of [
    "index.html",
    "features/index.html",
    "tutorial/index.html",
    "help/index.html",
    "film/index.html",
  ]) {
    await mkdir(join(directory, path, ".."), { recursive: true });
    // Generated Features omits the optional <head> tag.
    const head = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
    await writeFile(
      join(directory, path),
      `<!doctype html><html>${path === "features/index.html" ? head : `<head>${head}</head>`}<body><a href="/">Home</a></body></html>`,
    );
  }
  return directory;
}

test("all built pages omit analytics by default and publish the disabled privacy note", async () => {
  const directory = await fixture();
  expect(await addSiteAnalytics(directory, " ")).toBe(false);
  for await (const path of new Bun.Glob("**/*.html").scan({ cwd: directory })) {
    const html = await readFile(join(directory, path), "utf8");
    expect(html).not.toMatch(/analytics\.js|goatcounter|data-site-analytics/);
    expect(html).toContain("Analytics is disabled");
    expect(html).toContain(policy);
  }
});

test("configured pages get exactly one local script, fixed paths and only a narrow CSP addition", async () => {
  const directory = await fixture();
  expect(await addSiteAnalytics(directory, "example")).toBe(true);
  let pages = 0;
  for await (const path of new Bun.Glob("**/*.html").scan({ cwd: directory })) {
    pages++;
    const dom = new JSDOM(await readFile(join(directory, path), "utf8"));
    windows.push(dom);
    const { document } = dom.window;
    const scripts = document.querySelectorAll("script");
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.getAttribute("src")).toBe(
      path === "index.html" ? "./analytics.js" : "../analytics.js",
    );
    expect(scripts[0]?.getAttribute("data-site-analytics")).toBe(endpoint);
    expect(scripts[0]?.getAttribute("data-page")).toBe(
      `/${path.replace(/index\.html$/, "")}`,
    );
    expect(document.querySelector("meta")?.getAttribute("content")).toBe(
      policy.replace("connect-src 'self'", `connect-src 'self' ${endpoint}`),
    );
    expect(
      document.querySelector("[data-site-privacy]")?.textContent,
    ).toContain(
      "No cookies, browser storage, personal data or visitor identifiers",
    );
    expect(document.cookie).toBe("");
  }
  expect(pages).toBe(5);
  expect(Buffer.byteLength(client)).toBeLessThan(2500);
});

test("invalid codes fail closed before modifying pages", async () => {
  const directory = await fixture();
  for (const code of [
    "https://example.com",
    "example/count",
    'x" onload="x',
    "EXAMPLE",
    "-example",
    "a".repeat(64),
  ]) {
    await expect(addSiteAnalytics(directory, code)).rejects.toThrow(
      "SITE_ANALYTICS_CODE",
    );
  }
  expect(await readFile(join(directory, "index.html"), "utf8")).not.toContain(
    "data-site-privacy",
  );
});

function browser(dnt?: { key: string; value: string; target?: "window" }) {
  const dom = new JSDOM(
    `<script data-site-analytics="${endpoint}" data-page="/tutorial/"></script>
    <button data-copy-command="homebrew"><span>Copy</span></button>
    <button data-copy-command="npm">Copy</button><button data-copy-command="standalone">Copy</button>
    <button data-copy-command="private-value">Other</button>
    <a id="release" href="https://github.com/IvoryHeart/herdr-world/releases/latest?private=value"><span>Download latest release</span></a>
    <a id="download" href="https://github.com/IvoryHeart/herdr-world/releases/latest/download/file.zip">Download</a>
    <a id="other" href="https://example.com/releases/latest">Other</a>`,
    {
      url: "https://example.org/tutorial/?private=value#secret",
      referrer: "https://example.net/private/path?private=value#secret",
      runScripts: "outside-only",
    },
  );
  windows.push(dom);
  const calls: { url: URL; options: RequestInit }[] = [];
  const { window } = dom;
  if (dnt)
    Object.defineProperty(
      dnt.target === "window" ? window : window.navigator,
      dnt.key,
      { value: dnt.value, configurable: true },
    );
  for (const key of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(window, key, {
      get() {
        throw new Error("Storage accessed");
      },
    });
  }
  Object.defineProperty(window.document, "cookie", {
    get() {
      throw new Error("Cookie read");
    },
    set() {
      throw new Error("Cookie write");
    },
  });
  window.fetch = ((url: URL, options: RequestInit) => {
    calls.push({ url: new URL(url), options });
    return Promise.resolve({});
  }) as unknown as typeof fetch;
  const run = () => runInContext(client, dom.getInternalVMContext());
  const click = (selector: string, type = "click", button = 0) => {
    const event = new window.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button,
    });
    // Suppress jsdom navigation while preserving the original event delivery.
    window.document
      .querySelector(selector)!
      .addEventListener(type, (event) => event.preventDefault(), {
        once: true,
      });
    window.document.querySelector(selector)!.dispatchEvent(event);
  };
  return { window, calls, run, click };
}

test("shipping client sends only fixed path/referrer counts with no credentials or session", () => {
  const { calls, run } = browser();
  run();
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url.origin + calls[0]!.url.pathname).toBe(endpoint);
  expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({
    p: "/tutorial/",
    r: "example.net",
    e: "false",
    ns: "true",
  });
  expect(calls[0]!.options).toEqual({
    mode: "no-cors",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    redirect: "error",
    keepalive: true,
  });
});

test("copy commands and release/download links count fixed events without blocking clicks", () => {
  const { calls, run, click } = browser();
  run();
  for (const selector of [
    '[data-copy-command="homebrew"] span',
    '[data-copy-command="npm"]',
    '[data-copy-command="standalone"]',
    "#release span",
    "#download",
  ])
    click(selector);
  click("#release", "auxclick", 1);
  click("#other");
  click('[data-copy-command="private-value"]');
  click("#release", "auxclick", 2);
  expect(
    calls.slice(1).map(({ url }) => Object.fromEntries(url.searchParams)),
  ).toEqual(
    [
      "install-copy-homebrew",
      "install-copy-npm",
      "install-copy-standalone",
      "release",
      "download",
      "release",
    ].map((p) => ({ p, r: "/tutorial/", e: "true", ns: "true" })),
  );
});

test("every supported Do Not Track signal prevents pages and click requests", () => {
  for (const dnt of [
    { key: "doNotTrack", value: "1" },
    { key: "doNotTrack", value: "yes", target: "window" as const },
    { key: "msDoNotTrack", value: "1" },
  ]) {
    const { calls, run, click } = browser(dnt);
    run();
    click("#release");
    expect(calls).toHaveLength(0);
  }
  const { calls, run, click, window } = browser({
    key: "doNotTrack",
    value: "0",
  });
  run();
  Object.defineProperty(window.navigator, "doNotTrack", { value: "1" });
  click("#release");
  expect(calls).toHaveLength(1);
});

test("direct/invalid referrers and blocked counters leave site controls usable", () => {
  for (const referrer of ["", "invalid", "file:///private/file"]) {
    const { window, calls, run, click } = browser();
    Object.defineProperty(window.document, "referrer", { value: referrer });
    run();
    expect(calls[0]!.url.searchParams.get("r")).toBe("");
    window.fetch = () => Promise.reject(new Error("Blocked"));
    click("#release");
    window.fetch = () => {
      throw new Error("Unavailable");
    };
    click('[data-copy-command="npm"]');
  }
});
