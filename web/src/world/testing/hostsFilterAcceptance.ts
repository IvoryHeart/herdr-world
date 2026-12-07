import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BROWSER_STARTUP_TIMEOUT_MS,
  waitForBrowserFixture,
} from "../../browserChrome";

const chrome =
  Bun.env.CHROME_BIN || Bun.which("google-chrome") || Bun.which("chromium");

import {
  hostFilterCases,
  hostFilterGroup,
  type HostFilterGroup,
} from "./browserCases";
import { casePhases } from "./casePhases";
import { worldBrowserBundle } from "./worldBrowserBundle";

/** One CDP session on the case's page, for Input.* commands. */
async function nativeInput(port: string) {
  const targets = (await (
    await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(10_000),
    })
  ).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const socket = new WebSocket(
    targets.find((target) => target.type === "page")!.webSocketDebuggerUrl,
  );
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onerror = () => reject(new Error("CDP connection failed"));
  });
  let id = 0;
  const pending = new Map<number, (error?: string) => void>();
  socket.onmessage = (event) => {
    const response = JSON.parse(String(event.data));
    pending.get(response.id)?.(
      response.error ? JSON.stringify(response.error) : undefined,
    );
    pending.delete(response.id);
  };
  const send = (method: string, params: Record<string, unknown>) =>
    new Promise<void>((resolve, reject) => {
      const requestId = ++id;
      pending.set(requestId, (error) =>
        error ? reject(new Error(`CDP ${method}: ${error}`)) : resolve(),
      );
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });
  return Object.assign(send, { close: () => socket.close() });
}

/** A hang guard for one case's page, not a speed budget. */
const FIXTURE_MS = 45_000;
export function registerHostsFilterTests(group: HostFilterGroup) {
  // Software GL competes for the same runner CPUs as the test clock. Two
  // 1440px Towns rendering together caused the unrelated-branch timeouts.
  // Keep every viewport/assertion and the original guard; admit one Town at
  // a time while ordinary DOM cases retain bounded concurrency.
  for (const serial of [false, true]) {
    const register = serial
      ? test.skipIf(!chrome)
      : test.skipIf(!chrome).concurrent;
    register.each(
      hostFilterCases.filter(
        (item) =>
          hostFilterGroup(item) === group &&
          item.operation.startsWith("town-") === serial,
      ),
    )(
      group === "resources"
        ? "rendering, focus and browser file input: qualified resource targets %j"
        : group === "actions"
          ? "rendering and focus: qualified Actions and watch feedback %j"
          : group === "visibility"
            ? "geometry, rendering, focus and terminal lifecycle: Hosts scope %j"
            : "the shell preserves qualified operational targets: %j",
      async ({ width, height = 1000, operation, view }) => {
        const phases = casePhases(
          `HostsFilter ${operation} ${view} ${width}x${height}`,
        );
        const dir = await mkdtemp(join(tmpdir(), "world-hosts-filter-"));
        const { assets } = await worldBrowserBundle("HostsFilter");
        const result = Promise.withResolvers<unknown>();
        const pageRequested = Promise.withResolvers<void>();
        const server = Bun.serve({
          hostname: "127.0.0.1",
          port: 0,
          async fetch(request) {
            const path = new URL(request.url).pathname;
            if (path === "/") pageRequested.resolve();
            if (path === "/result") {
              result.resolve(await request.json());
              return new Response("ok");
            }
            // Native (trusted) input for cases that need real hit-testing
            // and :hover, such as Zen's navigator rail.
            if (path === "/input" && request.method === "POST") {
              const { method, params } = (await request.json()) as {
                method: string;
                params: Record<string, unknown>;
              };
              const send = await (native ??= nativeInput(
                browser!.devtoolsPort,
              ));
              await send(method, params);
              return new Response("ok");
            }
            const asset = assets.get(path);
            if (asset) return new Response(asset);
            return new Response(
              '<head><link rel="stylesheet" href="/HostsFilter.browser.css"></head><body><script type="module" src="/HostsFilter.browser.js"></script></body>',
              { headers: { "Content-Type": "text/html" } },
            );
          },
        });
        let browser: TestBrowser | undefined;
        let native: ReturnType<typeof nativeInput> | undefined;
        try {
          phases.mark("setup");
          void pageRequested.promise.then(() => phases.mark("load"));
          browser = await launchTestBrowser(
            [
              chrome!,
              "--headless=new",
              `--window-size=${width},${height}`,
              "--disable-dev-shm-usage",
              "--disable-background-networking",
              "--no-first-run",
              "--no-default-browser-check",
              `--user-data-dir=${join(dir, "profile")}`,
              `${server.url.href}?operation=${operation}&view=${view}`,
            ],
            { stdout: "ignore", stderr: Bun.file(join(dir, "browser.log")) },
            { exclusive: operation.startsWith("town-idle") },
          );
          await browser.start();
          const observed = await waitForBrowserFixture(
            pageRequested.promise,
            result.promise,
            browser.exited.then((code) => {
              throw new Error(`Browser exited ${code}`);
            }),
            "Hosts filter browser acceptance",
            FIXTURE_MS,
          );
          phases.mark("scene");
          if (Array.isArray(observed) && observed.length)
            console.info(
              "Hosts filter failures",
              JSON.stringify(observed).slice(0, 1800),
            );
          expect(observed).toEqual([]);
        } finally {
          if (native) (await native.catch(() => undefined))?.close();
          browser?.kill();
          if (browser) await browser.exited;
          server.stop(true);
          await rm(dir, { recursive: true, force: true });
          phases.done();
        }
      },
      FIXTURE_MS + 15_000 + BROWSER_STARTUP_TIMEOUT_MS,
    );
  }
}
