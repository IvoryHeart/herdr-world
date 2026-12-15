import { expect, test } from "bun:test";
import {
  emptyShareDriversFile,
  parseDriveScopes,
  parseShareDriversFile,
  parseWorldShareDrivers,
  SHARE_DRIVER_LIMITS,
  type SharedTerminal,
  serializeShareDriversFile,
  sharedTerminalLine,
} from "./shareDrivers";
import { ShareFileError } from "./shareFields";

const devA = { world: "a1b2c3d4e5f60718", name: "Dev A" };
const devB = { world: "b1b2c3d4e5f60718", name: "Dev B" };
const agent = { owner: devA, task: "t-abcd1234", startedAt: 10 };
const facts: Pick<
  NonNullable<SharedTerminal["driver"]>,
  "by" | "scopes" | "agent"
> = {
  by: devB,
  scopes: ["drive:prompt"],
  agent,
};
const driver: NonNullable<SharedTerminal["driver"]> = {
  ...facts,
  lease: "aaaabbbbccccdddd",
  beat: 2,
};
const entry: SharedTerminal = {
  terminal: "term-1",
  revision: 3,
  driver,
  agreement: { agent, to: devB, scopes: ["drive:prompt"] },
};
const file = (...terminals: unknown[]) =>
  JSON.stringify({ version: 1, revision: 3, terminals });

test("a drivers file round-trips through World's writer and parser", () => {
  const written = { version: 1 as const, revision: 3, terminals: [entry] };
  expect(parseShareDriversFile(serializeShareDriversFile(written))).toEqual(
    written,
  );
  expect(
    parseShareDriversFile(serializeShareDriversFile(emptyShareDriversFile())),
  ).toEqual({ version: 1, revision: 0, terminals: [] });
});

test("unknown fields are dropped, never published or written back", () => {
  expect(
    parseShareDriversFile(file({ ...entry, secret: "x" })).terminals,
  ).toEqual([entry]);
});

test.each([
  ["{nope", "not JSON"],
  ["[]", "version"],
  [JSON.stringify({ version: 2, revision: 0, terminals: [] }), "version"],
  [JSON.stringify({ version: 1, revision: -1, terminals: [] }), "no revision"],
  [JSON.stringify({ version: 1, revision: 0 }), "no terminal list"],
  [file({ ...entry, terminal: "two\nlines" }), "names no terminal"],
  [file({ ...entry, revision: 1.5 }), "no valid revision"],
  [file(entry, entry), "appears twice"],
  [file({ ...entry, driver: null }), "no valid driver"],
  [file({ ...entry, driver: { ...driver, scopes: [] } }), "no valid driver"],
  [
    file({ ...entry, driver: { ...driver, scopes: ["drive:all"] } }),
    "no valid driver",
  ],
  [file({ ...entry, driver: { ...driver, lease: "short" } }), "valid driver"],
  [
    file({
      ...entry,
      driver: { ...driver, beat: SHARE_DRIVER_LIMITS.beat + 1 },
    }),
    "no valid driver",
  ],
  [
    file({
      ...entry,
      driver: { ...driver, agent: { ...agent, task: "../x" } },
    }),
    "no valid driver",
  ],
  [
    file({ ...entry, agreement: { ...entry.agreement, to: "Dev B" } }),
    "no valid agreement",
  ],
  [
    file(
      ...Array.from({ length: SHARE_DRIVER_LIMITS.terminals + 1 }, (_, i) => ({
        terminal: `term-${i}`,
        revision: 0,
      })),
    ),
    "more than 64 terminals",
  ],
  [" ".repeat(SHARE_DRIVER_LIMITS.fileBytes + 1), "too large"],
])("a file World cannot trust is refused plainly: %#", (text, why) => {
  expect(() => parseShareDriversFile(text)).toThrow(ShareFileError);
  expect(() => parseShareDriversFile(text)).toThrow(why);
});

test("the largest file the rules allow fits the size World reads", () => {
  const long = { world: "a".repeat(64), name: "\u{1f680}".repeat(64) };
  const run = { owner: long, task: agent.task, startedAt: 1e15 };
  const both = parseDriveScopes(["drive:approve", "drive:prompt"])!;
  const full = {
    version: 1 as const,
    revision: 1e9,
    terminals: Array.from(
      { length: SHARE_DRIVER_LIMITS.terminals },
      (_, i) => ({
        terminal: `${String(i).padStart(2, "0")}${"\u{1f680}".repeat(SHARE_DRIVER_LIMITS.terminal - 2)}`,
        revision: 1e9,
        driver: { ...driver, by: long, scopes: both, agent: run },
        agreement: { agent: run, to: long, scopes: both },
      }),
    ),
  };
  expect(parseShareDriversFile(serializeShareDriversFile(full))).toEqual(full);
});

test("scopes are one or both, each once, in their own order", () => {
  expect(parseDriveScopes(["drive:approve", "drive:prompt"])).toEqual([
    "drive:prompt",
    "drive:approve",
  ]);
  for (const bad of [[], ["drive:prompt", "drive:prompt"], ["x"], "x", null])
    expect(parseDriveScopes(bad)).toBeNull();
});

test("the published value is taken whole or not at all", () => {
  const published = {
    hosts: [
      {
        connection_id: "share-box",
        generation: 3,
        state: "ready" as const,
        as_of: 5,
        terminals: [{ ...entry, driver: { ...facts, lapsed: false } }],
        actions: [
          {
            terminal: "term-1",
            offers: [
              { kind: "take" as const, scopes: ["drive:prompt" as const] },
            ],
            why_not: null,
            input: { prompt: null, approve: "Approvals only.", keys: null },
          },
        ],
      },
    ],
  };
  expect(parseWorldShareDrivers(published)).toEqual(published);
  const host = published.hosts[0]!;
  for (const bad of [
    undefined,
    {},
    { hosts: [{ ...host, state: "odd" }] },
    { hosts: [{ ...host, terminals: [entry] }] },
    { hosts: [{ ...host, connection_id: 4 }] },
    { hosts: [{ ...host, actions: undefined }] },
    { hosts: [{ ...host, actions: [{ terminal: "term-1", offers: [] }] }] },
  ])
    expect(parseWorldShareDrivers(bad)).toBeNull();
});

test("a terminal's line says whose agent it is, who drives it and for what", () => {
  expect(
    sharedTerminalLine({ ...entry, driver: { ...facts, lapsed: true } }, devB),
  ).toBe(
    "term-1 · Dev A's agent, driven by Dev B (you) (prompts), lapsed · Dev A agreed to Dev B (you) driving (prompts)",
  );
});
