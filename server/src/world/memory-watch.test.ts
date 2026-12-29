import { expect, test } from "bun:test";
import {
  MEMORY_WATCH_MS,
  MemoryWatch,
  type MemoryShelves,
  type MemoryTarget,
} from "./memory-watch";

/** A scheduler the test fires by hand; firing awaits the reads it ran. */
function fakeScheduler() {
  const timers = new Set<{ delay: number; run(): unknown }>();
  return {
    delays: () => [...timers].map((timer) => timer.delay),
    schedule(callback: () => void, delay: number) {
      const timer = { delay, run: callback as () => unknown };
      timers.add(timer);
      return { cancel: () => timers.delete(timer) };
    },
    async fire() {
      const due = [...timers];
      timers.clear();
      await Promise.all(due.map((timer) => timer.run()));
    },
  };
}

const shelves = (...paths: string[]): MemoryShelves => ({
  entries: paths.map((path) => ({ path })),
});

const host = (id = "host-a", generation = 1, snapshot: unknown = {}) => ({
  connection_id: id,
  generation,
  snapshot,
});

function library(
  list: (target: MemoryTarget) => Promise<MemoryShelves | null>,
) {
  const scheduler = fakeScheduler();
  let now = 1_000;
  let watching = false;
  let publishes = 0;
  const reads: MemoryTarget[] = [];
  const watch = new MemoryWatch({
    scheduler,
    now: () => now,
    watching: () => watching,
    list: (target) => {
      reads.push(target);
      return list(target);
    },
    publish: () => {
      publishes += 1;
    },
  });
  return {
    scheduler,
    watch,
    reads,
    publishes: () => publishes,
    advance: (ms: number) => {
      now += ms;
    },
    setWatching: (value: boolean) => {
      watching = value;
    },
  };
}

test("a new host's shelves are read at once on its own connection, counted and named", async () => {
  let files = shelves("notes/deploy notes.md", "a/b/runbook.md");
  const h = library(async () => files);
  // Until the first read ends the section is reading, not empty.
  expect([...h.watch.published([host()])]).toEqual([
    ["host-a", { generation: 1, as_of: null, count: null }],
  ]);
  await h.scheduler.fire();
  expect(h.reads).toEqual([{ connection_id: "host-a", generation: 1 }]);
  expect(h.publishes()).toBe(1);
  expect(h.watch.published([host()]).get("host-a")).toEqual({
    generation: 1,
    as_of: 1_000,
    count: 2,
    unavailable: null,
    names: ["deploy notes.md", "runbook.md"],
    // By path, so a machine's runtimes count a shared file once; never
    // published (only the section's count and names are).
    files: ["notes/deploy notes.md", "a/b/runbook.md"],
  });
  // No browser: nothing more is read.
  expect(h.scheduler.delays()).toEqual([]);
  // A browser: every five minutes; the same shelves are no change.
  h.setWatching(true);
  h.watch.reconcile();
  expect(h.scheduler.delays()).toEqual([MEMORY_WATCH_MS]);
  h.advance(MEMORY_WATCH_MS);
  await h.scheduler.fire();
  expect(h.reads.length).toBe(2);
  expect(h.publishes()).toBe(1);
  // A new file is a change.
  files = shelves("notes/deploy notes.md", "a/b/runbook.md", "todo.md");
  h.advance(MEMORY_WATCH_MS);
  await h.scheduler.fire();
  expect(h.publishes()).toBe(2);
  expect(h.watch.published([host()]).get("host-a")?.count).toBe(3);
});

test("each host is its own: two hosts publish their own counts", async () => {
  const h = library(async (target) =>
    target.connection_id === "host-a"
      ? shelves("one.md")
      : shelves("x.md", "y.md", "z.md"),
  );
  h.watch.published([host("host-a"), host("host-b", 4)]);
  await h.scheduler.fire();
  const counts = h.watch.published([host("host-a"), host("host-b", 4)]);
  expect(counts.get("host-a")?.count).toBe(1);
  expect(counts.get("host-b")).toMatchObject({ generation: 4, count: 3 });
  // A connection with no snapshot yet has no section count.
  expect([...h.watch.published([host("host-c", 1, null)]).keys()]).toEqual([]);
});

test("a failed read keeps the last count and says why; no Library is unavailable", async () => {
  let fail = false;
  const h = library(async () => {
    if (fail) throw new Error("ssh: connection refused");
    return shelves("one.md");
  });
  h.watch.published([host()]);
  await h.scheduler.fire();
  fail = true;
  h.setWatching(true);
  h.advance(MEMORY_WATCH_MS);
  h.watch.reconcile();
  await h.scheduler.fire();
  const shown = h.watch.published([host()]).get("host-a")!;
  expect(shown.count).toBe(1);
  expect(shown.names).toEqual(["one.md"]);
  expect(shown.unavailable).toContain("connection refused");
  // The count and names shown are still as of the read that found them.
  expect(shown.as_of).toBe(1_000);
  expect(h.publishes()).toBe(2);
  // The next read is five minutes after the failed one, not the last success.
  expect(h.scheduler.delays()).toEqual([MEMORY_WATCH_MS]);

  const none = library(async () => null);
  none.watch.published([host()]);
  await none.scheduler.fire();
  expect(none.watch.published([host()]).get("host-a")).toMatchObject({
    count: null,
    unavailable: "World keeps no Library here.",
  });
});

test("a new generation reads again and shows none of the old answer; a gone host is forgotten", async () => {
  const h = library(async (target) =>
    shelves(...Array.from({ length: target.generation }, (_, i) => `${i}.md`)),
  );
  h.watch.published([host()]);
  await h.scheduler.fire();
  expect(h.watch.published([host("host-a", 2)]).get("host-a")).toEqual({
    generation: 2,
    as_of: null,
    count: null,
  });
  await h.scheduler.fire();
  expect(h.reads.at(-1)).toEqual({ connection_id: "host-a", generation: 2 });
  expect(h.watch.published([host("host-a", 2)]).get("host-a")?.count).toBe(2);
  expect(h.watch.published([]).size).toBe(0);
  h.watch.stop();
  expect(h.scheduler.delays()).toEqual([]);
});

test("a reconnecting host's cached row is not read; its new generation is read once it is live (#1919)", async () => {
  // The service refuses a read until the runtime is ready again.
  let ready = false;
  const h = library(async () => {
    if (!ready)
      throw new Error(
        "Memory connection is disconnected or its generation changed; refresh it",
      );
    return shelves("one.md", "two.md");
  });
  h.watch.published([host()]);
  ready = true;
  await h.scheduler.fire();
  // The host drops: World publishes its cached snapshot under the new
  // generation, stale and with no actions, while it reconnects.
  ready = false;
  const cached = {
    ...host("host-a", 2),
    stale: true,
    actionable: false,
  };
  h.watch.published([cached]);
  await h.scheduler.fire();
  expect(h.reads).toEqual([{ connection_id: "host-a", generation: 1 }]);
  // Back: the live row of that generation is read at once, without waiting
  // five minutes or a restart.
  ready = true;
  h.watch.published([host("host-a", 2)]);
  await h.scheduler.fire();
  expect(h.reads.at(-1)).toEqual({ connection_id: "host-a", generation: 2 });
  expect(h.watch.published([host("host-a", 2)]).get("host-a")).toMatchObject({
    generation: 2,
    count: 2,
    unavailable: null,
  });
});

test("names are bounded per host", async () => {
  const h = library(async () =>
    shelves(...Array.from({ length: 150 }, (_, i) => `n${i}.md`)),
  );
  h.watch.published([host()]);
  await h.scheduler.fire();
  const shown = h.watch.published([host()]).get("host-a")!;
  expect(shown.count).toBe(150);
  expect(shown.names?.length).toBe(100);
});

test("a read queued for a browser that has gone is dropped; the next snapshot asks again", async () => {
  const h = library(async () => shelves("one.md"));
  h.setWatching(true);
  h.watch.published([host()]);
  await h.scheduler.fire();
  // A new generation is asked for while a browser is connected …
  h.watch.published([host("host-a", 2)]);
  expect(h.scheduler.delays()).toEqual([0]);
  // … and the last browser leaves before the read starts: World reads no host.
  h.setWatching(false);
  h.watch.reconcile();
  expect(h.scheduler.delays()).toEqual([]);
  expect(h.reads).toEqual([{ connection_id: "host-a", generation: 1 }]);
  // A later snapshot asks for the unread generation, and it is read once.
  h.watch.published([host("host-a", 2)]);
  await h.scheduler.fire();
  expect(h.reads.at(-1)).toEqual({ connection_id: "host-a", generation: 2 });
  expect(h.watch.published([host("host-a", 2)]).get("host-a")?.count).toBe(1);
  expect(h.scheduler.delays()).toEqual([]);
});
