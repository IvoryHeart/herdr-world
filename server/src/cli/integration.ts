import {
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  type CliCommand,
  type CliRuntime,
  displayPath,
  EXIT_FAILURE,
  EXIT_OK,
  parseCommandArgs,
  UsageError,
  wantsHelp,
} from "./command";
import {
  integrationPaths,
  SHARED_HARNESSES,
  WORLD_HARNESSES,
  type WorldHarness,
} from "./integration-paths";
import { WORLD_SKILL } from "./world-skill";
import { TOWN_MASTER_SKILL } from "./town-master-skill";
import { changeClaudeTap, claudeTapCurrent } from "./integration-claude";
import { setIntegrationDisabled } from "./integration-preferences";

export const WORLD_SKILL_VERSION = 13;
/** @internal Version/content regression seam. */
export const TOWN_MASTER_SKILL_VERSION = 1;

const MANAGED_SKILLS = [
  {
    name: "herdr-world",
    description:
      "Use Herdr World to ask the owner questions, report results, publish a task summary and stamp parent-child agents.",
    version: WORLD_SKILL_VERSION,
    body: WORLD_SKILL,
  },
  {
    name: "town-master",
    description:
      "Run the Herdr World Town when you hold the Town master role or the owner asks you to oversee, coordinate or run the Town: take a census, inspect and steer agents across runtimes, delegate, wait and report.",
    version: TOWN_MASTER_SKILL_VERSION,
    body: TOWN_MASTER_SKILL,
  },
] as const;
type ManagedSkill = (typeof MANAGED_SKILLS)[number];

function stat(path: string) {
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

function requireRegular(path: string, directory = false) {
  const info = stat(path);
  if (info && !(directory ? info.isDirectory() : info.isFile()))
    throw new Error(
      `refusing non-${directory ? "directory" : "regular file"}: ${path}`,
    );
}

function skillFile(id: string, skill: ManagedSkill) {
  return `---
name: ${skill.name}
description: ${JSON.stringify(skill.description)}
---
<!--
installed by herdr-world
managed by herdr-world; reinstalling or updating overwrites this file
HERDR_WORLD_INTEGRATION_ID=${id}
HERDR_WORLD_INTEGRATION_VERSION=${skill.version}
-->
${skill.body}`;
}

function installedState(
  file: string,
  id: string,
  availableVersion: number,
): Pick<WorldIntegrationStatus, "state" | "version"> {
  const info = stat(file);
  if (!info) return { state: "not_installed" };
  if (!info.isFile()) return { state: "outdated" };
  const contents = readFileSync(file, "utf8");
  const ids = [
    ...contents.matchAll(/^HERDR_WORLD_INTEGRATION_ID=([^\r\n]+)\r?$/gm),
  ];
  const versions = [
    ...contents.matchAll(/^HERDR_WORLD_INTEGRATION_VERSION=(\d+)\r?$/gm),
  ];
  const version = versions.length === 1 ? Number(versions[0]![1]) : NaN;
  const valid =
    ids.length === 1 && ids[0]![1] === id && Number.isSafeInteger(version);
  return valid
    ? {
        state: version >= availableVersion ? "current" : "outdated",
        version,
      }
    : { state: "outdated" };
}

export type WorldIntegrationState =
  | "current"
  | "outdated"
  | "not_installed"
  | "unsupported";

interface WorldSkillStatus {
  name: ManagedSkill["name"];
  state: WorldIntegrationState;
  version?: number;
  available_version: number;
  path: string;
}

/** One harness's World skills, as the CLI and Settings report them. */
export interface WorldIntegrationStatus {
  harness: WorldHarness;
  skills: WorldSkillStatus[];
  state: WorldIntegrationState;
  /** The installed version, when its marker is valid. */
  version?: number;
  available_version: number;
  /** Home-relative skill file; absent when unsupported. */
  path?: string;
  /** Why it is unsupported, or which part besides the skill is outdated. */
  reason?: string;
  /** Other harnesses that read, and lose on removal, the same skills. */
  shared_with: WorldHarness[];
}

const UNSUPPORTED_REASON = "no documented skill folder";

export function isWorldHarness(name: unknown): name is WorldHarness {
  return WORLD_HARNESSES.includes(name as WorldHarness);
}

export function worldIntegrationStatus(
  harness: WorldHarness,
  runtime: CliRuntime,
): WorldIntegrationStatus {
  const paths = integrationPaths(harness, runtime);
  const base = { harness, available_version: WORLD_SKILL_VERSION };
  if (!paths)
    return {
      ...base,
      state: "unsupported",
      skills: [],
      reason: UNSUPPORTED_REASON,
      shared_with: [],
    };
  const skills = MANAGED_SKILLS.map((skill): WorldSkillStatus => {
    const path = integrationPaths(harness, runtime, skill.name)!;
    return {
      name: skill.name,
      ...installedState(path.file, path.id, skill.version),
      available_version: skill.version,
      path: displayPath(path.file, runtime),
    };
  });
  let installed: Pick<WorldIntegrationStatus, "state" | "version" | "reason"> =
    {
      state: skills.every((skill) => skill.state === "current")
        ? "current"
        : skills.every((skill) => skill.state === "not_installed")
          ? "not_installed"
          : "outdated",
      ...(skills[0]!.version === undefined
        ? {}
        : { version: skills[0]!.version }),
    };
  if (
    harness === "claude" &&
    installed.state === "current" &&
    !claudeTapCurrent(paths.config, runtime)
  )
    installed = { state: "outdated", reason: "Claude limits tap" };
  return {
    ...base,
    ...installed,
    skills,
    path: displayPath(paths.file, runtime),
    shared_with: SHARED_HARNESSES.includes(harness)
      ? SHARED_HARNESSES.filter((other) => other !== harness)
      : [],
  };
}

function supportedPaths(harness: WorldHarness, runtime: CliRuntime) {
  const paths = integrationPaths(harness, runtime);
  if (!paths)
    throw new Error(`${harness}: unsupported (${UNSUPPORTED_REASON})`);
  return paths;
}

function requireManagedSkill(
  paths: NonNullable<ReturnType<typeof integrationPaths>>,
  version: number,
) {
  requireRegular(paths.folder, true);
  requireRegular(paths.file);
  const installed = installedState(paths.file, paths.id, version);
  if (installed.state !== "not_installed" && installed.version === undefined)
    throw new Error(`refusing skill not managed by World: ${paths.file}`);
  return installed.state !== "not_installed";
}

/** What one install did: new, changed, or nothing to change. */
export type WorldIntegrationInstall = "installed" | "updated" | "current";

/** Writes the release's skills for one harness; the CLI and Settings share it. */
export function installWorldIntegration(
  harness: WorldHarness,
  runtime: CliRuntime,
): WorldIntegrationInstall {
  const paths = supportedPaths(harness, runtime);
  let configured = false;
  try {
    configured = statSync(paths.config).isDirectory();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (!configured)
    throw new Error(
      `${displayPath(paths.config, runtime)} does not exist. Run ${harness} first to create its configuration folder.`,
    );
  // Preflight the whole bundle before changing skills or Claude configuration.
  const bundle = MANAGED_SKILLS.map((skill) => {
    const path = integrationPaths(harness, runtime, skill.name)!;
    return { skill, path, existed: requireManagedSkill(path, skill.version) };
  });
  const existed = bundle.some((entry) => entry.existed);
  const current =
    bundle.every(
      ({ skill, path, existed }) =>
        existed &&
        readFileSync(path.file, "utf8") === skillFile(path.id, skill),
    ) &&
    (harness !== "claude" || claudeTapCurrent(paths.config, runtime));
  if (harness === "claude") changeClaudeTap(paths.config, "install", runtime);
  for (const { skill, path } of bundle) {
    mkdirSync(path.folder, { recursive: true });
    const temporary = join(path.folder, `.SKILL.md-${randomUUID()}.tmp`);
    try {
      writeFileSync(temporary, skillFile(path.id, skill), {
        flag: "wx",
        mode: 0o644,
      });
      renameSync(temporary, path.file);
    } finally {
      if (stat(temporary)) unlinkSync(temporary);
    }
  }
  setIntegrationDisabled(paths.id, runtime, false);
  return current ? "current" : existed ? "updated" : "installed";
}

/** How the CLI and installers report one install. */
export function installedMessage(action: WorldIntegrationInstall) {
  return action === "current"
    ? "World's integration is already current"
    : `${action} World's integration`;
}

/** Removes both managed skill files and their folders when empty. */
export function uninstallWorldIntegration(
  harness: WorldHarness,
  runtime: CliRuntime,
) {
  const paths = supportedPaths(harness, runtime);
  const bundle = MANAGED_SKILLS.map((skill) => {
    const path = integrationPaths(harness, runtime, skill.name)!;
    requireManagedSkill(path, skill.version);
    return path;
  });
  // Persist intent before removing files, including an already absent skill.
  setIntegrationDisabled(paths.id, runtime, true);
  if (harness === "claude") changeClaudeTap(paths.config, "uninstall", runtime);
  for (const path of bundle) {
    if (stat(path.file)) unlinkSync(path.file);
    try {
      rmdirSync(path.folder);
    } catch (error) {
      if (
        !["ENOENT", "ENOTEMPTY", "EEXIST"].includes(
          (error as NodeJS.ErrnoException).code ?? "",
        )
      )
        throw error;
    }
  }
}

const SHARED_LABELS: Partial<Record<WorldHarness, string>> = {
  codex: "Codex",
  pi: "Pi",
  kimi: "Kimi",
};

export const integrationCommand: CliCommand = {
  name: "integration",
  summary: "install, remove or check the World skills for an agent harness",
  actions: ["install", "uninstall", "status", "sync"],
  help: () => `Usage: herdr-world integration install|uninstall <harness>
       herdr-world integration status [<harness>]
       herdr-world integration sync

Harnesses: ${WORLD_HARNESSES.join(", ")}

Installs the release's herdr-world and town-master skills on this host, plus Claude's chained limits tap.
The harness's config
folder must already exist. Codex, Pi and Kimi share ~/.agents/skills/{herdr-world,town-master}/SKILL.md;
removing any of them removes both files for all three. No service is required.
Installers and updates use sync to discover config folders and refresh integrations.
HERDR_WORLD_SKIP_INTEGRATIONS=1 skips sync. Uninstall stays removed until explicit install.`,
  async run(args, context) {
    if (wantsHelp(args)) {
      context.log(integrationCommand.help());
      return EXIT_OK;
    }
    const { positionals } = parseCommandArgs(args, {}, 2);
    const [action, name] = positionals;
    if (action === "sync") {
      if (name) throw new UsageError("sync takes no harness argument");
      const { syncWorldIntegrations } = await import("./integration-sync");
      return syncWorldIntegrations(context);
    }
    if (!["install", "uninstall", "status"].includes(action ?? ""))
      throw new UsageError("expected install, uninstall or status");
    if ((!name && action !== "status") || (name && !isWorldHarness(name)))
      throw new UsageError(
        name ? `unknown harness: ${name}` : "missing harness",
      );
    let exit = EXIT_OK;
    for (const harness of name ? [name as WorldHarness] : WORLD_HARNESSES) {
      const paths = integrationPaths(harness, context.runtime);
      if (!paths) {
        context.log(`${harness}: unsupported (${UNSUPPORTED_REASON})`);
        if (action !== "status") exit = EXIT_FAILURE;
        continue;
      }
      const path = displayPath(paths.file, context.runtime);
      if (action === "install") {
        const done = installWorldIntegration(harness, context.runtime);
        context.log(`${harness}: ${installedMessage(done)} (${path})`);
      } else if (action === "uninstall") {
        uninstallWorldIntegration(harness, context.runtime);
        context.log(`${harness}: uninstalled (${path})`);
        const others = SHARED_HARNESSES.filter((other) => other !== harness);
        if (SHARED_HARNESSES.includes(harness))
          context.log(
            `The shared skills are also removed for ${others
              .map((other) => SHARED_LABELS[other])
              .join(" and ")}.`,
          );
      } else {
        const status = worldIntegrationStatus(harness, context.runtime);
        const label =
          status.state === "not_installed"
            ? "not installed"
            : status.state === "outdated" && status.reason
              ? `outdated (${status.reason})`
              : status.state;
        const version =
          status.version === undefined ? "" : ` (v${status.version})`;
        context.log(`${harness}: ${label}${version} (${path})`);
        for (const skill of status.skills) {
          const state =
            skill.state === "not_installed" ? "not installed" : skill.state;
          const version =
            skill.version === undefined ? "" : ` (v${skill.version})`;
          context.log(`  ${skill.name}: ${state}${version} (${skill.path})`);
        }
      }
    }
    return exit;
  },
};
