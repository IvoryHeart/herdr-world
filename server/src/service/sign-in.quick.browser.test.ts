import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../scripts/testing/browser-session";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectCapture } from "../../../web/src/world/testing/connectCapture";
import { startTestService } from "./testing/services";
import { configureServerLogger } from "../utils/logger";

/*
 * Two real browsers, each with its own cookies, against the real service:
 * one signs in with the password and shows a pairing code, the other types
 * that code on the sign-in page, and the first signs the second out.
 */

const chrome =
  Bun.env.CHROME_BIN ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : Bun.which("google-chrome") || Bun.which("chromium"));

const password = "two-browser-test-secret";

beforeAll(() => configureServerLogger("error"));
afterAll(() => configureServerLogger("info"));

type Page = Awaited<ReturnType<typeof connectCapture>>;

async function openBrowser(browsers: TestBrowser[]): Promise<Page> {
  const browser = await launchTestBrowser([
    chrome!,
    "--headless=new",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ]);
  browsers.push(browser);
  await browser.start();
  const page = await connectCapture(browser.devtoolsPort);
  await page.command("Page.enable");
  return page;
}

/** Resolves on the page's next load event, then stops listening. */
function nextLoad(page: Page) {
  return new Promise<void>((resolve) => {
    const off = page.on("Page.loadEventFired", () => {
      off();
      resolve();
    });
  });
}

async function navigate(page: Page, url: string) {
  const loaded = nextLoad(page);
  await page.command("Page.navigate", { url });
  await loaded;
}

/**
 * Opens the sign-in page with this browser's automatic update checks off
 * (the Settings preference), so the World page it opens never asks GitHub.
 */
async function openSignIn(page: Page, base: string) {
  await navigate(page, `${base}/login`);
  await evaluate(
    page,
    `localStorage.setItem('herdr-world:foundation-v2:automaticUpdateChecksEnabled', 'false')`,
  );
}

async function evaluate<T>(page: Page, expression: string): Promise<T> {
  const { result, exceptionDetails } = await page.command("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails)
    throw new Error(exceptionDetails.exception?.description ?? "evaluate");
  return result.value as T;
}

/** What this browser's own cookies get from the device list. */
const overview = (page: Page) =>
  evaluate<{ status: number; devices: { id: string; current: boolean }[] }>(
    page,
    `fetch('/api/sign-in').then(async r => ({
      status: r.status,
      devices: r.ok ? (await r.json()).devices : [],
    }))`,
  );

test.skipIf(!chrome)(
  "a second browser signs in with a pairing code and is signed out from the first",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "sign-in-browsers-"));
    const { service, base } = await startTestService(root, { password });
    const browsers: TestBrowser[] = [];
    const pages: Page[] = [];
    try {
      // First browser: the sign-in page, with the password.
      const first = await openBrowser(browsers);
      pages.push(first);
      await openSignIn(first, base);
      expect(await overview(first)).toEqual({ status: 401, devices: [] });
      const afterPassword = nextLoad(first);
      await evaluate(
        first,
        `document.getElementById('pw').value = ${JSON.stringify(password)};
         document.getElementById('pw-form').requestSubmit();`,
      );
      await afterPassword;
      const signedIn = await overview(first);
      expect(signedIn.status).toBe(200);
      expect(signedIn.devices.map((device) => device.current)).toEqual([true]);

      // Add a device: the first browser shows a code.
      const pair = await evaluate<{ code: string }>(
        first,
        `fetch('/api/sign-in/pair', {
          method: 'POST',
          headers: { 'x-herdr-world-sign-in': '1' },
        }).then(r => r.json())`,
      );
      expect(pair.code).toMatch(/^\d{6}$/);

      // Second browser: its own cookies, so it starts signed out.
      const second = await openBrowser(browsers);
      pages.push(second);
      await openSignIn(second, base);
      expect(await overview(second)).toEqual({ status: 401, devices: [] });
      // Typing the sixth digit sends the code and opens World.
      const afterCode = nextLoad(second);
      await evaluate(
        second,
        `{
           const input = document.getElementById('code');
           input.value = ${JSON.stringify(pair.code)};
           input.dispatchEvent(new Event('input'));
         }`,
      );
      await afterCode;
      const paired = await overview(second);
      expect(paired.status).toBe(200);
      expect(paired.devices.filter((device) => device.current)).toHaveLength(1);

      // The first browser lists both devices and signs the second out.
      const both = await overview(first);
      expect(both.devices).toHaveLength(2);
      const other = both.devices.find((device) => !device.current)!;
      expect(
        await evaluate<number>(
          first,
          `fetch('/api/sign-in/devices?id=' + ${JSON.stringify(other.id)}, {
            method: 'DELETE',
            headers: { 'x-herdr-world-sign-in': '1' },
          }).then(r => r.json()).then(body => body.signed_out)`,
        ),
      ).toBe(1);

      // The second browser is refused at once; the first stays signed in.
      expect(await overview(second)).toEqual({ status: 401, devices: [] });
      expect((await overview(first)).devices).toHaveLength(1);

      // The spent code cannot sign the second browser in again.
      await openSignIn(second, base);
      expect(
        await evaluate<number>(
          second,
          `fetch('/api/login/code', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-herdr-world-sign-in': '1' },
            body: JSON.stringify({ code: ${JSON.stringify(pair.code)} }),
          }).then(r => r.status)`,
        ),
      ).toBe(401);
      expect(await overview(second)).toEqual({ status: 401, devices: [] });
    } finally {
      for (const page of pages) page.close();
      for (const browser of browsers) {
        browser.kill();
        await browser.exited.catch(() => {});
      }
      await service.stop();
      await rm(root, { recursive: true, force: true });
    }
  },
  // Two browser starts and five page loads on a shared machine.
  60_000,
);
