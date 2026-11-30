import { planBoardPatch } from "./board-plan";
import {
  closedRelations,
  observedSpawnClaims,
  relationsOf,
  spawnClaimsToRecord,
  SPAWNED_BY_TOKEN,
  SPAWNED_BY_TERMINAL_TOKEN,
  type Relation,
  type RelationObservation,
  type RelationsDocument,
  type SpawnClaim,
} from "../../../shared/relations";
import type { BoardDocument, BoardOp, BoardStorePort } from "./board-store";
import type { WorldSnapshotResult } from "./snapshot";

/**
 * The service's side of relations (shared/relations.ts): it reads spawn
 * tokens from World snapshots and keeps the last claim it saw, so a claim
 * outlives a token cleared while both terminals run. Claims and group
 * members whose terminals have closed are dropped, so they neither ride
 * along in every Board document nor keep the browser deriving colours. Only
 * a live snapshot of a connection's current runtime is read; cached topology
 * is never recorded or pruned.
 */

export function relationObservations(result: {
  connections: Readonly<WorldSnapshotResult["connections"]>;
}): RelationObservation[] {
  return result.connections.map((connection) => ({
    connection_id: connection.connection_id,
    generation: connection.generation,
    current:
      connection.state === "ready" &&
      !connection.stale &&
      connection.actionable &&
      connection.snapshot !== null &&
      connection.snapshot_generation === connection.generation,
    complete:
      connection.snapshot?.coverage?.panes ===
      connection.snapshot?.panes.length,
    panes: (connection.snapshot?.panes ?? []).flatMap((pane) =>
      typeof pane.pane_id === "string" && typeof pane.terminal_id === "string"
        ? [
            {
              pane_id: pane.pane_id,
              terminal_id: pane.terminal_id,
              tokens: spawnTokens(pane.tokens),
            },
          ]
        : [],
    ),
  }));
}

/**
 * The relations World publishes in each `world.snapshot` (world-one-object
 * task 8.1): the Board's saved claims and groups, and the spawn tokens the
 * listed hosts show. Nothing saved, nothing to publish: a large snapshot
 * costs nothing here.
 */
export function publishedRelations(
  document: RelationsDocument,
  connections: Readonly<WorldSnapshotResult["connections"]>,
): Relation[] {
  if (!document.spawns.length && !document.groups.length) return [];
  return relationsOf(document, relationObservations({ connections }));
}

/** Unrelated native token values are not inputs to relationship reconciliation. */
function spawnTokens(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const tokens = value as Record<string, unknown>;
  return Object.fromEntries(
    [SPAWNED_BY_TOKEN, SPAWNED_BY_TERMINAL_TOKEN]
      .filter((key) => typeof tokens[key] === "string")
      .map((key) => [key, tokens[key]]),
  );
}

/** The claims a snapshot adds or changes, and what it shows closed, as Board operations. */
export function spawnRecordOps(
  document: BoardDocument,
  result: WorldSnapshotResult,
  now: number,
): BoardOp[] {
  return spawnObservationOps(document, relationObservations(result), now);
}

function spawnObservationOps(
  document: BoardDocument,
  observations: readonly RelationObservation[],
  now: number,
): BoardOp[] {
  const closed = closedRelations(document.relations, observations);
  const claims = spawnClaimsToRecord(
    document.relations.spawns,
    observedSpawnClaims(observations, now),
  );
  return [
    ...(closed.children.length || closed.members.length
      ? [{ op: "relations.prune" as const, ...closed }]
      : []),
    ...(claims.length ? [{ op: "spawn.record" as const, claims }] : []),
  ];
}

/**
 * The launch command's own record (world-one-object 11.1): World started
 * `claim.child` for `claim.parent` and stamped it, so the claim is kept at
 * once, before any read sees the stamp. A later observation of the same
 * stamp records nothing new.
 */
export async function recordLaunchSpawn(
  store: Pick<BoardStorePort, "patch">,
  claim: SpawnClaim,
  publish: (revision: number) => void,
): Promise<void> {
  let changed = false;
  const document = await store.patch(
    planBoardPatch([claim], (current) => {
      const claims = spawnClaimsToRecord(current.relations.spawns, [claim]);
      changed = claims.length > 0;
      return changed ? [{ op: "spawn.record", claims }] : null;
    }),
  );
  if (changed) publish(document.revision);
}

/**
 * Keep the spawn claims a snapshot shows, and drop the closed ones, in
 * Board's store; written and published only when something changed. A
 * failure is logged: the snapshot reply goes out either way.
 */
export async function recordSpawnClaims(
  store: Pick<BoardStorePort, "get" | "patch">,
  snapshot: WorldSnapshotResult,
  publish: (revision: number) => void,
  logger: { warn(message: string, fields: { detail: string }): void },
  now: number = Date.now(),
  isCurrent: (connectionId: string, generation: number) => boolean = () => true,
): Promise<void> {
  try {
    const observations = relationObservations(snapshot);
    let changed = false;
    const document = await store.patch(
      planBoardPatch([observations], (current) => {
        const active = observations.map((host) => ({
          ...host,
          current:
            host.current && isCurrent(host.connection_id, host.generation),
        }));
        const ops = spawnObservationOps(current, active, now);
        changed = ops.length > 0;
        return changed ? ops : null;
      }),
    );
    if (changed) publish(document.revision);
  } catch (error) {
    logger.warn("World could not record spawn claims", {
      detail: String(error),
    });
  }
}
