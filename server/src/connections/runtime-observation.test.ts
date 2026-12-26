import { expect, jest, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGuiSettingsStore } from "../config/gui-settings";
import { memoryRuntimeStatus } from "../storage/testing/runtime-status";
import { silentLogger } from "../utils/logger";
import { WorldSnapshotService } from "../world/snapshot";
import { createLegacyConnectionRuntime } from "./runtime";

/** Only Herdr's transport is fake: runtime, subscription loop and host reads are real. */
function observationFixture() {
  jest.useFakeTimers();
  const root = mkdtempSync(join(tmpdir(), "runtime-observation-"));
  const attempts = Array.from({ length: 3 }, () => ({
    opened: Promise.withResolvers<void>(),
    ready: Promise.withResolvers<void>(),
    closed: Promise.withResolvers<void>(),
    handled: Promise.withResolvers<void>(),
    failed: Promise.withResolvers<void>(),
  }));
  const source = { label: "Listed room", now: 1 };
  const calls: string[] = [];
  const events: string[] = [];
  const failures: string[] = [];
  let attemptIndex = -1;
  const reportFailure = (message: string, fields?: Record<string, unknown>) => {
    if (message !== "event subscription failed") return;
    failures.push(String(fields?.error));
    attempts[attemptIndex]!.failed.resolve();
  };
  const logger: typeof silentLogger = {
    ...silentLogger,
    child: () => logger,
    warn: reportFailure,
    debug: reportFailure,
    info: (message) => {
      if (
        message === "subscribed to Herdr events" ||
        message === "event subscription recovered"
      )
        attempts[attemptIndex]!.handled.resolve();
    },
  };
  const runtime = createLegacyConnectionRuntime({
    clock: { now: () => source.now, monotonic: () => source.now },
    scheduler: { schedule: () => ({ cancel() {} }) },
    runtimeStatus: memoryRuntimeStatus(),
    settings: createGuiSettingsStore(join(root, "settings.json")),
    identity: { id: "synthetic", label: "Synthetic", source: "test" },
    config: {
      socketPath: join(root, "unused-control.sock"),
      clientSocketPath: join(root, "unused-client.sock"),
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    logger,
    safeSend: () => true,
    clientLabel: () => "test",
    markRpcError: () => undefined,
    onEvent: (event, identity, kind) => {
      events.push((event as { event: string }).event);
      // The service's event consumer invalidates the owning host, never patches it.
      snapshots.invalidate(identity.id, kind);
    },
  });
  runtime.workspaceAutoSync.start = () => undefined;
  runtime.tabAutoRenamer.start = () => undefined;
  runtime.herdr.call = async (method) => {
    calls.push(method);
    if (method === "ping") return { protocol: 15 };
    if (method === "workspace.list")
      return { workspaces: [{ workspace_id: "room", label: source.label }] };
    if (method === "pane.list") return { panes: [] };
    if (method === "tab.list") return { tabs: [] };
    if (method === "agent.list") return { agents: [] };
    throw new Error(`unexpected method: ${method}`);
  };
  runtime.herdr.subscribe = () => {
    const attempt = attempts[++attemptIndex]!;
    attempt.opened.resolve();
    return {
      ready: attempt.ready.promise,
      closed: attempt.closed.promise,
      close: () => attempt.closed.resolve(),
    };
  };
  const snapshots: WorldSnapshotService<
    ReturnType<typeof createLegacyConnectionRuntime>
  > = new WorldSnapshotService(
    {
      list: () => [
        {
          id: "synthetic",
          label: "Synthetic",
          source: "saved-profile" as const,
          is_default: true,
          state: "ready" as const,
          generation: 1,
        },
      ],
      readyRuntimeLease: (connectionId) => ({
        connectionId,
        generation: 1,
        runtime,
        isCurrent: () => true,
      }),
    },
    () => source.now,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { schedule: () => ({ cancel() {} }) },
    async () => undefined,
  );
  return {
    runtime,
    snapshots,
    attempts,
    source,
    calls,
    events,
    failures,
    reads: () => calls.filter((method) => method === "workspace.list").length,
    async start() {
      runtime.startBackground();
      await attempts[0]!.opened.promise;
    },
    async acknowledge(index: number) {
      attempts[index]!.ready.resolve();
      // The actual onReady callback has finished even if its resync is mutated away.
      await attempts[index]!.handled.promise;
    },
    async retry(index: number) {
      jest.advanceTimersByTime(2_000);
      await attempts[index]!.opened.promise;
    },
    async stop() {
      try {
        await runtime.stop();
      } finally {
        jest.useRealTimers();
        rmSync(root, { recursive: true, force: true });
      }
    },
  };
}

test("Q04 baseline: reads start before ACK and every ACK forces a reconciling re-list", async () => {
  const f = observationFixture();
  try {
    await f.start();
    const before = await f.snapshots.snapshot();
    expect(before.connections[0]).toMatchObject({
      actionable: true,
      snapshot: { workspaces: [{ label: "Listed room" }] },
    });
    expect(f.events).toEqual([]);
    expect(f.reads()).toBe(1);
    const listedMethods = [
      "workspace.list",
      "tab.list",
      "pane.list",
      "agent.list",
    ];
    const beforeReads = listedMethods.map(
      (method) => f.calls.filter((call) => call === method).length,
    );

    f.source.label = "Changed before ACK";
    await f.acknowledge(0);
    expect(f.events).toEqual(["session.resync_required"]);
    const after = await f.snapshots.snapshot();
    expect(after.connections[0]).toMatchObject({
      actionable: true,
      snapshot: { workspaces: [{ label: "Changed before ACK" }] },
    });
    for (const [index, method] of listedMethods.entries())
      expect(f.calls.filter((call) => call === method)).toHaveLength(
        beforeReads[index]! + 1,
      );
  } finally {
    await f.stop();
  }
});

test("Q04 recovery: closure retains stale topology until re-ACK and a reconciling re-list", async () => {
  const f = observationFixture();
  try {
    await f.start();
    await f.acknowledge(0);
    await f.snapshots.snapshot();
    const epoch = f.snapshots.epoch("synthetic");
    f.source.label = "After lost events";
    f.runtime.herdr.emit("event", {
      event: "events_lost",
      data: { count: 512 },
    });
    expect(f.snapshots.epoch("synthetic")).toBe(epoch + 1);
    const lost = await f.snapshots.snapshot();
    expect(f.reads()).toBe(2);
    expect(lost.connections[0]).toMatchObject({
      state: "ready",
      generation: 1,
      stale: false,
      actionable: true,
      snapshot: { workspaces: [{ label: "After lost events" }] },
    });

    f.source.label = "Changed while closed";
    // Match HerdrClient's socket-close notification and completion.
    f.runtime.herdr.emit("subscription_closed");
    f.attempts[0]!.closed.resolve();
    await f.attempts[0]!.failed.promise;
    const closed = await f.snapshots.snapshot();
    expect(f.failures).toEqual(["subscription closed"]);
    expect(f.snapshots.epoch("synthetic")).toBe(epoch + 2);
    expect(f.reads()).toBe(2);
    expect(closed.connections[0]).toMatchObject({
      state: "ready",
      generation: 1,
      stale: true,
      actionable: false,
      authority: { state: "offline-stale" },
      snapshot: { workspaces: [{ label: "After lost events" }] },
    });
    // Neither ongoing activity nor an expired fallback refresh reopens authority.
    f.runtime.herdr.emit("event", { event: "pane.updated", data: {} });
    f.source.now += 15_000;
    const fallback = await f.snapshots.snapshot();
    expect(fallback.connections[0]).toMatchObject({
      stale: true,
      actionable: false,
    });
    expect(f.reads()).toBe(2);

    await f.retry(1);
    await f.acknowledge(1);
    expect(f.events).toEqual([
      "session.resync_required",
      "events_lost",
      "session.subscription_closed",
      "pane.updated",
      "session.resync_required",
    ]);
    expect(f.snapshots.epoch("synthetic")).toBe(epoch + 4);
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const call = f.runtime.herdr.call;
    f.runtime.herdr.call = async (method, ...rest) => {
      if (method === "workspace.list") {
        started.resolve();
        await release.promise;
      }
      return call(method, ...rest);
    };
    const pending = f.snapshots.snapshot();
    await started.promise;
    // The ACK alone has not replaced the previously published stale topology.
    expect(closed.connections[0]!.actionable).toBe(false);
    release.resolve();
    const reacknowledged = await pending;
    expect(f.reads()).toBe(3);
    expect(reacknowledged.connections[0]).toMatchObject({
      state: "ready",
      generation: 1,
      stale: false,
      actionable: true,
      snapshot: { workspaces: [{ label: "Changed while closed" }] },
    });
  } finally {
    await f.stop();
  }
});

test("Q04 recovery: rejected closure and failed retry keep cached topology non-actionable", async () => {
  const f = observationFixture();
  try {
    await f.start();
    await f.acknowledge(0);
    await f.snapshots.snapshot();
    f.attempts[0]!.closed.reject(new Error("synthetic stream error"));
    await f.attempts[0]!.failed.promise;
    expect((await f.snapshots.snapshot()).connections[0]).toMatchObject({
      stale: true,
      actionable: false,
      snapshot: { workspaces: [{ label: "Listed room" }] },
    });
    await f.retry(1);
    f.attempts[1]!.ready.reject(new Error("synthetic subscription refused"));
    await f.attempts[1]!.failed.promise;
    expect((await f.snapshots.snapshot()).connections[0]).toMatchObject({
      stale: true,
      actionable: false,
    });
    expect(f.reads()).toBe(1);
    await f.retry(2);
    await f.acknowledge(2);
    const ackRevision = f.snapshots.currentRevision();
    const recovered = await f.snapshots.snapshot();
    expect(recovered.revision).toBeGreaterThan(ackRevision);
    expect(recovered.connections[0]).toMatchObject({
      stale: false,
      actionable: true,
    });
    expect(f.reads()).toBe(2);
    expect(f.events).toEqual([
      "session.resync_required",
      "session.subscription_closed",
      "session.resync_required",
    ]);
  } finally {
    await f.stop();
  }
});

test("Q04 baseline: repeated subscription failure leaves a ready host readable and actionable through fallback", async () => {
  const f = observationFixture();
  try {
    await f.start();
    for (let index = 0; index < 2; index++) {
      f.attempts[index]!.ready.reject(
        new Error("synthetic subscription refused"),
      );
      await f.attempts[index]!.failed.promise;
      f.source.label = `Fallback ${index}`;
      // The replica's 15-second fallback requests a snapshot after cache expiry.
      f.source.now += 15_000;
      const result = await f.snapshots.snapshot();
      expect(f.reads()).toBe(index + 1);
      expect(result.connections[0]).toMatchObject({
        state: "ready",
        generation: 1,
        stale: false,
        actionable: true,
        snapshot: { workspaces: [{ label: `Fallback ${index}` }] },
      });
      if (index === 0) await f.retry(1);
    }
    expect(f.failures).toEqual([
      "synthetic subscription refused",
      "synthetic subscription refused",
    ]);
    expect(f.events).toEqual([]);
  } finally {
    await f.stop();
  }
});

test("Q04 baseline: pre-ACK and live event payloads never replace the listed model", async () => {
  const f = observationFixture();
  try {
    await f.start();
    const before = await f.snapshots.snapshot();
    const listed = structuredClone(before.connections[0]!.snapshot);
    for (const phase of ["pre-ACK", "live"]) {
      if (phase === "live") await f.acknowledge(0);
      f.runtime.herdr.emit("event", {
        event: "workspace.updated",
        data: { workspace: { workspace_id: "room", label: "Event-only name" } },
      });
      f.runtime.herdr.emit("event", {
        event: "pane.moved",
        data: { pane: { pane_id: "event-only-pane", workspace_id: "room" } },
      });
      // The already-published snapshot is untouched, and fresh lists win too.
      expect(before.connections[0]!.snapshot).toEqual(listed);
      const result = await f.snapshots.snapshot();
      expect(result.connections[0]!.snapshot).toEqual(listed);
      expect(result.connections[0]!.actionable).toBe(true);
    }
    expect(f.reads()).toBe(3);
  } finally {
    await f.stop();
  }
});
