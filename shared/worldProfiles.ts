import { runtimeHas } from "./runtimeAbilities";
/**
 * Each agent's launch profile and the one Town master (openspec
 * world-one-object 12.1). World derives them once per publication from its
 * profile catalogue and the terminal settings Herdr keeps on each terminal,
 * and publishes them as `profiles` in `world.snapshot`; chimes, Sounds, the
 * agent-settings link, Town and Board read them, and no view looks a
 * terminal's profile up on its own.
 *
 * A legacy browser Town master name is uploaded to the service, which picks
 * the terminal (`legacyTownMasterTarget`).
 */
import { TIMBRES, type Timbre } from "./chimes";

export type ProfileTerminalKey = { connection_id: string; terminal_id: string };

export type WorldAgentProfile = ProfileTerminalKey & {
  profile_id: string;
  /** The profile's name, else the name the terminal recorded at launch. */
  name: string | null;
  /** Whether World's catalogue still holds the profile (it can be edited). */
  known: boolean;
  /** The profile's own chime; null uses its class's. */
  chime: Timbre | null;
  /** The profile offers an agent launched from it the Town master role. */
  offers_town_master: boolean;
};

export type WorldProfiles = {
  /** The one Town master, assigned only by the owner. */
  town_master: ProfileTerminalKey | null;
  /** Agents launched from a profile, one entry per terminal. */
  agents: WorldAgentProfile[];
};

/** What the profiles are derived from (the terminal settings document). */
export type ProfileInputs = {
  profiles: readonly {
    id: string;
    name: string;
    chime: Timbre | null;
    town_master: boolean;
  }[];
  assignments: readonly (ProfileTerminalKey & {
    profile_id: string;
    profile_name?: string;
  })[];
  town_master: ProfileTerminalKey | null;
};

type Row = Record<string, unknown>;

/** A connection as `world.snapshot` publishes it, as far as this reads it. */
export type ProfilesConnection = {
  connection_id: string;
  generation: number;
  runtime?: string;
  stale: boolean;
  actionable: boolean;
  snapshot: { panes: Row[] } | null;
};

const LIMIT = 4_096;
const NAME_LIMIT = 200;
const text = (value: unknown, limit = NAME_LIMIT) =>
  typeof value === "string" && value && value.length <= limit ? value : null;
const terminalKey = (connectionId: string, terminalId: string) =>
  JSON.stringify([connectionId, terminalId]);

/**
 * Every published terminal's profile and the Town master. Only terminals
 * this publication carries are listed, so the field stays as bounded as the
 * topology it describes.
 */
export function publishedProfiles(
  inputs: ProfileInputs | null,
  connections: readonly ProfilesConnection[],
): WorldProfiles {
  if (!inputs) return { town_master: null, agents: [] };
  const published = new Set(
    connections.flatMap((connection) =>
      (connection.snapshot?.panes ?? []).flatMap((pane) => {
        const terminalId = text(pane.terminal_id, 512);
        return terminalId
          ? [terminalKey(connection.connection_id, terminalId)]
          : [];
      }),
    ),
  );
  const byId = new Map(inputs.profiles.map((profile) => [profile.id, profile]));
  const agents: WorldAgentProfile[] = [];
  for (const assignment of inputs.assignments) {
    if (agents.length >= LIMIT) break;
    if (
      !published.has(
        terminalKey(assignment.connection_id, assignment.terminal_id),
      )
    )
      continue;
    const profile = byId.get(assignment.profile_id);
    agents.push({
      connection_id: assignment.connection_id,
      terminal_id: assignment.terminal_id,
      profile_id: assignment.profile_id,
      name: profile?.name ?? text(assignment.profile_name),
      known: Boolean(profile),
      chime: profile?.chime ?? null,
      offers_town_master: profile?.town_master === true,
    });
  }
  return {
    town_master: inputs.town_master
      ? {
          connection_id: inputs.town_master.connection_id,
          terminal_id: inputs.town_master.terminal_id,
        }
      : null,
    agents,
  };
}

/** The profile a terminal was launched from, as World published it. */
export function profileOf(
  profiles: WorldProfiles | null | undefined,
  connectionId: string,
  terminalId: string | undefined,
): WorldAgentProfile | null {
  if (!profiles || !terminalId) return null;
  return (
    profiles.agents.find(
      (agent) =>
        agent.connection_id === connectionId &&
        agent.terminal_id === terminalId,
    ) ?? null
  );
}

/** Whether World published this terminal as the Town master. */
export function isTownMaster(
  profiles: WorldProfiles | null | undefined,
  connectionId: string,
  terminalId: string | undefined,
): boolean {
  const master = profiles?.town_master;
  return Boolean(
    master &&
      terminalId &&
      master.connection_id === connectionId &&
      master.terminal_id === terminalId,
  );
}

function parseKey(value: unknown): ProfileTerminalKey | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Row;
  const connectionId = text(row.connection_id, 512);
  const terminalId = text(row.terminal_id, 512);
  return connectionId && terminalId
    ? { connection_id: connectionId, terminal_id: terminalId }
    : null;
}

/** World's published profiles, as the browser admits them. */
export function parseWorldProfiles(value: unknown): WorldProfiles | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as { town_master?: unknown; agents?: unknown };
  if (!Array.isArray(input.agents)) return null;
  const agents: WorldAgentProfile[] = [];
  for (const entry of input.agents.slice(0, LIMIT)) {
    const key = parseKey(entry);
    const row = entry as Row;
    const profileId = key && text(row.profile_id, 512);
    if (!key || !profileId) continue;
    agents.push({
      ...key,
      profile_id: profileId,
      name: text(row.name),
      known: row.known === true,
      chime:
        typeof row.chime === "string" &&
        (TIMBRES as readonly string[]).includes(row.chime)
          ? (row.chime as Timbre)
          : null,
      offers_town_master: row.offers_town_master === true,
    });
  }
  return { town_master: parseKey(input.town_master), agents };
}

/**
 * The terminal a legacy browser Town master name names: exactly one current
 * agent whose own (harness) name is that name, else whose World name is.
 * Null when none or several do, or its host is stale or not controllable.
 */
export function legacyTownMasterTarget(
  name: unknown,
  connections: readonly ProfilesConnection[],
):
  | (ProfileTerminalKey & {
      connection_generation: number;
      pane_id: string;
    })
  | null {
  if (typeof name !== "string" || !name.trim() || name.length > 64) return null;
  const wanted = name.trim().toLowerCase();
  const agents = connections.flatMap((connection) =>
    (connection.snapshot?.panes ?? [])
      .filter((pane) => typeof pane.agent === "string" && pane.agent)
      .map((pane) => ({ connection, pane })),
  );
  const named = (field: "agent_name" | "name") =>
    agents.filter(
      ({ pane }) =>
        typeof pane[field] === "string" &&
        (pane[field] as string).trim().toLowerCase() === wanted,
    );
  const native = named("agent_name");
  const matches = native.length ? native : named("name");
  if (matches.length !== 1) return null;
  const { connection, pane } = matches[0]!;
  const terminalId = text(pane.terminal_id, 512);
  const paneId = text(pane.pane_id, 512);
  if (
    !terminalId ||
    !paneId ||
    connection.stale ||
    !(connection.actionable || runtimeHas(connection.runtime, "terminalSeat"))
  )
    return null;
  return {
    connection_id: connection.connection_id,
    connection_generation: connection.generation,
    terminal_id: terminalId,
    pane_id: paneId,
  };
}
