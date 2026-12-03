/**
 * The colleges World publishes (openspec agent-university D4, D5, D12): each
 * host's harnesses with their readiness, skills and MCP servers, read from
 * the browser's one World replica, and teaching a skill at another college
 * as a `world.command`. The University (town/TownUniversityInPlace.tsx) and
 * any other view read colleges only through here.
 */

import { useSyncExternalStore } from "react";
import type {
  CollegeHarness,
  SkillSource,
  WorldHostColleges,
} from "../../../shared/harnessColleges";
import { bridge } from "../api";
import { worldRuntimeStore } from "./runtimeStore";
import { newId } from "./worldCommands";

const NONE: readonly WorldHostColleges[] = [];
const published = () => worldRuntimeStore.get().colleges ?? NONE;

/** Every host's colleges as World last published them. */
export function useWorldColleges(): readonly WorldHostColleges[] {
  return useSyncExternalStore(
    worldRuntimeStore.subscribe,
    published,
    published,
  );
}

/** What World answered a teach: taught, refused with why, or failed. */
export type SkillTeachOutcome = {
  id: string;
  state: "taught" | "refused" | "failed";
  detail?: string;
};

/**
 * Teach one skill at another college on the same host and generation: World
 * checks it again, copies the folder on that host and re-reads its colleges,
 * so the next snapshot shows the skill in both.
 */
export async function teachSkillThroughWorld(
  host: Pick<WorldHostColleges, "connection_id" | "generation">,
  skill: { harness: CollegeHarness; source: SkillSource; name: string },
  to: CollegeHarness,
): Promise<SkillTeachOutcome> {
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
  )) as SkillTeachOutcome;
}
