import { expect, test } from "bun:test";
import { readShareTasks } from "./file";
import { BOX, DEV_A, twoWorlds } from "./testing/worlds";
import { SHARE_RUN_GRACE_MS, SHARE_TASKS_WATCH_MS } from "./watch";

async function withTask() {
  const worlds = twoWorlds(["t-aaaa1111"]);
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
  expect(ready).toMatchObject({ state: "ready", revision: 1, as_of: 1_000 });
  expect(ready.tasks.map((task) => task.owner)).toEqual([DEV_A]);
  // Read again only after the interval, while a browser is connected.
  expect(b.scheduler.delays()).toEqual([SHARE_TASKS_WATCH_MS]);
});

test("a failed read keeps the last tasks, unavailable and stale", async () => {
  const { b, box, clock } = await withTask();
  b.look();
  await b.scheduler.fire();
  box.failWith = 75;
  clock.now += SHARE_TASKS_WATCH_MS;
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
  expect((await readShareTasks(box)).file.tasks[0]?.run?.terminal).toBe(
    "share-box:7",
  );
  // The terminal ended: Dev B's World observes it and clears the run.
  clock.now += SHARE_TASKS_WATCH_MS;
  b.look([]);
  await b.scheduler.fire();
  expect((await readShareTasks(box)).file.tasks[0]?.run).toBeUndefined();
  expect(b.look().hosts[0]?.tasks[0]?.run).toBeUndefined();
});

test("a claim that never got a terminal is cleared after the grace period", async () => {
  const { a, box, clock } = await withTask();
  await a.runs.claim(BOX, "t-aaaa1111", false);
  a.look([]);
  a.watch.reconcile();
  clock.now += SHARE_RUN_GRACE_MS - 1;
  await a.scheduler.fire();
  expect((await readShareTasks(box)).file.tasks[0]?.run).toBeDefined();
  clock.now += SHARE_TASKS_WATCH_MS;
  a.look([]);
  await a.scheduler.fire();
  expect((await readShareTasks(box)).file.tasks[0]?.run).toBeUndefined();
});

test("a stale connection never clears a run", async () => {
  const { a, box, clock } = await withTask();
  const claim = await a.runs.claim(BOX, "t-aaaa1111", false);
  await claim.started("share-box:7");
  clock.now += SHARE_RUN_GRACE_MS + SHARE_TASKS_WATCH_MS;
  a.watch.published([{ ...BOX, stale: true, snapshot: { panes: [] } }], DEV_A);
  a.watch.reconcile();
  await a.scheduler.fire();
  expect((await readShareTasks(box)).file.tasks[0]?.run?.terminal).toBe(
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
