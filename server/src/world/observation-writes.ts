import { planBoardPatch } from "./board-plan";
import type { BoardStorePort } from "./board-store";
import { pruneSnapshotAppearance } from "./appearance-prune";
import {
  legacyAppearanceObservationOps,
  legacyAppearanceObservations,
} from "./appearance-observation";
import { recordSpawnClaims } from "./relations";
import { type RuntimeServices, worldRuntimeLease } from "./runtime-lease";
import type { AdmittedRead, WorldSnapshotResult } from "./snapshot";
import type { WorldSnapshot } from "./snapshot-types";

/**
 * The observation stage of World's write path (openspec world-one-object,
 * task 11.1): what an admitted host read witnesses is recorded here, never
 * by a view reading `world.snapshot`. A read records the spawn claims its
 * panes carry, binds a legacy tab colour to the tab that holds it, and
 * proposes absent appearance for a fresh listing to confirm. Each runs in
 * the background, so it never holds up the observation that caused it.
 */
export function observationWrites(deps: {
  board(): Pick<BoardStorePort, "get" | "patch" | "patchIf">;
  publishBoard(revision: number): void;
  services(): RuntimeServices;
  now(): number;
  log(message: string): void;
}) {
  const host = (connectionId: string, generation: number) => {
    const resolved = worldRuntimeLease(
      deps.services(),
      connectionId,
      generation,
    );
    return resolved
      ? {
          call: () => resolved.lease.runtime.operations.listTerminals(),
          isCurrent: resolved.isCurrent,
        }
      : null;
  };
  const isCurrent = (connectionId: string, generation: number) =>
    Boolean(host(connectionId, generation));
  const warn = (message: string, fields: { detail: string }) =>
    deps.log(`${message}: ${fields.detail}`);

  async function bindLegacyColours(observed: WorldSnapshotResult) {
    try {
      const observations = legacyAppearanceObservations(observed);
      let changed = false;
      const document = await deps.board().patch(
        planBoardPatch([observations], (current) => {
          const ops = legacyAppearanceObservationOps(
            current,
            observations,
            isCurrent,
          );
          changed = ops.length > 0;
          return changed ? ops : null;
        }),
      );
      if (changed) deps.publishBoard(document.revision);
    } catch (error) {
      warn("World could not bind legacy tab colours", {
        detail: String(error),
      });
    }
  }

  /** Settles when every write the read caused has been made or refused. */
  return async (read: AdmittedRead): Promise<void> => {
    if (!read.snapshot) return;
    try {
      await observe(read, read.snapshot);
    } catch (error) {
      warn("World could not record an observation", { detail: String(error) });
    }
  };

  function observe(read: AdmittedRead, snapshot: WorldSnapshot) {
    const observed: WorldSnapshotResult = {
      revision: 0,
      observed_at: deps.now(),
      connections: [
        {
          connection_id: read.connectionId,
          label: read.connectionId,
          source: "observation",
          is_default: false,
          state: "ready",
          generation: read.generation,
          snapshot_generation: read.generation,
          stale: false,
          actionable: true,
          snapshot,
        },
      ],
    };
    const before = deps.board().get();
    const pruned = pruneSnapshotAppearance(
      deps.board(),
      before,
      observed,
      host,
      deps.publishBoard,
    ).catch((error) =>
      warn("World could not prune absent appearance", {
        detail: String(error),
      }),
    );
    const claimed = recordSpawnClaims(
      deps.board(),
      observed,
      deps.publishBoard,
      { warn },
      deps.now(),
      isCurrent,
    ).then(() => bindLegacyColours(observed));
    return Promise.all([pruned, claimed]);
  }
}
