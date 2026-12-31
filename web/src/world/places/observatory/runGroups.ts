import type {
  UsageAnalyticsIdentity,
  UsageRunGroup,
  WorldUsageAnalytics,
} from "../../../../../shared/usageAnalytics";
import type { WorldObject } from "../../worldObject";
import { worldSpaceName } from "../../worldObject";

/**
 * The Observatory's groups of runs (change town-observatory-inside), as
 * both views name them: the service publishes each grouping's runs and
 * totals; a view only names a group, by World's agents, projects and rooms.
 */

/** A view's names for what a run belongs to: World's agents and rooms. */
export type ObservatoryRunNames = {
  agent(id: UsageAnalyticsIdentity | null): string | null;
  room(id: UsageAnalyticsIdentity | null): string | null;
};

export type ObservatoryGrouping = "agent" | "project" | "room";

/**
 * A published group's name: its agent's or room's name in World, its
 * project's label in the read; one no longer in World is "Earlier …", the
 * unattributed group "No …".
 */
export function observatoryGroupLabel(
  grouping: ObservatoryGrouping,
  group: Pick<UsageRunGroup, "dimension" | "identity">,
  projects: WorldUsageAnalytics["projects"],
  names: ObservatoryRunNames,
): string {
  if (grouping === "agent")
    return (
      names.agent(group.identity) ??
      (group.dimension ? "Earlier agent" : "No agent")
    );
  if (grouping === "project")
    return (
      projects.find((project) => project.id === group.dimension)?.label ??
      (group.dimension ? "Earlier project" : "No project")
    );
  return (
    names.room(group.identity) ?? (group.dimension ? "Earlier room" : "No room")
  );
}

/**
 * World's names for a run's agent and room: the agent in the run's pane on
 * its connection, the room by its workspace, as World publishes them.
 */
export function worldRunNames(
  world: Pick<WorldObject, "leaves" | "spaces">,
): ObservatoryRunNames {
  const byPane = new Map<string, string>();
  for (const leaf of world.leaves)
    if (leaf.kind === "agent")
      byPane.set(`${leaf.connectionId}:${leaf.pane.pane_id}`, leaf.name);
  const byRoom = new Map<string, string>();
  for (const space of world.spaces)
    byRoom.set(
      `${space.connectionId}:${space.workspace.workspace_id}`,
      worldSpaceName(space),
    );
  return {
    agent: (id) =>
      id?.pane_id
        ? (byPane.get(`${id.connection_id}:${id.pane_id}`) ?? null)
        : null,
    room: (id) =>
      id?.workspace_id
        ? (byRoom.get(`${id.connection_id}:${id.workspace_id}`) ?? null)
        : null,
  };
}
