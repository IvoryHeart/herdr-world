import { accountHomes } from "./claude-codex-homes";
import { readInventory } from "./harness-inventory";
import { configuredHome } from "./harness-folders";
/**
 * A host's harness files (agent-university D5, D7, D12), read and written
 * through the host's runtime (`harness-access.ts`: herdr-core's file API, or
 * plain commands where Herdr has none), so a host needs neither Bun nor
 * Node, and parsed here. World reads each harness's own skill folders and
 * MCP files read-only and publishes only names, sources, transports, scopes
 * and states. Server definitions (commands, arguments, environment values,
 * headers, URLs) are read only to copy the named ones into a per-launch file
 * on the host, written as a file's content; they are never published,
 * stored, logged or put on a command line.
 */
import { randomBytes } from "node:crypto";
import path from "node:path";
import {
  HARNESS_REGISTRY,
  harnessEntry,
} from "../../../shared/harnessRegistry";
import {
  HarnessHostError,
  type HarnessRunner,
  onlyMissing,
} from "./harness-access";

export type { HarnessRunner };

export type HarnessHostInput =
  | {
      mode: "read";
      hostId?: string;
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
  | { mode: "claude-file"; cwd?: string; names: string[] }
  /**
   * The same file's content, written nowhere: herdr-core keeps it beside
   * the agent's terminal (`terminal.put`, towns-per-host D4). It stays in
   * memory for that one launch and is never logged, stored or published.
   */
  | { mode: "claude-config"; cwd?: string; names: string[] }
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
      /** The harness and source it is taught from; never a repository. */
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

const P = path.posix;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const CONTROL = /[\x00-\x1f\x7f]/;
const object = (value: unknown): Record<string, any> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
/** A random name for a per-launch file: World's, never the host's. */
const randomName = () => randomBytes(16).toString("hex");
/** Terminal IDs and owners of per-launch claims. */
const WORD = /^[A-Za-z0-9._:/@-]{1,200}$/;
const absolute = (value: string) =>
  value.startsWith("/") && !CONTROL.test(value);

/** `uname -s` as the platform names Node uses. */
function platformOf(uname: string) {
  const known: Record<string, string> = {
    Linux: "linux",
    Darwin: "darwin",
    FreeBSD: "freebsd",
    OpenBSD: "openbsd",
    NetBSD: "netbsd",
    SunOS: "sunos",
    AIX: "aix",
  };
  if (known[uname]) return known[uname]!;
  if (/^(CYGWIN|MINGW|MSYS)/.test(uname)) return "win32";
  return uname.toLowerCase().slice(0, 16) || "unknown";
}

function noWindows(runner: HarnessRunner) {
  if (runner.windows)
    throw new HarnessHostError(
      "World cannot read harness files on a Windows host yet.",
    );
}

/** One environment value on the host; "" when unset. */
async function hostValue(
  runner: HarnessRunner,
  name: string,
  timeoutMs: number,
) {
  const result = await runner.exec(["printenv", name], timeoutMs);
  return result.code === 0 ? result.stdout.replace(/\n$/, "") : "";
}

/** The host user's home: every harness folder and the launch folder start there. */
async function hostHome(runner: HarnessRunner, timeoutMs: number) {
  noWindows(runner);
  const home = await hostValue(runner, "HOME", timeoutMs);
  if (!absolute(home))
    throw new HarnessHostError(
      "World could not read this host's harness files.",
    );
  return P.normalize(home);
}

/** The launch folder, under World's cache on the host: 0700, files 0600. */
const launchFolder = (home: string) =>
  P.join(home, ".cache", "herdr-world", "launch");

/** What one read of a host gathered: its files and skill folders. */
type Gathered = {
  roots: Record<string, string>;
  home: string;
  claudeHome: string;
  claudeJson: string;
  codexHome: string;
  platform: string;
  /** Files read; an absent file is not here. */
  files: Map<string, string>;
  skills: Map<string, string[]>;
  /** From the room's folder up to its repository root. */
  walk: string[];
  repoRoot: string | null;
  /** `codex mcp list --json`; null when Codex is not found or failed. */
  codex: unknown;
};

/** Where each harness keeps its files, as it reads its environment. */
async function hostFolders(
  runner: HarnessRunner,
  timeoutMs: number,
  roots: Record<string, string> = {},
) {
  noWindows(runner);
  const [home, accounts, uname] = await Promise.all([
    hostHome(runner, timeoutMs),
    accountHomes(roots, (name) => hostValue(runner, name, timeoutMs)),
    runner
      .exec(["uname", "-s"], timeoutMs)
      .then((result) => (result.code === 0 ? result.stdout.trim() : "")),
  ]);
  const folders = accounts(home);
  if (!Object.values(folders).every(absolute))
    throw new HarnessHostError(
      "World could not read this host's harness files.",
    );
  return { home, ...folders, platform: platformOf(uname) };
}

/**
 * Read files into `g`: an absent one is left out; one that is there but
 * cannot be read fails the whole read (a launch then starts without
 * attachments, with a note).
 */
async function readFiles(
  runner: HarnessRunner,
  g: Gathered,
  files: string[],
  timeoutMs: number,
) {
  const texts = await Promise.all(
    files.map((file) => runner.read(file, timeoutMs)),
  );
  files.forEach((file, index) => {
    const text = texts[index];
    if (typeof text === "string") g.files.set(P.normalize(file), text);
  });
}

/**
 * Each skill folder's skills: its `<name>/SKILL.md` entries, listed by the
 * host's `find`. An absent folder lists nothing; an unreadable one fails.
 */
async function listSkills(
  runner: HarnessRunner,
  g: Gathered,
  dirs: string[],
  timeoutMs: number,
) {
  const roots = [...new Set(dirs.map((dir) => P.normalize(dir)))];
  if (!roots.length) return;
  const result = await runner.exec(
    [
      "find",
      "-L",
      ...roots,
      "-mindepth",
      "2",
      "-maxdepth",
      "2",
      "-name",
      "SKILL.md",
      "-type",
      "f",
    ],
    timeoutMs,
  );
  if (result.code !== 0 && !onlyMissing(result.stderr))
    throw new HarnessHostError(
      "World could not read this host's skill folders.",
    );
  const wanted = new Set(roots);
  for (const line of result.stdout.split("\n")) {
    if (!line.endsWith("/SKILL.md")) continue;
    const folder = P.dirname(line);
    const root = P.dirname(folder);
    if (!wanted.has(root)) continue;
    const names = g.skills.get(root) ?? [];
    if (names.length > 10_000) continue;
    names.push(P.basename(folder));
    g.skills.set(root, names);
  }
}

/** The room's folder and its parents, up to 64, as far as `/`. */
function parentsOf(cwd: string) {
  const dirs = [cwd];
  while (dirs.length < 64 && dirs.at(-1) !== "/")
    dirs.push(P.dirname(dirs.at(-1)!));
  return dirs;
}

/** Which of `paths` exist (as `find` sees them); errors leave them out. */
async function existing(
  runner: HarnessRunner,
  paths: string[],
  timeoutMs: number,
) {
  if (!paths.length) return new Set<string>();
  const result = await runner.exec(
    ["find", ...paths, "-maxdepth", "0"],
    timeoutMs,
  );
  return new Set(result.stdout.split("\n").filter(Boolean));
}

/**
 * Codex lists its own servers; its list command starts no stdio server.
 * On the PATH, else where its installers put it; null when it is not there
 * or fails.
 */
async function codexList(
  runner: HarnessRunner,
  home: string,
  cwd: string | null,
  timeoutMs: number,
  folder?: string,
) {
  const { probe, folders } = harnessEntry("codex");
  for (const binary of [
    probe.binary,
    ...probe.paths.map((each) =>
      each.startsWith("$HOME/") ? P.join(home, each.slice(6)) : each,
    ),
  ]) {
    const result = await runner
      .exec(
        [
          ...(folder ? ["env", folders!.home.variables[0] + "=" + folder] : []),
          binary,
          "mcp",
          "list",
          "--json",
        ],
        Math.min(timeoutMs, 8_000),
        {
          cwd: cwd ?? home,
        },
      )
      .catch(() => null);
    if (!result) return null;
    if (result.code === 126 || result.code === 127) continue;
    if (result.code !== 0) return null;
    try {
      return JSON.parse(result.stdout) as unknown;
    } catch {
      return null;
    }
  }
  return null;
}

const readJson = (g: Gathered, file: string): Record<string, any> => {
  const text = g.files.get(P.normalize(file));
  if (text === undefined) return {};
  try {
    return object(JSON.parse(text));
  } catch {
    return {};
  }
};

/** Claude plugins the user enabled, with their install folders. */
function claudePlugins(g: Gathered) {
  const enabled = object(
    readJson(g, P.join(g.claudeHome, "settings.json")).enabledPlugins,
  );
  const installed = object(
    readJson(g, P.join(g.claudeHome, "plugins", "installed_plugins.json"))
      .plugins,
  );
  const dirs: string[] = [];
  for (const [id, rows] of Object.entries(installed)) {
    if (enabled[id] !== true || !Array.isArray(rows)) continue;
    for (const row of rows) {
      const dir = object(row).installPath;
      if (typeof dir === "string" && absolute(dir)) dirs.push(P.normalize(dir));
    }
  }
  return dirs.slice(0, 64);
}

/**
 * Read the host through its runtime: every harness's files, then enabled
 * Claude plugins' files once their paths are known, then every skill folder
 * in one listing. Codex's list runs alongside.
 */
async function gather(
  runner: HarnessRunner,
  options: { cwd?: string; codex: boolean; roots?: Record<string, string> },
  timeoutMs: number,
): Promise<Gathered> {
  const g: Gathered = {
    ...(await hostFolders(runner, timeoutMs, options.roots)),
    roots: options.roots ?? {},
    files: new Map(),
    skills: new Map(),
    walk: [],
    repoRoot: null,
    codex: null,
  };
  const cwd = options.cwd ?? null;
  const parents = cwd ? parentsOf(cwd) : [];
  const [, gits, codex] = await Promise.all([
    readFiles(
      runner,
      g,
      [
        g.claudeJson,
        P.join(g.claudeHome, "settings.json"),
        P.join(g.claudeHome, "plugins", "installed_plugins.json"),
        ...(cwd
          ? [
              P.join(cwd, ".claude", "settings.local.json"),
              P.join(cwd, ".mcp.json"),
            ]
          : []),
      ],
      timeoutMs,
    ),
    existing(
      runner,
      parents.map((dir) => P.join(dir, ".git")),
      timeoutMs,
    ),
    options.codex
      ? codexList(runner, g.home, cwd, timeoutMs, g.roots.codex)
      : null,
  ]);
  g.codex = codex;
  // From the room's folder up to the nearest repository root.
  for (const dir of parents) {
    g.walk.push(dir);
    if (gits.has(P.join(dir, ".git"))) {
      g.repoRoot = dir;
      break;
    }
  }
  const plugins = claudePlugins(g);
  await readFiles(
    runner,
    g,
    plugins.map((dir) => P.join(dir, ".mcp.json")),
    timeoutMs,
  );
  await listSkills(
    runner,
    g,
    Object.values(skillDirs(g, cwd)).flatMap((rows) =>
      rows.map((row) => row.dir),
    ),
    timeoutMs,
  );
  return g;
}

type Server = {
  name: string;
  transport: string;
  scope: string;
  state: string;
  definition: Record<string, any>;
};

const transportOf = (definition: Record<string, any>) => {
  const type = definition.type;
  if (type === "stdio" || type === "http" || type === "sse") return type;
  if (type === "streamable_http" || type === "streamable-http") return "http";
  if (typeof definition.command === "string") return "stdio";
  if (typeof definition.url === "string") return "http";
  return "unknown";
};

/** Claude's servers, nearest scope first: local, project, user, plugin. */
function claudeServers(g: Gathered, cwd: string | null): Server[] {
  const config = readJson(g, g.claudeJson);
  const project = cwd ? object(object(config.projects)[cwd]) : {};
  const disabled = new Set(strings(project.disabledMcpServers));
  const servers: Server[] = [];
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
  if (cwd) {
    add(project.mcpServers, "local", () => "enabled");
    const settings = readJson(g, P.join(g.claudeHome, "settings.json"));
    const local = readJson(g, P.join(cwd, ".claude", "settings.local.json"));
    const approved = new Set([
      ...strings(project.enabledMcpjsonServers),
      ...strings(local.enabledMcpjsonServers),
    ]);
    const refused = new Set(strings(project.disabledMcpjsonServers));
    const all =
      project.enableAllProjectMcpServers === true ||
      settings.enableAllProjectMcpServers === true ||
      local.enableAllProjectMcpServers === true;
    add(readJson(g, P.join(cwd, ".mcp.json")).mcpServers, "project", (name) =>
      refused.has(name)
        ? "disabled"
        : all || approved.has(name)
          ? "enabled"
          : "needs-approval",
    );
  }
  add(config.mcpServers, "user", () => "enabled");
  for (const dir of claudePlugins(g)) {
    const file = readJson(g, P.join(dir, ".mcp.json"));
    add(
      Object.keys(object(file.mcpServers)).length ? file.mcpServers : file,
      "plugin",
      () => "not-attachable",
    );
  }
  // Claude uses the nearest scope for a name.
  const seen = new Set<string>();
  return servers.filter((server) => {
    if (seen.has(server.name)) return false;
    seen.add(server.name);
    return true;
  });
}

/** Each read harness's skill folders, nearest first. */
function skillDirs(g: Gathered, cwd: string | null) {
  const repo = cwd
    ? g.repoRoot
      ? { dirs: g.walk, root: g.repoRoot }
      : { dirs: [cwd], root: cwd }
    : null;
  const inRepo = (folder: string) =>
    (repo?.dirs ?? []).map((dir) => ({
      dir: P.join(dir, folder),
      source: "repository",
    }));
  const dirs = {
    claude: [
      ...(cwd
        ? [{ dir: P.join(cwd, ".claude", "skills"), source: "repository" }]
        : []),
      { dir: P.join(g.claudeHome, "skills"), source: "user" },
      ...claudePlugins(g).map((dir) => ({
        dir: P.join(dir, "skills"),
        source: "plugin",
      })),
    ],
    codex: [
      ...inRepo(P.join(".agents", "skills")),
      ...(repo
        ? [{ dir: P.join(repo.root, ".codex", "skills"), source: "repository" }]
        : []),
      { dir: P.join(g.home, ".agents", "skills"), source: "shared" },
      { dir: P.join(g.codexHome, "skills"), source: "user" },
      { dir: P.join(g.codexHome, "skills", ".system"), source: "built-in" },
    ],
    pi: [
      ...(repo?.dirs ?? []).flatMap((dir) => [
        { dir: P.join(dir, ".pi", "skills"), source: "repository" },
        { dir: P.join(dir, ".agents", "skills"), source: "repository" },
      ]),
      {
        dir: P.join(
          g.roots.pi ?? configuredHome("pi", { home: g.home, env: {} }),
          "skills",
        ),
        source: "user",
      },
      { dir: P.join(g.home, ".agents", "skills"), source: "shared" },
    ],
  } as Record<string, { dir: string; source: string }[]>;
  // Every other harness with a user skill folder in World's registry: that
  // folder, so a skill copied there is listed in its Library like any other.
  for (const { id, skills } of HARNESS_REGISTRY) {
    const { folder } = skills;
    if (id in dirs || folder.path === null) continue;
    dirs[id] = [
      {
        dir:
          !folder.shared &&
          g.roots[id] &&
          harnessEntry(id).folders?.parts.skills === "skills"
            ? P.join(g.roots[id]!, "skills")
            : userSkillFolder(g, folder.path),
        source: folder.shared ? "shared" : "user",
      },
    ];
  }
  return dirs;
}

/**
 * A harness's `~`-relative user skill folder on the host; Claude's follows
 * CLAUDE_CONFIG_DIR, as Claude reads it.
 */
const userSkillFolder = (g: Gathered, folder: string) =>
  folder === "~/.claude/skills"
    ? P.join(g.claudeHome, "skills")
    : P.join(g.home, folder.slice(2));

/** Skills, nearest folder first; `truncated` when a listing was cut. */
function readSkills(
  g: Gathered,
  rows: { dir: string; source: string }[],
  options: { all: boolean; paths: boolean },
) {
  let truncated = false;
  const capped = <T>(items: T[], limit: number) => {
    if (items.length > limit) truncated = true;
    return items.slice(0, limit);
  };
  const skills: { name: string; source: string; path?: string }[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const names = [...(g.skills.get(P.normalize(row.dir)) ?? [])].sort();
    for (const name of capped(names, options.all ? 10_000 : 400)) {
      if (!NAME.test(name) || seen.has(name)) continue;
      seen.add(name);
      skills.push({
        name,
        source: row.source,
        ...(options.paths ? { path: P.join(row.dir, name) } : {}),
      });
    }
  }
  return { skills: capped(skills, options.all ? 10_000 : 200), truncated };
}

function codexServers(g: Gathered, all: boolean) {
  if (!Array.isArray(g.codex)) return { servers: null, truncated: false };
  const truncated = g.codex.length > (all ? 10_000 : 64);
  const servers = g.codex.slice(0, all ? 10_000 : 64).flatMap((row) => {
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
  return { servers, truncated };
}

const resolved = (cwd: string | undefined) =>
  cwd && cwd.startsWith("/") && !CONTROL.test(cwd) ? P.resolve(cwd) : null;

/** Every harness's skills and servers on the host, without definitions. */
async function readHost(
  runner: HarnessRunner,
  input: Extract<HarnessHostInput, { mode: "read" }>,
  timeoutMs: number,
  roots?: Record<string, string>,
) {
  const cwd = resolved(input.cwd);
  const [g, swept] = await Promise.all([
    gather(runner, { ...(cwd ? { cwd } : {}), codex: true, roots }, timeoutMs),
    input.live ? sweep(runner, input.live, timeoutMs) : 0,
  ]);
  const options = { all: input.all === true, paths: input.paths === true };
  // Each harness's skills from its folders; the harnesses whose servers
  // World reads (claude, codex) add theirs below.
  const read = Object.fromEntries(
    Object.entries(skillDirs(g, cwd)).map(([harness, rows]) => {
      const listed = readSkills(g, rows, options);
      return [
        harness,
        {
          skills: listed.skills,
          servers: [] as unknown[],
          truncated: listed.truncated,
        },
      ];
    }),
  );
  const claude = read.claude!;
  const codex = read.codex!;
  const codexListed = codexServers(g, options.all);
  return {
    swept,
    platform: g.platform,
    ...read,
    claude: {
      ...claude,
      servers: claudeServers(g, cwd).map(
        ({ name, transport, scope, state }) => ({
          name,
          transport,
          scope,
          state,
        }),
      ),
    },
    codex: {
      ...codex,
      servers: codexListed.servers,
      truncated: codex.truncated || codexListed.truncated,
    },
  };
}

/** Fails as a write: a step the host refused. */
async function step(
  runner: HarnessRunner,
  argv: string[],
  timeoutMs: number,
  message = "World could not write a launch file there.",
) {
  const result = await runner.exec(argv, timeoutMs);
  if (result.code !== 0) throw new HarnessHostError(message);
  return result;
}

/**
 * A new private file in the launch folder: the folder made 0700 (never a
 * link, never another's), the file 0600 under a random name. Its path.
 */
async function writeLaunchFile(
  runner: HarnessRunner,
  name: string,
  content: string,
  timeoutMs: number,
) {
  const folder = launchFolder(await hostHome(runner, timeoutMs));
  await step(runner, ["mkdir", "-p", "-m", "700", "--", folder], timeoutMs);
  // Without -L, `find` names the folder only as a real folder, not a link.
  const real = await runner.exec(
    ["find", folder, "-maxdepth", "0", "-type", "d"],
    timeoutMs,
  );
  if (real.stdout.trim() !== folder)
    throw new HarnessHostError("World could not write a launch file there.");
  await step(runner, ["chmod", "700", "--", folder], timeoutMs);
  const file = P.join(folder, name);
  await runner.write(file, content, timeoutMs);
  await step(runner, ["chmod", "600", "--", file], timeoutMs);
  return file;
}

/**
 * One World connection's per-launch files whose terminal is gone are
 * deleted: a claimed file once its terminal is in `gone`, or a minute after
 * its claim once the connection no longer lists it; an unclaimed one after
 * ten minutes (a launch still starting). Another World's or connection's
 * claims are left to it. A sweep that cannot name every live terminal
 * sweeps nothing.
 */
async function sweep(
  runner: HarnessRunner,
  live: LaunchLive,
  timeoutMs: number,
): Promise<number> {
  if (!WORD.test(live.owner) || !live.terminals.every((id) => WORD.test(id)))
    return 0;
  const folder = launchFolder(await hostHome(runner, timeoutMs));
  // Without -L: a linked folder or file is never followed.
  const files = (age: string[]) =>
    runner
      .exec(["find", folder, "-maxdepth", "1", "-type", "f", ...age], timeoutMs)
      .then(
        (result) =>
          new Set(
            result.stdout
              .split("\n")
              .filter((file) => P.dirname(file) === folder),
          ),
      );
  const [all, old, minute] = await Promise.all([
    files([]),
    files(["-mmin", "+10"]),
    files(["-mmin", "+1"]),
  ]);
  const gone = new Set(live.gone ?? []);
  let swept = 0;
  for (const file of all) {
    const id = /^([a-z0-9]{8,64})\.(?:json|sh)$/.exec(P.basename(file))?.[1];
    if (!id) continue;
    const claim = P.join(folder, `${id}.terminal`);
    let drop = old.has(file);
    if (all.has(claim)) {
      const text = await runner.read(claim, timeoutMs).catch(() => null);
      if (text === null) continue;
      const [owner = "", terminal = ""] = text.split("\n");
      drop = owner.startsWith("{")
        ? old.has(file)
        : owner === live.owner &&
          !live.terminals.includes(terminal) &&
          (gone.has(terminal) || minute.has(claim));
    }
    if (!drop) continue;
    const removed = await runner.exec(
      ["rm", "-f", "--", file, claim],
      timeoutMs,
    );
    if (removed.code === 0) swept++;
  }
  return swept;
}

/** Tie a launch file to its terminal: `owner` and `terminal`, one a line. */
async function claim(
  runner: HarnessRunner,
  input: { file: string; owner: string; terminal: string },
  timeoutMs: number,
) {
  if (!WORD.test(input.owner) || !WORD.test(input.terminal))
    throw new HarnessHostError("not a launch claim");
  const folder = launchFolder(await hostHome(runner, timeoutMs));
  const id = /^([a-z0-9]+)\.json$/.exec(P.basename(input.file))?.[1];
  if (!id || P.dirname(input.file) !== folder)
    throw new HarnessHostError("not a launch file");
  await runner.write(
    P.join(folder, `${id}.terminal`),
    `${input.owner}\n${input.terminal}\n`,
    timeoutMs,
  );
}

/**
 * Copy to (`teach`): copy one user-level skill folder to another harness's
 * user folder. Never over an existing folder, never from a repository, and
 * never a skill whose folder is a symbolic link or holds one, so nothing
 * outside the source folder is followed.
 */
async function teach(
  runner: HarnessRunner,
  input: Extract<HarnessHostInput, { mode: "teach" }>,
  timeoutMs: number,
) {
  if (!NAME.test(input.skill))
    return { refused: "That skill name is not valid." };
  if (
    input.from.source === "repository" ||
    !/^~\/[A-Za-z0-9._/-]+$/.test(input.to) ||
    input.to.split("/").includes("..")
  )
    return { refused: "That skill cannot be taught from there." };
  const g = await gather(runner, { codex: false }, timeoutMs);
  const to = userSkillFolder(g, input.to);
  const from = (skillDirs(g, null)[input.from.harness] ?? []).find(
    (each) =>
      each.source === input.from.source &&
      (g.skills.get(P.normalize(each.dir)) ?? []).includes(input.skill),
  );
  if (!from) return { refused: "That harness no longer has this skill." };
  const source = P.join(from.dir, input.skill);
  const target = P.join(to, input.skill);
  const work = P.join(to, `.${input.skill}.${randomName()}.teach`);
  const there = async (file: string) =>
    (await existing(runner, [file], timeoutMs)).has(file);
  const fail = "World could not copy that skill.";
  const discard = () =>
    runner.exec(["rm", "-rf", "--", work], timeoutMs).catch(() => null);
  const taken = { refused: "That harness already has a skill of this name." };
  if (await there(target)) return taken;
  const count = async (argv: string[]) => {
    const result = await runner.exec(argv, timeoutMs);
    return result.stdout.split("\n").filter(Boolean).length;
  };
  if (
    !(await existing(runner, [P.join(source, "SKILL.md")], timeoutMs)).has(
      P.join(source, "SKILL.md"),
    )
  )
    return { refused: "That harness no longer has this skill." };
  // `find` does not follow links (its default -P, the starting folder
  // included), so a folder that is a link lists only itself.
  const links = await step(
    runner,
    ["find", source, "-type", "l"],
    timeoutMs,
    fail,
  );
  if (links.stdout.split("\n").some(Boolean))
    return {
      refused:
        "That skill's folder is or holds a symbolic link, and World never follows one, so it copied nothing.",
    };
  if ((await count(["find", `${source}/`])) > 2001)
    return { refused: "That skill has too many files." };
  await step(runner, ["mkdir", "-p", "--", to], timeoutMs, fail);
  await step(runner, ["mkdir", "--", work], timeoutMs, fail);
  try {
    await step(
      runner,
      ["cp", "-RP", `${source}/.`, `${work}/`],
      timeoutMs,
      fail,
    );
    // A link made in the source meanwhile is still never kept.
    await step(
      runner,
      ["find", work, "-type", "l", "-exec", "rm", "-f", "{}", "+"],
      timeoutMs,
      fail,
    );
    if (await there(target)) {
      await discard();
      return taken;
    }
    await step(runner, ["mv", "--", work, target], timeoutMs, fail);
  } catch (error) {
    await discard();
    throw error;
  }
  // A folder that appeared meanwhile took the copy inside it.
  const nested = P.join(target, P.basename(work));
  if (await there(nested)) {
    await runner.exec(["rm", "-rf", "--", nested], timeoutMs).catch(() => null);
    return taken;
  }
  return { taught: true, files: await count(["find", target, "-type", "f"]) };
}

/**
 * One request to the host's harness files, through the host's runtime.
 * Throws a HarnessHostError when the host cannot be read or written.
 */
export async function runHarnessHost(
  runner: HarnessRunner,
  input: HarnessHostInput,
  timeoutMs = 15_000,
): Promise<Record<string, unknown>> {
  switch (input.mode) {
    case "read":
      if (input.cwd || input.paths || input.all)
        return readHost(runner, input, timeoutMs);
      return readInventory(runner, input.hostId, timeoutMs, (roots, first) =>
        readHost(runner, first ? input : { mode: "read" }, timeoutMs, roots),
      );
    case "platform": {
      noWindows(runner);
      const result = await runner.exec(["uname", "-s"], timeoutMs);
      if (result.code !== 0)
        throw new HarnessHostError(
          "World could not read this host's harness files.",
        );
      return { platform: platformOf(result.stdout.trim()) };
    }
    case "sweep":
      return { swept: await sweep(runner, input.live, timeoutMs) };
    case "claim":
      await claim(runner, input, timeoutMs);
      return { claimed: true };
    case "script": {
      if (!NAME.test(input.binary)) throw new HarnessHostError("not a harness");
      const quote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;
      // It deletes itself first: only the typed line ever names it.
      const content = `rm -f -- "$0"\nexec ${[input.binary, ...input.args.map(String)].map(quote).join(" ")}\n`;
      return {
        file: await writeLaunchFile(
          runner,
          `${randomName()}.sh`,
          content,
          timeoutMs,
        ),
      };
    }
    case "claude-file":
    case "claude-config": {
      const cwd = resolved(input.cwd);
      const g = await gather(
        runner,
        { ...(cwd ? { cwd } : {}), codex: false },
        timeoutMs,
      );
      const servers = claudeServers(g, cwd);
      const chosen: Record<string, unknown> = {};
      const missing: string[] = [];
      for (const name of input.names) {
        const server = servers.find((each) => each.name === name);
        // A server the user turned off can still be named for one launch;
        // an unapproved project server or a plugin's cannot.
        if (
          !server ||
          (server.state !== "enabled" && server.state !== "disabled")
        )
          missing.push(name);
        else chosen[name] = server.definition;
      }
      if (missing.length) return { missing };
      const content = JSON.stringify({ mcpServers: chosen });
      if (input.mode === "claude-config") return { content };
      return {
        file: await writeLaunchFile(
          runner,
          `${randomName()}.json`,
          content,
          timeoutMs,
        ),
      };
    }
    case "teach":
      return teach(runner, input, timeoutMs);
  }
}
