import assert from "node:assert/strict";
import { shareTasksFile } from "../server/src/share/tasks/file";
import { SHARE_FILE_WATCH_MS } from "../server/src/share/state-watch";
import { SHARE_RUN_GRACE_MS } from "../server/src/share/tasks/watch";
import {
  BOX,
  DEV_A,
  DEV_B,
  twoWorlds,
} from "../server/src/share/testing/worlds";
import { SHARE_TASKS_ROOT, shareTasksOf } from "../shared/shareTasks";
import {
  type ShareTaskRunClaim,
  settleShareTaskRun,
} from "../server/src/share/tasks/runs";

/**
 * Replay of the share-task-ownership scenarios
 * (quint/share-task-ownership.qnt) through the real pieces: two Worlds' task
 * commands, run claims and their settlement (`runs.ts`,
 * `settleShareTaskRun`), their watches (which bind and release runs), the
 * shared task rules (shared/shareTaskRules.ts) and compare-and-swap writes,
 * on one fake shared container that answers the real tasks-file scripts.
 * Person 1 is Dev A, who creates and so owns the task; person 2 is Dev B. A
 * World's `read` is its watch reading the file; its writes carry the
 * revision it last read, as a view's command carries the value it shows.
 *
 * The core is a list of live terminals the replay keeps (`create`,
 * `finish`, `stop`); what Worlds see of it is the list published at the
 * last `look`, so a snapshot can lag. A launch's outcome reaches the
 * launcher only at `settle`: its terminal (bind), or its claim given back
 * after a confirmed refusal or stop. `lose` is an uncertain outcome.
 */

type Person = 1 | 2;
type Act =
  | "offer"
  | "accept"
  | "decline"
  | "withdraw"
  | "help"
  | "claim"
  | "claimHelp";
type Launch = "create" | "deliver" | "refuse" | "lose" | "stop" | "finish";
type Step =
  | { read: Person }
  | { write: Person; act: Act; refused?: true }
  | { launch: Launch; by: Person }
  | "look"
  | { settle: Person }
  /** A World's watch, past the grace, releases the run it sees over. */
  | { clear: Person; refused?: true };

const TASK = "t-0a0a0a0a";
const WORKTREE = `${SHARE_TASKS_ROOT}/${TASK}`;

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
  "pendingLaunchKeepsClaim",
  "pendingLaunchRefusesSecondClaim",
  "lateTerminalBound",
  "uncertainLaunchKeepsClaim",
  "uncertainLaunchRefusesAccept",
  "stoppedLaunchReleased",
  "failedLaunchReleased",
] as const;
export type ShareTaskScenario = (typeof shareTaskScenarios)[number];

const w = (p: Person, act: Act, refused?: true): Step =>
  refused ? { write: p, act, refused } : { write: p, act };
const did = (p: Person, act: Act): Step[] => [{ read: p }, w(p, act)];
const launch = (by: Person, ...steps: Launch[]): Step[] =>
  steps.map((each) => ({ launch: each, by }));
/** Person 1's claim, started and bound. */
const started1: Step[] = [
  ...did(1, "claim"),
  ...launch(1, "create", "deliver"),
  { settle: 1 },
];
const pending1: Step[] = [...did(2, "help"), ...did(1, "claim"), "look"];
const uncertain1: Step[] = [
  ...did(1, "offer"),
  ...did(1, "claim"),
  ...launch(1, "create", "lose"),
];

/** Each named run, step for step, with the writes the model refuses. */
const scenarios: Record<ShareTaskScenario, Step[]> = {
  handoverOnlyWhenAccepted: [...did(1, "offer"), ...did(2, "accept")],
  acceptRefusedWhileRunning: [
    ...did(1, "offer"),
    ...started1,
    { read: 2 },
    w(2, "accept", true),
  ],
  acceptAfterRunEnds: [
    ...did(1, "offer"),
    ...started1,
    ...launch(1, "finish"),
    "look",
    { clear: 2 },
    ...did(2, "accept"),
  ],
  staleAcceptRefused: [
    ...did(1, "offer"),
    { read: 2 },
    ...did(1, "claim"),
    w(2, "accept", true),
  ],
  helpRecordedAsHelp: [...did(2, "help"), ...did(2, "claimHelp")],
  helperWithoutHelpRefused: [
    ...did(2, "help"),
    { read: 2 },
    w(2, "claim", true),
  ],
  secondClaimRefused: [
    ...did(2, "help"),
    { read: 1 },
    { read: 2 },
    w(1, "claim"),
    w(2, "claimHelp", true),
  ],
  notOfferedCannotAccept: [{ read: 2 }, w(2, "accept", true)],
  pendingLaunchKeepsClaim: [...pending1, { clear: 2, refused: true }],
  pendingLaunchRefusesSecondClaim: [
    ...pending1,
    { read: 2 },
    w(2, "claimHelp", true),
  ],
  lateTerminalBound: [
    ...pending1,
    ...launch(1, "create"),
    "look",
    ...launch(1, "deliver"),
    { settle: 1 },
  ],
  uncertainLaunchKeepsClaim: [
    ...uncertain1,
    "look",
    { clear: 2, refused: true },
  ],
  uncertainLaunchRefusesAccept: [
    ...uncertain1,
    "look",
    { read: 2 },
    w(2, "accept", true),
  ],
  stoppedLaunchReleased: [
    ...uncertain1,
    ...launch(1, "stop"),
    { settle: 1 },
    ...did(2, "accept"),
  ],
  failedLaunchReleased: [
    ...did(1, "claim"),
    ...launch(1, "refuse"),
    { settle: 1 },
  ],
};

/** The task as the scenario's own outcomes say it must be. */
type Expected = {
  owner: Person;
  offer: Person | 0;
  helpers: Person[];
  run: { by: Person; help: boolean; bound: boolean } | null;
};

/**
 * Replay one scenario. Setup failures name `share-task.<scenario> setup`; a
 * step that departs from the model names `share-task.<scenario>: step N` and
 * what departed: the write's answer, the task's owner, offer, helpers or run
 * (each tracked from the scenario's outcomes, not read back from World), two
 * live runs, a live run the file does not record, or a run neither the
 * owner's own nor recorded help.
 */
export async function replayShareTask(scenario: ShareTaskScenario) {
  const label = `share-task.${scenario}`;
  const setup = `${label} setup`;
  const { box, clock, a, b } = twoWorlds([TASK]);
  const worlds = { 1: a, 2: b } as const;
  const people = { 1: DEV_A, 2: DEV_B } as const;
  const shown: Record<Person, number | null> = { 1: null, 2: null };
  /** The terminals the core runs, by whose launch, and what Worlds see. */
  const core = new Set<Person>();
  let published: Person[] = [];
  const claims = new Map<Person, ShareTaskRunClaim>();
  const known = new Map<Person, "started" | "refused" | "stopped">();
  const expected: Expected = { owner: 1, offer: 0, helpers: [], run: null };
  const terminal = (p: Person) => `term-${p}`;
  const panes = () =>
    published.map((p) => ({
      terminal_id: terminal(p),
      agent: "claude",
      cwd: WORKTREE,
    }));
  /** A World's watch reads the file and publishes the task it shows. */
  const read = async (p: Person) => {
    const world = worlds[p];
    clock.now += SHARE_FILE_WATCH_MS;
    world.look(panes());
    world.watch.reconcile();
    await world.scheduler.fire();
    const list = shareTasksOf(world.look(panes()), BOX.connection_id);
    shown[p] = list?.tasks.find((task) => task.id === TASK)?.revision ?? null;
  };
  const submit = (
    p: Person,
    id: string,
    field: Exclude<Act, "claim" | "claimHelp">,
  ) =>
    worlds[p].commands.submit({
      id,
      entity: { kind: "share_task", ...BOX, task_id: TASK },
      ...(field === "offer"
        ? { field, value: people[p === 1 ? 2 : 1] }
        : { field, value: "" }),
      expected: String(shown[p]),
    });
  /** True when the write landed, false when World refused it. */
  const write = async (p: Person, act: Act, id: string, at: string) => {
    if (act === "claim" || act === "claimHelp") {
      const claim = await worlds[p].runs
        .claim(BOX, TASK, act === "claimHelp")
        .catch(() => null);
      if (!claim) return false;
      assert.equal(claim.cwd, WORKTREE, `${at}: the run's folder`);
      claims.set(p, claim);
      known.delete(p);
      return true;
    }
    const result = await submit(p, id, act);
    assert.notEqual(result.state, "failed", `${at}: ${act} failed`);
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
  assert.equal(created.state, "stored", `${setup}: create`);
  for (const [index, step] of scenarios[scenario].entries()) {
    const at = `${label}: step ${index + 1}`;
    if (step === "look") published = [...core];
    else if ("read" in step) await read(step.read);
    else if ("launch" in step) {
      const p = step.by;
      if (step.launch === "create") core.add(p);
      else if (step.launch === "finish") core.delete(p);
      else if (step.launch === "deliver") known.set(p, "started");
      else if (step.launch === "refuse") known.set(p, "refused");
      else if (step.launch === "stop") {
        core.delete(p);
        known.set(p, "stopped");
      }
      // Delivery and cleanup acknowledgement lost: no terminal comes back.
      else
        await settleShareTaskRun(claims.get(p) ?? null, {
          status: "uncertain",
        });
    } else if ("settle" in step) {
      const p = step.settle;
      const claim = claims.get(p);
      assert(claim, `${at}: no claim to settle`);
      const outcome = known.get(p);
      if (outcome === "started") {
        await settleShareTaskRun(claim, {
          status: "started",
          terminal_id: terminal(p),
        });
        if (expected.run?.by === p) expected.run.bound = true;
      } else {
        await claim.failed(
          outcome === "stopped" ? "its terminal was stopped" : "not started",
        );
        if (expected.run?.by === p) expected.run = null;
      }
    } else if ("clear" in step) {
      // The watch sees the run, then sees it again past the grace.
      await read(step.clear);
      clock.now += SHARE_RUN_GRACE_MS;
      await read(step.clear);
      const cleared = !(await shareTasksFile.read(box)).file.tasks[0]?.run;
      assert.equal(cleared, !step.refused, `${at}: run released`);
      if (cleared) expected.run = null;
    } else {
      const p = step.write;
      const landed = await write(p, step.act, `${scenario}-${index}`, at);
      assert.equal(landed, !step.refused, `${at}: ${step.act} landed`);
      if (landed) {
        if (step.act === "offer") expected.offer = p === 1 ? 2 : 1;
        else if (step.act === "accept") {
          expected.owner = p;
          expected.offer = 0;
          expected.helpers = expected.helpers.filter((each) => each !== p);
        } else if (step.act === "decline" || step.act === "withdraw")
          expected.offer = 0;
        else if (step.act === "help") expected.helpers.push(p);
        else
          expected.run = {
            by: p,
            help: step.act === "claimHelp",
            bound: false,
          };
      }
    }
    const [task] = (await shareTasksFile.read(box)).file.tasks;
    assert(task, `${at}: the task is gone`);
    assert.equal(
      task.owner.world,
      people[expected.owner].world,
      `${at}: owner`,
    );
    assert.equal(
      task.offer?.to.world ?? null,
      expected.offer ? people[expected.offer].world : null,
      `${at}: offer`,
    );
    assert.deepEqual(
      task.helpers.map((h) => h.world),
      expected.helpers.map((p) => people[p].world),
      `${at}: helpers`,
    );
    const run = task.run;
    const want = expected.run;
    assert.deepEqual(
      run
        ? {
            by: run.by.world,
            help: run.help,
            terminal: run.terminal ?? null,
          }
        : null,
      want
        ? {
            by: people[want.by].world,
            help: want.help,
            terminal: want.bound ? terminal(want.by) : null,
          }
        : null,
      `${at}: run`,
    );
    assert(core.size <= 1, `${at}: two runs`);
    for (const p of core)
      assert.equal(run?.by.world, people[p].world, `${at}: unrecorded run`);
    if (run) {
      const ownRun = run.by.world === task.owner.world && !run.help;
      const helped =
        run.help && task.helpers.some((h) => h.world === run.by.world);
      assert(ownRun || helped, `${at}: run neither own nor help`);
    }
  }
  const [task] = (await shareTasksFile.read(box)).file.tasks;
  return { owner: task!.owner, run: task!.run ?? null };
}
