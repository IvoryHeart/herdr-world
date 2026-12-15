import { expect, test } from "bun:test";
import { SHARE_FILE_WATCH_MS } from "../state-watch";
import { shareTasksFile } from "./file";
import { BOX, DEV_A, type TestClock, twoWorlds } from "../testing/worlds";
import { SHARE_RUN_GRACE_MS } from "./watch";

async function withTask(clockB?: TestClock) {
  const worlds = twoWorlds(["t-aaaa1111"], clockB);
  await worlds.a.commands.submit({
    id: "c1",
    entity: { kind: "share_tasks", ...BOX },
    field: "create",
    expected: "",
    value: {
      title: "Fix the login form",
      body: "",
      repository: "checkout-api",
    },
  });
  return worlds;
}

test("a new generation is read in the background; the snapshot never waits", async () => {
  const { b } = await withTask();
  const first = b.look();
  expect(first.me.name).toBe("Dev B");
  expect(first.hosts).toEqual([
    { ...BOX, state: "reading", as_of: null, revision: null, tasks: [] },
  ]);
  expect(b.scheduler.delays()).toEqual([0]);
  await b.scheduler.fire();
  expect(b.published()).toBe(1);
  const ready = b.look().hosts[0]!;
  // Creating wrote the file twice: the attempt, then the task made.
  expect(ready).toMatchObject({ state: "ready", revision: 2, as_of: 1_000 });
  expect(ready.tasks.map((task) => task.owner)).toEqual([DEV_A]);
  // Read again only after the interval, while a browser is connected.
  expect(b.scheduler.delays()).toEqual([SHARE_FILE_WATCH_MS]);
});

test("a failed read keeps the last tasks, unavailable and stale", async () => {
  const { b, box, clock } = await withTask();
  b.look();
  await b.scheduler.fire();
  box.failWith = 75;
  clock.now += SHARE_FILE_WATCH_MS;
  await b.scheduler.fire();
  const stale = b.look().hosts[0]!;
  expect(stale.state).toBe("unavailable");
  expect(stale.reason).toContain("busy");
  expect(stale.as_of).toBe(1_000);
  expect(stale.tasks).toHaveLength(1);
  // A failed read gives commands nothing to trust.
  expect(b.watch.current(BOX)).toBeNull();
});

test("a malformed file is unavailable with the parser's reason", async () => {
  const { b, box } = await withTask();
  box.text = "{nope";
  b.look();
  await b.scheduler.fire();
  expect(b.look().hosts[0]).toMatchObject({
    state: "unavailable",
    tasks: [],
    reason:
      "World could not read the share's tasks: The share's tasks file is not JSON.",
  });
});

test("a run is cleared when its terminal ends, not before", async () => {
  const { a, b, box, clock } = await withTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  await claim.started("share-box:7");
  b.look(["share-box:7"]);
  await b.scheduler.fire();
  clock.now += SHARE_RUN_GRACE_MS;
  // Still live in the core: the run stays.
  b.look(["share-box:7"]);
  await b.scheduler.fire();
  expect((await shareTasksFile.read(box)).file.tasks[0]?.run?.terminal).toBe(
    "share-box:7",
  );
  // The terminal ended: Dev B's World observes it and clears the run.
  clock.now += SHARE_FILE_WATCH_MS;
  b.look([]);
  await b.scheduler.fire();
  expect((await shareTasksFile.read(box)).file.tasks[0]?.run).toBeUndefined();
  expect(b.look().hosts[0]?.tasks[0]?.run).toBeUndefined();
});

test("a claim that never got a terminal outlives the grace period until its launcher gives it back", async () => {
  // share-world R2-C6: no terminal in the snapshot is no evidence that the
  // dispatched launch started nothing; only its launcher's answer is.
  const { a, box, clock } = await withTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  a.look([]);
  a.watch.reconcile();
  clock.now += SHARE_RUN_GRACE_MS - 1;
  await a.scheduler.fire();
  expect((await shareTasksFile.read(box)).file.tasks[0]?.run).toBeDefined();
  clock.now += SHARE_FILE_WATCH_MS;
  a.look([]);
  await a.scheduler.fire();
  expect((await shareTasksFile.read(box)).file.tasks[0]?.run).toBeDefined();
  await claim.failed("core refused the start");
  expect((await shareTasksFile.read(box)).file.tasks[0]?.run).toBeUndefined();
});

test("a stale connection never clears a run", async () => {
  const { a, box, clock } = await withTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  await claim.started("share-box:7");
  clock.now += SHARE_RUN_GRACE_MS + SHARE_FILE_WATCH_MS;
  a.watch.published([{ ...BOX, stale: true, snapshot: { panes: [] } }], DEV_A);
  a.watch.reconcile();
  await a.scheduler.fire();
  expect((await shareTasksFile.read(box)).file.tasks[0]?.run?.terminal).toBe(
    "share-box:7",
  );
});

test("a connection that is not a shared container has no task list", async () => {
  const { a } = await withTask();
  expect(
    a.watch.published(
      [{ connection_id: "laptop", generation: 1, snapshot: {} }],
      DEV_A,
    ).hosts,
  ).toEqual([]);
});

const runOf = async (box: Parameters<typeof shareTasksFile.read>[0]) =>
  (await shareTasksFile.read(box)).file.tasks[0]?.run;

for (const [name, ahead] of [
  ["a day ahead", 86_400_000],
  ["a day behind", -86_400_000],
] as const)
  test(`a World whose clock runs ${name} gives a run the same grace, from when it first saw it`, async () => {
    const clockB = { now: 100_000_000 + ahead, elapsed: 0 };
    const { a, b, box } = await withTask(clockB);
    const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
    await claim.started("share-box:7");
    // The run's terminal has ended, as Dev B's World sees core.
    b.look([]);
    await b.scheduler.fire();
    // Dev B's World has only just seen the run: it stays.
    expect(await runOf(box)).toBeDefined();
    clockB.now += SHARE_RUN_GRACE_MS - 1;
    await b.scheduler.fire();
    expect(await runOf(box)).toBeDefined();
    clockB.now += SHARE_FILE_WATCH_MS;
    await b.scheduler.fire();
    expect(await runOf(box)).toBeUndefined();
  });

test("a clock set back starts the grace again, and reads go on", async () => {
  const { a, box, clock } = await withTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  await claim.started("share-box:7");
  a.look([]);
  a.watch.reconcile();
  clock.now += SHARE_RUN_GRACE_MS - 1;
  await a.scheduler.fire();
  clock.now -= 2 * SHARE_RUN_GRACE_MS;
  await a.scheduler.fire();
  clock.now += SHARE_RUN_GRACE_MS - 1;
  await a.scheduler.fire();
  expect(await runOf(box)).toBeDefined();
  clock.now += SHARE_FILE_WATCH_MS;
  await a.scheduler.fire();
  expect(await runOf(box)).toBeUndefined();
});

test("a terminal that met three conflicts is written on the next read, and no World clears the live run", async () => {
  const { a, b, box, clock } = await withTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  box.conflicts = 3;
  await claim.started("share-box:7");
  expect((await runOf(box))?.terminal).toBeUndefined();
  expect(a.logs.at(-1)).toContain("not recorded yet: the file kept changing");
  // The run's agent is live in the task's worktree, on core's own listing.
  const live = {
    terminal_id: "share-box:7",
    agent: "claude",
    cwd: "/workspace/tasks/t-aaaa1111",
  };
  b.look([live]);
  await b.scheduler.fire();
  clock.now += SHARE_RUN_GRACE_MS + SHARE_FILE_WATCH_MS;
  // Dev B's World knows no terminal, but sees the agent: the run stays.
  await b.scheduler.fire();
  expect(await runOf(box)).toBeDefined();
  // Dev A's World names it on its next read, long after the grace.
  a.look([live]);
  a.watch.reconcile();
  await a.scheduler.fire();
  expect((await runOf(box))?.terminal).toBe("share-box:7");
  // Both Worlds then clear it only once the terminal is gone.
  b.look([]);
  clock.now += SHARE_FILE_WATCH_MS;
  await b.scheduler.fire();
  clock.now += SHARE_RUN_GRACE_MS;
  await b.scheduler.fire();
  expect(await runOf(box)).toBeUndefined();
});

test("a terminal whose write got no answer is written again, and a plain shell in the worktree holds no run", async () => {
  const { a, b, box, clock } = await withTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  box.failWrite = 1;
  await claim.started("share-box:7");
  box.failWrite = null;
  a.look(["share-box:7"]);
  a.watch.reconcile();
  clock.now += SHARE_FILE_WATCH_MS;
  await a.scheduler.fire();
  expect((await runOf(box))?.terminal).toBe("share-box:7");
  const shell = {
    terminal_id: "share-box:9",
    cwd: "/workspace/tasks/t-aaaa1111",
  };
  b.look([shell]);
  await b.scheduler.fire();
  clock.now += SHARE_RUN_GRACE_MS;
  await b.scheduler.fire();
  expect(await runOf(box)).toBeUndefined();
});

test("a dispatched claim whose terminal shows only after the grace keeps the claim, and no second run starts", async () => {
  // share-world R2-E1: the launch was dispatched but neither World's snapshot
  // shows its terminal yet. Past the grace, that is no evidence it never
  // started: the claim stays until its launcher settles it.
  const { a, b, box, clock } = await withTask();
  await b.commands.submit({
    id: "h1",
    entity: { kind: "share_task", ...BOX, task_id: "t-aaaa1111" },
    field: "help",
    expected: "2",
    value: "",
  });
  await a.runs.claim(BOX, "t-aaaa1111", false);
  for (const world of [a, b]) {
    world.look([]);
    world.watch.reconcile();
    await world.scheduler.fire();
  }
  clock.now += SHARE_RUN_GRACE_MS + SHARE_FILE_WATCH_MS;
  for (const world of [a, b]) {
    world.look([]);
    world.watch.reconcile();
    await world.scheduler.fire();
  }
  expect((await shareTasksFile.read(box)).file.tasks[0]?.run?.by).toEqual(
    DEV_A,
  );
  await expect(b.runs.claim(BOX, "t-aaaa1111", true)).rejects.toThrow(
    "one run at a time",
  );
  // The terminal shows at last, in the task's worktree: still Dev A's run.
  const late = [
    {
      terminal_id: "share-box:9",
      agent: "claude",
      cwd: "/workspace/tasks/t-aaaa1111",
    },
  ];
  clock.now += SHARE_FILE_WATCH_MS;
  b.look(late);
  b.watch.reconcile();
  await b.scheduler.fire();
  expect((await shareTasksFile.read(box)).file.tasks[0]?.run?.by).toEqual(
    DEV_A,
  );
});
