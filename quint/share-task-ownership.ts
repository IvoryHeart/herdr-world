import assert from "node:assert/strict";
import { readShareTasks } from "../server/src/share/tasks/file";
import {
  SHARE_RUN_GRACE_MS,
  SHARE_TASKS_WATCH_MS,
} from "../server/src/share/tasks/watch";
import {
  BOX,
  DEV_A,
  DEV_B,
  twoWorlds,
} from "../server/src/share/tasks/testing/worlds";
import { shareTasksOf } from "../shared/shareTasks";

/**
 * Replay of the share-task-ownership scenarios
 * (quint/share-task-ownership.qnt) through the real pieces: two Worlds' task
 * commands and run claims, their watches, the shared task rules
 * (shared/shareTaskRules.ts) and compare-and-swap writes, on one fake shared
 * container that answers the real tasks-file scripts. Person 1 is Dev A, who
 * creates and so owns the task; person 2 is Dev B. A World's `read` is its
 * watch reading the file; its writes carry the revision it last read, as a
 * view's command carries the value it shows.
 */

type Person = 1 | 2;
type Act =
  | "offer"
  | "accept"
  | "decline"
  | "withdraw"
  | "help"
  | "claim"
  | "claimHelp"
  | "end";
type Step =
  | { read: Person }
  | { finish: Person }
  | { write: Person; act: Act; refused?: true };

const TASK = "t-0a0a0a0a";

/** The model's named runs (`<name>Test` in the model). */
export const shareTaskScenarios = [
  "handoverOnlyWhenAccepted",
  "acceptRefusedWhileRunning",
  "acceptAfterRunEnds",
  "staleAcceptRefused",
  "helpRecordedAsHelp",
  "helperWithoutHelpRefused",
  "secondClaimRefused",
  "notOfferedCannotAccept",
] as const;
export type ShareTaskScenario = (typeof shareTaskScenarios)[number];

/** Each named run, step for step, with the writes the model refuses. */
const scenarios: Record<ShareTaskScenario, Step[]> = {
  handoverOnlyWhenAccepted: [
    { read: 1 },
    { write: 1, act: "offer" },
    { read: 2 },
    { write: 2, act: "accept" },
  ],
  acceptRefusedWhileRunning: [
    { read: 1 },
    { write: 1, act: "offer" },
    { read: 1 },
    { write: 1, act: "claim" },
    { read: 2 },
    { write: 2, act: "accept", refused: true },
  ],
  acceptAfterRunEnds: [
    { read: 1 },
    { write: 1, act: "offer" },
    { read: 1 },
    { write: 1, act: "claim" },
    { finish: 1 },
    { read: 2 },
    { write: 2, act: "end" },
    { read: 2 },
    { write: 2, act: "accept" },
  ],
  staleAcceptRefused: [
    { read: 1 },
    { write: 1, act: "offer" },
    { read: 2 },
    { read: 1 },
    { write: 1, act: "claim" },
    { write: 2, act: "accept", refused: true },
  ],
  helpRecordedAsHelp: [
    { read: 2 },
    { write: 2, act: "help" },
    { read: 2 },
    { write: 2, act: "claimHelp" },
  ],
  helperWithoutHelpRefused: [
    { read: 2 },
    { write: 2, act: "help" },
    { read: 2 },
    { write: 2, act: "claim", refused: true },
  ],
  secondClaimRefused: [
    { read: 2 },
    { write: 2, act: "help" },
    { read: 1 },
    { read: 2 },
    { write: 1, act: "claim" },
    { write: 2, act: "claimHelp", refused: true },
  ],
  notOfferedCannotAccept: [
    { read: 2 },
    { write: 2, act: "accept", refused: true },
  ],
};

/**
 * Replay one scenario; each step's outcome and the model's safety property
 * (one owner, one run, a run that is the owner's own or a helper's recorded
 * as help, every live run recorded) hold after every step, or this rejects
 * naming `share-task.<scenario>`.
 */
export async function replayShareTask(scenario: ShareTaskScenario) {
  const label = `share-task.${scenario}`;
  const { box, clock, a, b } = twoWorlds([TASK]);
  const worlds = { 1: a, 2: b } as const;
  const people = { 1: DEV_A, 2: DEV_B } as const;
  const shown: Record<Person, number | null> = { 1: null, 2: null };
  const live = new Map<Person, string>();
  /** A World's watch reads the file and publishes the task it shows. */
  const read = async (p: Person) => {
    const world = worlds[p];
    clock.now += SHARE_TASKS_WATCH_MS;
    world.look([...live.values()]);
    world.watch.reconcile();
    await world.scheduler.fire();
    const list = shareTasksOf(
      world.look([...live.values()]),
      BOX.connection_id,
    );
    shown[p] = list?.tasks.find((task) => task.id === TASK)?.revision ?? null;
  };
  const submit = (
    p: Person,
    field: Exclude<Act, "claim" | "claimHelp" | "end">,
  ) =>
    worlds[p].commands.submit({
      id: `${scenario}-${clock.now}-${p}`,
      entity: { kind: "share_task", ...BOX, task_id: TASK },
      ...(field === "offer"
        ? { field, value: people[p === 1 ? 2 : 1] }
        : { field, value: "" }),
      expected: String(shown[p]),
    });
  /** True when the write landed, false when World refused it. */
  const write = async (p: Person, act: Act) => {
    if (act === "claim" || act === "claimHelp") {
      const claim = await worlds[p].runs
        .claim(BOX, TASK, act === "claimHelp")
        .catch(() => null);
      if (!claim) return false;
      const terminal = `term-${p}`;
      await claim.started(terminal);
      live.set(p, terminal);
      return true;
    }
    if (act === "end") {
      // The run's process is gone from the core; World ends the run once
      // the grace has passed.
      const before = (await readShareTasks(box)).file.tasks[0]?.run;
      clock.now += SHARE_RUN_GRACE_MS;
      await read(p);
      return Boolean(before) && !(await readShareTasks(box)).file.tasks[0]?.run;
    }
    const result = await submit(p, act);
    return result.state === "stored";
  };
  const created = await a.commands.submit({
    id: `${scenario}-create`,
    entity: { kind: "share_tasks", ...BOX },
    field: "create",
    expected: "",
    value: {
      title: "Fix the login form",
      body: "",
      repository: "checkout-api",
    },
  });
  assert.equal(created.state, "stored", `${label}: create`);
  for (const [index, step] of scenarios[scenario].entries()) {
    const at = `${label}: step ${index + 1}`;
    if ("read" in step) await read(step.read);
    else if ("finish" in step) live.delete(step.finish);
    else {
      const landed = await write(step.write, step.act);
      assert.equal(landed, !step.refused, `${at} ${step.act}`);
    }
    const [task] = (await readShareTasks(box)).file.tasks;
    assert(task, `${at}: the task is gone`);
    const run = task.run;
    assert(live.size <= 1, `${at}: two runs`);
    for (const p of live.keys())
      assert.equal(run?.by.world, people[p].world, `${at}: unrecorded run`);
    if (run) {
      const ownRun = run.by.world === task.owner.world && !run.help;
      const helped =
        run.help && task.helpers.some((h) => h.world === run.by.world);
      assert(ownRun || helped, `${at}: run neither own nor help`);
    }
  }
  const [task] = (await readShareTasks(box)).file.tasks;
  return { owner: task!.owner, run: task!.run ?? null };
}

/** Every scenario, in order. */
export async function replayShareTaskScenarios() {
  const results = [];
  for (const scenario of shareTaskScenarios)
    results.push({ scenario, ...(await replayShareTask(scenario)) });
  return results;
}
