/**
 * Teach a skill at another college (openspec agent-university D12): a World
 * command that copies one skill folder, on the connection's own host and
 * generation, into the destination harness's user skill folder from World's
 * integration registry (`HARNESS_ATTACH[...].teach`). World refuses a
 * planned destination, a skill's own college, a repository skill, two
 * colleges that read the same shared folder, a destination that already
 * reads the skill and a host that reconnected since the view looked; the host
 * program refuses an existing folder and never follows a link out of the
 * skill. An accepted command is one `skill.teach` entry in the ledger's change
 * history, recorded before the copy and settled in place with its outcome;
 * a taught skill re-reads that host's colleges. Only browsers may send
 * `world.command` (server/src/verbs/policy-baseline.json), so only the
 * signed-in browser user can teach.
 */

import {
  COLLEGE_HARNESSES,
  type College,
  type CollegeHarness,
  HARNESS_ATTACH,
  harnessAttach,
  SKILL_NAME,
  SKILL_SOURCES,
  type SkillSource,
} from "../../../shared/harnessColleges";
import type { CollegeHostInput } from "../agent/college-host";
import type { LedgerChange, LedgerStore } from "./world-ledger";

export type SkillTeachCommand = {
  id: string;
  entity: {
    kind: "skill";
    connection_id: string;
    generation: number;
    /** The college the skill is in. */
    harness: CollegeHarness;
    source: SkillSource;
    name: string;
  };
  field: "teach";
  /** The college to teach it at. */
  value: string;
};

export type SkillTeachResult = {
  id: string;
  state: "taught" | "refused" | "failed";
  detail?: string;
};

const isText = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= limit;

/** A `world.command` that teaches a skill, or null when it is another command. */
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
    !(COLLEGE_HARNESSES as readonly unknown[]).includes(entity.harness) ||
    !(SKILL_SOURCES as readonly unknown[]).includes(entity.source) ||
    !isText(entity.name, 64) ||
    !SKILL_NAME.test(entity.name)
  )
    throw new Error("That skill command is not valid.");
  return command as SkillTeachCommand;
}

/**
 * Why World will not teach this skill there, or null when it will. `read` is
 * the host's colleges as World last read them.
 * @internal exported for its tests
 */
export function teachRefusal(
  command: SkillTeachCommand,
  read: { generation: number; colleges: College[] } | null,
): string | null {
  const { entity } = command;
  const to = harnessAttach(command.value);
  if (!to) return "World does not know that college.";
  if (to.teach.folder === null)
    return `Teaching at ${to.label} is planned: ${to.teach.reason}`;
  const from = HARNESS_ATTACH[entity.harness];
  if (command.value === entity.harness)
    return "That is the skill's own college.";
  if (entity.source === "repository")
    return "A repository's skill stays with its repository.";
  if (
    to.teach.shared &&
    (entity.source === "shared" ||
      (from.teach.folder !== null && from.teach.shared))
  )
    return `${from.label} and ${to.label} read the same shared skill folder.`;
  if (!read) return "World has not read this host's colleges yet.";
  if (read.generation !== entity.generation)
    return "This host reconnected since; look again.";
  const college = (harness: string) =>
    read.colleges.find((each) => each.harness === harness);
  if (
    !college(entity.harness)?.skills?.some(
      (skill) => skill.name === entity.name && skill.source === entity.source,
    )
  )
    return "The skill is no longer in its college.";
  if (
    college(command.value)?.skills?.some((skill) => skill.name === entity.name)
  )
    return `${to.label} already reads this skill.`;
  return null;
}

type Teach = Extract<CollegeHostInput, { mode: "teach" }>;

export function createSkillTeach(deps: {
  now(): number;
  ledger: () => LedgerStore;
  /** The host's colleges as World last read them. */
  read(
    connectionId: string,
  ): { generation: number; colleges: College[] } | null;
  /** Run the copy on the connection's own host; null when its generation is gone. */
  teach(
    target: { connection_id: string; generation: number },
    input: Teach,
  ): Promise<Record<string, unknown> | null>;
  /** Read the host's colleges again and publish them. */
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
      const to = HARNESS_ATTACH[command.value as CollegeHarness];
      const from = HARNESS_ATTACH[entity.harness];
      const what = `skill “${entity.name}” from ${from.label} to ${to.label}`;
      const at = deps.now();
      const changeId = await record(command, `Teaching ${what}`, undefined, at);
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
            to: to.teach.folder as string,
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
                    : "The host did not teach the skill.",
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
          ? `Taught ${what}`
          : `Did not teach ${what}: ${result.detail}`;
      await record(command, summary, changeId, at).catch((error) =>
        deps.log(`Skill teach history not settled: ${error}`),
      );
      if (result.state === "taught") deps.refresh(entity.connection_id);
      return result;
    },
  };
}

export type SkillTeach = ReturnType<typeof createSkillTeach>;
