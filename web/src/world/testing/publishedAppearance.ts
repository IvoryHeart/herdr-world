import type { AppearanceDocument } from "../../../../shared/appearance";
import { resolveWorldAppearance } from "../../../../shared/worldAppearance";
import type { WorldRuntimeConnection } from "../runtimeStore";

type Connection = Pick<
  WorldRuntimeConnection,
  | "connectionId"
  | "generation"
  | "snapshotGeneration"
  | "state"
  | "stale"
  | "actionable"
  | "snapshot"
>;

/**
 * The per-agent status, avatar, colour and look World publishes in
 * `world.snapshot` (shared/worldAppearance.ts) for fixture connections and a
 * fixture Board document. The browser never resolves appearance itself, so a
 * fixture that stands in for the service resolves it here by the service's rule.
 */
export function publishedAppearance(
  document: AppearanceDocument,
  connections: readonly Connection[],
) {
  return resolveWorldAppearance(
    { board: document, profileOf: () => null },
    connections.map((connection) => ({
      connection_id: connection.connectionId,
      state: connection.state,
      generation: connection.generation,
      snapshot_generation: connection.snapshotGeneration,
      stale: connection.stale,
      actionable: connection.actionable,
      snapshot: connection.snapshot as never,
    })),
  ).terminals;
}
