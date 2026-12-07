import { harnessName } from "../../../shared/harnessLabels";
import { createHash } from "node:crypto";
import type { AgentProfile, LaunchAttach } from "../../../shared/agentProfile";
import {
  sanitizeHostHarness,
  unattachable,
} from "../../../shared/hostHarnesses";
import {
  CORE_LAUNCH_FILE_ARG,
  CORE_LAUNCH_FILE_NAME,
} from "../herdr-core/launch-file";
import { shQuote } from "../utils/process-utils";
import {
  HarnessHostError,
  type HarnessRunner,
  runHarnessHost,
} from "./host-harnesses";

/** A launch World refuses before anything starts, with the next step. */
export class LaunchRefused extends Error {}

const list = (names: readonly string[]) => names.join(", ");

export type PreparedLaunch = {
  attach: LaunchAttach;
  /** The per-launch file written on the host (a Herdr TUI host). */
  file?: string;
  /**
   * A herdr-core host's per-launch file, for core to keep beside the
   * terminal (`terminal.put`); held in memory for this launch only.
   */
  put?: { name: string; content: string };
  platform?: string;
  /** What the start left out, and why: shown with its outcome. */
  note?: string;
};

/**
 * The profile a launch starts from: without its skills and servers when the
 * host's harness files were skipped, so no option names them.
 */
export const launchedProfile = (
  profile: AgentProfile,
  prepared: PreparedLaunch | null | undefined,
): AgentProfile =>
  prepared?.note ? { ...profile, skills: [], mcp_servers: [] } : profile;

const reasonOf = (error: unknown) =>
  error instanceof HarnessHostError
    ? error.message
    : "World could not read this host's harness files.";

/**
 * Resolve what a profile names on the destination host, in the destination
 * room (agent-university D6, D7): refuse before start when an item is
 * missing, needs sign-in or approval, or cannot be attached by its harness;
 * otherwise return the per-launch options' inputs. A Claude launch with
 * servers gets its per-launch file, written on the host; `file` is its path.
 * A host whose harness files cannot be read or written (Windows too) never
 * stops the start: it starts without the profile's skills and servers, and
 * `note` says so.
 *
 * `put` is set for a herdr-core host: whether its core keeps a file beside
 * a terminal (`terminal.put`). There World writes nothing itself
 * (towns-per-host D4): the file's content is returned as `put`, and a core
 * without `terminal.put` starts the agent without its servers.
 */
export async function resolveLaunchAttach(
  profile: AgentProfile,
  options: {
    runner: HarnessRunner;
    cwd: string;
    hostLabel: string;
    put?: boolean;
  },
): Promise<PreparedLaunch> {
  const servers = profile.mcp_servers ?? [];
  const host = options.hostLabel;
  const skipped = (reason: string, platform?: string): PreparedLaunch => ({
    attach: {},
    ...(platform ? { platform } : {}),
    note: `${profile.name} started on ${host} without its ${[
      ...(profile.skills.length ? [`skills (${list(profile.skills)})`] : []),
      ...(servers.length ? [`MCP servers (${list(servers)})`] : []),
    ].join(" and ")}: ${reason.replace(/\.$/, "")}.`,
  });
  const problems = unattachable(profile);
  if (problems.length)
    throw new LaunchRefused(
      `${profile.name} was not started on ${host}: ${problems.join(" ")} Next: Edit agent.`,
    );
  if (!profile.skills.length && !servers.length) return { attach: {} };
  let read: Record<string, unknown>;
  try {
    read = await runHarnessHost(options.runner, {
      mode: "read",
      ...(options.cwd ? { cwd: options.cwd } : {}),
      paths: profile.harness === "pi",
      all: true,
    });
  } catch (error) {
    return skipped(reasonOf(error));
  }
  const harness = read[profile.harness] as
    | {
        skills?: { name: string; path?: string }[];
        servers?: unknown;
        truncated?: unknown;
      }
    | undefined;
  const hostHarness = sanitizeHostHarness(harness, {
    skills: Number.MAX_SAFE_INTEGER,
    servers: Number.MAX_SAFE_INTEGER,
  });
  const platform =
    typeof read.platform === "string" ? read.platform.slice(0, 16) : undefined;
  if (servers.length && harness?.servers === null)
    return skipped(
      `World could not list ${harnessName(profile.harness)}'s MCP servers there`,
      platform,
    );
  const skillNames = new Set(hostHarness.skills.map((skill) => skill.name));
  const missingSkills = profile.skills.filter((name) => !skillNames.has(name));
  const byName = new Map(
    hostHarness.servers.map((server) => [server.name, server]),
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
      )}. Next: ${blocked.some((b) => b.endsWith("sign in")) ? "Log in, " : ""}Check the harness's skills and MCP servers, or Edit agent.`,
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
        distinct(harness?.skills) > hostHarness.skills.length) ||
      (servers.length &&
        (distinct(harness?.servers) > hostHarness.servers.length ||
          hostHarness.servers.some((server) => server.name.includes("."))))
    )
      throw new LaunchRefused(
        `${profile.name} was not started on ${host}: Codex there has a skill or MCP server World cannot turn off for this launch. Next: Check Codex's skills and MCP servers there, or Edit agent.`,
      );
    return {
      platform,
      attach: {
        ...(profile.skills.length
          ? {
              codex_other_skills: hostHarness.skills
                .map((skill) => skill.name)
                .filter((name) => !profile.skills.includes(name)),
            }
          : {}),
        ...(servers.length
          ? {
              codex_other_servers: hostHarness.servers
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
      return skipped("a skill folder could not be read", platform);
    return { attach: { pi_skill_paths: paths as string[] }, platform };
  }
  if (profile.harness === "claude" && servers.length) {
    if (options.put === false)
      return skipped(
        "this host's herdr-core cannot keep a per-launch MCP file; update hc there",
        platform,
      );
    let made: Record<string, unknown>;
    try {
      made = await runHarnessHost(options.runner, {
        mode: options.put ? "claude-config" : "claude-file",
        ...(options.cwd ? { cwd: options.cwd } : {}),
        names: servers,
      });
    } catch {
      return skipped(
        "World could not write its per-launch MCP file there",
        platform,
      );
    }
    const file = made.file;
    if (Array.isArray(made.missing))
      throw new LaunchRefused(
        `${profile.name} was not started on ${host}: missing MCP server ${list(made.missing.map(String))}. Next: Check the harness's MCP servers, or Edit agent.`,
      );
    if (options.put)
      return typeof made.content === "string"
        ? {
            attach: { claude_mcp_file: CORE_LAUNCH_FILE_ARG },
            put: { name: CORE_LAUNCH_FILE_NAME, content: made.content },
            platform,
          }
        : skipped("World could not build its per-launch MCP file", platform);
    if (
      typeof file !== "string" ||
      !file.startsWith("/") ||
      /[\x00-\x1f\x7f]/.test(file)
    )
      return skipped("the host returned an invalid launch file", platform);
    return { attach: { claude_mcp_file: file }, file, platform };
  }
  return { attach: {}, platform };
}

/**
 * Tie a per-launch file to its terminal, so the sweep keeps it while it
 * runs; `owner` is this World and connection (`launchFileOwner`).
 */
export async function claimLaunchFile(
  runner: HarnessRunner,
  file: string,
  terminal: string,
  owner: string,
) {
  await runHarnessHost(runner, { mode: "claim", file, terminal, owner });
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
  runner: HarnessRunner,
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
    (await runHarnessHost(runner, { mode: "platform" })
      .then((read) =>
        typeof read.platform === "string" ? read.platform : undefined,
      )
      .catch(() => undefined));
  if (platform && typedLaunchFits(binary, args, platform)) return null;
  const made = await runHarnessHost(runner, {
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
