/**
 * Test support: what World's service reads relations from
 * (server/src/world/relations.ts), for fixtures that stand in for it and
 * publish `relations` in their `world.snapshot` replies.
 */
import {
  relationsOf,
  terminalKey,
  type Relation,
  type RelationObservation,
  type RelationsDocument,
  type TerminalPlace,
} from "../../../../shared/relations";
import { teamsOf } from "../../../../shared/worldGroups";
import type { WorldRuntimeConnection } from "../runtimeStore";
import type { WorldObject } from "../worldObject";

/** Each connection's snapshot as the service observes it. */
export function connectionObservations(
  connections: readonly WorldRuntimeConnection[],
): RelationObservation[] {
  return connections.map((connection) => ({
    connection_id: connection.connectionId,
    generation: connection.generation,
    current:
      connection.state === "ready" &&
      !connection.stale &&
      connection.actionable &&
      connection.snapshot !== null &&
      connection.snapshotGeneration === connection.generation,
    panes: (connection.snapshot?.panes ?? []).map((pane) => ({
      pane_id: pane.pane_id,
      terminal_id: pane.terminal_id,
      tokens: (pane as { tokens?: unknown }).tokens,
    })),
  }));
}

/** A World object's hosts as the service observes them. */
export function worldObservations(
  world: Pick<WorldObject, "hosts">,
): RelationObservation[] {
  return world.hosts.map((host) => ({
    connection_id: host.connectionId,
    generation: host.generation,
    current: true,
    panes: host.spaces
      .flatMap((space) => space.children)
      .map((leaf) => ({
        pane_id: leaf.nativeId,
        terminal_id: leaf.terminalId,
        tokens: (leaf.pane as { tokens?: unknown } | undefined)?.tokens,
      })),
  }));
}

/** Every terminal's place in the connections' snapshots. */
export function connectionPlaces(
  connections: readonly WorldRuntimeConnection[],
): Map<string, TerminalPlace> {
  const places = new Map<string, TerminalPlace>();
  for (const connection of connections) {
    const snapshot = connection.snapshot;
    if (!snapshot) continue;
    const workspaceIds = new Set(
      snapshot.workspaces.map((workspace) => workspace.workspace_id),
    );
    for (const pane of snapshot.panes)
      places.set(
        terminalKey({
          connection_id: connection.connectionId,
          terminal_id: pane.terminal_id,
        }),
        {
          connectionId: connection.connectionId,
          workspaceId: pane.workspace_id,
          tabId: pane.tab_id,
          paneId: pane.pane_id,
          workspaceIds,
        },
      );
  }
  return places;
}

/** The relations World would publish for a saved document and observations. */
export const publishedRelationsFor = (
  document: RelationsDocument | undefined,
  observations: readonly RelationObservation[],
): Relation[] =>
  document && (document.spawns.length || document.groups.length)
    ? relationsOf(document, observations)
    : [];

/**
 * The relations World would publish, with the teams it publishes over them
 * in `groups` (shared/worldGroups.ts); a fixture without saved Teams or Pods
 * publishes no group views.
 */
export function publishedRelationsAndTeams(
  document: RelationsDocument | undefined,
  observations: readonly RelationObservation[],
) {
  const relations = publishedRelationsFor(document, observations);
  return {
    relations,
    groups: { views: [], teams: teamsOf(relations) },
  };
}
