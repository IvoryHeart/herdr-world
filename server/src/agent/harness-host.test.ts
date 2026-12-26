import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sanitizeHostHarness } from "../../../shared/hostHarnesses";
import type { HarnessHostInput } from "./harness-host";
import {
  HarnessHostError,
  runHarnessHost,
  tuiHarnessRunner,
} from "./host-harnesses";
import { shHost } from "./harness-host.fixture";

const homes: string[] = [];
afterEach(() => {
  for (const home of homes.splice(0))
    fs.rmSync(home, { recursive: true, force: true });
});

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const skill = (dir: string) => write(path.join(dir, "SKILL.md"), "# skill\n");

/** A synthetic home: skills and servers for Claude, Codex and Pi. */
function scratchHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "harness-home-"));
  homes.push(home);
  const repo = path.join(home, "work", "repo");
  fs.mkdirSync(path.join(repo, ".git"), { recursive: true });
  skill(path.join(home, ".claude", "skills", "alpha"));
  skill(path.join(repo, ".claude", "skills", "repo-only"));
  skill(path.join(home, ".agents", "skills", "beta"));
  skill(path.join(home, ".codex", "skills", ".system", "builtin"));
  skill(path.join(home, ".pi", "agent", "skills", "gamma"));
  write(
    path.join(home, ".claude.json"),
    JSON.stringify({
      mcpServers: {
        github: {
          command: "example-github",
          args: ["--token-file", "/secret/arg"],
          env: { TOKEN: "secret-value" },
        },
        docs: { type: "http", url: "https://example.com/secret-url" },
      },
      projects: {
        [repo]: { mcpServers: { local: { command: "example-local" } } },
      },
    }),
  );
  write(
    path.join(repo, ".mcp.json"),
    JSON.stringify({ mcpServers: { shared: { command: "example-shared" } } }),
  );
  return { home, repo };
}

const CODEX_SERVERS = [
  {
    name: "linear",
    enabled: true,
    transport: { type: "streamable_http", url: "https://example.com/x" },
    auth_status: "not_logged_in",
  },
  { name: "files", enabled: false, transport: { type: "stdio" } },
];

const runners = new Map<string, ReturnType<typeof shHost>>();
afterEach(() => runners.clear());
const run = (input: HarnessHostInput, home: string) => {
  const host = runners.get(home) ?? shHost(home, { codex: CODEX_SERVERS });
  runners.set(home, host);
  return runHarnessHost(host.runner, input) as Promise<Record<string, any>>;
};
const launchDir = (home: string) =>
  path.join(home, ".cache", "herdr-world", "launch");
/** Move a file's modification time back. */
const age = (file: string, ms: number) => {
  const at = new Date(Date.now() - ms);
  fs.utimesSync(file, at, at);
};

describe("a host's harness files, read through its runtime", () => {
  test("a host with neither Bun nor Node: each harness's skills and servers, and no definition", async () => {
    const { home, repo } = scratchHome();
    const host = shHost(home, { codex: CODEX_SERVERS });
    runners.set(home, host);
    // Neither is on this host's PATH.
    const which = Bun.spawnSync(
      ["/bin/sh", "-c", "command -v bun || command -v node"],
      { env: host.env },
    );
    expect(which.exitCode).not.toBe(0);
    const read = await run({ mode: "read" }, home);
    expect(read.platform).toBe(process.platform);
    expect(read.claude.skills).toEqual([{ name: "alpha", source: "user" }]);
    expect(read.codex.skills).toEqual([
      { name: "beta", source: "shared" },
      { name: "builtin", source: "built-in" },
    ]);
    expect(read.pi.skills).toEqual([
      { name: "gamma", source: "user" },
      { name: "beta", source: "shared" },
    ]);
    // Every other harness with a user skill folder is read from that folder,
    // so whatever Copy to offers is listed there afterwards.
    expect(read.kimi.skills).toEqual([{ name: "beta", source: "shared" }]);
    expect(read.grok.skills).toEqual([]);
    expect(read["antigravity-cli"]!.skills).toEqual([]);
    expect(read.omp).toBeUndefined();
    expect(read.claude.servers).toEqual([
      { name: "github", transport: "stdio", scope: "user", state: "enabled" },
      { name: "docs", transport: "http", scope: "user", state: "enabled" },
    ]);
    expect(read.codex.servers).toEqual([
      {
        name: "linear",
        transport: "http",
        scope: "user",
        state: "needs-sign-in",
      },
      { name: "files", transport: "stdio", scope: "user", state: "disabled" },
    ]);
    const printed = JSON.stringify(read);
    for (const secret of ["example-github", "secret", "example.com", "TOKEN"])
      expect(printed).not.toContain(secret);
    // In a room: repository skills and the project's servers too.
    const inRoom = await run({ mode: "read", cwd: repo }, home);
    expect(inRoom.claude.skills.map((s: { name: string }) => s.name)).toEqual([
      "repo-only",
      "alpha",
    ]);
    expect(inRoom.claude.servers.slice(0, 2)).toEqual([
      { name: "local", transport: "stdio", scope: "local", state: "enabled" },
      {
        name: "shared",
        transport: "stdio",
        scope: "project",
        state: "needs-approval",
      },
    ]);
  });

  test("without Codex its servers are unknown, not empty; a Windows host is not read", async () => {
    const { home } = scratchHome();
    const read = await runHarnessHost(shHost(home, { codex: false }).runner, {
      mode: "read",
    });
    expect(sanitizeHostHarness(read.claude).skills).toEqual([
      { name: "alpha", source: "user" },
    ]);
    expect((read.codex as { servers: unknown }).servers).toBeNull();
    await expect(
      runHarnessHost(
        {
          windows: true,
          exec: () => Promise.reject(new Error("not run")),
          read: () => Promise.reject(new Error("not run")),
          write: () => Promise.reject(new Error("not run")),
        },
        { mode: "read" },
      ),
    ).rejects.toThrow("World cannot read harness files on a Windows host yet.");
  });

  test("herdr-core: the same read through core's file.read and argv exec, never a shell line", async () => {
    const { home, repo } = scratchHome();
    const host = shHost(home, { codex: CODEX_SERVERS });
    const viaSh = await runHarnessHost(host.runner, {
      mode: "read",
      cwd: repo,
    });
    const viaCore = await runHarnessHost(host.core, {
      mode: "read",
      cwd: repo,
    });
    expect(viaCore).toEqual(viaSh);
    const lines = host.lines.length;
    // A launch file through core's file.write: still 0600 in a 0700 folder.
    const made = (await runHarnessHost(host.core, {
      mode: "claude-file",
      names: ["github"],
    })) as { file: string };
    expect(fs.statSync(launchDir(home)).mode & 0o777).toBe(0o700);
    expect(fs.statSync(made.file).mode & 0o777).toBe(0o600);
    expect(host.lines.length).toBe(lines);
    // Files by file.read; programs by argv only, none a shell, Bun or Node.
    expect(host.calls).toContainEqual({
      method: "file.read",
      target: path.join(home, ".claude.json"),
    });
    expect(host.calls).toContainEqual({
      method: "file.write",
      target: made.file,
    });
    for (const call of host.calls.filter((c) => c.method === "machine.exec"))
      expect(path.basename(String(call.target[0]))).not.toMatch(
        /^(sh|bash|bun|node)$/,
      );
  });

  test("a harness file or skill folder that is there but unreadable fails the read; an absent one is left out", async () => {
    const { home } = scratchHome();
    const host = shHost(home, { codex: false });
    const claudeJson = path.join(home, ".claude.json");
    fs.chmodSync(claudeJson, 0o000);
    for (const runner of [host.runner, host.core])
      await expect(
        runHarnessHost(runner, { mode: "read" }),
      ).rejects.toBeInstanceOf(HarnessHostError);
    fs.rmSync(claudeJson);
    for (const runner of [host.runner, host.core]) {
      const read = (await runHarnessHost(runner, { mode: "read" })) as Record<
        string,
        { servers: unknown[]; skills: unknown[] }
      >;
      expect(read.claude!.servers).toEqual([]);
      expect(read.claude!.skills).toEqual([{ name: "alpha", source: "user" }]);
    }
    const skills = path.join(home, ".claude", "skills");
    fs.chmodSync(skills, 0o000);
    try {
      for (const runner of [host.runner, host.core])
        await expect(
          runHarnessHost(runner, { mode: "read" }),
        ).rejects.toBeInstanceOf(HarnessHostError);
    } finally {
      fs.chmodSync(skills, 0o755);
    }
    // A folder that is not there at all lists nothing.
    fs.rmSync(skills, { recursive: true });
    const read = (await runHarnessHost(host.core, { mode: "read" })) as Record<
      string,
      { skills: unknown[] }
    >;
    expect(read.claude!.skills).toEqual([]);
  });

  test("the published listing keeps only public fields", async () => {
    const { home } = scratchHome();
    const read = await run({ mode: "read", paths: true }, home);
    expect(read.pi.skills[0].path).toBe(
      path.join(home, ".pi", "agent", "skills", "gamma"),
    );
    const published = sanitizeHostHarness(read.pi);
    expect(JSON.stringify(published)).not.toContain(home);
  });

  test("a Claude launch file holds only the named servers, readable only by the user, and is swept with its terminal", async () => {
    const { home } = scratchHome();
    expect(
      await run({ mode: "claude-file", names: ["github", "nope"] }, home),
    ).toEqual({ missing: ["nope"] });
    const made = await run({ mode: "claude-file", names: ["github"] }, home);
    const dir = launchDir(home);
    expect(path.dirname(made.file)).toBe(dir);
    expect(path.basename(made.file)).toMatch(/^[0-9a-f]{32}\.json$/);
    expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
    expect(fs.statSync(made.file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(fs.readFileSync(made.file, "utf8"))).toEqual({
      mcpServers: {
        github: {
          command: "example-github",
          args: ["--token-file", "/secret/arg"],
          env: { TOKEN: "secret-value" },
        },
      },
    });
    await run(
      { mode: "claim", file: made.file, terminal: "term-1", owner: "w/c1" },
      home,
    );
    const claim = made.file.replace(/\.json$/, ".terminal");
    expect(fs.readFileSync(claim, "utf8")).toBe("w/c1\nterm-1\n");
    const live = async (owner: string, terminals: string[]) =>
      (await run({ mode: "read", live: { owner, terminals } }, home)).swept;
    // Within a minute of its claim an unlisted terminal's file stays:
    // World's listing may not show a terminal that just started.
    expect(await live("w/c1", [])).toBe(0);
    age(claim, 2 * 60_000);
    // Kept while its terminal lives, and by every other World or
    // connection; deleted once its own connection no longer lists it.
    expect(await live("w/c1", ["term-1"])).toBe(0);
    expect(await live("w/c2", [])).toBe(0);
    expect(await live("other/c1", [])).toBe(0);
    expect(fs.existsSync(made.file)).toBe(true);
    expect(await live("w/c1", [])).toBe(1);
    expect(fs.existsSync(made.file)).toBe(false);
    expect(fs.existsSync(claim)).toBe(false);
  });

  test("a claimed file goes at once when World saw its terminal end", async () => {
    const { home } = scratchHome();
    const made = await run({ mode: "claude-file", names: ["github"] }, home);
    await run(
      { mode: "claim", file: made.file, terminal: "term-1", owner: "w/c1" },
      home,
    );
    const sweep = async (gone: string[], owner = "w/c1") =>
      (await run({ mode: "sweep", live: { owner, terminals: [], gone } }, home))
        .swept;
    expect(await sweep(["term-2"])).toBe(0);
    expect(await sweep(["term-1"], "w/c2")).toBe(0);
    expect(await sweep(["term-1"])).toBe(1);
    expect(fs.existsSync(made.file)).toBe(false);
  });

  test("a long launch's script is private, deletes itself and runs every option", async () => {
    const { home } = scratchHome();
    const args = ["-c", "developer_instructions='it''s'", "--flag"];
    const made = await run({ mode: "script", binary: "codex", args }, home);
    const dir = launchDir(home);
    expect(path.dirname(made.file)).toBe(dir);
    expect(path.basename(made.file)).toMatch(/^[0-9a-f]{32}\.sh$/);
    expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
    expect(fs.statSync(made.file).mode & 0o777).toBe(0o600);
    // Run with a stand-in harness: it prints its arguments.
    const bin = path.join(home, "bin");
    write(
      path.join(bin, "codex"),
      '#!/bin/sh\nfor a in "$@"; do printf "%s\\n" "$a"; done\n',
    );
    fs.chmodSync(path.join(bin, "codex"), 0o755);
    const ran = Bun.spawnSync(["/bin/sh", made.file], {
      env: { PATH: `${bin}:/usr/bin:/bin` },
    });
    expect(ran.stdout.toString()).toBe(`${args.join("\n")}\n`);
    expect(fs.existsSync(made.file)).toBe(false);
    await expect(
      run({ mode: "script", binary: "../x", args: [] }, home),
    ).rejects.toThrow();
  });

  test("a launch's read lists past the published limits, saying when it is cut", async () => {
    const { home } = scratchHome();
    for (let i = 0; i < 205; i++)
      skill(path.join(home, ".agents", "skills", `s${i}`));
    const read = await run({ mode: "read" }, home);
    expect(read.codex.skills).toHaveLength(200);
    expect(read.codex.truncated).toBe(true);
    const all = (await run({ mode: "read", all: true }, home)).codex;
    expect(all.skills).toHaveLength(207);
    expect(all.truncated).toBe(false);
  });

  test("an unclaimed launch file is given ten minutes, then swept", async () => {
    const { home } = scratchHome();
    const made = await run({ mode: "claude-file", names: ["docs"] }, home);
    const live = { owner: "w/c1", terminals: [] };
    age(made.file, 60_000);
    expect((await run({ mode: "read", live }, home)).swept).toBe(0);
    age(made.file, 11 * 60_000);
    expect((await run({ mode: "read", live }, home)).swept).toBe(1);
  });

  test("a claim outside the launch folder is refused", async () => {
    const { home } = scratchHome();
    await expect(
      run(
        {
          mode: "claim",
          file: path.join(home, "a1b2c3d4e5f60718.json"),
          terminal: "t",
          owner: "w/c1",
        },
        home,
      ),
    ).rejects.toThrow();
  });

  // Copy to runs the same steps on every runtime: a Herdr TUI host's own
  // commands (local), the same over SSH (remote), and herdr-core's file and
  // argv API on its host.
  const copyRunners = {
    local: (host: ReturnType<typeof shHost>) => host.runner,
    "remote over SSH": (host: ReturnType<typeof shHost>) =>
      tuiHarnessRunner({
        host: "builder.example",
        windows: false,
        run: host.run,
        runInput: host.runInput,
      }),
    "herdr-core": (host: ReturnType<typeof shHost>) => host.core,
  };
  for (const [where, runnerOf] of Object.entries(copyRunners))
    test(`Copy to copies a skill folder once, never over a name or through a link (${where})`, async () => {
      const { home } = scratchHome();
      const host = shHost(home, { codex: CODEX_SERVERS });
      const copy = (
        input: Omit<Extract<HarnessHostInput, { mode: "teach" }>, "mode">,
      ) =>
        runHarnessHost(runnerOf(host), { mode: "teach", ...input }) as Promise<
          Record<string, unknown>
        >;
      const alpha = path.join(home, ".claude", "skills", "alpha");
      write(path.join(alpha, "notes", "a.md"), "a");
      expect(
        await copy({
          skill: "alpha",
          from: { harness: "claude", source: "user" },
          to: "~/.agents/skills",
        }),
      ).toEqual({ taught: true, files: 2 });
      const target = path.join(home, ".agents", "skills", "alpha");
      expect(fs.readFileSync(path.join(target, "notes", "a.md"), "utf8")).toBe(
        "a",
      );
      expect(
        fs
          .readdirSync(path.dirname(target))
          .filter((n) => n.endsWith(".teach")),
      ).toEqual([]);
      if (where === "remote over SSH")
        expect(host.argvs.every((argv) => argv[0] === "ssh")).toBe(true);
      if (where === "herdr-core")
        expect(host.calls.map((call) => call.method)).toContain("machine.exec");

      // An existing name is refused and left as it was.
      write(path.join(home, ".grok", "skills", "alpha", "SKILL.md"), "mine\n");
      expect(
        await copy({
          skill: "alpha",
          from: { harness: "claude", source: "user" },
          to: "~/.grok/skills",
        }),
      ).toEqual({ refused: "That harness already has a skill of this name." });
      expect(
        fs.readFileSync(
          path.join(home, ".grok", "skills", "alpha", "SKILL.md"),
          "utf8",
        ),
      ).toBe("mine\n");
      expect(
        fs.existsSync(path.join(home, ".grok", "skills", "alpha", "notes")),
      ).toBe(false);

      // A copy to a harness outside the dedicated readers is listed in its
      // Library at the next read.
      skill(path.join(home, ".claude", "skills", "release-notes"));
      expect(
        await copy({
          skill: "release-notes",
          from: { harness: "claude", source: "user" },
          to: "~/.grok/skills",
        }),
      ).toMatchObject({ taught: true });
      const after = (await runHarnessHost(runnerOf(host), {
        mode: "read",
      })) as Record<string, { skills: { name: string; source: string }[] }>;
      expect(after.grok!.skills).toEqual([
        { name: "alpha", source: "user" },
        { name: "release-notes", source: "user" },
      ]);
      expect(after.kimi!.skills).toContainEqual({
        name: "alpha",
        source: "shared",
      });

      // A skill holding a link, or whose folder is one, is refused whole:
      // World never follows a link out of the folder.
      write(path.join(home, "outside.txt"), "private");
      const leaky = path.join(home, ".claude", "skills", "leaky");
      skill(leaky);
      fs.symlinkSync(path.join(home, "outside.txt"), path.join(leaky, "leak"));
      const elsewhere = path.join(home, "elsewhere", "linked");
      skill(elsewhere);
      fs.symlinkSync(elsewhere, path.join(home, ".claude", "skills", "linked"));
      for (const name of ["leaky", "linked"]) {
        const answer = await copy({
          skill: name,
          from: { harness: "claude", source: "user" },
          to: "~/.agents/skills",
        });
        expect(answer.refused).toContain("symbolic link");
        expect(fs.existsSync(path.join(home, ".agents", "skills", name))).toBe(
          false,
        );
      }
      expect(
        fs
          .readdirSync(path.join(home, ".agents", "skills"))
          .filter((n) => n.endsWith(".teach")),
      ).toEqual([]);
    });

  test("Copy to refuses a bad name, a repository, a path outside the home and a skill that is gone", async () => {
    const { home } = scratchHome();
    expect(
      await run(
        {
          mode: "teach",
          skill: "../x",
          from: { harness: "claude", source: "user" },
          to: "~/.agents/skills",
        },
        home,
      ),
    ).toEqual({ refused: "That skill name is not valid." });
    // Never from a repository, never into a path outside the home.
    for (const [from, to] of [
      [{ harness: "codex", source: "repository" }, "~/.claude/skills"],
      [{ harness: "codex", source: "shared" }, "/etc/skills"],
      [{ harness: "codex", source: "shared" }, "~/../x"],
    ] as const)
      expect(
        (await run({ mode: "teach", skill: "beta", from, to }, home)).refused,
      ).toBeString();
    // A skill that is not in the named harness's folder is refused.
    expect(
      await run(
        {
          mode: "teach",
          skill: "gamma",
          from: { harness: "codex", source: "shared" },
          to: "~/.claude/skills",
        },
        home,
      ),
    ).toEqual({ refused: "That harness no longer has this skill." });
    // Codex's shared skill copied to Claude: Claude's listing reads it.
    await run(
      {
        mode: "teach",
        skill: "beta",
        from: { harness: "codex", source: "shared" },
        to: "~/.claude/skills",
      },
      home,
    );
    expect(
      (await run({ mode: "read" }, home)).claude.skills.map(
        (s: { name: string }) => s.name,
      ),
    ).toEqual(["alpha", "beta"]);
  });
});

test("the host publishes skill and server provenance for each marked folder", async () => {
  const { home } = scratchHome();
  const dir = path.join(home, ".claude_work");
  fs.mkdirSync(path.join(dir, "projects"), { recursive: true });
  write(path.join(dir, "settings.json"), "{}");
  write(
    path.join(dir, ".claude.json"),
    JSON.stringify({ mcpServers: { test: { command: "example" } } }),
  );
  skill(path.join(dir, "skills", "alpha"));
  const published = sanitizeHostHarness(
    (await run({ mode: "read" }, home)).claude,
  );
  expect(published.folders?.map((f) => f.label)).toEqual(["default", "work"]);
  expect(published.skills.map((s) => s.folder?.label)).toEqual([
    "default",
    "work",
  ]);
  expect(published.servers.find((s) => s.name === "test")?.folder?.label).toBe(
    "work",
  );
  expect(JSON.stringify(published)).not.toContain(home);
});

test("two configurations list each shared or built-in skill once and retain distinct user skills", async () => {
  const { home } = scratchHome();
  write(path.join(home, ".codex_work", "config.toml"), "");
  for (const name of [".codex", ".codex_work"]) {
    skill(path.join(home, name, "skills", "local-skill"));
    skill(path.join(home, name, "skills", ".system", "builtin"));
  }
  const { codex } = await run({ mode: "read" }, home);
  const listed = sanitizeHostHarness(codex);
  expect(listed.folders).toHaveLength(2);
  expect(listed.skills.filter((s) => s.name === "beta")).toEqual([
    { name: "beta", source: "shared" },
  ]);
  expect(listed.skills.filter((s) => s.name === "builtin")).toEqual([
    { name: "builtin", source: "built-in" },
  ]);
  expect(
    listed.skills
      .filter((s) => s.name === "local-skill")
      .map((s) => s.folder?.label)
      .sort(),
  ).toEqual(["default", "work"]);
});
