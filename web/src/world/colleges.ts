/**
 * Each host's harnesses as World publishes them (openspec agent-university
 * D4, D5, D12; `harnesses` in world.snapshot, World's one harness list):
 * whether each is installed and signed in, what it supports, and its skills
 * and MCP servers, read from the browser's one World replica, and copying a skill to another harness as
 * a `world.command`. The University (town/TownUniversityInPlace.tsx) and any
 * other view read colleges only through here.
 */

import { useSyncExternalStore } from "react";
import {
  type HostHarness,
  harnessInstalled,
  hostHarness,
  type SkillSource,
  type WorldHostHarnesses,
} from "../../../shared/hostHarnesses";
import { bridge } from "../api";
import { worldRuntimeStore } from "./runtimeStore";
import type { WorldObject } from "./worldObject";
import { newId } from "./worldCommands";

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

/** What World answered a copy: copied (`taught`), refused with why, or failed. */
export type SkillCopyOutcome = {
  id: string;
  state: "taught" | "refused" | "failed";
  detail?: string;
};

/**
 * Copy one skill to another harness on the same host and generation (the
 * Library's **Copy to**): World checks it again, copies the folder on that
 * host through its runtime and re-reads its harnesses, so the next snapshot
 * lists the skill in both. The command's field is `teach`, recorded in
 * history as `skill.teach`.
 */
export async function copySkillThroughWorld(
  host: Pick<WorldHostHarnesses, "connection_id" | "generation">,
  skill: { harness: string; source: SkillSource; name: string },
  to: string,
): Promise<SkillCopyOutcome> {
  return (await bridge.call(
    "world.command",
    {
      id: newId(),
      entity: {
        kind: "skill",
        connection_id: host.connection_id,
        generation: host.generation,
        harness: skill.harness,
        source: skill.source,
        name: skill.name,
      },
      field: "teach",
      value: to,
    },
    60_000,
  )) as SkillCopyOutcome;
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

/** How a college stands on its host (agent-university D4). */
export type CollegeFloorState = "open" | "locked" | "missing" | "stale";

/**
 * How a college's floor stands on the University's host (D4), from the
 * college state World published: stale when World has no fresh read of it,
 * missing when not installed (no floor: it is listed under Other
 * harnesses), locked when logged out, else open. Town's University and the
 * World view's read it here.
 */
export function collegeFloorState(
  host: WorldHostHarnesses | null,
  harness: string,
): CollegeFloorState {
  const row = hostHarness(host, harness);
  if (!row || !harnessInstalled(row.state)) return "missing";
  if (host?.stale) return "stale";
  if (row.state === "logged-out") return "locked";
  return "open";
}

/**
 * The colleges on the University's host, from World's one published
 * harness list: a floor per installed harness, in World's order, and the
 * rest (not installed, or not checked yet) for one Other harnesses band.
 */
export function collegeTower(host: WorldHostHarnesses | null): {
  floors: string[];
  others: HostHarness[];
} {
  const rows = host?.harnesses ?? [];
  return {
    floors: rows
      .filter((row) => harnessInstalled(row.state))
      .map((row) => row.harness),
    others: rows.filter((row) => !harnessInstalled(row.state)),
  };
}
