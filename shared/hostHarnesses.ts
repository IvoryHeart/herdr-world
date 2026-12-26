/**
 * Each host's harnesses as World publishes them (`harnesses` in
 * `world.snapshot`; openspec/changes/agent-university D4–D6, D12): every
 * harness in World's one registry (shared/harnessRegistry.ts) plus any other
 * the host's runtime reports, with whether it is installed and signed in
 * there, what it supports, and its skills and MCP servers. The service, every
 * view and the CLI read this; none keeps a harness list of its own.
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
import {
  harnessEntry,
  harnessId,
  type HarnessEntry,
  type HarnessSupport,
} from "./harnessRegistry";

/**
 * What one harness supports, as the service publishes it for each host's
 * row: from World's one harness registry (shared/harnessRegistry.ts), so
 * every view and the CLI read the same answer.
 */
export type HarnessSupports = {
  /** Giving a launch exactly a profile's skills. */
  skills: HarnessSupport;
  /** Giving a launch exactly a profile's MCP servers. */
  mcp: HarnessSupport;
  /** Copy to…'s destination folder, or why there is none. */
  skill_folder: HarnessEntry["skills"]["folder"];
  /** Where its MCP servers are defined, in plain words; null when unknown. */
  mcp_where: string | null;
  /** The harness's own command to add an MCP server (Add server…). */
  mcp_add: HarnessEntry["mcp"]["add"];
  /** World maps a model, effort or permission for it per launch. */
  launch_options: boolean;
  /** How to install it: a command to copy, or a page to open. */
  install: HarnessEntry["install"];
};

/** A harness's support, from the registry (unknown harnesses: none). */
export function harnessSupports(harness: string): HarnessSupports {
  const each = harnessEntry(harness);
  return {
    skills: each.skills.attach,
    mcp: each.mcp.attach,
    skill_folder: each.skills.folder,
    mcp_where: each.mcp.where,
    mcp_add: each.mcp.add,
    launch_options: each.launch !== null,
    install: each.install,
  };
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

type HarnessFolderRef = { key: string; label: string };
export type PublishedHarnessFolder = HarnessFolderRef & {
  default: boolean;
  display: string;
  found_by: string[];
  signed_in?: "yes" | "no" | "unknown";
  skill: "installed" | "missing" | "n/a";
};
export type HarnessSkill = {
  folder?: HarnessFolderRef;
  name: string;
  source: SkillSource;
};

/** Where a skill comes from, in the words every view and the CLI use. */
export const SKILL_SOURCE_TEXT: Readonly<Record<SkillSource, string>> = {
  repository: "This project's skills folder",
  user: "Your skills folder",
  shared: "Shared skills folder (~/.agents/skills)",
  plugin: "From a plugin",
  "built-in": "Built in",
};
export type HarnessServer = {
  folder?: HarnessFolderRef;
  name: string;
  transport: (typeof SERVER_TRANSPORTS)[number];
  scope: (typeof SERVER_SCOPES)[number];
  state: (typeof SERVER_STATES)[number];
};

/** Where an MCP server is defined, in the words every view uses. */
export const SERVER_SCOPE_TEXT: Readonly<
  Record<HarnessServer["scope"], string>
> = {
  user: "Your settings",
  local: "This project, only you",
  project: "This project",
  plugin: "From a plugin",
  connector: "A connector",
};

/** An MCP server's state, in the words every view uses. */
export const SERVER_STATE_TEXT: Readonly<
  Record<HarnessServer["state"], string>
> = {
  enabled: "On",
  disabled: "Off",
  "needs-approval": "Needs approval",
  "needs-sign-in": "Needs sign-in",
  "not-attachable": "Can't be attached",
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

/**
 * Installed and not known to be signed out is ready: a harness without a
 * sign-in check (the registry has no login probe for it) is as usable as
 * one that is signed in, and every view says "sign-in not checked" from its
 * readiness. Only an unanswered probe is unknown.
 */
export function harnessState(readiness: HarnessReadiness | null): HarnessState {
  if (readiness?.installed === false) return "not-installed";
  if (readiness?.installed !== true) return "unknown";
  if (readiness.logged_in === false) return "logged-out";
  return "ready";
}

/**
 * A published harness's status in plain words, as every view and the CLI
 * say it: "Installed · signed in", "Installed · sign-in not checked",
 * "Installed · signed out", "Not installed" or "Not checked yet".
 */
export function harnessStatusText(
  row: Pick<HostHarness, "state" | "readiness">,
): string {
  if (row.state === "not-installed") return "Not installed";
  if (row.state === "unknown") return "Not checked yet";
  if (row.state === "logged-out") return "Installed · signed out";
  return row.readiness?.logged_in === true
    ? "Installed · signed in"
    : "Installed · sign-in not checked";
}

/** Whether a published harness is installed on its host. */
export const harnessInstalled = (state: HarnessState) =>
  state === "ready" || state === "logged-out";

/** One harness on one host. */
export type HostHarness = {
  /** Herdr's agent id (the registry's id). */
  harness: string;
  readiness: HarnessReadiness | null;
  /** harnessState(readiness), as the service published it. */
  state: HarnessState;
  /** What World can do with it, from the registry. */
  supports: HarnessSupports;
  folders?: PublishedHarnessFolder[];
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
  folders?: PublishedHarnessFolder[];
  skills: HarnessSkill[];
  servers: HarnessServer[];
} {
  const row = (value ?? {}) as {
    skills?: unknown;
    servers?: unknown;
    folders?: unknown;
  };
  const folders: PublishedHarnessFolder[] = [];
  for (const f of Array.isArray(row.folders) ? row.folders.slice(0, 8) : []) {
    if (
      typeof f?.key !== "string" ||
      !/^[a-f0-9]{12}$/.test(f.key) ||
      typeof f.label !== "string" ||
      !f.label ||
      f.label.length > 255 ||
      /[\p{Cc}/]/u.test(f.label) ||
      typeof f.display !== "string" ||
      f.display.length > 1024 ||
      (f.display && f.display !== "~" && !f.display.startsWith("~/")) ||
      f.display.split("/").includes("..") ||
      /\p{Cc}/u.test(f.display) ||
      !Array.isArray(f.found_by) ||
      folders.some((row) => row.key === f.key)
    )
      continue;
    const found_by = f.found_by
      .slice(0, 5)
      .filter(
        (reason: unknown) =>
          typeof reason === "string" &&
          ["agent", "service", "default", "profile", "marker"].includes(reason),
      );
    folders.push({
      key: f.key,
      label: f.label,
      default: f.default === true,
      display: f.display,
      found_by,
      ...(f.signed_in !== undefined
        ? {
            signed_in: oneOf(
              f.signed_in,
              ["yes", "no", "unknown"] as const,
              "unknown",
            ),
          }
        : {}),
      skill: oneOf(f.skill, ["installed", "missing", "n/a"] as const, "n/a"),
    });
  }
  const ref = (item: Record<string, unknown>) => {
    const f = folders.find(
      (folder) => folder.key === (item.folder as HarnessFolderRef)?.key,
    );
    return f ? { key: f.key, label: f.label } : undefined;
  };
  const seenSkills = new Set<string>();
  const skills: HarnessSkill[] = [];
  for (const item of Array.isArray(row.skills) ? row.skills : []) {
    const skill = item as Record<string, unknown>;
    const name = skill?.name;
    if (typeof name !== "string" || !SKILL_NAME.test(name)) continue;
    const folder = ref(skill);
    const key = (folder?.key ?? "") + ":" + name;
    if (seenSkills.has(key)) continue;
    seenSkills.add(key);
    skills.push({
      name,
      ...(folder ? { folder } : {}),
      source: oneOf(skill.source, SKILL_SOURCES, "user"),
    });
    if (skills.length >= limits.skills) break;
  }
  const seenServers = new Set<string>();
  const servers: HarnessServer[] = [];
  for (const item of Array.isArray(row.servers) ? row.servers : []) {
    const server = item as Record<string, unknown>;
    const name = server?.name;
    if (typeof name !== "string" || !SKILL_NAME.test(name)) continue;
    const folder = ref(server);
    const key = `${folder?.key ?? ""}:${String(server.scope)}:${name}`;
    if (seenServers.has(key)) continue;
    seenServers.add(key);
    servers.push({
      name,
      ...(folder ? { folder } : {}),
      transport: oneOf(server.transport, SERVER_TRANSPORTS, "unknown"),
      scope: oneOf(server.scope, SERVER_SCOPES, "user"),
      state: oneOf(server.state, SERVER_STATES, "disabled"),
    });
    if (servers.length >= limits.servers) break;
  }
  skills.sort((a, b) => a.name.localeCompare(b.name));
  servers.sort((a, b) => a.name.localeCompare(b.name));
  return { skills, servers, ...(folders.length ? { folders } : {}) };
}

/** What a profile names that its harness cannot attach, with the reason. */
export function unattachable(profile: {
  harness: string;
  skills: readonly string[];
  mcp_servers: readonly string[];
}): string[] {
  const supports = harnessSupports(profile.harness);
  const label = harnessName(profile.harness);
  const problems: string[] = [];
  if (profile.skills.length && supports.skills.state !== "supported")
    problems.push(
      `${label} cannot be given skills per launch (${supports.skills.reason})`,
    );
  if (profile.mcp_servers.length && supports.mcp.state !== "supported")
    problems.push(
      `${label} cannot be given MCP servers per launch (${supports.mcp.reason})`,
    );
  return problems;
}

/** A host's published row for a profile's harness (ids or aliases). */
export const hostHarness = (
  host: Pick<WorldHostHarnesses, "harnesses"> | null | undefined,
  harness: string,
) => host?.harnesses.find((each) => each.harness === harnessId(harness));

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
  const row = hostHarness(host, profile.harness);
  if (!row) return null;
  const label = harnessName(profile.harness);
  if (row.state === "not-installed")
    return `${label} is not installed on this host.`;
  if (row.state === "logged-out") return `${label} is signed out on this host.`;
  if (host?.stale) return null;
  const servers = new Map(row.servers.map((s) => [s.name, s]));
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
  const row = hostHarness(host, profile.harness);
  if (!row || host?.stale) return null;
  const skills = new Set(row.skills.map((s) => s.name));
  const servers = new Set(row.servers.map((s) => s.name));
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
/** At most this many harnesses on one host (the probe's own bound). */
export const HOST_HARNESS_LIMIT = 40;
/** Herdr's agent id rule (shared/agentProfile.ts AGENT_KIND). */
const AGENT_KIND = /^[a-z][a-z0-9_-]{0,31}$/;

const support = (value: unknown): HarnessSupport | null => {
  const v = value as Partial<HarnessSupport> | null;
  return v &&
    (v.state === "supported" ||
      v.state === "planned" ||
      v.state === "not-built") &&
    typeof v.reason === "string"
    ? { state: v.state, reason: v.reason.slice(0, 300) }
    : null;
};

const text = (value: unknown, limit: number): string | null =>
  typeof value === "string" && value.length > 0 && value.length <= limit
    ? value
    : null;
const link = (value: unknown): string | null => {
  const url = text(value, 500);
  return url && /^https:\/\/[^\s]+$/.test(url) ? url : null;
};
const withUrl = (value: unknown) => {
  const url = link(value);
  return url ? { url } : {};
};

/** Each published capability, kept as World sent it, or null if malformed. */
const CAPABILITIES: {
  [K in keyof HarnessSupports]: (value: unknown) => HarnessSupports[K] | null;
} = {
  skills: support,
  mcp: support,
  launch_options: (value) => (typeof value === "boolean" ? value : null),
  mcp_where: (value) => (value === null ? null : text(value, 300)),
  skill_folder: (value) => {
    const v = (value ?? {}) as Record<string, unknown>;
    const path = text(v.path, 300);
    if (path?.startsWith("~/") && typeof v.shared === "boolean")
      return { path, shared: v.shared };
    const reason = text(v.reason, 300);
    return v.path === null && reason ? { path: null, reason } : null;
  },
  mcp_add: (value) => {
    const v = (value ?? {}) as Record<string, unknown>;
    const command = text(v.command, 500);
    if (command) return { command, ...withUrl(v.url) };
    const reason = text(v.reason, 300);
    return v.command === null && reason
      ? { command: null, reason, ...withUrl(v.url) }
      : null;
  },
  install: (value) => {
    if (!value || typeof value !== "object") return null;
    const v = value as Record<string, unknown>;
    const command = text(v.command, 500);
    return { ...(command ? { command } : {}), ...withUrl(v.url) };
  },
};

/** What a malformed capability reads as: nothing known, never a guess. */
const NOTHING_KNOWN: HarnessSupports = {
  skills: { state: "not-built", reason: "World published no valid answer." },
  mcp: { state: "not-built", reason: "World published no valid answer." },
  launch_options: false,
  mcp_where: null,
  skill_folder: { path: null, reason: "World published no valid folder." },
  mcp_add: {
    command: null,
    reason: "World published no valid command for it.",
  },
  install: {},
};

/**
 * A row's published `supports`, every field kept as World published it, so
 * a browser with an older registry shows what the service knows. Only a
 * field an older service did not publish at all reads as this browser's
 * registry (`harnessSupports`), the legacy fallback; a malformed field reads
 * as nothing known.
 */
function parseSupports(harness: string, value: unknown): HarnessSupports {
  const v = (value && typeof value === "object" ? value : {}) as Record<
    string,
    unknown
  >;
  const registry = harnessSupports(harness);
  const parsed = { ...registry } as Record<string, unknown>;
  for (const key of Object.keys(CAPABILITIES) as (keyof HarnessSupports)[]) {
    if (!(key in v)) continue;
    parsed[key] = CAPABILITIES[key](v[key]) ?? NOTHING_KNOWN[key];
  }
  return parsed as HarnessSupports;
}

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
        typeof harness !== "string" ||
        !AGENT_KIND.test(harness) ||
        harnesses.some((each) => each.harness === harness) ||
        harnesses.length >= HOST_HARNESS_LIMIT
      )
        continue;
      const readiness = (row as { readiness?: unknown }).readiness;
      harnesses.push({
        harness,
        readiness: readiness ? parseHarnessReadiness(harness, readiness) : null,
        state: oneOf(
          (row as { state?: unknown }).state,
          HARNESS_STATES,
          "unknown",
        ),
        supports: parseSupports(
          harness,
          (row as { supports?: unknown }).supports,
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

/** A skill on one harness of one host, as Copy to… names it. */
export type SkillEntity = {
  harness: string;
  source: SkillSource;
  name: string;
  generation: number;
};

/** Why World would not copy a skill to harness `to`, or null. */
function skillCopyCheck(
  entity: SkillEntity,
  to: string,
  read: { generation: number; harnesses: HostHarness[] } | null,
): string | null {
  if (to === entity.harness) return "That is the skill's own harness.";
  const into = harnessEntry(to).skills.folder;
  const name = harnessName(to);
  if (entity.source === "repository")
    return "A repository's skill stays with its repository.";
  if (!read) return "World has not read this host's harnesses yet.";
  if (read.generation !== entity.generation)
    return "This host reconnected since; look again.";
  const row = (harness: string) =>
    read.harnesses.find((each) => each.harness === harness);
  if (!row(to) || !harnessInstalled(row(to)!.state))
    return `${name} is not installed on this host.`;
  if (into.path === null)
    return `World can't copy skills to ${name}: ${into.reason}`;
  const from = harnessEntry(entity.harness).skills.folder;
  if (
    into.shared &&
    (entity.source === "shared" || (from.path !== null && from.shared))
  )
    return `${name} already reads this skill from the shared folder.`;
  if (
    !row(entity.harness)?.skills.some(
      (skill) => skill.name === entity.name && skill.source === entity.source,
    )
  )
    return "The skill is no longer in its harness.";
  if (row(to)!.skills.some((skill) => skill.name === entity.name))
    return `${name} already has a skill named ${entity.name}; World never overwrites one.`;
  return null;
}

/**
 * Why World will not copy a skill to harness `to` (D12, the `skill.teach`
 * command), or null when it will: the skill's own harness, a repository's
 * skill, a host not read or reconnected since, a destination not installed
 * on that host or without a known skill folder, two harnesses that read the
 * same shared folder, a skill no longer there, or a destination that already
 * has a skill of that name. The service decides with this; Copy to… asks the
 * same question through skillCopyTargets.
 */
export function skillTeachRefusal(
  entity: SkillEntity,
  to: string,
  read: { generation: number; harnesses: HostHarness[] } | null,
): string | null {
  return skillCopyCheck(entity, to, read);
}

/**
 * Copy to…'s choices for one skill, from the host's published harnesses:
 * `installed` lists every other harness installed on that host, each with
 * `refused` null when World would copy the skill there, or the one-line
 * reason it would not; `notInstalled` lists the rest, for a collapsed line.
 */
export function skillCopyTargets(
  entity: SkillEntity,
  read: { generation: number; harnesses: HostHarness[] } | null,
): {
  installed: { harness: string; refused: string | null }[];
  notInstalled: string[];
} {
  const others = (read?.harnesses ?? []).filter(
    (each) => each.harness !== entity.harness,
  );
  return {
    installed: others
      .filter((each) => harnessInstalled(each.state))
      .map((each) => ({
        harness: each.harness,
        refused: skillCopyCheck(entity, each.harness, read),
      })),
    notInstalled: others
      .filter((each) => !harnessInstalled(each.state))
      .map((each) => each.harness),
  };
}
