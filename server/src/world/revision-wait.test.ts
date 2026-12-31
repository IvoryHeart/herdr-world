import { createWorldCli, type WorldCliDeps } from "./world-cli";
import { expect, test } from "bun:test";
import { RevisionWaiters } from "./revision-wait";

function fixture() {
  let revision = 7,
    schedules = 0;
  let admitted = Promise.withResolvers<void>();
  const jobs = new Map<() => void, number>();
  const waiters = new RevisionWaiters(() => revision, {
    schedule(callback, ms) {
      schedules++;
      jobs.set(callback, ms);
      admitted.resolve();
      return {
        cancel: () => {
          jobs.delete(callback);
        },
      };
    },
  });
  return {
    waiters,
    jobs,
    admitted: () => admitted.promise,
    reset: () => {
      admitted = Promise.withResolvers<void>();
    },
    schedules: () => schedules,
    change() {
      revision++;
      waiters.changed();
    },
  };
}

test("changed revisions return immediately and a dormant wait schedules only its deadline", async () => {
  const f = fixture();
  expect(await f.waiters.wait(6, 30000)).toBeTrue();
  expect(f.schedules()).toBe(0);
  const waiting = f.waiters.wait(7, 30000);
  expect([...f.jobs.values()]).toEqual([30000]);
  expect(f.schedules()).toBe(1);
  f.change();
  f.change();
  f.change();
  expect(await waiting).toBeTrue();
  expect(f.jobs.size).toBe(0);
  expect(f.schedules()).toBe(1);
});

test("timeout, caller cancellation and already cancelled callers release all resources", async () => {
  const f = fixture();
  const waiting = f.waiters.wait(7, 20);
  [...f.jobs.keys()][0]!();
  expect(await waiting).toBeFalse();
  const controller = new AbortController();
  const cancelled = f.waiters.wait(7, 30000, controller.signal);
  controller.abort();
  expect(await cancelled).toBeFalse();
  expect(f.jobs.size).toBe(0);
  expect(await f.waiters.wait(7, 30000, controller.signal)).toBeFalse();
  expect(f.schedules()).toBe(2);
  f.change();
  expect(f.jobs.size).toBe(0);
});

test("held CLI ls performs no snapshot read on timeout or caller cancellation and coalesces changes", async () => {
  const f = fixture();
  let reads = 0;
  const cli = createWorldCli({
    hosts: () => [],
    defaultConnectionId: () => null,
    waitForRevision: (after: number, ms: number, signal?: AbortSignal) =>
      f.waiters.wait(after, ms, signal),
    snapshot: async () => {
      reads++;
      return { revision: 10, observed_at: 1, connections: [] };
    },
  } as unknown as WorldCliDeps);
  const waiting = cli.handle(
    { command: "ls", params: { after: 7, wait_ms: 30000 } },
    null,
  );
  await f.admitted();
  expect(f.jobs.size).toBe(1);
  expect(reads).toBe(0);
  f.change();
  f.change();
  f.change();
  expect(await waiting).toMatchObject({
    ok: true,
    result: { revision: 10, unchanged: false, contract_version: 1 },
  });
  expect(reads).toBe(1);
  expect(f.jobs.size).toBe(0);
  f.reset();
  const timed = cli.handle(
    { command: "ls", params: { after: 10, wait_ms: 30000 } },
    null,
  );
  await f.admitted();
  [...f.jobs.keys()][0]!();
  expect(await timed).toMatchObject({
    ok: true,
    result: { revision: 10, unchanged: true },
  });
  expect(reads).toBe(1);
  const controller = new AbortController();
  f.reset();
  const aborted = cli.handle(
    { command: "ls", params: { after: 10 } },
    null,
    controller.signal,
  );
  await f.admitted();
  controller.abort();
  await aborted;
  expect(f.jobs.size).toBe(0);
  expect(reads).toBe(1);
  expect(
    await cli.handle(
      { command: "ls", params: { after: 10, wait_ms: 40000 } },
      null,
    ),
  ).toMatchObject({ ok: false, code: "usage" });
});
