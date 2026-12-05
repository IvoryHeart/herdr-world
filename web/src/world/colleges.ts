/**
 * The colleges World publishes (openspec agent-university D4, D5): each
 * host's harnesses with their readiness, skills and MCP servers, read from
 * the browser's one World replica. The University
 * (town/TownUniversityInPlace.tsx) and any other view read colleges only
 * through here.
 */

import { useSyncExternalStore } from "react";
import type { WorldHostHarnesses } from "../../../shared/hostHarnesses";
import { worldRuntimeStore } from "./runtimeStore";
import type { WorldObject } from "./worldObject";

const NONE: readonly WorldHostHarnesses[] = [];
const published = () => worldRuntimeStore.get().harnesses ?? NONE;

/** Every host's colleges as World last published them. */
export function useWorldColleges(): readonly WorldHostHarnesses[] {
  return useSyncExternalStore(
    worldRuntimeStore.subscribe,
    published,
    published,
  );
}

/**
 * Which host's colleges a view shows (D4): the one chosen, else the one the
 * town shows, else the first whose colleges World has read and whose
 * connection is ready.
 */
export function worldCollegeHost(
  colleges: readonly WorldHostHarnesses[],
  world: Pick<WorldObject, "hosts"> | null,
  chosen: string | null,
): WorldHostHarnesses | null {
  const ready = (host: WorldHostHarnesses) =>
    world?.hosts.some(
      (h) =>
        h.connectionId === host.connection_id &&
        h.connection.state === "ready" &&
        h.connection.generation === host.generation,
    ) ?? false;
  const selected = world?.hosts.find((h) => h.selectedHost)?.connectionId;
  return (
    colleges.find((h) => h.connection_id === chosen) ??
    colleges.find((h) => h.connection_id === selected && ready(h)) ??
    colleges.find(ready) ??
    colleges[0] ??
    null
  );
}
