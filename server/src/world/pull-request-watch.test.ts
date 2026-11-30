import { expect, test } from "bun:test";
import type { PullRequestSummary } from "../../../shared/pullRequest";
import {
  PULL_REQUEST_WATCH_MS,
  PullRequestWatch,
  roomPullRequestReader,
  type PullRequestTarget,
} from "./pull-request-watch";

/** A scheduler the test fires by hand; firing awaits the lookups it ran. */
function fakeScheduler() {
  const timers = new Set<{ delay: number; run(): unknown }>();
  return {
    timers,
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

const merged: PullRequestSummary = {
  state: "ready",
  provider: "github",
  refreshedAt: "2026-10-01T00:00:00Z",
  request: {
    id: "1",
    number: 1,
    title: "Merged feature",
    author: "example",
    source: "topic-0",
    target: "main",
    state: "merged",
    draft: false,
    url: "https://github.com/example/repo/pull/1",
  },
};
const withState = (
  state: "open" | "merged" | "closed",
  refreshedAt = merged.refreshedAt,
): PullRequestSummary => ({
  ...merged,
  refreshedAt,
  request: { ...merged.request!, state },
});

type Room = { id: string; branch?: string; error?: string; worktree?: false };
const host = (
  rooms: Room[],
  { generation = 1, stale = false, id = "host-a" } = {},
) => ({
  connection_id: id,
  generation,
  stale,
  snapshot: {
    workspaces: rooms.map((room) => ({
      workspace_id: room.id,
      label: `Room ${room.id}`,
      ...(room.worktree === false
        ? {}
        : {
            worktree: {
              git_status: { branch: room.branch, error: room.error },
            },
          }),
    })),
  },
});

/** A watch whose lookups wait for the test to answer them. */
function harness() {
  const scheduler = fakeScheduler();
  let now = 0;
  let browsers = 1;
  let published = 0;
  const asked: Array<{
    target: PullRequestTarget;
    answer(status: PullRequestSummary | Error | null): void;
  }> = [];
  const watch = new PullRequestWatch({
    scheduler,
    now: () => now,
    watching: () => browsers > 0,
    read: (target) =>
      new Promise((resolve, reject) =>
        asked.push({
          target,
          answer: (status) =>
            status instanceof Error ? reject(status) : resolve(status),
        }),
      ),
    publish: () => published++,
  });
  /** Fires the due timer, answering each lookup as it is asked. */
  const round = async (
    answer: (
      target: PullRequestTarget,
    ) => PullRequestSummary | Error | null = () => merged,
  ) => {
    const run = scheduler.fire();
    // Workers ask one lookup after another; answer until all settled.
    let settled = false;
    void run.then(() => (settled = true));
    while (!settled) {
      await Promise.resolve();
      for (const lookup of asked.splice(0))
        lookup.answer(answer(lookup.target));
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  };
  return {
    scheduler,
    watch,
    asked,
    round,
    advance: (ms: number) => (now += ms),
    setBrowsers: (count: number) => (browsers = count),
    published: () => published,
  };
}

const shown = (watch: PullRequestWatch, rooms: ReturnType<typeof host>[]) =>
  Object.fromEntries(
    watch.published(rooms).map((entry) => [entry.workspace_id, entry]),
  );

test("World looks up each room's pull request once, then every minute, and keeps it through ordinary updates", async () => {
  const world = harness();
  const rooms = [host([{ id: "room-1", branch: "topic-0" }])];
  expect(world.watch.published(rooms)).toEqual([]);
  // A new room's branch is looked up at once.
  expect(world.scheduler.delays()).toEqual([0]);
  await world.round((target) => {
    expect(target).toEqual({
      connection_id: "host-a",
      generation: 1,
      workspace_id: "room-1",
      branch: "topic-0",
    });
    return merged;
  });
  expect(world.published()).toBe(1);
  expect(shown(world.watch, rooms)["room-1"]?.summary.request.state).toBe(
    "merged",
  );
  // The next lookup waits for the minute, never runs alongside this one.
  expect(world.scheduler.delays()).toEqual([PULL_REQUEST_WATCH_MS]);
  // A renamed room or a changed status count is no new lookup.
  const renamed = host([{ id: "room-1", branch: "topic-0" }]);
  renamed.snapshot.workspaces[0]!.label = "Renamed";
  world.watch.published([renamed]);
  expect(world.scheduler.delays()).toEqual([PULL_REQUEST_WATCH_MS]);
  world.advance(PULL_REQUEST_WATCH_MS);
  await world.round(() => withState("merged", "2026-10-01T00:01:00Z"));
  // Only the refresh time changed: the revision stays.
  expect(world.published()).toBe(1);
  expect(world.scheduler.delays()).toEqual([PULL_REQUEST_WATCH_MS]);
});

test("a changed branch never inherits another branch's pull request, and a late reply for the old one is dropped", async () => {
  const world = harness();
  const on = (branch: string) => [host([{ id: "room-1", branch }])];
  world.watch.published(on("topic-0"));
  await world.round();
  expect(shown(world.watch, on("topic-0"))["room-1"]).toBeDefined();
  // The branch changes: nothing is shown until the new branch answers.
  expect(world.watch.published(on("other"))).toEqual([]);
  const pending = world.scheduler.fire();
  await Promise.resolve();
  expect(world.asked.map(({ target }) => target.branch)).toEqual(["other"]);
  // Back to the first branch before the reply: that reply is for "other"
  // and never lands; the first branch shows its own pull request again.
  world.watch.published(on("topic-0"));
  world.asked.splice(0)[0]!.answer(withState("open"));
  await pending;
  expect(
    shown(world.watch, on("topic-0"))["room-1"]?.summary.request.state,
  ).toBe("merged");
  expect(world.watch.published(on("other"))).toEqual([]);
  // A room that loses its checkout or leaves drops its pull request.
  expect(
    world.watch.published([host([{ id: "room-1", worktree: false }])]),
  ).toEqual([]);
  expect(world.watch.published(on("topic-0"))).toEqual([]);
});

test("a reconnect is a new generation: its rooms are looked up afresh and inherit nothing", async () => {
  const world = harness();
  world.watch.published([host([{ id: "room-1", branch: "detached" }])]);
  await world.round();
  // While the connection is down its last pull request waits, marked stale.
  const down = shown(world.watch, [
    host([{ id: "room-1", branch: "detached" }], { stale: true }),
  ])["room-1"];
  expect(down?.summary.request.state).toBe("merged");
  expect(down?.summary.stale?.message).toContain("connection");
  const reconnected = [
    host([{ id: "room-1", branch: "detached" }], { generation: 2 }),
  ];
  expect(world.watch.published(reconnected)).toEqual([]);
  // A failure on the new generation has no earlier success to fall back to.
  await world.round(() => ({
    state: "error",
    retryable: true,
    refreshedAt: "2026-10-02T00:00:00Z",
  }));
  expect(world.watch.published(reconnected)).toEqual([]);
  world.advance(PULL_REQUEST_WATCH_MS);
  await world.round(() => merged);
  expect(shown(world.watch, reconnected)["room-1"]?.generation).toBe(2);
});

test("rooms reconcile independently; failures keep the last success marked stale and a definite answer clears it", async () => {
  const world = harness();
  const rooms = (review: Partial<Room> = {}) => [
    host([
      { id: "review", branch: "topic-0", ...review },
      { id: "other", branch: "topic-1" },
    ]),
  ];
  world.watch.published(rooms());
  await world.round();
  expect(Object.keys(shown(world.watch, rooms())).sort()).toEqual([
    "other",
    "review",
  ]);
  // Git status is unavailable for a moment: nothing is looked up and the
  // last pull request stays, marked stale.
  const failing = shown(
    world.watch,
    rooms({ branch: undefined, error: "git" }),
  );
  expect(Object.keys(failing)).toHaveLength(2);
  expect(failing.review?.summary.stale?.message).toContain("Git branch");
  expect(world.scheduler.delays()).toEqual([PULL_REQUEST_WATCH_MS]);
  expect(shown(world.watch, rooms()).review?.summary.stale).toBeUndefined();

  // A thrown lookup and an unavailable provider both keep the last success.
  world.advance(PULL_REQUEST_WATCH_MS);
  const before = world.published();
  await world.round((target) =>
    target.workspace_id === "review"
      ? new Error("Connection failed")
      : {
          state: "error",
          retryable: true,
          message: "Provider unavailable",
          refreshedAt: "2026-10-02T00:00:00Z",
        },
  );
  expect(world.published()).toBe(before + 1);
  const stale = shown(world.watch, rooms());
  for (const id of ["review", "other"]) {
    expect(stale[id]?.summary).toMatchObject({
      state: "ready",
      refreshedAt: merged.refreshedAt,
      request: { state: "merged" },
    });
    expect(stale[id]?.summary.stale?.failedAt).toBeString();
  }
  expect(stale.other?.summary.stale?.message).toBe("Provider unavailable");

  // A success replaces the stale one; a definite "none" clears it.
  world.advance(PULL_REQUEST_WATCH_MS);
  await world.round((target) =>
    target.workspace_id === "review"
      ? withState("merged", "2026-10-03T00:00:00Z")
      : { state: "detached", refreshedAt: "2026-10-03T00:00:00Z" },
  );
  const recovered = shown(world.watch, rooms());
  expect(recovered.review?.summary.stale).toBeUndefined();
  expect(recovered.review?.summary.refreshedAt).toBe("2026-10-03T00:00:00Z");
  expect(recovered.other).toBeUndefined();
  // With nothing left to fall back to, a failure shows nothing.
  world.advance(PULL_REQUEST_WATCH_MS);
  await world.round(() => ({
    state: "error",
    retryable: true,
    refreshedAt: "2026-10-04T00:00:00Z",
  }));
  expect(shown(world.watch, rooms()).other).toBeUndefined();
});

test("one room's new branch never postpones the others' minute", async () => {
  const world = harness();
  const rooms = (branch: string) => [
    host([
      { id: "review", branch: "topic-0" },
      { id: "other", branch },
    ]),
  ];
  world.watch.published(rooms("b0"));
  await world.round();
  world.advance(30_000);
  world.watch.published(rooms("b1"));
  const asked: string[] = [];
  await world.round((target) => {
    asked.push(target.workspace_id);
    return merged;
  });
  expect(asked).toEqual(["other"]);
  // "review" is due 30 s later, at its own minute.
  expect(world.scheduler.delays()).toEqual([30_000]);
  world.advance(30_000);
  asked.length = 0;
  await world.round((target) => {
    asked.push(target.workspace_id);
    return merged;
  });
  expect(asked).toEqual(["review"]);
});

test("nothing is looked up without a browser, and a stopped watch stays stopped", async () => {
  const world = harness();
  world.setBrowsers(0);
  world.watch.published([host([{ id: "room-1", branch: "topic-0" }])]);
  await world.round();
  expect(world.published()).toBe(0);
  world.watch.reconcile();
  expect(world.scheduler.timers.size).toBe(0);
  world.setBrowsers(1);
  world.watch.reconcile();
  // The room was never read, so it is due at once.
  expect(world.scheduler.delays()).toEqual([0]);
  await world.round();
  expect(world.published()).toBe(1);
  // The last browser leaves: the pending minute is cancelled.
  world.setBrowsers(0);
  world.watch.reconcile();
  expect(world.scheduler.timers.size).toBe(0);
  world.setBrowsers(1);
  world.watch.stop();
  world.watch.reconcile();
  world.watch.published([host([{ id: "room-2", branch: "topic-1" }])]);
  expect(world.scheduler.timers.size).toBe(0);
});

test("a lookup runs on the room's own connection and generation, never another", async () => {
  const reads: string[] = [];
  let current = true;
  const reader = (name: string) => ({
    readWorkspacePullRequest: async (params: Record<string, unknown>) => {
      reads.push(
        `${name}:${String(params.workspace_id)}:${String(params.branch)}`,
      );
      expect(params).toMatchObject({ latest: true, summary: true });
      return merged;
    },
  });
  const lease = (name: string, generation: number) => ({
    generation,
    isCurrent: () => current,
    runtime: { files: reader(name) },
  });
  const read = roomPullRequestReader({
    tui: {
      has: (id) => id === "tui-a",
      readyRuntimeLease: (id) => (id === "tui-a" ? lease("tui", 3) : null),
    },
    core: () => ({
      manager: {
        has: (id: string) => id === "core-a",
        readyRuntimeLease: (id: string) =>
          id === "core-a" ? lease("core", 5) : null,
      },
      hostRuntime: (coreLease) => coreLease.runtime,
    }),
  });
  const target = (connection_id: string, generation: number) => ({
    connection_id,
    generation,
    workspace_id: "room-1",
    branch: "topic-0",
  });
  expect(await read(target("tui-a", 3))).toEqual(merged);
  expect(await read(target("core-a", 5))).toEqual(merged);
  expect(reads).toEqual(["tui:room-1:topic-0", "core:room-1:topic-0"]);
  // Another generation, an unknown connection or a lease gone stale answer
  // nothing, and nothing is read on any other connection.
  expect(await read(target("tui-a", 2))).toBeNull();
  expect(await read(target("core-a", 4))).toBeNull();
  expect(await read(target("missing", 1))).toBeNull();
  current = false;
  expect(await read(target("tui-a", 3))).toBeNull();
  expect(reads).toHaveLength(2);
});
