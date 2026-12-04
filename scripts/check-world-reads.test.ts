import { expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseWorldReadsBaseline,
  pruneWorldReads,
  scanWorldReads,
  viewSource,
  worldReadsProblems,
} from "./check-world-reads";

function scan(source: string) {
  return { "web/src/View.tsx": scanWorldReads("web/src/View.tsx", source) };
}

test("raw runtime reads include aliases, optional/computed access and destructuring, not writes or inert text", () => {
  const sites = scan(`
    interface Workspace { workspace_id: string; label: string; }
    interface Tab { tab_id: string; workspace_id: string; label: string; }
    declare const workspace: Workspace;
    declare const pane: { agent_status: string };
    declare const tab: Tab | undefined;
    declare const menu: { label: string };
    const alias = workspace;
    export const shown = alias.label + workspace["label"] + tab?.label;
    export const { label: title } = alias;
    export const status = pane.agent_status + pane?.["agent_status"];
    export const { agent_status: state } = pane;
    alias.label = "renamed";
    pane.agent_status = "idle";
    delete pane.agent_status;
    export const unrelated = menu.label;
    // pane.agent_status, workspace.label
    export const text = "pane.agent_status and workspace.label";
  `);
  expect(sites["web/src/View.tsx"].agent_status).toHaveLength(3);
  expect(sites["web/src/View.tsx"].runtime_label).toHaveLength(4);
});

test("runtime collection callbacks retain row aliases", () => {
  const sites = scan(`
    export const names = state.tabs.map((t) => t.label);
    export const all = state.workspaces.reduce((acc, item) => acc + item.label, "");
    export const menu = options.map((item) => item.label);
  `);
  expect(sites["web/src/View.tsx"].runtime_label).toHaveLength(2);
});

test("raw-label classification follows projected and structural runtime rows", () => {
  const sites = scan(`
    interface Workspace { label: string; workspace_id: string; }
    type OnlyLabel = { [P in keyof Workspace as P extends "label" ? P : never]: Workspace[P] };
    declare const projected: OnlyLabel;
    declare const runtime: { workspace_id: string; label: string };
    export const names = projected.label + runtime.label;
  `);
  expect(sites["web/src/View.tsx"].runtime_label).toHaveLength(2);
});

test("production views are covered while decode modules and synthetic/test code are excluded", () => {
  for (const file of [
    "View.tsx",
    "store/refresh.ts",
    "world/board/Board.tsx",
    "world/town/scene/model.ts",
    "views/runtimeDecode.ts",
  ])
    expect(viewSource(`web/src/${file}`)).toBe(true);
  for (const file of [
    "View.test.tsx",
    "View.spec.ts",
    "View.browser.tsx",
    "testing/view.ts",
    "__tests__/view.ts",
    "fixtures/view.ts",
    "view.fixture.ts",
    "view.cases.ts",
    "view.browserMock.ts",
    "world/board/boardFixture.ts",
    "world/town/townScaleScene.ts",
    "world/scale/scene.ts",
    "world/runtimeDecode.ts",
    "world/runtimeStore.ts",
    "world/worldReplica.ts",
  ])
    expect(viewSource(`web/src/${file}`)).toBe(false);
  expect(viewSource("server/src/view.ts")).toBe(false);
});

test("a planted agent_status read fails; allowance inflation cannot bless it", () => {
  const reads = scan(
    "declare const pane: { agent_status: string }; export const status = pane.agent_status;",
  );
  expect(worldReadsProblems(reads, {})).toEqual([
    expect.stringContaining("agent_status: 1 reads"),
  ]);
  const inflated = {
    "web/src/View.tsx": { agent_status: 1, runtime_label: 0 },
  };
  expect(worldReadsProblems(reads, inflated, {})).toEqual([
    expect.stringContaining("baseline may only shrink"),
  ]);
  expect(worldReadsProblems(reads, inflated, inflated)).toEqual([]);
});

test("retired reads require pruning and pruning never adds or raises allowances", () => {
  const allowed = { "web/src/View.tsx": { agent_status: 2, runtime_label: 1 } };
  const reads = scan(
    "declare const pane: { agent_status: string }; export const status = pane.agent_status;",
  );
  expect(worldReadsProblems(reads, allowed)).toHaveLength(2);
  const lowered = pruneWorldReads(reads, allowed);
  expect(lowered).toEqual({
    "web/src/View.tsx": { agent_status: 1, runtime_label: 0 },
  });
  expect(worldReadsProblems(reads, lowered, allowed)).toEqual([]);
  expect(pruneWorldReads(reads, {})).toEqual({});
  expect(pruneWorldReads({}, allowed)).toEqual({});
});

test("malformed and excluded-file baselines fail closed", () => {
  for (const files of [
    [],
    null,
    { "web/src/View.tsx": { agent_status: -1, runtime_label: 0 } },
    { "web/src/View.tsx": { agent_status: 0, runtime_label: 0 } },
    { "web/src/View.test.tsx": { agent_status: 1, runtime_label: 0 } },
  ])
    expect(() =>
      parseWorldReadsBaseline(JSON.stringify({ version: 1, files })),
    ).toThrow();
  expect(parseWorldReadsBaseline('{"version":1,"files":{}}')).toEqual({});
});

test("real CLI rejects a planted read and baseline inflation, including with --prune", () => {
  const root = mkdtempSync(join(tmpdir(), "world-reads-"));
  const env = {
    ...process.env,
    GIT_DIR: undefined,
    GIT_WORK_TREE: undefined,
    GIT_INDEX_FILE: undefined,
    HERDR_WORLD_RATCHET_TARGET: "HEAD",
  };
  const baseline = join(root, "scripts/world-reads-baseline.json");
  try {
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "web/src"), { recursive: true });
    writeFileSync(baseline, '{"version":1,"files":{}}\n');
    for (const args of [
      ["init", "--quiet"],
      ["add", "."],
      [
        "-c",
        "user.name=World test",
        "-c",
        "user.email=world-test@example.test",
        "commit",
        "--quiet",
        "--no-gpg-sign",
        "-m",
        "baseline",
      ],
    ]) {
      const result = Bun.spawnSync(["git", ...args], {
        cwd: root,
        env,
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(result.exitCode).toBe(0);
    }
    const run = (...args: string[]) =>
      Bun.spawnSync(
        [
          process.execPath,
          fileURLToPath(new URL("check-world-reads.ts", import.meta.url)),
          ...args,
        ],
        { cwd: root, env, stdout: "pipe", stderr: "pipe" },
      );
    expect(run().exitCode).toBe(0);
    writeFileSync(
      join(root, "web/src/View.ts"),
      "export const status = pane.agent_status;",
    );
    const planted = run();
    expect(planted.exitCode).toBe(1);
    expect(planted.stderr.toString()).toContain("agent_status: 1 reads");
    const inflated =
      '{"version":1,"files":{"web/src/View.ts":{"agent_status":1,"runtime_label":0}}}\n';
    writeFileSync(baseline, inflated);
    const raised = run("--prune");
    expect(raised.exitCode).toBe(1);
    expect(raised.stderr.toString()).toContain("baseline may only shrink");
    expect(readFileSync(baseline, "utf8")).toBe(inflated);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
