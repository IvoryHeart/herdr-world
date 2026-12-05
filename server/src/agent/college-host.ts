/**
 * A host's harness files (agent-university D5, D7, D12), read and written
 * with plain POSIX `sh` (`harness-host-sh.ts`), so a host needs neither Bun
 * nor Node, and parsed here. World reads each harness's own skill folders and
 * MCP files read-only and publishes only names, sources, transports, scopes
 * and states. Server definitions (commands, arguments, environment values,
 * headers, URLs) are read only to copy the named ones into a per-launch file
 * on the host, sent on the script's input; they are never published, stored,
 * logged or put on a command line.
 */
import { randomBytes } from "node:crypto";
import path from "node:path";
import {
  claimScript,
  launchFileScript,
  platformScript,
  pluginScript,
  readScript,
  sweepScript,
  teachScript,
} from "./harness-host-sh";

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
  | { mode: "claude-file"; cwd?: string; names: string[] }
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

/**
 * Where the scripts run: `sh` on the host, locally or over SSH, for a Herdr
 * TUI connection or a herdr-core host alike. `input` is the script's input.
 */
export type CollegeRunner = {
  windows: boolean;
  run(
    script: string,
    timeoutMs: number,
    input?: string,
  ): Promise<{ code: number; stdout: string }>;
};

/** A host's harness files could not be read or written. */
export class CollegeHostError extends Error {}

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
const boundary = () => `--herdr-world-${randomBytes(12).toString("hex")}`;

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

type Frame = { kind: string; label: string; body: string };

/** A script's output, split at its random boundary into frames. */
function framesOf(stdout: string, mark: string): Frame[] {
  return stdout
    .split(`\n${mark} `)
    .slice(1)
    .map((chunk) => {
      const end = chunk.indexOf("\n");
      const header = end < 0 ? chunk : chunk.slice(0, end);
      const space = header.indexOf(" ");
      return {
        kind: space < 0 ? header : header.slice(0, space),
        label: space < 0 ? "" : header.slice(space + 1),
        body: end < 0 ? "" : chunk.slice(end + 1),
      };
    });
}

async function runScript(
  runner: CollegeRunner,
  build: (mark: string) => string,
  timeoutMs: number,
  input?: string,
) {
  if (runner.windows)
    throw new CollegeHostError(
      "World cannot read harness files on a Windows host yet.",
    );
  const mark = boundary();
  const result = await runner.run(build(mark), timeoutMs, input);
  const frames = framesOf(result.stdout, mark);
  if (result.code !== 0 || !frames.some((frame) => frame.kind === "e"))
    throw new CollegeHostError(
      "World could not read this host's harness files.",
    );
  return frames;
}

/** What one read of a host gathered: its files and skill folders. */
type Gathered = {
  home: string;
  claudeHome: string;
  claudeJson: string;
  codexHome: string;
  platform: string;
  files: Map<string, string>;
  skills: Map<string, string[]>;
  /** From the room's folder up to its repository root. */
  walk: string[];
  repoRoot: string | null;
  /** `codex mcp list --json`; null when Codex is not found or failed. */
  codex: unknown;
  swept: number;
};

function gathered(frames: Frame[], into?: Gathered): Gathered {
  const env = frames.find((frame) => frame.kind === "e")!.body.split("\n");
  const [home = "", claudeHome = "", claudeJson = "", codexHome = ""] = env;
  if (
    ![home, claudeHome, claudeJson, codexHome].every((p) => p.startsWith("/"))
  )
    throw new CollegeHostError(
      "World could not read this host's harness files.",
    );
  const g: Gathered = into ?? {
    home: P.normalize(home),
    claudeHome: P.normalize(claudeHome),
    claudeJson: P.normalize(claudeJson),
    codexHome: P.normalize(codexHome),
    platform: platformOf(env[4] ?? ""),
    files: new Map(),
    skills: new Map(),
    walk: [],
    repoRoot: null,
    codex: null,
    swept: 0,
  };
  for (const frame of frames) {
    const label = frame.label ? P.normalize(frame.label) : "";
    if (frame.kind === "f") g.files.set(label, frame.body);
    else if (frame.kind === "k")
      g.skills.set(label, frame.body.split("\n").filter(Boolean));
    else if (frame.kind === "w") g.walk.push(label);
    else if (frame.kind === "r") g.repoRoot = label;
    else if (frame.kind === "s") g.swept = Number.parseInt(frame.body, 10) || 0;
    else if (frame.kind === "c")
      try {
        g.codex = JSON.parse(frame.body);
      } catch {
        g.codex = null;
      }
  }
  return g;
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
      if (typeof dir === "string" && dir.startsWith("/") && !CONTROL.test(dir))
        dirs.push(P.normalize(dir));
    }
  }
  return dirs.slice(0, 64);
}

/**
 * Read the host: every harness's files and folders in one run, and a second
 * for enabled Claude plugins' folders, once their paths are known.
 */
async function gather(
  runner: CollegeRunner,
  options: { cwd?: string; codex: boolean; live?: LaunchLive },
  timeoutMs: number,
) {
  const g = gathered(
    await runScript(runner, (mark) => readScript(mark, options), timeoutMs),
  );
  const plugins = claudePlugins(g);
  if (plugins.length)
    gathered(
      await runScript(runner, (mark) => pluginScript(mark, plugins), timeoutMs),
      g,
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
  return {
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
      { dir: P.join(g.home, ".pi", "agent", "skills"), source: "user" },
      { dir: P.join(g.home, ".agents", "skills"), source: "shared" },
    ],
  } as Record<string, { dir: string; source: string }[]>;
}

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
  runner: CollegeRunner,
  input: Extract<CollegeHostInput, { mode: "read" }>,
  timeoutMs: number,
) {
  const cwd = resolved(input.cwd);
  const g = await gather(
    runner,
    {
      ...(cwd ? { cwd } : {}),
      codex: true,
      ...(input.live ? { live: input.live } : {}),
    },
    timeoutMs,
  );
  const options = { all: input.all === true, paths: input.paths === true };
  const dirs = skillDirs(g, cwd);
  const claude = readSkills(g, dirs.claude!, options);
  const codex = readSkills(g, dirs.codex!, options);
  const codexListed = codexServers(g, options.all);
  const pi = readSkills(g, dirs.pi!, options);
  return {
    swept: g.swept,
    platform: g.platform,
    claude: {
      skills: claude.skills,
      servers: claudeServers(g, cwd).map(
        ({ name, transport, scope, state }) => ({
          name,
          transport,
          scope,
          state,
        }),
      ),
      truncated: claude.truncated,
    },
    codex: {
      skills: codex.skills,
      servers: codexListed.servers,
      truncated: codex.truncated || codexListed.truncated,
    },
    pi: { skills: pi.skills, servers: [], truncated: pi.truncated },
  };
}

/** Write a new private launch file on the host; its path. */
async function writeLaunchFile(
  runner: CollegeRunner,
  name: string,
  content: string,
  timeoutMs: number,
) {
  const frames = await runScript(
    runner,
    (mark) => launchFileScript(mark, name),
    timeoutMs,
    content,
  );
  const file = frames.find((frame) => frame.kind === "p")?.body.trim();
  if (!file || !file.startsWith("/") || CONTROL.test(file))
    throw new CollegeHostError("World could not write a launch file there.");
  return file;
}

/**
 * Teach: copy one user-level skill folder to another harness's user folder.
 * Never over an existing folder, never from a repository, never following a
 * link out of the source folder.
 */
async function teach(
  runner: CollegeRunner,
  input: Extract<CollegeHostInput, { mode: "teach" }>,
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
  // Claude's user folder follows CLAUDE_CONFIG_DIR, as Claude reads it.
  const to =
    input.to === "~/.claude/skills"
      ? P.join(g.claudeHome, "skills")
      : P.join(g.home, input.to.slice(2));
  const from = (skillDirs(g, null)[input.from.harness] ?? []).find(
    (each) =>
      each.source === input.from.source &&
      (g.skills.get(P.normalize(each.dir)) ?? []).includes(input.skill),
  );
  if (!from) return { refused: "That harness no longer has this skill." };
  const frames = await runScript(
    runner,
    (mark) =>
      teachScript(mark, {
        source: P.join(from.dir, input.skill),
        to,
        skill: input.skill,
        temporary: `.${input.skill}.${randomName()}.teach`,
      }),
    timeoutMs,
  );
  const kinds = new Set(frames.map((frame) => frame.kind));
  if (kinds.has("x"))
    return { refused: "That harness already has a skill of this name." };
  if (kinds.has("g"))
    return { refused: "That harness no longer has this skill." };
  if (kinds.has("many")) return { refused: "That skill has too many files." };
  const done = frames.find((frame) => frame.kind === "ok");
  if (!done) throw new CollegeHostError("World could not copy that skill.");
  return { taught: true, files: Number.parseInt(done.body, 10) || 0 };
}

/**
 * One request to the host's harness files, answered with plain `sh` there.
 * Throws a CollegeHostError when the host cannot be read or written.
 */
export async function runCollegeHost(
  runner: CollegeRunner,
  input: CollegeHostInput,
  timeoutMs = 15_000,
): Promise<Record<string, unknown>> {
  switch (input.mode) {
    case "read":
      return readHost(runner, input, timeoutMs);
    case "platform": {
      const frames = await runScript(runner, platformScript, timeoutMs);
      return { platform: gathered(frames).platform };
    }
    case "sweep": {
      const frames = await runScript(
        runner,
        (mark) => sweepScript(mark, input.live),
        timeoutMs,
      );
      return { swept: gathered(frames).swept };
    }
    case "claim":
      await runScript(
        runner,
        (mark) => claimScript(mark, input),
        timeoutMs,
      ).then((frames) => {
        if (!frames.some((frame) => frame.kind === "ok"))
          throw new CollegeHostError("not a launch file");
      });
      return { claimed: true };
    case "script": {
      if (!NAME.test(input.binary)) throw new CollegeHostError("not a harness");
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
    case "claude-file": {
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
      return {
        file: await writeLaunchFile(
          runner,
          `${randomName()}.json`,
          JSON.stringify({ mcpServers: chosen }),
          timeoutMs,
        ),
      };
    }
    case "teach":
      return teach(runner, input, timeoutMs);
  }
}
