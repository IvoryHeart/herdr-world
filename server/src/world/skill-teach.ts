/**
 * Copy a skill to another harness (openspec agent-university D12, the
 * Library's **Copy to**): a World command (field `teach`) that copies one
 * skill folder, on the connection's own host and generation, through that
 * host's runtime, into the destination harness's user skill folder from
 * World's one harness registry (`skills.folder` in shared/harnessRegistry.ts).
 * World refuses a destination without a known folder, a skill's own harness, a repository skill, two
 * harnesses that read the same shared folder, a destination not installed on
 * that host or that already has a skill of that name, and a host that
 * reconnected since the view looked; the host refuses an existing folder and
 * a skill folder that is or holds a symbolic link. An accepted command is one
 * `skill.teach` entry in the ledger's change history, recorded before the
 * copy and settled in place with its outcome; a copied skill re-reads that
 * host's harnesses, so the next snapshot lists it in both. Only browsers may send
 * `world.command` (server/src/verbs/policy-baseline.json), so only the
 * signed-in browser user can copy a skill.
 */

import { AGENT_KIND } from "../../../shared/agentProfile";
import { harnessName } from "../../../shared/harnessLabels";
import { harnessEntry } from "../../../shared/harnessRegistry";
import { skillTeachRefusal } from "../../../shared/harnessAttachments";
import {
  type HostHarness,
  SKILL_NAME,
  SKILL_SOURCES,
  type SkillSource,
} from "../../../shared/hostHarnesses";
import type { HarnessHostInput } from "../agent/harness-host";
import type { LedgerChange, LedgerStore } from "./world-ledger";

export type SkillTeachCommand = {
  id: string;
  entity: {
    kind: "skill";
    connection_id: string;
    generation: number;
    /** The harness the skill is in (Herdr's id). */
    harness: string;
    source: SkillSource;
    name: string;
  };
  field: "teach";
  /** The harness to copy it to. */
  value: string;
};

export type SkillTeachResult = {
  id: string;
  state: "taught" | "refused" | "failed";
  detail?: string;
};

const isText = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= limit;

/** A `world.command` that copies a skill, or null when it is another command. */
export function parseSkillTeachCommand(
  params: unknown,
): SkillTeachCommand | null {
  const command = params as Partial<SkillTeachCommand> | null;
  const entity = command?.entity as
    | Partial<SkillTeachCommand["entity"]>
    | undefined;
  if (entity?.kind !== "skill") return null;
  if (
    !isText(command?.id, 64) ||
    command?.field !== "teach" ||
    !isText(command.value, 32) ||
    !isText(entity.connection_id, 256) ||
    !Number.isInteger(entity.generation) ||
    (entity.generation as number) < 0 ||
    !isText(entity.harness, 32) ||
    !AGENT_KIND.test(entity.harness as string) ||
    !(SKILL_SOURCES as readonly unknown[]).includes(entity.source) ||
    !isText(entity.name, 64) ||
    !SKILL_NAME.test(entity.name)
  )
    throw new Error("That skill command is not valid.");
  return command as SkillTeachCommand;
}

/**
 * Why World will not copy this skill there, or null when it will. `read` is
 * the host's harnesses as World last read them (shared/hostHarnesses.ts,
 * where the University's Library card asks the same question).
 * @internal exported for its tests
 */
export function teachRefusal(
  command: SkillTeachCommand,
  read: { generation: number; harnesses: HostHarness[] } | null,
): string | null {
  return skillTeachRefusal(command.entity, command.value, read);
}

type Teach = Extract<HarnessHostInput, { mode: "teach" }>;

export function createSkillTeach(deps: {
  now(): number;
  ledger: () => LedgerStore;
  /** The host's harnesses as World last read them. */
  read(
    connectionId: string,
  ): { generation: number; harnesses: HostHarness[] } | null;
  /** Run the copy on the connection's own host; null when its generation is gone. */
  teach(
    target: { connection_id: string; generation: number },
    input: Teach,
  ): Promise<Record<string, unknown> | null>;
  /** Read the host's harnesses again and publish them. */
  refresh(connectionId: string): void;
  log(message: string): void;
}) {
  async function record(
    command: SkillTeachCommand,
    summary: string,
    id?: string,
    at?: number,
  ) {
    const ledger = deps.ledger();
    const changeId = id ?? (await ledger.nextId("c"));
    await ledger.update((document) => {
      const change: LedgerChange = {
        id: changeId,
        at: at ?? deps.now(),
        actor: { label: "World", verified: false },
        command: "skill.teach",
        summary,
        undo: null,
      };
      const index = document.changes.findIndex((each) => each.id === changeId);
      if (index >= 0) document.changes[index] = change;
      else document.changes.push(change);
    });
    return changeId;
  }

  return {
    async submit(command: SkillTeachCommand): Promise<SkillTeachResult> {
      const refused = teachRefusal(
        command,
        deps.read(command.entity.connection_id),
      );
      if (refused) return { id: command.id, state: "refused", detail: refused };
      const { entity } = command;
      const folder = harnessEntry(command.value).skills.folder;
      const what = `skill “${entity.name}” from ${harnessName(entity.harness)} to ${harnessName(command.value)}`;
      const at = deps.now();
      const changeId = await record(command, `Copying ${what}`, undefined, at);
      let result: SkillTeachResult;
      try {
        const answer = await deps.teach(
          {
            connection_id: entity.connection_id,
            generation: entity.generation,
          },
          {
            mode: "teach",
            skill: entity.name,
            from: { harness: entity.harness, source: entity.source },
            to: folder.path as string,
          },
        );
        result = !answer
          ? {
              id: command.id,
              state: "refused",
              detail: "This host reconnected since; look again.",
            }
          : answer.taught === true
            ? { id: command.id, state: "taught" }
            : {
                id: command.id,
                state: "refused",
                detail:
                  typeof answer.refused === "string"
                    ? answer.refused
                    : "The host did not copy the skill.",
              };
      } catch (error) {
        result = {
          id: command.id,
          state: "failed",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      const summary =
        result.state === "taught"
          ? `Copied ${what}`
          : `Did not copy ${what}: ${result.detail}`;
      await record(command, summary, changeId, at).catch((error) =>
        deps.log(`Skill copy history not settled: ${error}`),
      );
      if (result.state === "taught") deps.refresh(entity.connection_id);
      return result;
    },
  };
}

export type SkillTeach = ReturnType<typeof createSkillTeach>;
