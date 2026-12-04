import { expect, test } from "bun:test";
import {
  chromeProfileLauncher,
  localChromeLaunch,
  type ChromeSandboxHost,
} from "./chrome-sandbox";

const CHROME = "/synthetic/pin/chrome-linux64/chrome";

function host(
  overrides: Partial<ChromeSandboxHost> = {},
): ChromeSandboxHost & { written: [string, string][]; probes: string[][] } {
  const written: [string, string][] = [];
  const probes: string[][] = [];
  return {
    written,
    probes,
    restricted: () => true,
    which: (name) => (name === "aa-exec" ? "/synthetic/bin/aa-exec" : null),
    exitCode: (argv) => {
      probes.push(argv);
      return 0;
    },
    write: (path, contents) => {
      written.push([path, contents]);
    },
    ...overrides,
  };
}

test("CI, unrestricted hosts and an inherited launcher start Chrome unchanged", () => {
  const ci = host();
  expect(localChromeLaunch(CHROME, { CI: "true" }, ci)).toEqual({
    chrome: CHROME,
    args: [],
  });
  expect(ci.probes).toEqual([]);
  expect(ci.written).toEqual([]);
  expect(
    localChromeLaunch(CHROME, {}, host({ restricted: () => false })),
  ).toEqual({ chrome: CHROME, args: [] });
  const nested = host();
  expect(
    localChromeLaunch("/synthetic/pin/chrome-linux64/world-chrome", {}, nested),
  ).toEqual({ chrome: "/synthetic/pin/chrome-linux64/world-chrome", args: [] });
  expect(nested.written).toEqual([]);
});

test("a restricted host with the packaged profile keeps the sandbox through the launcher", () => {
  const machine = host();
  expect(localChromeLaunch(CHROME, {}, machine)).toEqual({
    chrome: "/synthetic/pin/chrome-linux64/world-chrome",
    args: [],
  });
  expect(machine.probes).toEqual([
    ["/synthetic/bin/aa-exec", "-p", "chrome", "--", CHROME, "--version"],
  ]);
  expect(machine.written).toEqual([
    [
      "/synthetic/pin/chrome-linux64/world-chrome",
      chromeProfileLauncher(CHROME, "/synthetic/bin/aa-exec"),
    ],
  ]);
});

test("a restricted host without a usable profile starts Chrome with --no-sandbox", () => {
  const unsandboxed = { chrome: CHROME, args: ["--no-sandbox"] };
  expect(localChromeLaunch(CHROME, {}, host({ which: () => null }))).toEqual(
    unsandboxed,
  );
  const refused = host({ exitCode: () => 1 });
  expect(localChromeLaunch(CHROME, {}, refused)).toEqual(unsandboxed);
  expect(refused.written).toEqual([]);
  expect(
    localChromeLaunch(
      CHROME,
      {},
      host({
        write: () => {
          throw new Error("read-only folder");
        },
      }),
    ),
  ).toEqual(unsandboxed);
});
