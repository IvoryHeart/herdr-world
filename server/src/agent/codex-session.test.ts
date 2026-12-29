import { afterEach, describe, expect, test } from "bun:test";
import {
  mkdtemp,
  mkdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgentSessionFileAccess,
  localAgentSessionFiles,
} from "./session-file-access";
import {
  createAgentSessionResolverContext,
  resolveAgentSession,
} from "./session-resolver";
import { shQuote } from "../utils/process-utils";

const id = "00000000-0000-4000-8000-000000000001";
const previousHome = process.env.CODEX_HOME;
const roots: string[] = [];

afterEach(async () => {
  if (previousHome === undefined) delete process.env.CODEX_HOME;
  else process.env.CODEX_HOME = previousHome;
  await Promise.all(
    roots.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

async function setup() {
  const root = await mkdtemp(join(tmpdir(), "codex session's-"));
  roots.push(root);
  process.env.CODEX_HOME = root;
  const directory = join(root, "sessions", "2026", "10", "20");
  await mkdir(directory, { recursive: true });
  const path = join(directory, `rollout-2026-10-20T20-19-45-${id}.jsonl`);
  await writeFile(
    path,
    JSON.stringify({ type: "session_meta", payload: { id, cwd: "/repo" } }) +
      "\n",
  );
  return { root, path };
}

const agent = () => ({
  agent: { agent: "codex", agent_session: { kind: "id", value: id } },
});

describe("Codex transcript lookup", () => {
  test("uses CODEX_HOME, exact IDs and archived sessions", async () => {
    const { root, path } = await setup();
    expect((await localAgentSessionFiles.findCodexSessionById(id))?.path).toBe(
      path,
    );
    await expect(
      localAgentSessionFiles.findCodexSessionById(id.slice(0, 8)),
    ).rejects.toThrow("complete");
    await rm(path);
    const archive = join(root, "archived_sessions");
    await mkdir(archive);
    const archived = join(archive, `rollout-${id}.jsonl`);
    await writeFile(archived, "{}\n");
    expect((await localAgentSessionFiles.findCodexSessionById(id))?.path).toBe(
      archived,
    );
    await writeFile(path, "{}\n");
    await expect(
      localAgentSessionFiles.findCodexSessionById(id),
    ).rejects.toThrow("Multiple");
  });

  test("remote IDs never search or stat local paths", async () => {
    await setup();
    const stats: string[] = [];
    let lookups = 0;
    const files = {
      ...localAgentSessionFiles,
      remote: true,
      async findCodexSessionById() {
        lookups++;
        return { path: "/remote/rollout.jsonl", mtimeMs: 1000 };
      },
      async statFile(path: string) {
        stats.push(path);
        return { path, mtimeMs: 1000 };
      },
    };
    const context = createAgentSessionResolverContext();
    for (let i = 0; i < 2; i++) {
      const result = await resolveAgentSession(
        { pane_id: "p1" },
        async () => agent(),
        files,
        context,
      );
      expect(result.path).toBe("/remote/rollout.jsonl");
    }
    expect(lookups).toBe(1);
    expect(stats).toEqual(["/remote/rollout.jsonl"]);
  });

  test("executes single SSH commands with quoted paths and rejects invalid IDs before SSH", async () => {
    const { root, path } = await setup();
    const bin = join(root, "bin");
    await mkdir(bin);
    for (const command of [
      "env",
      "find",
      "stat",
      "realpath",
      "readlink",
      "printenv",
    ])
      await symlink(Bun.which(command)!, join(bin, command));
    let calls = 0;
    const commands: string[] = [];
    const files = createAgentSessionFileAccess({
      sshHost: "fixture",
      shQuote,
      async runBinaryProcessWithTimeout(argv) {
        calls++;
        // Only the single-command tools used on a plain sh host, no interpreter.
        const command = argv.at(-1)!;
        commands.push(command);
        expect(command).toStartWith("env LC_ALL=C '");
        expect(command).not.toContain("\n");
        const proc = Bun.spawn(["/bin/sh", "-c", command], {
          env: { ...process.env, PATH: bin },
          stdout: "pipe",
          stderr: "pipe",
        });
        const [stdout, stderr, code] = await Promise.all([
          new Response(proc.stdout).arrayBuffer(),
          new Response(proc.stderr).text(),
          proc.exited,
        ]);
        return { code, stdout: Buffer.from(stdout), stderr };
      },
    });
    expect((await files.findCodexSessionById(id))?.path).toBe(
      await realpath(path),
    );
    const searches = commands.filter((command) =>
      command.startsWith("env LC_ALL=C 'find' "),
    );
    expect(
      searches.filter((command) => command.includes("'-maxdepth' '0'")),
    ).toHaveLength(2);
    expect(
      searches.filter((command) => command.includes("'.codex[_-]*'")),
    ).toHaveLength(1);
    expect(searches.filter((command) => command.includes(id))).toHaveLength(2);
    expect(searches).toHaveLength(5);
    expect(
      commands
        .filter((command) => command.startsWith("env LC_ALL=C 'printenv' "))
        .sort(),
    ).toEqual(
      ["CODEX_HOME", "HOME"].map(
        (name) => "env LC_ALL=C 'printenv' '" + name + "' </dev/null",
      ),
    );
    const beforeInvalid = calls;
    await expect(files.findCodexSessionById("$(whoami)")).rejects.toThrow(
      "complete",
    );
    expect(calls).toBe(beforeInvalid);
    const archive = join(root, "archived_sessions");
    await mkdir(archive);
    const archived = join(archive, `rollout-${id}.jsonl`);
    await writeFile(archived, "{}\n");
    await expect(files.findCodexSessionById(id)).rejects.toThrow("Multiple");
    await rm(path);
    expect((await files.findCodexSessionById(id))?.path).toBe(archived);
    await rm(archived);
    expect(await files.findCodexSessionById(id)).toBeNull();
  });

  test("missing association directs a starting Codex pane to Terminal", async () => {
    const result = await resolveAgentSession({ pane_id: "p1" }, async () => ({
      agent: { agent: "codex" },
    }));
    expect(result.status).toBe("missing_session");
    expect(result.detail).toContain("Terminal");
    expect(result.detail).not.toContain("--no-daemon");
    expect(result.detail).not.toContain("not installed");
    expect(result.command).toBeUndefined();
  });
});
