/**
 * The part of the colleges that runs on the host (agent-university D5, D7,
 * D12). It is serialized with `toString()` and run by Bun or Node there
 * (`collegeHostProgram`), so it must be self-contained: no imports, no
 * closures over this module. Tests call it directly with real ports on a
 * temporary home.
 *
 * It reads each harness's own skill folders and MCP files, read-only, and
 * prints only names, sources, transports, scopes and states. Server
 * definitions (commands, arguments, environment values, headers, URLs) are
 * read only to copy the named ones into a per-launch file in a folder only
 * the user can open; they are never printed.
 */

type CollegeHostPorts = {
  fs: typeof import("node:fs");
  path: typeof import("node:path");
  home: string;
  env: Record<string, string | undefined>;
  /** Runs `codex mcp list --json`; null when Codex is not found. */
  codexServers: (cwd: string | null) => unknown;
  randomName: () => string;
  now: number;
  /** The host's `process.platform`: its terminal line limit differs. */
  platform: string;
};

export type CollegeHostInput =
  | {
      mode: "read";
      /** The room's folder, for repository skills and servers at launch. */
      cwd?: string;
      /** Include each Pi skill's folder (launch only; never published). */
      paths?: boolean;
      /**
       * A launch's read: every item, past the published listing's limits,
       * since a Codex launch turns off each one the profile does not name.
       * `truncated` still reports a harness whose folders hold even more.
       */
      all?: boolean;
      /**
       * One World connection's live terminals: its per-launch files whose
       * terminal is gone are swept. Files another World or connection
       * claimed are left to it.
       */
      live?: LaunchLive;
    }
  | {
      mode: "claude-file";
      cwd?: string;
      names: string[];
    }
  | { mode: "claim"; file: string; terminal: string; owner: string }
  /** Only the sweep: a terminal with a per-launch file has ended. */
  | { mode: "sweep"; live: LaunchLive }
  /** The host's platform only: its terminal line limit differs. */
  | { mode: "platform" }
  /**
   * A launch longer than the terminal's line: a per-launch script that
   * deletes itself and runs the harness with these options (D7).
   */
  | { mode: "script"; binary: string; args: string[] }
  | {
      mode: "teach";
      skill: string;
      /** The college and source it is taught from; never a repository. */
      from: { harness: string; source: string };
      /** The destination's user skill folder (`~`-relative, the registry's). */
      to: string;
    };

/**
 * One World connection's live terminals, and those it saw end: a claimed
 * per-launch file goes as soon as its terminal is in `gone`, or a minute
 * after its claim once the connection no longer lists that terminal.
 */
type LaunchLive = { owner: string; terminals: string[]; gone?: string[] };

/** @internal exported for its tests; it runs on the host as text. */
export function collegeHost(input: CollegeHostInput, ports: CollegeHostPorts) {
  const { fs, path, home, env } = ports;
  const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
  const object = (value: any): Record<string, any> =>
    value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const readJson = (file: string): Record<string, any> => {
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > 32 * 1024 * 1024) return {};
      return object(JSON.parse(fs.readFileSync(file, "utf8")));
    } catch {
      return {};
    }
  };
  const expand = (folder: string) =>
    folder.startsWith("~/") ? path.join(home, folder.slice(2)) : folder;
  const claudeHome = env.CLAUDE_CONFIG_DIR || path.join(home, ".claude");
  const claudeJson = env.CLAUDE_CONFIG_DIR
    ? path.join(env.CLAUDE_CONFIG_DIR, ".claude.json")
    : path.join(home, ".claude.json");
  const codexHome = env.CODEX_HOME || path.join(home, ".codex");
  const launchDir = path.join(home, ".cache", "herdr-world", "launch");
  const all = input.mode === "read" && input.all === true;
  /** Set when a folder or listing held more than this read returns. */
  let truncated = false;
  const capped = <T>(items: T[], limit: number) => {
    if (items.length > limit) truncated = true;
    return items.slice(0, limit);
  };
  /** The launch folder, 0700 and not a link, made if missing. */
  const launchFolder = () => {
    fs.mkdirSync(launchDir, { recursive: true, mode: 0o700 });
    const stat = fs.lstatSync(launchDir);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new Error("invalid launch folder");
    fs.chmodSync(launchDir, 0o700);
  };

  /** Skill folders directly in `dir` that hold a SKILL.md. */
  const skillsIn = (dir: string) => {
    const found: { name: string; dir: string }[] = [];
    let names: string[];
    try {
      names = fs.readdirSync(dir).sort();
    } catch {
      return found;
    }
    for (const name of capped(names, all ? 10_000 : 400)) {
      if (!NAME.test(name)) continue;
      const folder = path.join(dir, name);
      try {
        if (fs.statSync(path.join(folder, "SKILL.md")).isFile())
          found.push({ name, dir: folder });
      } catch {}
    }
    return found;
  };
  /** From `cwd` up to its repository root (or only `cwd` outside one). */
  const upToRepository = (cwd: string) => {
    const dirs: string[] = [];
    let dir = path.resolve(cwd);
    for (let i = 0; i < 64; i++) {
      dirs.push(dir);
      if (fs.existsSync(path.join(dir, ".git"))) return { dirs, root: dir };
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return { dirs: [path.resolve(cwd)], root: path.resolve(cwd) };
  };
  /** Claude plugins the user enabled, with their install folders. */
  const claudePlugins = () => {
    const enabled = object(
      readJson(path.join(claudeHome, "settings.json")).enabledPlugins,
    );
    const installed = object(
      readJson(path.join(claudeHome, "plugins", "installed_plugins.json"))
        .plugins,
    );
    const dirs: string[] = [];
    for (const [id, rows] of Object.entries(installed)) {
      if (enabled[id] !== true || !Array.isArray(rows)) continue;
      for (const row of rows)
        if (typeof object(row).installPath === "string")
          dirs.push(object(row).installPath);
    }
    return dirs.slice(0, 64);
  };

  type Skill = { name: string; source: string; path?: string };
  const collect = (
    rows: { dir: string; source: string }[],
    withPaths: boolean,
  ) => {
    const skills: Skill[] = [];
    const seen = new Set<string>();
    for (const row of rows)
      for (const skill of skillsIn(row.dir)) {
        if (seen.has(skill.name)) continue;
        seen.add(skill.name);
        skills.push({
          name: skill.name,
          source: row.source,
          ...(withPaths ? { path: skill.dir } : {}),
        });
      }
    return capped(skills, all ? 10_000 : 200);
  };

  const transportOf = (definition: Record<string, any>) => {
    const type = definition.type;
    if (type === "stdio" || type === "http" || type === "sse") return type;
    if (type === "streamable_http" || type === "streamable-http") return "http";
    if (typeof definition.command === "string") return "stdio";
    if (typeof definition.url === "string") return "http";
    return "unknown";
  };
  /** Claude's servers: name, transport, scope and state; no definitions. */
  const claudeServers = (cwd: string | null) => {
    const config = readJson(claudeJson);
    const project = cwd ? object(object(config.projects)[cwd]) : {};
    const disabled = new Set<string>(
      Array.isArray(project.disabledMcpServers)
        ? project.disabledMcpServers
        : [],
    );
    const servers: {
      name: string;
      transport: string;
      scope: string;
      state: string;
      definition?: Record<string, any>;
    }[] = [];
    const add = (
      map: unknown,
      scope: string,
      state: (name: string) => string,
    ) => {
      for (const [name, definition] of Object.entries(object(map)))
        if (NAME.test(name))
          servers.push({
            name,
            transport: transportOf(object(definition)),
            scope,
            state: disabled.has(name) ? "disabled" : state(name),
            definition: object(definition),
          });
    };
    if (cwd) add(project.mcpServers, "local", () => "enabled");
    if (cwd) {
      const settings = readJson(path.join(claudeHome, "settings.json"));
      const local = readJson(path.join(cwd, ".claude", "settings.local.json"));
      const approved = new Set<string>([
        ...(Array.isArray(project.enabledMcpjsonServers)
          ? project.enabledMcpjsonServers
          : []),
        ...(Array.isArray(local.enabledMcpjsonServers)
          ? local.enabledMcpjsonServers
          : []),
      ]);
      const refused = new Set<string>(
        Array.isArray(project.disabledMcpjsonServers)
          ? project.disabledMcpjsonServers
          : [],
      );
      const all =
        project.enableAllProjectMcpServers === true ||
        settings.enableAllProjectMcpServers === true ||
        local.enableAllProjectMcpServers === true;
      add(
        readJson(path.join(cwd, ".mcp.json")).mcpServers,
        "project",
        (name) =>
          refused.has(name)
            ? "disabled"
            : all || approved.has(name)
              ? "enabled"
              : "needs-approval",
      );
    }
    add(config.mcpServers, "user", () => "enabled");
    for (const dir of claudePlugins()) {
      const file = readJson(path.join(dir, ".mcp.json"));
      add(
        Object.keys(object(file.mcpServers)).length ? file.mcpServers : file,
        "plugin",
        () => "not-attachable",
      );
    }
    // Claude uses the nearest scope for a name: local, project, then user.
    const seen = new Set<string>();
    return servers.filter((server) => {
      if (seen.has(server.name)) return false;
      seen.add(server.name);
      return true;
    });
  };
  const codexServerList = (cwd: string | null) => {
    const listed = ports.codexServers(cwd);
    if (!Array.isArray(listed)) return null;
    return capped(listed, all ? 10_000 : 64).flatMap((row) => {
      const server = object(row);
      if (typeof server.name !== "string" || !NAME.test(server.name)) return [];
      return [
        {
          name: server.name,
          transport: transportOf(object(server.transport)),
          scope: "user",
          state:
            server.auth_status === "not_logged_in"
              ? "needs-sign-in"
              : server.enabled === false
                ? "disabled"
                : "enabled",
        },
      ];
    });
  };
  const publicServer = (server: {
    name: string;
    transport: string;
    scope: string;
    state: string;
  }) => ({
    name: server.name,
    transport: server.transport,
    scope: server.scope,
    state: server.state,
  });

  /** Delete per-launch files whose terminal World no longer lists. */
  const sweep = (live: LaunchLive) => {
    let names: string[];
    try {
      names = fs.readdirSync(launchDir);
    } catch {
      return 0;
    }
    const alive = new Set(live.terminals);
    const gone = new Set(live.gone ?? []);
    let removed = 0;
    for (const name of names) {
      const match = /^([a-z0-9]{8,64})\.(json|sh)$/.exec(name);
      if (!match) continue;
      const file = path.join(launchDir, name);
      const claimFile = path.join(launchDir, `${match[1]}.terminal`);
      let claim: Record<string, any> | null = null;
      let claimAge = 0;
      try {
        claim = object(JSON.parse(fs.readFileSync(claimFile, "utf8")));
        claimAge = ports.now - fs.statSync(claimFile).mtimeMs;
      } catch {}
      let age = 0;
      try {
        age = ports.now - fs.statSync(file).mtimeMs;
      } catch {}
      if (claim) {
        // Only this World connection's own claims are its to sweep: once
        // its terminal ended, or a minute after the claim (World's listing
        // may not show a terminal that just started) once it is not listed.
        const terminal = String(claim.terminal);
        if (claim.owner !== live.owner || alive.has(terminal)) continue;
        if (!gone.has(terminal) && claimAge < 60_000) continue;
      } else if (age < 10 * 60_000) continue; // a launch still starting

      for (const each of [file, claimFile])
        try {
          fs.unlinkSync(each);
        } catch {}
      removed += 1;
    }
    return removed;
  };

  /** Each read harness's skill folders, nearest first. */
  const skillDirs = (cwd: string | null) => {
    const repo = cwd ? upToRepository(cwd) : null;
    const repositoryDirs = (folder: string) =>
      repo
        ? repo.dirs.map((dir) => ({
            dir: path.join(dir, folder),
            source: "repository",
          }))
        : [];
    return {
      claude: [
        ...(cwd
          ? [{ dir: path.join(cwd, ".claude", "skills"), source: "repository" }]
          : []),
        { dir: path.join(claudeHome, "skills"), source: "user" },
        ...claudePlugins().map((dir) => ({
          dir: path.join(dir, "skills"),
          source: "plugin",
        })),
      ],
      codex: [
        ...repositoryDirs(path.join(".agents", "skills")),
        ...(repo
          ? [
              {
                dir: path.join(repo.root, ".codex", "skills"),
                source: "repository",
              },
            ]
          : []),
        { dir: path.join(home, ".agents", "skills"), source: "shared" },
        { dir: path.join(codexHome, "skills"), source: "user" },
        { dir: path.join(codexHome, "skills", ".system"), source: "built-in" },
      ],
      pi: [
        ...(repo
          ? repo.dirs.flatMap((dir) => [
              { dir: path.join(dir, ".pi", "skills"), source: "repository" },
              {
                dir: path.join(dir, ".agents", "skills"),
                source: "repository",
              },
            ])
          : []),
        { dir: path.join(home, ".pi", "agent", "skills"), source: "user" },
        { dir: path.join(home, ".agents", "skills"), source: "shared" },
      ],
    } as Record<string, { dir: string; source: string }[]>;
  };

  if (input.mode === "read") {
    const cwd = input.cwd ? path.resolve(input.cwd) : null;
    const withPaths = input.paths === true;
    const swept = input.live ? sweep(input.live) : 0;
    const dirs = skillDirs(cwd);
    const harness = (read: () => Record<string, unknown>) => {
      truncated = false;
      const row = read();
      return { ...row, truncated };
    };
    return {
      swept,
      platform: ports.platform,
      claude: harness(() => ({
        skills: collect(dirs.claude!, withPaths),
        servers: claudeServers(cwd).map(publicServer),
      })),
      codex: harness(() => ({
        skills: collect(dirs.codex!, withPaths),
        servers: codexServerList(cwd),
      })),
      pi: harness(() => ({
        skills: collect(dirs.pi!, withPaths),
        servers: [],
      })),
    };
  }

  if (input.mode === "claude-file") {
    const cwd = input.cwd ? path.resolve(input.cwd) : null;
    const servers = claudeServers(cwd);
    const chosen: Record<string, unknown> = {};
    const missing: string[] = [];
    for (const name of input.names) {
      const server = servers.find((each) => each.name === name);
      // A server the user turned off can still be named for one launch; an
      // unapproved project server or a plugin's cannot.
      if (
        !server ||
        (server.state !== "enabled" && server.state !== "disabled")
      )
        missing.push(name);
      else chosen[name] = server.definition;
    }
    if (missing.length) return { missing };
    launchFolder();
    const file = path.join(launchDir, `${ports.randomName()}.json`);
    fs.writeFileSync(file, JSON.stringify({ mcpServers: chosen }), {
      flag: "wx",
      mode: 0o600,
    });
    return { file };
  }

  if (input.mode === "platform") return { platform: ports.platform };

  if (input.mode === "sweep") return { swept: sweep(input.live) };

  if (input.mode === "script") {
    if (!NAME.test(input.binary)) throw new Error("not a harness");
    const quote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;
    launchFolder();
    const file = path.join(launchDir, `${ports.randomName()}.sh`);
    // It deletes itself first: only the typed line ever names it.
    fs.writeFileSync(
      file,
      `rm -f -- "$0"\nexec ${[input.binary, ...input.args.map(String)].map(quote).join(" ")}\n`,
      { flag: "wx", mode: 0o600 },
    );
    return { file };
  }

  if (input.mode === "claim") {
    const match = /^([a-z0-9]{8,64})\.json$/.exec(path.basename(input.file));
    if (!match || path.dirname(input.file) !== launchDir)
      throw new Error("not a launch file");
    fs.writeFileSync(
      path.join(launchDir, `${match[1]}.terminal`),
      JSON.stringify({ owner: input.owner, terminal: input.terminal }),
      { mode: 0o600 },
    );
    return { claimed: true };
  }

  // Teach: copy one user-level skill folder to another harness's user
  // folder. Never overwrite, never follow a link out of the source folder.
  const teach = input;
  if (!NAME.test(teach.skill))
    return { refused: "That skill name is not valid." };
  if (
    teach.from.source === "repository" ||
    !/^~\/[A-Za-z0-9._/-]+$/.test(teach.to) ||
    teach.to.split("/").includes("..")
  )
    return { refused: "That skill cannot be taught from there." };
  // Claude's user folder follows CLAUDE_CONFIG_DIR, as Claude reads it.
  const to =
    teach.to === "~/.claude/skills"
      ? path.join(claudeHome, "skills")
      : expand(teach.to);
  const from = (skillDirs(null)[teach.from.harness] ?? []).find(
    (each) =>
      each.source === teach.from.source &&
      fs.existsSync(path.join(each.dir, teach.skill, "SKILL.md")),
  );
  if (!from) return { refused: "The skill is no longer in its college." };
  const source = path.join(from.dir, teach.skill);
  const target = path.join(to, teach.skill);
  if (fs.existsSync(target))
    return { refused: "That college already has a skill of this name." };
  const root = fs.realpathSync(source);
  let files = 0;
  const copy = (src: string, dest: string) => {
    fs.mkdirSync(dest, { mode: 0o755 });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      if (++files > 2_000) throw new Error("The skill has too many files.");
      const from = path.join(src, entry.name);
      const into = path.join(dest, entry.name);
      let real: string;
      try {
        real = fs.realpathSync(from);
      } catch {
        continue;
      }
      // A link may stay inside the skill's own folder, never leave it.
      if (real !== root && !real.startsWith(root + path.sep)) continue;
      const stat = fs.statSync(real);
      if (stat.isDirectory()) copy(real, into);
      else if (stat.isFile())
        fs.copyFileSync(real, into, fs.constants.COPYFILE_EXCL);
    }
  };
  fs.mkdirSync(to, { recursive: true, mode: 0o755 });
  const temporary = path.join(
    to,
    `.${teach.skill}.${ports.randomName()}.teach`,
  );
  try {
    copy(root, temporary);
    if (fs.existsSync(target))
      return { refused: "That college already has a skill of this name." };
    fs.renameSync(temporary, target);
  } finally {
    if (fs.existsSync(temporary))
      fs.rmSync(temporary, { recursive: true, force: true });
  }
  return { taught: true, files };
}

/**
 * The program Bun or Node runs on the host: input as its last argument (JSON),
 * one JSON line out. Codex is asked for its servers with its own list
 * command, which starts no stdio server; its full output stays on the host.
 */
export function collegeHostProgram() {
  return `const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const main = ${collegeHost.toString()};
const home = os.homedir();
const codexServers = (cwd) => {
  const candidates = ['codex', path.join(home, '.local/bin/codex'), '/opt/homebrew/bin/codex', '/usr/local/bin/codex'];
  for (const bin of candidates) {
    const run = cp.spawnSync(bin, ['mcp', 'list', '--json'], { cwd: cwd || home, encoding: 'utf8', timeout: 8000, maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
    if (run.error && run.error.code === 'ENOENT') continue;
    if (run.status !== 0) return null;
    try { return JSON.parse(run.stdout); } catch { return null; }
  }
  return null;
};
const input = JSON.parse(process.argv[process.argv.length - 1]);
const result = main(input, { fs, path, home, env: process.env, codexServers,
  randomName: () => crypto.randomBytes(16).toString('hex'), now: Date.now(),
  platform: process.platform });
process.stdout.write(JSON.stringify(result));`;
}
