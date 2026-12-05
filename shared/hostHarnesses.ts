/**
 * Harness harnesses (openspec/changes/agent-university D4–D6, D12): what each
 * supported harness can be given per launch, and what World read on a host
 * about its skills and MCP servers. Data only, beside the harness specs, so
 * the service, every view and the CLI read one table.
 *
 * Only a skill's folder name and source, and a server's name, transport,
 * scope and state, ever leave the host; never a command, argument,
 * environment value, header, URL or a skill's contents.
 */

import { harnessName } from "./harnessLabels";
import {
  type HarnessReadiness,
  parseHarnessReadiness,
} from "./harnessReadiness";

/** Every harness World integrates (server/src/agent/chat-harnesses.ts). */
export const ATTACH_HARNESSES = [
  "claude",
  "codex",
  "kimi",
  "grok",
  "pi",
  "omp",
  "muse",
  "agy",
] as const;
export type AttachHarness = (typeof ATTACH_HARNESSES)[number];

/**
 * Supported: a per-launch option attaches exactly the profile's set, checked
 * with that harness in isolation. Planned: a mechanism exists but is not
 * exact, not documented or not checked. Not built: only editing the user's
 * configuration or replacing the harness's home would do it.
 */
type AttachState = "supported" | "planned" | "not-built";
type Attach = { state: AttachState; reason: string };

export type HarnessAttach = {
  label: string;
  skills: Attach;
  mcp: Attach;
  /** The harness's own plugin or package registry; never browsed by World. */
  registry: Attach;
  /**
   * The user skill folder **Copy to** copies a skill into, from World's
   * integration registry, as a `~`-relative path; null when it is planned.
   */
  teach: { folder: string; shared: boolean } | { folder: null; reason: string };
  /** World maps a model, effort or permission for it (launchPlan). */
  mapping: boolean;
  /**
   * How to install it, listed under Other harnesses while it is not
   * installed: a command to copy, or a page to open; with neither, its own
   * documentation. World never runs an installer.
   */
  install: { command?: string; url?: string };
};

const SUPPORTED = (reason: string): Attach => ({ state: "supported", reason });
const PLANNED = (reason: string): Attach => ({ state: "planned", reason });
const NOT_BUILT = (reason: string): Attach => ({ state: "not-built", reason });

/**
 * D6, as checked on 2026-12-03 in isolation (scratch homes, fake servers):
 * see openspec/specs/world-harness-integration/notes.md, "Per-launch skills
 * and MCP servers". A failed or impossible check makes a cell planned.
 */
const ATTACH: Record<AttachHarness, Omit<HarnessAttach, "label">> = {
  claude: {
    skills: SUPPORTED(
      "Loaded at start through the agent definition; Claude can still find the other skills on this host.",
    ),
    mcp: SUPPORTED(
      "Only the named servers, from a per-launch file on the host (--mcp-config with --strict-mcp-config).",
    ),
    registry: NOT_BUILT(
      "Claude's plugin marketplaces are managed with `claude plugin`.",
    ),
    teach: { folder: "~/.claude/skills", shared: false },
    mapping: true,
    install: { url: "https://code.claude.com/docs" },
  },
  codex: {
    skills: SUPPORTED(
      "Only the named skills: every other skill is turned off for this launch (skills.config).",
    ),
    mcp: SUPPORTED(
      "Only the named servers: the others are turned off for this launch (mcp_servers.<name>.enabled).",
    ),
    registry: NOT_BUILT(
      "Codex's plugin marketplaces are managed with `codex plugin marketplace`.",
    ),
    teach: { folder: "~/.agents/skills", shared: true },
    mapping: true,
    install: { command: "npm install -g @openai/codex" },
  },
  kimi: {
    skills: PLANNED(
      "--skills-dir replaces only the user and project folders; built-in and plugin skills still load.",
    ),
    mcp: NOT_BUILT(
      "Kimi reads servers only from its home, and a new home needs a new login.",
    ),
    registry: NOT_BUILT("Kimi's plugins are managed with /plugins."),
    teach: { folder: "~/.agents/skills", shared: true },
    mapping: false,
    install: {},
  },
  grok: {
    skills: PLANNED(
      "--plugin-dir only adds skills; disabled skills have no per-launch override.",
    ),
    mcp: NOT_BUILT(
      "Grok reads servers only from its home, and a new home needs a new login.",
    ),
    registry: NOT_BUILT(
      "Grok's marketplaces are managed with `grok plugin marketplace`.",
    ),
    teach: { folder: "~/.grok/skills", shared: false },
    mapping: false,
    install: {},
  },
  pi: {
    skills: SUPPORTED(
      "Only the named skills: discovery is off and each skill is given by its folder (--no-skills --skill).",
    ),
    mcp: PLANNED(
      "Pi 0.87 has no MCP support; Pi 1.x needs an extension World would ship.",
    ),
    registry: NOT_BUILT("Pi's packages are installed with `pi install`."),
    teach: { folder: "~/.agents/skills", shared: true },
    mapping: false,
    install: { url: "https://pi.dev" },
  },
  omp: {
    skills: PLANNED(
      "omp documents --skills, but it was not installed where World's check ran, so it is unchecked.",
    ),
    mcp: PLANNED(
      "A --config overlay with enabledServers is undocumented together with imported servers.",
    ),
    registry: NOT_BUILT("omp's plugins are managed with `omp plugin`."),
    teach: { folder: null, reason: "omp has no documented user skill folder." },
    mapping: false,
    install: {},
  },
  muse: {
    skills: NOT_BUILT(
      "Muse has no skills option, and its --agents definitions have no skills field.",
    ),
    mcp: NOT_BUILT("Muse reads servers only from its settings.json."),
    registry: NOT_BUILT("Muse documents no registry."),
    teach: {
      folder: null,
      reason: "Muse is not in World's integration registry.",
    },
    mapping: false,
    install: {},
  },
  agy: {
    skills: NOT_BUILT("Antigravity runs skills only as /<name> in a session."),
    mcp: NOT_BUILT(
      "Antigravity reads servers only from its global or workspace mcp_config.json.",
    ),
    registry: NOT_BUILT("Antigravity's plugins are managed with /plugin."),
    teach: { folder: "~/.gemini/config/skills", shared: false },
    mapping: false,
    install: {},
  },
};

/**
 * Herdr's agent id for a harness harness where it differs, so a harness's
 * name and colour come from shared/harnessLabels.ts like every other view's.
 */
const HERDR_KIND: Partial<Record<AttachHarness, string>> = {
  agy: "antigravity-cli",
};
export const attachKind = (harness: AttachHarness) =>
  HERDR_KIND[harness] ?? harness;

/** Each harness's attachment, named as harnessName names its harness. */
export const HARNESS_ATTACH = Object.fromEntries(
  ATTACH_HARNESSES.map((harness) => [
    harness,
    {
      label: harnessName(attachKind(harness)),
      ...ATTACH[harness],
    },
  ]),
) as Record<AttachHarness, HarnessAttach>;

export function harnessAttach(harness: string): HarnessAttach | null {
  return (HARNESS_ATTACH as Record<string, HarnessAttach>)[harness] ?? null;
}

export const SKILL_SOURCES = [
  "repository",
  "user",
  "shared",
  "plugin",
  "built-in",
] as const;
export type SkillSource = (typeof SKILL_SOURCES)[number];
const SERVER_TRANSPORTS = ["stdio", "http", "sse", "unknown"] as const;
const SERVER_SCOPES = [
  "user",
  "local",
  "project",
  "plugin",
  "connector",
] as const;
const SERVER_STATES = [
  "enabled",
  "disabled",
  "needs-approval",
  "needs-sign-in",
  "not-attachable",
] as const;

export type HarnessSkill = { name: string; source: SkillSource };
export type HarnessServer = {
  name: string;
  transport: (typeof SERVER_TRANSPORTS)[number];
  scope: (typeof SERVER_SCOPES)[number];
  state: (typeof SERVER_STATES)[number];
};

/**
 * How a harness stands on its host (D4), derived once on the service from
 * its harness's readiness and published with it: every view and the CLI
 * read this, never the readiness fields themselves.
 */
const HARNESS_STATES = [
  "ready",
  "logged-out",
  "not-installed",
  "unknown",
] as const;
export type HarnessState = (typeof HARNESS_STATES)[number];

export function harnessState(readiness: HarnessReadiness | null): HarnessState {
  if (readiness?.installed === false) return "not-installed";
  if (!readiness || readiness.probe.state !== "ok") return "unknown";
  if (readiness.logged_in === false) return "logged-out";
  return "ready";
}

/** One harness on one host. */
export type HostHarness = {
  harness: AttachHarness;
  readiness: HarnessReadiness | null;
  /** harnessState(readiness), as the service published it. */
  state: HarnessState;
  skills: HarnessSkill[];
  servers: HarnessServer[];
};

/** Every harness of one host (connection and generation), as last read. */
export type WorldHostHarnesses = {
  connection_id: string;
  generation: number;
  /** When World last read this host; null before the first read. */
  read_at: number | null;
  /** The last read failed or the host is offline: shown, but no actions. */
  stale?: { message: string };
  harnesses: HostHarness[];
};

/** A skill or server name a profile may hold, and a safe TOML key. */
export const ATTACH_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/** Skill folder names as harnesses allow them. */
export const SKILL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HARNESS_LIMITS = { skills: 200, servers: 64 } as const;

const oneOf = <T extends string>(
  value: unknown,
  options: readonly T[],
  fallback: T,
): T => (options.includes(value as T) ? (value as T) : fallback);

/**
 * Keep only the published fields of what a host printed: anything else, or
 * any name outside the rules, is dropped. Used by the service on every read.
 */
export function sanitizeHostHarness(
  value: unknown,
  /** A launch's resolve keeps every item (it must turn each other off). */
  limits: { skills: number; servers: number } = HARNESS_LIMITS,
): {
  skills: HarnessSkill[];
  servers: HarnessServer[];
} {
  const row = (value ?? {}) as { skills?: unknown; servers?: unknown };
  const seenSkills = new Set<string>();
  const skills: HarnessSkill[] = [];
  for (const item of Array.isArray(row.skills) ? row.skills : []) {
    const skill = item as Record<string, unknown>;
    const name = skill?.name;
    if (typeof name !== "string" || !SKILL_NAME.test(name)) continue;
    if (seenSkills.has(name)) continue;
    seenSkills.add(name);
    skills.push({ name, source: oneOf(skill.source, SKILL_SOURCES, "user") });
    if (skills.length >= limits.skills) break;
  }
  const seenServers = new Set<string>();
  const servers: HarnessServer[] = [];
  for (const item of Array.isArray(row.servers) ? row.servers : []) {
    const server = item as Record<string, unknown>;
    const name = server?.name;
    if (typeof name !== "string" || !SKILL_NAME.test(name)) continue;
    const key = `${String(server.scope)}:${name}`;
    if (seenServers.has(key)) continue;
    seenServers.add(key);
    servers.push({
      name,
      transport: oneOf(server.transport, SERVER_TRANSPORTS, "unknown"),
      scope: oneOf(server.scope, SERVER_SCOPES, "user"),
      state: oneOf(server.state, SERVER_STATES, "disabled"),
    });
    if (servers.length >= limits.servers) break;
  }
  skills.sort((a, b) => a.name.localeCompare(b.name));
  servers.sort((a, b) => a.name.localeCompare(b.name));
  return { skills, servers };
}

/** What a profile names that its harness cannot attach, with the reason. */
export function unattachable(profile: {
  harness: string;
  skills: readonly string[];
  mcp_servers: readonly string[];
}): string[] {
  const attach = harnessAttach(profile.harness);
  const problems: string[] = [];
  const label = attach?.label ?? profile.harness;
  if (profile.skills.length && attach?.skills.state !== "supported")
    problems.push(
      `${label} cannot be given skills per launch (${attach?.skills.reason ?? "World does not know this harness"}).`,
    );
  if (profile.mcp_servers.length && attach?.mcp.state !== "supported")
    problems.push(
      `${label} cannot be given MCP servers per launch (${attach?.mcp.reason ?? "World does not know this harness"}).`,
    );
  return problems;
}

/**
 * Whether World already knows a start would be refused on this host (the
 * hall's "Can't hire"): not attachable, not installed, logged out, or a named
 * server that needs sign-in or approval. Only published facts; an item the
 * host's folders lack is not one (hireNote): the room's repository may hold it.
 */
export function hireWarning(
  profile: {
    harness: string;
    skills: readonly string[];
    mcp_servers: readonly string[];
  },
  host: WorldHostHarnesses | null | undefined,
): string | null {
  const problem = unattachable(profile)[0];
  if (problem) return problem;
  const hostHarness = host?.harnesses.find(
    (c) => c.harness === profile.harness,
  );
  if (!hostHarness) return null;
  const label = harnessAttach(profile.harness)?.label ?? profile.harness;
  if (hostHarness.state === "not-installed")
    return `${label} is not installed on this host.`;
  if (hostHarness.state === "logged-out")
    return `${label} is logged out on this host.`;
  if (host?.stale) return null;
  const servers = new Map(hostHarness.servers.map((s) => [s.name, s]));
  for (const name of profile.mcp_servers) {
    const state = servers.get(name)?.state;
    if (state && state !== "enabled" && state !== "disabled")
      return `MCP server ${name} ${state.replace(/-/g, " ")} on this host.`;
  }
  return null;
}

/**
 * Named items the host's own folders lack, as a note beside Hire, never a
 * block: the start reads the room's repository too, and refuses there if an
 * item is still missing.
 */
export function hireNote(
  profile: {
    harness: string;
    skills: readonly string[];
    mcp_servers: readonly string[];
  },
  host: WorldHostHarnesses | null | undefined,
): string | null {
  const hostHarness = host?.harnesses.find(
    (c) => c.harness === profile.harness,
  );
  if (!hostHarness || host?.stale) return null;
  const skills = new Set(hostHarness.skills.map((s) => s.name));
  const servers = new Set(hostHarness.servers.map((s) => s.name));
  const missing = [
    ...profile.skills
      .filter((name) => !skills.has(name))
      .map((name) => `skill ${name}`),
    ...profile.mcp_servers
      .filter((name) => !servers.has(name))
      .map((name) => `MCP server ${name}`),
  ];
  return missing.length
    ? `Not in this host's own folders: ${missing.join(", ")}. The start looks in the room's repository too.`
    : null;
}

/** At most this many hosts' harnesses in one publication. */
const WORLD_HARNESS_HOSTS_LIMIT = 64;

/**
 * `harnesses` in `world.snapshot`, as every view and the CLI read it; anything
 * malformed is dropped, never guessed (null when the field is absent).
 */
export function parseWorldHarnesses(
  value: unknown,
): WorldHostHarnesses[] | null {
  if (!Array.isArray(value)) return null;
  const hosts: WorldHostHarnesses[] = [];
  for (const item of value.slice(0, WORLD_HARNESS_HOSTS_LIMIT)) {
    if (!item || typeof item !== "object") continue;
    const host = item as Record<string, unknown>;
    if (
      typeof host.connection_id !== "string" ||
      !Number.isSafeInteger(host.generation) ||
      !Array.isArray(host.harnesses)
    )
      continue;
    const stale = host.stale as { message?: unknown } | undefined;
    const harnesses: HostHarness[] = [];
    for (const row of host.harnesses) {
      const harness = (row as { harness?: unknown })?.harness;
      if (
        !(ATTACH_HARNESSES as readonly string[]).includes(harness as string) ||
        harnesses.some((hostHarness) => hostHarness.harness === harness)
      )
        continue;
      const readiness = (row as { readiness?: unknown }).readiness;
      harnesses.push({
        harness: harness as AttachHarness,
        readiness: readiness
          ? parseHarnessReadiness(harness as string, readiness)
          : null,
        state: oneOf(
          (row as { state?: unknown }).state,
          HARNESS_STATES,
          "unknown",
        ),
        ...sanitizeHostHarness(row),
      });
    }
    hosts.push({
      connection_id: host.connection_id,
      generation: host.generation as number,
      read_at:
        typeof host.read_at === "number" && Number.isFinite(host.read_at)
          ? host.read_at
          : null,
      ...(stale && typeof stale.message === "string"
        ? { stale: { message: stale.message.slice(0, 200) } }
        : {}),
      harnesses,
    });
  }
  return hosts;
}

/** Why World would not copy a skill to harness `to`, or null. */
function skillCopyCheck(
  entity: {
    harness: AttachHarness;
    source: SkillSource;
    name: string;
    generation: number;
  },
  to: string,
  read: { generation: number; harnesses: HostHarness[] } | null,
): string | null {
  const into = harnessAttach(to);
  if (!into) return "World does not know that harness.";
  if (into.teach.folder === null)
    return `Copying skills to ${into.label} is planned: ${into.teach.reason}`;
  const from = HARNESS_ATTACH[entity.harness];
  if (to === entity.harness) return "That is the skill's own harness.";
  if (entity.source === "repository")
    return "A repository's skill stays with its repository.";
  if (
    into.teach.shared &&
    (entity.source === "shared" ||
      (from.teach.folder !== null && from.teach.shared))
  )
    return `${from.label} and ${into.label} read the same shared skill folder.`;
  if (!read) return "World has not read this host's harnesses yet.";
  if (read.generation !== entity.generation)
    return "This host reconnected since; look again.";
  const hostHarness = (harness: string) =>
    read.harnesses.find((each) => each.harness === harness);
  if (
    !hostHarness(entity.harness)?.skills?.some(
      (skill) => skill.name === entity.name && skill.source === entity.source,
    )
  )
    return "The skill is no longer in its harness.";
  const state = hostHarness(to)?.state;
  if (state !== "ready" && state !== "logged-out")
    return `${into.label} is not installed on this host.`;
  if (hostHarness(to)?.skills?.some((skill) => skill.name === entity.name))
    return `${into.label} already has a skill named ${entity.name}; World never overwrites one.`;
  return null;
}

/**
 * Why World will not copy a skill to harness `to` (D12, the `skill.teach`
 * command), or null when it will: a planned destination, the skill's own
 * harness, a repository's skill, two harnesses that read the same shared
 * folder, a host that reconnected, a skill no longer there, a destination
 * not installed on that host, or one that already has a skill of that name.
 * The service decides with this; the University's Library asks the same
 * question through skillCopyTargets.
 */
export function skillTeachRefusal(
  entity: {
    harness: AttachHarness;
    source: SkillSource;
    name: string;
    generation: number;
  },
  to: string,
  read: { generation: number; harnesses: HostHarness[] } | null,
): string | null {
  return skillCopyCheck(entity, to, read);
}

/**
 * The Library's **Copy to…** chooser for one skill: every other harness World
 * publishes on that host, in its published order, each with `refused` null
 * when World would copy the skill there (installed, not already reading that
 * folder, no skill of that name), or the short reason it would not. Empty
 * when the skill cannot be copied anywhere from here: a repository's skill,
 * a host not read or reconnected since, or a skill no longer listed.
 */
export function skillCopyTargets(
  entity: {
    harness: AttachHarness;
    source: SkillSource;
    name: string;
    generation: number;
  },
  read: { generation: number; harnesses: HostHarness[] } | null,
): { harness: AttachHarness; refused: string | null }[] {
  if (
    entity.source === "repository" ||
    !read ||
    read.generation !== entity.generation ||
    !read.harnesses
      .find((each) => each.harness === entity.harness)
      ?.skills.some(
        (skill) => skill.name === entity.name && skill.source === entity.source,
      )
  )
    return [];
  return read.harnesses
    .filter((each) => each.harness !== entity.harness)
    .map((each) => ({
      harness: each.harness,
      refused: skillCopyCheck(entity, each.harness, read),
    }));
}
