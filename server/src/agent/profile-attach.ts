import { createHash } from "node:crypto";
import type { AgentProfile, LaunchAttach } from "../../../shared/agentProfile";
import {
  harnessAttach,
  sanitizeHostCollege,
  unattachable,
} from "../../../shared/harnessColleges";
import { shQuote } from "../utils/process-utils";
import { type CollegeRunner, runCollegeHost } from "./colleges";

/** A launch World refuses before anything starts, with the next step. */
export class LaunchRefused extends Error {}

const list = (names: readonly string[]) => names.join(", ");

/**
 * Resolve what a profile names on the destination host, in the destination
 * room (agent-university D6, D7): refuse before start when an item is
 * missing, needs sign-in or approval, or cannot be attached by its college;
 * otherwise return the per-launch options' inputs. A Claude launch with
 * servers gets its per-launch file, built on the host; `file` is its path.
 */
export async function resolveLaunchAttach(
  profile: AgentProfile,
  options: { runner: CollegeRunner; cwd: string; hostLabel: string },
): Promise<{ attach: LaunchAttach; file?: string; platform?: string }> {
  const servers = profile.mcp_servers ?? [];
  const host = options.hostLabel;
  const problems = unattachable(profile);
  if (problems.length)
    throw new LaunchRefused(
      `${profile.name} was not started on ${host}: ${problems.join(" ")} Next: Edit agent.`,
    );
  if (!profile.skills.length && !servers.length) return { attach: {} };
  const read = await runCollegeHost(options.runner, {
    mode: "read",
    ...(options.cwd ? { cwd: options.cwd } : {}),
    paths: profile.harness === "pi",
    all: true,
  }).catch((error: unknown) => {
    throw new LaunchRefused(
      `${profile.name} was not started on ${host}: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
  const harness = read[profile.harness] as
    | {
        skills?: { name: string; path?: string }[];
        servers?: unknown;
        truncated?: unknown;
      }
    | undefined;
  const college = sanitizeHostCollege(harness, {
    skills: Number.MAX_SAFE_INTEGER,
    servers: Number.MAX_SAFE_INTEGER,
  });
  const platform =
    typeof read.platform === "string" ? read.platform.slice(0, 16) : undefined;
  if (servers.length && harness?.servers === null)
    throw new LaunchRefused(
      `${profile.name} was not started on ${host}: World could not list ${harnessAttach(profile.harness)?.label}'s MCP servers there. Next: Open the college.`,
    );
  const skillNames = new Set(college.skills.map((skill) => skill.name));
  const missingSkills = profile.skills.filter((name) => !skillNames.has(name));
  const byName = new Map(
    college.servers.map((server) => [server.name, server]),
  );
  const missingServers = servers.filter((name) => !byName.has(name));
  const blocked = servers.flatMap((name) => {
    const state = byName.get(name)?.state;
    return state === "needs-sign-in" ||
      state === "needs-approval" ||
      state === "not-attachable"
      ? [`${name} ${state.replace(/-/g, " ")}`]
      : [];
  });
  const missing = [
    ...(missingSkills.length ? [`skill ${list(missingSkills)}`] : []),
    ...(missingServers.length ? [`MCP server ${list(missingServers)}`] : []),
  ];
  if (missing.length || blocked.length)
    throw new LaunchRefused(
      `${profile.name} was not started on ${host}: ${[
        ...(missing.length ? [`missing ${missing.join(" and ")}`] : []),
        ...blocked,
      ].join(
        "; ",
      )}. Next: ${blocked.some((b) => b.endsWith("sign in")) ? "Log in, " : ""}Open the college or Edit agent.`,
    );
  if (profile.harness === "codex") {
    // Every other item is turned off by name; one World cannot name (a
    // dotted server name, or past the listing's limit) would stay on.
    const distinct = (items: unknown) =>
      new Set(
        (Array.isArray(items) ? items : []).map((item) =>
          String((item as { name?: unknown })?.name),
        ),
      ).size;
    if (
      harness?.truncated === true ||
      (profile.skills.length &&
        distinct(harness?.skills) > college.skills.length) ||
      (servers.length &&
        (distinct(harness?.servers) > college.servers.length ||
          college.servers.some((server) => server.name.includes("."))))
    )
      throw new LaunchRefused(
        `${profile.name} was not started on ${host}: Codex there has a skill or MCP server World cannot turn off for this launch. Next: Open the college.`,
      );
    return {
      platform,
      attach: {
        ...(profile.skills.length
          ? {
              codex_other_skills: college.skills
                .map((skill) => skill.name)
                .filter((name) => !profile.skills.includes(name)),
            }
          : {}),
        ...(servers.length
          ? {
              codex_other_servers: college.servers
                .map((server) => server.name)
                .filter((name) => !servers.includes(name)),
            }
          : {}),
      },
    };
  }
  if (profile.harness === "pi") {
    const paths = profile.skills.map(
      (name) => harness?.skills?.find((skill) => skill.name === name)?.path,
    );
    if (paths.some((path) => typeof path !== "string" || !path.startsWith("/")))
      throw new LaunchRefused(
        `${profile.name} was not started on ${host}: a skill folder could not be read.`,
      );
    return { attach: { pi_skill_paths: paths as string[] }, platform };
  }
  if (profile.harness === "claude" && servers.length) {
    const made = await runCollegeHost(options.runner, {
      mode: "claude-file",
      ...(options.cwd ? { cwd: options.cwd } : {}),
      names: servers,
    }).catch(() => {
      throw new LaunchRefused(
        `${profile.name} was not started on ${host}: World could not write its per-launch MCP file there.`,
      );
    });
    const file = made.file;
    if (Array.isArray(made.missing))
      throw new LaunchRefused(
        `${profile.name} was not started on ${host}: missing MCP server ${list(made.missing.map(String))}. Next: Open the college or Edit agent.`,
      );
    if (
      typeof file !== "string" ||
      !file.startsWith("/") ||
      /[\x00-\x1f\x7f]/.test(file)
    )
      throw new LaunchRefused(
        `${profile.name} was not started on ${host}: the host returned an invalid launch file.`,
      );
    return { attach: { claude_mcp_file: file }, file, platform };
  }
  return { attach: {}, platform };
}

/**
 * Tie a per-launch file to its terminal, so the sweep keeps it while it
 * runs; `owner` is this World and connection (`launchFileOwner`).
 */
export async function claimLaunchFile(
  runner: CollegeRunner,
  file: string,
  terminal: string,
  owner: string,
) {
  await runCollegeHost(runner, { mode: "claim", file, terminal, owner });
}

/** Whose per-launch files a sweep may delete: one World's one connection. */
export const launchFileOwner = (
  world: string | undefined,
  connectionId: string,
) => `${world ?? "world"}/${connectionId}`;

/** This World instance's key: a short hash of its data folder. */
export const launchWorldKey = (dataRoot: string) =>
  createHash("sha256").update(dataRoot).digest("hex").slice(0, 16);

/**
 * Herdr TUI types a launch into the pane's shell, whose canonical line is
 * 4096 bytes on Linux and 1024 on macOS (Herdr itself rejects a longer one
 * on macOS).
 * @internal Exported for tests.
 */
export function typedLaunchFits(
  binary: string,
  args: readonly string[],
  platform: string | undefined,
) {
  const limit = platform === "darwin" ? 1024 : 4096;
  const line = [binary, ...args.map(shQuote)].join(" ");
  // Room for Herdr's own wrapping of the line.
  return new TextEncoder().encode(line).length + 64 < limit;
}

/**
 * What a Herdr TUI launch types (agent-university D7): null when the
 * harness's own line fits the host's terminal, whatever the profile names;
 * otherwise a short line that runs a per-launch script, mode 0600 in the
 * 0700 launch folder, which deletes itself and runs the harness with every
 * option. Refused, with the reason, when that script cannot be written.
 */
export async function typedLaunchLine(
  runner: CollegeRunner,
  launch: { binary: string; args: readonly string[]; platform?: string },
  refuse: (reason: string) => LaunchRefused,
): Promise<string | null> {
  const { binary, args } = launch;
  // Short enough for any terminal: no need to ask the host.
  if (typedLaunchFits(binary, args, "darwin")) return null;
  const tooLong = "its launch is longer than this terminal takes.";
  if (runner.windows) {
    if (typedLaunchFits(binary, args, "win32")) return null;
    throw refuse(`${tooLong} Next: Edit agent, or start it on herdr-core.`);
  }
  const platform =
    launch.platform ??
    (await runCollegeHost(runner, { mode: "platform" })
      .then((read) =>
        typeof read.platform === "string" ? read.platform : undefined,
      )
      .catch(() => undefined));
  if (platform && typedLaunchFits(binary, args, platform)) return null;
  const made = await runCollegeHost(runner, {
    mode: "script",
    binary,
    args: [...args],
  }).catch(() => null);
  const file = made?.file;
  if (
    typeof file !== "string" ||
    !file.startsWith("/") ||
    /[\x00-\x1f\x7f]/.test(file)
  )
    throw refuse(`${tooLong} World could not write its launch script there.`);
  return `sh ${shQuote(file)}`;
}
