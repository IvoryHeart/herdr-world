/**
 * Skills and MCP servers in a harness's folders. Only the profile editor and
 * University cards need these details in the browser. Keep them out of the
 * snapshot decoder so the two views load them on demand.
 */
import { harnessName } from "./harnessLabels";
import { harnessEntry } from "./harnessRegistry";
import {
  type HarnessServer,
  harnessInstalled,
  type HostHarness,
  hostHarness,
  type SkillSource,
  type WorldHostHarnesses,
} from "./hostHarnesses";

/** Where a skill comes from, in the words every view and the CLI use. */
export const SKILL_SOURCE_TEXT: Readonly<Record<SkillSource, string>> = {
  repository: "This project's skills folder",
  user: "Your skills folder",
  shared: "Shared skills folder (~/.agents/skills)",
  plugin: "From a plugin",
  "built-in": "Built in",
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
