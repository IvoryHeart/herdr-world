import { expect, test } from "bun:test";
import type { ServerWebSocket } from "bun";
import { browserDevice, browserDeviceOf } from "./browser-device";

test("a browser is named by its kind of device and browser, nothing more", () => {
  const cases: [string | null, string][] = [
    [
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      "Android phone, Chrome",
    ],
    [
      "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Android tablet, Chrome",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      "iPhone, Safari",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1",
      "iPhone, Chrome",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
      "Mac, Safari",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      "Windows, Edge",
    ],
    [
      "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
      "Linux, Firefox",
    ],
    ["curl/8.5.0", "A browser"],
    [null, "A browser"],
  ];
  expect(cases.map(([agent]) => browserDevice(agent))).toEqual(
    cases.map(([, name]) => name),
  );
});

test("a socket's device is what the listener recorded, or a plain fallback", () => {
  const socket = (data: unknown) => ({ data }) as ServerWebSocket<unknown>;
  expect(browserDeviceOf(socket({ device: "Mac, Safari" }))).toBe(
    "Mac, Safari",
  );
  expect(browserDeviceOf(socket({ sessionToken: null }))).toBe("A browser");
  expect(browserDeviceOf(socket(undefined))).toBe("A browser");
});
