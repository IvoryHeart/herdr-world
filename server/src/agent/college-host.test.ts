import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sanitizeHostCollege } from "../../../shared/harnessColleges";
import { type CollegeHostInput, collegeHost } from "./college-host";
import { runCollegeHost, tuiCollegeRunner } from "./colleges";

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
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "college-home-"));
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

const ports = (home: string, now = 1_000_000) => ({
  fs,
  path,
  home,
  env: {},
  codexServers: () => [
    {
      name: "linear",
      enabled: true,
      transport: { type: "streamable_http", url: "https://example.com/x" },
      auth_status: "not_logged_in",
    },
    { name: "files", enabled: false, transport: { type: "stdio" } },
  ],
  randomName: () => "a1b2c3d4e5f60718",
  now,
  platform: "linux",
});

const run = (input: CollegeHostInput, home: string, now?: number) =>
  collegeHost(input, ports(home, now)) as Record<string, any>;

describe("the college program on a host", () => {
  test("reads each harness's skills and servers and prints no definition", () => {
    const { home, repo } = scratchHome();
    const read = run({ mode: "read" }, home);
    expect(read.claude.skills).toEqual([{ name: "alpha", source: "user" }]);
    expect(read.codex.skills).toEqual([
      { name: "beta", source: "shared" },
      { name: "builtin", source: "built-in" },
    ]);
    expect(read.pi.skills).toEqual([
      { name: "gamma", source: "user" },
      { name: "beta", source: "shared" },
    ]);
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
    const inRoom = run({ mode: "read", cwd: repo }, home);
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

  test("the published college keeps only public fields", () => {
    const { home } = scratchHome();
    const read = run({ mode: "read", paths: true }, home);
    expect(read.pi.skills[0].path).toBe(
      path.join(home, ".pi", "agent", "skills", "gamma"),
    );
    const published = sanitizeHostCollege(read.pi);
    expect(JSON.stringify(published)).not.toContain(home);
  });

  test("a Claude launch file holds only the named servers, readable only by the user, and is swept with its terminal", () => {
    const { home } = scratchHome();
    expect(
      run({ mode: "claude-file", names: ["github", "nope"] }, home),
    ).toEqual({ missing: ["nope"] });
    const made = run({ mode: "claude-file", names: ["github"] }, home);
    const dir = path.join(home, ".cache", "herdr-world", "launch");
    expect(made.file).toBe(path.join(dir, "a1b2c3d4e5f60718.json"));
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
    run(
      { mode: "claim", file: made.file, terminal: "term-1", owner: "w/c1" },
      home,
    );
    const claimedAt = fs.statSync(
      path.join(path.dirname(made.file), "a1b2c3d4e5f60718.terminal"),
    ).mtimeMs;
    const later = claimedAt + 2 * 60_000;
    const live = (owner: string, terminals: string[], now = later) =>
      run({ mode: "read", live: { owner, terminals } }, home, now).swept;
    // Within a minute of its claim an unlisted terminal's file stays:
    // World's listing may not show a terminal that just started.
    expect(live("w/c1", [], claimedAt + 30_000)).toBe(0);
    // Kept while its terminal lives, and by every other World or
    // connection; deleted once its own connection no longer lists it.
    expect(live("w/c1", ["term-1"])).toBe(0);
    expect(live("w/c2", [])).toBe(0);
    expect(live("other/c1", [])).toBe(0);
    expect(fs.existsSync(made.file)).toBe(true);
    expect(live("w/c1", [])).toBe(1);
    expect(fs.existsSync(made.file)).toBe(false);
  });

  test("a claimed file goes at once when World saw its terminal end", () => {
    const { home } = scratchHome();
    const made = run({ mode: "claude-file", names: ["github"] }, home);
    run(
      { mode: "claim", file: made.file, terminal: "term-1", owner: "w/c1" },
      home,
    );
    const now = fs.statSync(made.file).mtimeMs + 1_000;
    const sweep = (gone: string[], owner = "w/c1") =>
      run({ mode: "sweep", live: { owner, terminals: [], gone } }, home, now)
        .swept;
    expect(sweep(["term-2"])).toBe(0);
    expect(sweep(["term-1"], "w/c2")).toBe(0);
    expect(sweep(["term-1"])).toBe(1);
    expect(fs.existsSync(made.file)).toBe(false);
  });

  test("a long launch's script is private, deletes itself and runs every option", () => {
    const { home } = scratchHome();
    const args = ["-c", "developer_instructions='it''s'", "--flag"];
    const made = run({ mode: "script", binary: "codex", args }, home);
    const dir = path.join(home, ".cache", "herdr-world", "launch");
    expect(made.file).toBe(path.join(dir, "a1b2c3d4e5f60718.sh"));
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
    expect(() =>
      run({ mode: "script", binary: "../x", args: [] }, home),
    ).toThrow();
  });

  test("a launch's read lists past the published limits, saying when it is cut", () => {
    const { home } = scratchHome();
    for (let i = 0; i < 205; i++)
      skill(path.join(home, ".agents", "skills", `s${i}`));
    expect(run({ mode: "read" }, home).codex.skills).toHaveLength(200);
    expect(run({ mode: "read" }, home).codex.truncated).toBe(true);
    const all = run({ mode: "read", all: true }, home).codex;
    expect(all.skills).toHaveLength(207);
    expect(all.truncated).toBe(false);
  });

  test("an unclaimed launch file is given ten minutes, then swept", () => {
    const { home } = scratchHome();
    const made = run({ mode: "claude-file", names: ["docs"] }, home, 0);
    const mtime = fs.statSync(made.file).mtimeMs;
    const live = { owner: "w/c1", terminals: [] };
    expect(run({ mode: "read", live }, home, mtime + 60_000).swept).toBe(0);
    expect(run({ mode: "read", live }, home, mtime + 11 * 60_000).swept).toBe(
      1,
    );
  });

  test("a claim outside the launch folder is refused", () => {
    const { home } = scratchHome();
    expect(() =>
      run(
        {
          mode: "claim",
          file: path.join(home, "a1b2c3d4e5f60718.json"),
          terminal: "t",
          owner: "w/c1",
        },
        home,
      ),
    ).toThrow();
  });

  test("teaching copies a skill folder once, keeping links inside it", () => {
    const { home } = scratchHome();
    write(path.join(home, "outside.txt"), "private");
    const alpha = path.join(home, ".claude", "skills", "alpha");
    write(path.join(alpha, "notes", "a.md"), "a");
    fs.symlinkSync(path.join(home, "outside.txt"), path.join(alpha, "leak"));
    fs.symlinkSync(
      path.join(alpha, "notes", "a.md"),
      path.join(alpha, "inside"),
    );
    const taught = run(
      {
        mode: "teach",
        skill: "alpha",
        from: { harness: "claude", source: "user" },
        to: "~/.agents/skills",
      },
      home,
    );
    expect(taught.taught).toBe(true);
    const target = path.join(home, ".agents", "skills", "alpha");
    expect(fs.readFileSync(path.join(target, "notes", "a.md"), "utf8")).toBe(
      "a",
    );
    expect(fs.readFileSync(path.join(target, "inside"), "utf8")).toBe("a");
    expect(fs.existsSync(path.join(target, "leak"))).toBe(false);
    expect(
      run(
        {
          mode: "teach",
          skill: "alpha",
          from: { harness: "claude", source: "user" },
          to: "~/.agents/skills",
        },
        home,
      ),
    ).toEqual({ refused: "That college already has a skill of this name." });
    expect(
      run(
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
        run({ mode: "teach", skill: "beta", from, to }, home).refused,
      ).toBeString();
    // A skill that is not in the named college is refused.
    expect(
      run(
        {
          mode: "teach",
          skill: "gamma",
          from: { harness: "codex", source: "shared" },
          to: "~/.claude/skills",
        },
        home,
      ),
    ).toEqual({ refused: "The skill is no longer in its college." });
    // Codex's shared skill taught to Claude: Claude's college reads it.
    run(
      {
        mode: "teach",
        skill: "beta",
        from: { harness: "codex", source: "shared" },
        to: "~/.claude/skills",
      },
      home,
    );
    expect(
      run({ mode: "read" }, home).claude.skills.map(
        (s: { name: string }) => s.name,
      ),
    ).toEqual(["alpha", "beta"]);
  });

  test("the serialized program runs on its own with Bun", async () => {
    const { home } = scratchHome();
    const runner = tuiCollegeRunner({
      windows: false,
      run: async (argv) => {
        const child = Bun.spawn(argv, {
          env: { HOME: home, PATH: "/usr/bin:/bin" },
          stdout: "pipe",
          stderr: "ignore",
        });
        const stdout = await new Response(child.stdout).text();
        const code = await child.exited;
        return { code, stdout, stderr: "" };
      },
    });
    const read = await runCollegeHost(runner, { mode: "read" });
    expect(read.platform).toBe(process.platform);
    expect(sanitizeHostCollege(read.claude).skills).toEqual([
      { name: "alpha", source: "user" },
    ]);
    // Codex is not on this PATH: its servers are unknown, not empty.
    expect((read.codex as { servers: unknown }).servers).toBeNull();
  });
});
