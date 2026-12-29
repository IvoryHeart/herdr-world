import { afterEach, test, expect } from "bun:test";
import {
  mkdirSync,
  realpathSync,
  mkdtempSync,
  symlinkSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  candidateFolders,
  configuredHome,
  hostFoldersFor,
  sessionRoots,
} from "./harness-folders";
import { shTestHost, coreTestHost } from "../host-access/testing/hosts";
import { memorySources, type HostEnvironment } from "../memory/adapters";
import { runMemoryRequest } from "../memory/engine";
import { localMemoryFiles } from "../memory/files";
import { createAgentSessionFileAccess } from "./session-file-access";
const scratch: string[] = [];
afterEach(() => {
  for (const path of scratch.splice(0))
    rmSync(path, { recursive: true, force: true });
});
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "world-homes-")));
  scratch.push(root);
  const home = join(root, "home");
  const paths = [".claude_personal", ".claude_work"].map((name) =>
    join(home, name),
  );
  for (const config of [
    ...paths,
    join(root, "outside"),
    join(home, ".claude_backup"),
    join(home, ".claude-code-router"),
  ]) {
    mkdirSync(join(config, "projects/room"), { recursive: true });
    writeFileSync(join(config, "projects/room/example.jsonl"), "{}");
    writeFileSync(join(config, "settings.json"), "{}");
    writeFileSync(join(config, "CLAUDE.md"), "notes");
  }
  symlinkSync(join(root, "outside"), join(home, ".claude_out"));
  mkdirSync(join(home, ".claude_empty"));
  return { home, paths, env: { HOME: home } };
}

test("the same marked accounts on local, TUI and core hosts, deduped by real path", async () => {
  const ctx = fixture();
  symlinkSync(ctx.paths[0]!, join(ctx.home, ".claude_second"));
  const local = candidateFolders("claude", ctx);
  expect(local.map((f) => f.path)).toEqual(ctx.paths);
  expect(local.map((f) => f.label)).toEqual(["personal", "work"]);
  expect(
    candidateFolders("claude", {
      ...ctx,
      env: { CLAUDE_CONFIG_DIR: ctx.paths[1] },
    })[0]?.found_by,
  ).toEqual(["service", "marker"]);
  for (const testHost of [shTestHost(ctx.env), coreTestHost(ctx.env)]) {
    const shell = testHost.shell;
    expect(await hostFoldersFor(shell, "claude", ctx)).toEqual(local);
    const files = createAgentSessionFileAccess({
      shell,
      shQuote: (s) => s,
      runBinaryProcessWithTimeout: async () => {
        throw Error("wrong host");
      },
    });
    const rows = await files.listCensusFiles!();
    expect(rows.map((f) => f.path).sort()).toEqual(
      ctx.paths.map((p) => join(p, "projects/room/example.jsonl")),
    );
  }
});
test("discovery is bounded and rejects partial marker evidence", () => {
  const ctx = fixture();
  mkdirSync(join(ctx.home, ".claude_partial/projects"), { recursive: true });
  expect(candidateFolders("claude", ctx)).toHaveLength(2);
  for (let i = 0; i < 80; i++)
    mkdirSync(join(ctx.home, ".codex-" + i, "sessions"), { recursive: true });
  expect(candidateFolders("codex", ctx)).toHaveLength(8);
});
test("registry precedence, separate data, tilde and native profiles", () => {
  const { home } = fixture();
  const env = {
    PI_CONFIG_DIR: "custom",
    KIMI_CODE_HOME: "~/k",
    GROK_HOME: "~/g",
    GROK_CONFIG_DIR: "~/first",
    HERMES_HOME: "~/h",
    ANTIGRAVITY_CLI_CONFIG_DIR: "~/hooks",
    ANTIGRAVITY_HOME: "",
    GEMINI_HOME: "~/data",
  };
  const ctx = { home, env };
  expect(configuredHome("grok", ctx)).toBe(join(home, "first"));
  expect(configuredHome("kimi", ctx)).toBe(join(home, "k"));
  expect(configuredHome("hermes", ctx)).toBe(join(home, "h"));
  expect(configuredHome("antigravity-cli", ctx)).toBe(join(home, "hooks"));
  expect(configuredHome("antigravity-cli", ctx, true)).toBe(join(home, "data"));
  expect(
    configuredHome("claude", { home, env: { CLAUDE_CONFIG_DIR: "relative" } }),
  ).toBe(join(home, ".claude"));
  const root = join(home, "custom/profiles/test/agent");
  mkdirSync(root, { recursive: true });
  expect(sessionRoots("omp", ctx)).toContain(join(root, "sessions"));
});
test("memory reads both user folders and merges the common project path", async () => {
  const { home, paths, env } = fixture();
  const project = { id: "project", label: "example", path: home };
  const host = (await runMemoryRequest(localMemoryFiles({ environment: env }), {
    action: "environment",
    paths: [home],
  })) as HostEnvironment;
  const sources = memorySources(
    [project],
    [{ id: "one", harness: "claude", project_id: project.id, path: home }],
    host,
  );
  for (const root of paths)
    expect(sources.some((s) => s.path === join(root, "CLAUDE.md"))).toBe(true);
  expect(
    sources.filter((s) => s.path === join(home, "CLAUDE.md")),
  ).toHaveLength(1);
});
