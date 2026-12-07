import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SESSION_AGENTS } from "../server/src/agent/chat-harnesses";
import { WORLD_HARNESSES as CLI_HARNESSES } from "../server/src/cli/harness-names";
import { coreHarnessNames } from "../server/src/herdr-core/harness";
import { WORLD_HARNESSES } from "../shared/harnessLabels";
import {
  AMBIGUOUS,
  AMBIGUOUS_ALIASES,
  EXEMPT,
  HARNESS_WORDS,
  harnessNamesProblems,
  ORDINARY_LITERAL,
  parseHarnessNamesBaseline,
  pruneHarnessNames,
  scanHarnessNames,
  sharedSource,
} from "./check-harness-names";

test("a harness or provider name counts in any spelling, comments and strings included", () => {
  const source = [
    'if (agent === "codex") return;',
    "const claudeConfig = process.env.CLAUDE_CONFIG_DIR;",
    "// Kimi records its wire log here.",
    'const options = { kind: "openai-completions" };',
    "export const readPiSession = () => null;",
    "const dir = `${home}/.claude/projects`;",
    'const s = "a harness, named generically";',
  ].join("\n");
  expect(scanHarnessNames(source)).toEqual([1, 2, 3, 4, 5, 6]);
});

test("whole words and joined identifier components count: OpenAI, OpenCode, openCodeRunner", () => {
  const source = [
    'export const PROVIDERS = ["OpenAI", "OpenCode"];',
    "class OpenAIProvider {}",
    "const openCodeRunner = null;",
    "const KIMICODECLI_HOME = 1;",
    "const opening = codeOf(aiTool);",
  ].join("\n");
  expect(scanHarnessNames(source)).toEqual([1, 2, 3, 4]);
});

test("an ambiguous id as a whole string literal names the harness; as an everyday word it does not", () => {
  const path = "web/src/newHarnessOptions.ts";
  expect(
    scanHarnessNames(
      [
        'export const HARNESSES = ["cursor", "amp"];',
        'if (h === "cursor") open();',
        "type Kind = 'pig' | 'crush';",
        "const ids = [`maki`, `command-code`];",
        'const agent = { harness: "cursor-agent" };',
        "switch (h) {",
        '  case "prime-agent":',
        "}",
      ].join("\n"),
      path,
    ),
  ).toEqual([1, 2, 3, 4, 5, 7]);
  // A read by index, or a list beside other words, still names the harness.
  expect(
    scanHarnessNames(
      [
        "export function canLaunchHarness(installedHarnesses) {",
        '  return !!installedHarnesses["cursor"];',
        "}",
        'export const MORE = ["cursor", "amp", "other", "unknown", "none"];',
        'type Installed = Record<string, boolean>; type C = Installed["amp"];',
        'type Rest = Omit<Harnesses, "cursor">;',
        "const cursor = rows.cursor;",
        "// after `cursor` if given",
        'text.replace(/&/g, "&amp;");',
      ].join("\n"),
      path,
    ),
  ).toEqual([2, 4, 5, 6]);
  // Only the pinned everyday sites are exempt, only in their own file, and
  // each is still there.
  const pinned: [source: string, inFile: string][] = [
    [
      'function readCursor(r: Reader): FrameData["cursor"] {}',
      'FrameData["cursor"]',
    ],
    [
      'type Page = Omit<AgentHistory, "messages" | "cursor">;',
      "Omit<AgentHistory,",
    ],
    [
      'const TERMINAL_BASE_COLOR_KEYS = ["background", "cursor"] as const;',
      "TERMINAL_BASE_COLOR_KEYS = [",
    ],
  ];
  ORDINARY_LITERAL.forEach((site, index) => {
    const [source, inFile] = pinned[index]!;
    expect(site.reason.trim()).not.toBe("");
    expect(scanHarnessNames(source, site.path)).toEqual([]);
    expect(scanHarnessNames(source, path)).toEqual([1]);
    expect(readFileSync(site.path, "utf8")).toContain(inFile);
  });
  expect(ORDINARY_LITERAL).toHaveLength(pinned.length);
});

test("everyday words, constants, source paths and package names are not harness names", () => {
  const source = [
    "// Chrome on Android shows it in a frame.",
    "const turn = 2 * Math.PI;",
    "// `owned` prints the running PIDs.",
    'text.replace(/&/g, "&amp;");',
    "const cursor = rows.cursor;",
    "// The tap (usage/claude-tap.ts) writes it.",
    'import { SqliteStorage } from "@earendil-works/pi-durable/storage/sqlite";',
    "// pi-lens-ignore: no-unsafe-dictionary-any",
    "const kilobytes = 4;",
    "const api = apiOf(epic);",
  ].join("\n");
  expect(scanHarnessNames(source)).toEqual([]);
  // A dot folder is a harness's path, not a source file's.
  expect(scanHarnessNames('const rules = ".claude/rules/a.ts";')).toEqual([1]);
});

test("every harness in the registries is linted or named ambiguous with a reason", () => {
  const ids = new Set([
    ...WORLD_HARNESSES,
    ...CLI_HARNESSES,
    ...SESSION_AGENTS,
    ...coreHarnessNames(),
  ]);
  expect(ids.size).toBeGreaterThan(20);
  for (const id of ids) {
    const first = id.split("-")[0];
    expect(
      HARNESS_WORDS.has(id) ||
        HARNESS_WORDS.has(first) ||
        Boolean(AMBIGUOUS[id]?.trim()) ||
        AMBIGUOUS_ALIASES.has(id),
    ).toBe(true);
    // An ambiguous id's literal counts, so a list of it fails the ratchet.
    if (AMBIGUOUS[id] || AMBIGUOUS_ALIASES.has(id))
      expect(scanHarnessNames(`const h = ["${id}"];`)).toEqual([1]);
  }
});

test("tests, test data, the registry, the composition root and service adapters are exempt; views never are", () => {
  for (const path of [
    "server/src/agent/session-resolver.test.ts",
    "web/src/world/town/town.browser.test.ts",
    "web/src/world/usage/usageFixture.ts",
    "server/src/herdr-core/headless-fixture.ts",
    "server/src/usage/testing/factory.ts",
    "shared/harnessLabels.ts",
    "shared/harnessRegistry.ts",
    "server/src/agent/chat-harnesses.ts",
    "server/src/index.ts",
    "server/src/usage/claude-tap.ts",
    "server/src/agent/grok-session.ts",
    "server/src/harnesses/kimi/paths.ts",
    "server/src/memory/demo.ts",
  ])
    expect(sharedSource(path)).toBe(false);
  for (const path of [
    "server/src/agent/session-resolver.ts",
    "server/src/memory/worker.py",
    "shared/usage.ts",
    "web/src/claudeCommands.ts",
    "web/src/components/CodexSessionLink.css",
    "web/src/harnesses/kimi/Panel.tsx",
  ])
    expect(sharedSource(path)).toBe(true);
  expect(sharedSource("docs/HELP.md")).toBe(false);
  expect(sharedSource("scripts/crew.ts")).toBe(false);
  for (const exempt of EXEMPT) expect(exempt.reason.trim()).not.toBe("");
});

test("a new name fails, a removed one asks for --prune, and the allowance only shrinks", () => {
  const base = {
    "server/src/a.ts": { lines: 2, move: "to its adapter" },
    "server/src/old.ts": { lines: 3, move: "to its adapter" },
  };
  expect(
    harnessNamesProblems({ "server/src/a.ts": [1, 2] }, base, base),
  ).toEqual([
    expect.stringContaining("server/src/old.ts: names a harness on 0 lines"),
  ]);
  expect(
    harnessNamesProblems(
      { "server/src/a.ts": [1, 2, 3], "server/src/old.ts": [1, 2, 3] },
      base,
      base,
    )[0],
  ).toContain("names a harness on 3 lines (1, 2, 3), baseline 2");
  expect(
    harnessNamesProblems(
      { "server/src/new.ts": [4] },
      { "server/src/new.ts": { lines: 1, move: "x" } },
      {},
    ),
  ).toEqual([
    expect.stringContaining("baseline may only shrink (base 0, now 1)"),
  ]);
  // A renamed file keeps its old allowance, and no more.
  const renamed = { "server/src/moved.ts": "server/src/old.ts" };
  expect(
    harnessNamesProblems(
      { "server/src/moved.ts": [1, 2, 3] },
      { "server/src/moved.ts": { lines: 3, move: "x" } },
      base,
      renamed,
    ),
  ).toEqual([]);
  expect(
    harnessNamesProblems(
      { "server/src/moved.ts": [1, 2, 3, 4] },
      { "server/src/moved.ts": { lines: 4, move: "x" } },
      base,
      renamed,
    ),
  ).toEqual([expect.stringContaining("may only shrink (base 3, now 4)")]);
});

test("--prune lowers allowances, keeps their reasons and drops files with none", () => {
  expect(
    pruneHarnessNames(
      { "shared/b.ts": [7] },
      {
        "shared/b.ts": { lines: 4, move: "registry order" },
        "shared/a.ts": { lines: 1, move: "generic wording" },
      },
    ),
  ).toEqual({ "shared/b.ts": { lines: 1, move: "registry order" } });
});

test("the baseline records where each file's names move, only for shared source", () => {
  const baseline = (files: unknown) => JSON.stringify({ version: 1, files });
  expect(() =>
    parseHarnessNamesBaseline(
      baseline({ "shared/a.ts": { lines: 1, move: " " } }),
    ),
  ).toThrow("where its harness specifics move");
  expect(() =>
    parseHarnessNamesBaseline(
      baseline({ "shared/harnessLabels.ts": { lines: 1, move: "x" } }),
    ),
  ).toThrow();
  expect(() =>
    parseHarnessNamesBaseline(
      baseline({ "shared/a.ts": { lines: 0, move: "x" } }),
    ),
  ).toThrow();
  const committed = parseHarnessNamesBaseline(
    readFileSync("scripts/harness-names-baseline.json", "utf8"),
  );
  expect(Object.keys(committed).length).toBeGreaterThan(0);
});
