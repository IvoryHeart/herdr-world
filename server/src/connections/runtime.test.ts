import { systemClock, systemScheduler } from "../service/ports";
import { memoryRuntimeStatus } from "../storage/testing/runtime-status";
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { silentLogger } from "../utils/logger";
import { createLastStepBaselineStore } from "../workspace/git-diff";
import { serializeHerdrEventEnvelope } from "./protocol";
import { createLegacyConnectionRuntime } from "./runtime";
import type { RuntimeEventInvalidation } from "./types";
import { parseHerdrTaskNotification } from "../../../web/src/herdrTaskNotification";
import { createChimeCenter } from "../../../web/src/chimes/chimeCenter";
import { createGuiSettingsStore } from "../config/gui-settings";

const settings = createGuiSettingsStore(
  join(mkdtempSync(join(tmpdir(), "runtime-settings-")), "settings.json"),
);

test("runtime forwards pane activity and resets its baseline at the subscription ACK", async () => {
  const kinds: Array<RuntimeEventInvalidation | undefined> = [];
  let acknowledge!: () => void;
  const ready = new Promise<void>((resolve) => {
    acknowledge = resolve;
  });
  let resynced!: () => void;
  const resync = new Promise<void>((resolve) => {
    resynced = resolve;
  });
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    config: {
      socketPath: "/tmp/unused-pane-activity-control.sock",
      clientSocketPath: "/tmp/unused-pane-activity-client.sock",
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => true,
    clientLabel: () => "test",
    markRpcError: () => undefined,
    onEvent: (event, _identity, kind) => {
      if ((event as { event: string }).event === "session.resync_required") {
        expect(kind).toBe("subscription-ready");
        resynced();
      } else {
        kinds.push(kind);
      }
    },
  });
  runtime.workspaceAutoSync.start = () => undefined;
  runtime.herdr.call = async (method) =>
    method === "ping" ? { protocol: 15 } : { panes: [] };
  runtime.herdr.subscribe = () => ({
    ready,
    closed: new Promise<void>(() => undefined),
    close: () => undefined,
  });
  const update = (revision: number) =>
    runtime.herdr.emit("event", {
      event: "pane_updated",
      data: {
        pane: {
          pane_id: "pane-1",
          revision,
          terminal_title: `Working ${revision}`,
          tokens:
            revision % 2
              ? { task: "Tests", role: "builder" }
              : { role: "builder", task: "Tests" },
        },
      },
    });
  try {
    update(1);
    update(2);
    expect(kinds).toEqual([undefined, "activity"]);
    runtime.startBackground();
    acknowledge();
    await resync;
    update(3);
    update(4);
    runtime.herdr.emit("event", { event: "tab.renamed", data: {} });
    update(5);
    expect(kinds).toEqual([
      undefined,
      "activity",
      undefined,
      "activity",
      undefined,
      undefined,
    ]);
  } finally {
    await runtime.stop();
  }
});

test("legacy runtime exposes and reports its configured connection identity", async () => {
  const events: Array<{ event: unknown; connectionId: string }> = [];
  const errors: Array<{ error: unknown; connectionId: string }> = [];
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    identity: { id: "remote-dev", label: "Remote Dev", source: "test" },
    config: {
      socketPath: "/tmp/m3-runtime-control.sock",
      clientSocketPath: "/tmp/m3-runtime-client.sock",
      sshHost: undefined,
      session: undefined,
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => true,
    clientLabel: () => "browser",
    markRpcError: () => undefined,
    onEvent: (event, identity) => {
      events.push({ event, connectionId: identity.id });
    },
    onError: (error, identity) => {
      errors.push({ error, connectionId: identity.id });
    },
  });

  const event = { event: "workspace.updated", data: { workspace_id: "same" } };
  const error = new Error("downstream failed");
  runtime.herdr.emit("event", event);
  runtime.herdr.emit("error", error);

  expect(runtime.identity).toEqual({
    id: "remote-dev",
    label: "Remote Dev",
    source: "test",
  });
  expect(events).toEqual([{ event, connectionId: "remote-dev" }]);
  expect(errors).toEqual([{ error, connectionId: "remote-dev" }]);
  const stopping = runtime.stop();
  runtime.herdr.emit("event", {
    event: "pane.agent_status_changed",
    data: {
      pane_id: "w1:p1",
      workspace_id: "w1",
      agent_status: "working",
    },
  });
  await stopping;
  expect(events).toEqual([{ event, connectionId: "remote-dev" }]);
});

test.each([
  "success",
  "windows",
  "non-git",
  "capture-refused",
  "completion-failed",
])(
  "runtime publishes step completion independently of snapshot outcome: %s",
  async (outcome) => {
    const tree = "a".repeat(40);
    let snapshots = 0;
    const completionGate = Promise.withResolvers<void>();
    const warnings: string[] = [];
    const baselines = createLastStepBaselineStore({
      shQuote: (value) => `'${value}'`,
      runProcessWithCodeTimeout: async () => {
        snapshots += 1;
        if (snapshots === 2) await completionGate.promise;
        if (
          outcome === "capture-refused" ||
          (outcome === "completion-failed" && snapshots === 2)
        ) {
          throw new Error("snapshot unavailable");
        }
        return { code: 0, stdout: `${tree}\n`, stderr: "" };
      },
    });
    const completions: Array<{ workspaceId: string; connectionId: string }> =
      [];
    const runtime = createLegacyConnectionRuntime({
      clock: systemClock,
      scheduler: systemScheduler,
      runtimeStatus: memoryRuntimeStatus(),
      settings,
      identity: { id: "remote", label: "Remote", source: "test" },
      config: {
        socketPath: "/tmp/unused-step-completion-control.sock",
        clientSocketPath: "/tmp/unused-step-completion-client.sock",
        hasExplicitSocketPath: true,
        hasExplicitClientSocketPath: true,
        remotePlatform: outcome === "windows" ? "windows" : undefined,
      },
      safeSend: () => true,
      clientLabel: () => "browser",
      markRpcError: () => undefined,
      logger: {
        ...silentLogger,
        warn: (message) => warnings.push(message),
      },
      onEvent: (event, identity) => {
        const message = event as {
          event: string;
          data: { workspace_id: string };
        };
        if (message.event === "workspace.last_step_completed")
          completions.push({
            workspaceId: message.data.workspace_id,
            connectionId: identity.id,
          });
      },
      lastStepBaselines: baselines,
      resolveLastStepWorkspaceGitRoot: async () => {
        if (outcome === "non-git") throw new Error("not a Git repository");
        return "/repo";
      },
      lastStepTransitionDebounceMs: 0,
    });
    const emitStatus = async (agent_status: string) => {
      runtime.herdr.emit("event", {
        event: "pane.agent_status_changed",
        data: { pane_id: "w1:p1", workspace_id: "w1", agent_status },
      });
      await new Promise<void>((resolve) => setImmediate(resolve));
    };
    try {
      await emitStatus("idle");
      await emitStatus("working");
      expect(completions).toEqual([]);
      await emitStatus("idle");
      if (outcome === "success" || outcome === "completion-failed")
        expect(completions).toEqual([]);
      completionGate.resolve();
      await emitStatus("idle");
      expect(completions).toEqual([
        { workspaceId: "w1", connectionId: "remote" },
      ]);
      expect(await baselines.resolveCompleted("w1", "/repo")).toEqual(
        outcome === "success" ? { baseline: tree, current: tree } : undefined,
      );
      expect(snapshots).toBe(
        outcome === "windows" || outcome === "non-git"
          ? 0
          : outcome === "capture-refused"
            ? 1
            : 2,
      );
      expect(warnings).toEqual(
        outcome === "success" || outcome === "windows"
          ? []
          : [
              outcome === "completion-failed"
                ? "last-step completion failed"
                : "last-step baseline failed",
            ],
      );
    } finally {
      completionGate.resolve();
      await runtime.stop();
    }
  },
);

test("runtime stop drains an in-flight completion and suppresses publication", async () => {
  const tree = "a".repeat(40);
  let snapshotCall = 0;
  let releaseCompletion: () => void = () => undefined;
  let signalCompletion: () => void = () => undefined;
  const completionStarted = new Promise<void>((resolve) => {
    signalCompletion = resolve;
  });
  const completionGate = new Promise<void>((resolve) => {
    releaseCompletion = resolve;
  });
  const baselines = createLastStepBaselineStore({
    shQuote: (value) => `'${value}'`,
    runProcessWithCodeTimeout: async () => {
      snapshotCall += 1;
      if (snapshotCall === 2) {
        signalCompletion();
        await completionGate;
      }
      return { code: 0, stdout: `${tree}\n`, stderr: "" };
    },
  });
  const events: unknown[] = [];
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    config: {
      socketPath: "/tmp/m3-runtime-stop-control.sock",
      clientSocketPath: "/tmp/m3-runtime-stop-client.sock",
      sshHost: undefined,
      session: undefined,
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => true,
    clientLabel: () => "browser",
    markRpcError: () => undefined,
    onEvent: (event) => events.push(event),
    lastStepBaselines: baselines,
    resolveLastStepWorkspaceGitRoot: async () => "/repo",
    lastStepTransitionDebounceMs: 0,
  });

  runtime.herdr.emit("event", {
    event: "pane.agent_status_changed",
    data: {
      pane_id: "w1:p1",
      workspace_id: "w1",
      agent_status: "working",
    },
  });
  for (let index = 0; index < 6; index += 1) await Promise.resolve();
  runtime.herdr.emit("event", {
    event: "pane.agent_status_changed",
    data: {
      pane_id: "w1:p1",
      workspace_id: "w1",
      agent_status: "idle",
    },
  });
  await completionStarted;

  let stopped = false;
  const stopping = runtime.stop().then(() => {
    stopped = true;
  });
  await Promise.resolve();
  expect(stopped).toBe(false);
  releaseCompletion();
  await stopping;

  expect(
    events.some(
      (event) =>
        (event as { event?: unknown }).event ===
        "workspace.last_step_completed",
    ),
  ).toBe(false);
  await expect(
    baselines.captureWorkspace("w1", async () => "/repo"),
  ).rejects.toMatchObject({ code: "LAST_STEP_STORE_DISPOSED" });
});

test("runtime pushes git status under its identity and stops reading once stopped", async () => {
  const branchReply = (branch: string) => ({
    code: 0,
    stdout: `## ${branch}\n`,
    stderr: "",
  });
  const runs: Array<
    PromiseWithResolvers<{ code: number; stdout: string; stderr: string }>
  > = [];
  const events: Array<{ event: unknown; connectionId: string }> = [];
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    identity: { id: "remote-dev", label: "Remote Dev", source: "test" },
    connectionGeneration: 3,
    config: {
      socketPath: "/tmp/m3-runtime-git-control.sock",
      clientSocketPath: "/tmp/m3-runtime-git-client.sock",
      sshHost: undefined,
      session: undefined,
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => true,
    clientLabel: () => "browser",
    markRpcError: () => undefined,
    onEvent: (event, identity) => {
      events.push({ event, connectionId: identity.id });
    },
    runGitStatusProcess: () => {
      const run = Promise.withResolvers<{
        code: number;
        stdout: string;
        stderr: string;
      }>();
      // The first read answers at once, within the first list's cold budget.
      if (runs.length === 0) run.resolve(branchReply("main"));
      runs.push(run);
      return run.promise;
    },
  });
  const listed = await runtime.status.enrichWorkspacesWithGitStatus({
    workspaces: [
      {
        workspace_id: "w1",
        worktree: { repo_key: "repo", repo_root: "/a", checkout_path: "/a" },
      },
    ],
  });
  expect(runs).toHaveLength(1);
  expect(
    (listed as { workspaces: Array<{ worktree: { git_status?: unknown } }> })
      .workspaces[0].worktree.git_status,
  ).toMatchObject({ branch: "main" });
  await runtime.status.gitStatusRefreshSettled();

  expect(events).toHaveLength(1);
  expect(events[0].connectionId).toBe("remote-dev");
  expect(
    JSON.parse(serializeHerdrEventEnvelope("remote-dev", events[0].event, 3)),
  ).toEqual({
    connection_id: "remote-dev",
    connection_generation: 3,
    event: "workspace.git_status",
    data: {
      type: "workspace.git_status",
      statuses: [
        {
          checkout_path: "/a",
          git_status: expect.objectContaining({ branch: "main", dirty: false }),
        },
      ],
    },
  });

  // A read in flight at stop neither publishes nor schedules another.
  runtime.status.invalidateGitStatus("/a");
  expect(runs).toHaveLength(2);
  const stopping = runtime.stop();
  runs[1].resolve(branchReply("topic"));
  await runtime.status.gitStatusRefreshSettled();
  await stopping;
  runtime.status.invalidateGitStatus("/a");
  runtime.status.invalidateWorkspaceGitStatus("w1");
  expect(runs).toHaveLength(2);
  expect(events).toHaveLength(1);
});

test("layout subscription ACK and reconnect request browser reconciliation", async () => {
  const events: unknown[] = [];
  const subscriptions: Array<{ ack: () => void; close: () => void }> = [];
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    config: {
      socketPath: "/tmp/unused-layout-contract-control.sock",
      clientSocketPath: "/tmp/unused-layout-contract-client.sock",
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => true,
    clientLabel: () => "test",
    markRpcError: () => undefined,
    onEvent: (event) => events.push(event),
  });
  // No real sockets, settings-driven git operations, or pane processes.
  runtime.workspaceAutoSync.start = () => undefined;
  runtime.herdr.call = async (method) =>
    method === "ping" ? { protocol: 22 } : { panes: [] };
  runtime.herdr.subscribe = (types) => {
    expect(types).toContain("layout.updated");
    expect(types).toContain("pane.updated");
    // Herdr with tab.move also reports tab order changes.
    expect(types).toContain("tab.moved");
    let ack!: () => void;
    let close!: () => void;
    const ready = new Promise<void>((resolve) => {
      ack = resolve;
    });
    const closed = new Promise<void>((resolve) => {
      close = resolve;
    });
    subscriptions.push({ ack, close });
    return { ready, closed, close };
  };
  try {
    runtime.startBackground();
    // The event list waits for Herdr's protocol, so subscribing is async.
    const started = Date.now() + 3000;
    while (subscriptions.length < 1 && Date.now() < started)
      await new Promise<void>((resolve) => setImmediate(resolve));
    expect(subscriptions).toHaveLength(1);
    expect(events).toEqual([]); // No snapshot invalidation before the ACK.
    subscriptions[0]!.ack();
    for (let i = 0; i < 3000 && events.length < 1; i++)
      await new Promise<void>((resolve) => setImmediate(resolve));
    expect(events).toEqual([{ event: "session.resync_required", data: {} }]);
    // Subscription name is dotted; tagged event envelopes use snake_case.
    const layout = {
      event: "layout_updated",
      data: { layout: { tab_id: "tab_1" } },
    };
    runtime.herdr.emit("event", layout);
    expect(events.at(-1)).toEqual(layout);
    subscriptions[0]!.close();
    const deadline = Date.now() + 3000;
    while (subscriptions.length < 2 && Date.now() < deadline)
      await new Promise<void>((resolve) => setImmediate(resolve));
    expect(subscriptions).toHaveLength(2);
    expect(events).toHaveLength(3);
    expect(events.at(-1)).toEqual({
      event: "session.subscription_closed",
      data: {},
    });
    subscriptions[1]!.ack();
    for (let i = 0; i < 3000 && events.length < 4; i++)
      await new Promise<void>((resolve) => setImmediate(resolve));
    expect(events.at(-1)).toEqual({
      event: "session.resync_required",
      data: {},
    });
    expect(events).toHaveLength(4);
  } finally {
    await runtime.stop();
  }
});

test("Herdr without tab.move is not asked for tab.moved, which it would refuse", async () => {
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    config: {
      socketPath: "/tmp/unused-old-herdr-control.sock",
      clientSocketPath: "/tmp/unused-old-herdr-client.sock",
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => true,
    clientLabel: () => "test",
    markRpcError: () => undefined,
    onEvent: () => undefined,
  });
  runtime.workspaceAutoSync.start = () => undefined;
  runtime.herdr.call = async (method) =>
    method === "ping" ? { protocol: 15 } : { panes: [] };
  const subscribed: string[][] = [];
  runtime.herdr.subscribe = (types) => {
    subscribed.push(types.map(String));
    return {
      ready: new Promise<void>(() => undefined),
      closed: new Promise<void>(() => undefined),
      close: () => undefined,
    };
  };
  try {
    runtime.startBackground();
    const deadline = Date.now() + 3000;
    while (subscribed.length < 1 && Date.now() < deadline)
      await new Promise<void>((resolve) => setImmediate(resolve));
    expect(subscribed[0]).toContain("tab.renamed");
    expect(subscribed[0]).not.toContain("tab.moved");
  } finally {
    await runtime.stop();
  }
});

test("a failed tab.move probe retries instead of dropping tab.moved", async () => {
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    config: {
      socketPath: "/tmp/unused-probe-retry-control.sock",
      clientSocketPath: "/tmp/unused-probe-retry-client.sock",
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => true,
    clientLabel: () => "test",
    markRpcError: () => undefined,
    onEvent: () => undefined,
  });
  runtime.workspaceAutoSync.start = () => undefined;
  let pings = 0;
  runtime.herdr.call = async (method) => {
    if (method !== "ping") return { panes: [] };
    pings += 1;
    if (pings === 1) throw new Error("socket briefly unavailable");
    return { protocol: 22 };
  };
  const subscribed: string[][] = [];
  runtime.herdr.subscribe = (types) => {
    subscribed.push(types.map(String));
    return {
      ready: new Promise<void>(() => undefined),
      closed: new Promise<void>(() => undefined),
      close: () => undefined,
    };
  };
  try {
    runtime.startBackground();
    const deadline = Date.now() + 5000;
    while (subscribed.length < 1 && Date.now() < deadline)
      await new Promise<void>((resolve) => setImmediate(resolve));
    expect(pings).toBeGreaterThanOrEqual(2);
    expect(subscribed).toHaveLength(1);
    expect(subscribed[0]).toContain("tab.moved");
  } finally {
    await runtime.stop();
  }
});

test("herdr notification source relays SemanticNotification and silences the status tracker", async () => {
  const { BinReader, BinWriter, encodeFrame } = await import(
    "../terminal/bincode"
  );
  const net = await import("node:net");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const control = (kind: string, data: unknown) => {
    const w = new BinWriter();
    w.variant(20);
    w.string(kind);
    w.string(JSON.stringify(data));
    return encodeFrame(w.toBuffer());
  };
  const notification = (unknownSender = false) => {
    const w = new BinWriter();
    w.variant(14);
    w.variant(unknownSender ? 3 : 1); // Custom or Finished
    w.string(unknownSender ? "Review ready" : "claude finished");
    w.option(unknownSender ? null : "cvision", (v) => w.string(v));
    w.option(unknownSender ? null : 0, (v) => w.variant(v)); // Done
    w.option(unknownSender ? null : "claude", (v) => w.string(v));
    w.option(unknownSender ? null : "w1", (v) => w.string(v));
    w.option(unknownSender ? null : "w1:t1", (v) => w.string(v));
    w.option(unknownSender ? null : "w1:p1", (v) => w.string(v));
    w.option(null, () => undefined);
    return encodeFrame(w.toBuffer());
  };
  const hello = Promise.withResolvers<Record<string, unknown>>();
  const clientSocketPath = join(
    tmpdir(),
    `herdr-world-notify-${process.pid}-${crypto.randomUUID()}.sock`,
  );
  const sockets = new Set<import("node:net").Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.once("data", (chunk) => {
      const reader = new BinReader(Buffer.from(chunk).subarray(4));
      reader.variant();
      reader.string();
      hello.resolve(JSON.parse(reader.string()));
      socket.write(
        control("endpoint.welcome.v1", {
          generation: 1,
          server_version: "0.9.1",
          snapshot_codec: "shell.snapshot.v1",
          surface_codec: "shell.surface.v1",
          input_codec: "shell.input.semantic.v1",
          blob_codec: "shell.blob.v1",
          methods: [],
          capabilities: [],
        }),
      );
      socket.write(
        control("shell.snapshot.v1", { boot_id: "boot-1", revision: 1 }),
      );
      socket.write(notification());
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(clientSocketPath, resolve),
  );
  const taskEvents: unknown[] = [];
  const browserEvents: unknown[] = [];
  const relayed = Promise.withResolvers<void>();
  const customRelayed = Promise.withResolvers<Record<string, unknown>>();
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    identity: { id: "local", label: "Local", source: "test" },
    config: {
      socketPath: join(tmpdir(), "herdr-world-notify-control-missing.sock"),
      clientSocketPath,
      sshHost: undefined,
      session: undefined,
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    taskNotificationSource: "herdr",
    safeSend: () => true,
    clientLabel: () => "browser",
    markRpcError: () => undefined,
    onEvent: (event) => {
      browserEvents.push(event);
      const data = (event as { data?: Record<string, unknown> }).data;
      if (data?.title === "Review ready") customRelayed.resolve(data);
      if (
        (event as { event?: string }).event === "herdr-world.task_notification"
      )
        relayed.resolve();
    },
    onTaskEvent: (event) => taskEvents.push(event),
  });
  runtime.workspaceAutoSync.start = () => {};
  runtime.herdr.ping = async () => ({ version: "0.9.1", protocol: 22 });
  runtime.herdr.call = async () => ({ panes: [] });
  runtime.herdr.subscribe = () => {
    const closed = Promise.withResolvers<void>();
    return {
      ready: Promise.resolve(),
      closed: closed.promise,
      close: () => closed.resolve(),
    };
  };
  try {
    expect(runtime.taskNotificationSource).toBe("herdr");
    runtime.startBackground();
    expect((await hello.promise).surface_active).toBe(false);
    await relayed.promise;
    expect(taskEvents).toEqual([
      {
        kind: "completed",
        agent: "claude",
        sender: { known: true, agent: "claude" },
        title: "claude finished",
        body: "cvision",
        workspaceId: "w1",
        tabId: "w1:t1",
        paneId: "w1:p1",
      },
    ]);
    expect(browserEvents).toContainEqual({
      event: "herdr-world.task_notification",
      data: {
        type: "herdr-world.task_notification",
        kind: "completed",
        agent: "claude",
        sender: { known: true, agent: "claude" },
        title: "claude finished",
        body: "cvision",
        workspace_id: "w1",
        tab_id: "w1:t1",
        pane_id: "w1:p1",
        session_identity_unavailable: true,
      },
    });
    // Status transitions no longer produce a second notification.
    for (const agent_status of ["working", "idle"]) {
      runtime.herdr.emit("event", {
        event: "pane.agent_status_changed",
        data: { pane_id: "w1:p1", workspace_id: "w1", agent_status },
      });
    }
    expect(taskEvents).toHaveLength(1);
    for (const socket of sockets) socket.write(notification(true));
    const data = await customRelayed.promise;
    expect(data.sender).toEqual({ known: false });
    const parsed = parseHerdrTaskNotification(data)!;
    expect(parsed.sender).toEqual({ known: false });
    const center = createChimeCenter({
      now: () => 0,
      document: () => null,
      profiles: () => ({ town_master: null, agents: [] }),
      device: () => ({ on: false, volume: 0.5 }),
      ready: () => false,
      play: () => false,
      setTimer: () => {},
    });
    expect(
      center.announce({
        kind: parsed.kind,
        connectionId: "local",
        terminalId: null,
        agent: parsed.agentKnown ? parsed.agent : null,
        detail: parsed.title,
      }).message,
    ).toBe("For you · sender unknown: Review ready");
  } finally {
    await runtime.stop();
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("herdr notification source falls back to agent status on legacy Herdr", async () => {
  const taskEvents: unknown[] = [];
  const browserEvents: Array<{ event?: string; data?: unknown }> = [];
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    identity: { id: "legacy", label: "Legacy", source: "test" },
    config: {
      socketPath: "/tmp/herdr-world-legacy-notify-control.sock",
      clientSocketPath: "/tmp/herdr-world-legacy-notify-client.sock",
      sshHost: undefined,
      session: undefined,
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    taskNotificationSource: "herdr",
    safeSend: () => true,
    clientLabel: () => "browser",
    markRpcError: () => undefined,
    onEvent: (event) => browserEvents.push(event as never),
    onTaskEvent: (event) => taskEvents.push(event),
  });
  runtime.workspaceAutoSync.start = () => {};
  let pings = 0;
  runtime.herdr.ping = async () => {
    pings++;
    return { version: "0.8.2", protocol: 20 };
  };
  runtime.herdr.call = async (method: string) =>
    method === "workspace.get"
      ? { workspace: { label: "Agents" } }
      : method === "tab.list"
        ? { tabs: [{ tab_id: "w1:t1", workspace_id: "w1", label: "Peter" }] }
        : { panes: [] };
  let subscribed = 0;
  runtime.herdr.subscribe = () => {
    subscribed++;
    const closed = Promise.withResolvers<void>();
    return {
      ready: Promise.resolve(),
      closed: closed.promise,
      close: () => closed.resolve(),
    };
  };
  try {
    runtime.startBackground();
    for (let i = 0; i < 3000 && (pings === 0 || subscribed === 0); i++)
      await new Promise<void>((resolve) => setImmediate(resolve));
    for (const agent_status of ["working", "blocked"]) {
      runtime.herdr.emit("event", {
        event: "pane.agent_status_changed",
        data: {
          pane_id: "w1:p1",
          workspace_id: "w1",
          tab_id: "w1:t1",
          agent: "codex",
          agent_status,
        },
      });
    }
    // Labels are resolved asynchronously before publishing.
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(taskEvents).toEqual([
      {
        kind: "blocked",
        workspaceId: "w1",
        paneId: "w1:p1",
        tabId: "w1:t1",
        agent: "codex",
        sender: { known: true, agent: "codex" },
        workspaceLabel: "Agents",
        tabLabel: "Peter",
      },
    ]);
    expect(
      browserEvents.filter(
        (event) => event.event === "herdr-world.task_notification",
      ),
    ).toEqual([
      {
        event: "herdr-world.task_notification",
        data: {
          type: "herdr-world.task_notification",
          kind: "blocked",
          agent: "codex",
          sender: { known: true, agent: "codex" },
          title: "Agent needs input",
          body: "Agents \u00b7 Peter",
          workspace_id: "w1",
          tab_id: "w1:t1",
          pane_id: "w1:p1",
          session_identity_unavailable: true,
        },
      },
    ]);
  } finally {
    await runtime.stop();
  }
});

test("Windows runtimes refuse Unix-only helper groups", async () => {
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    config: {
      socketPath: "/tmp/m3-runtime-windows-control.sock",
      clientSocketPath: "/tmp/m3-runtime-windows-client.sock",
      sshHost: "windows-host",
      session: undefined,
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
      remotePlatform: "windows",
    },
    safeSend: () => true,
    clientLabel: () => "browser",
    markRpcError: () => undefined,
    onEvent: () => undefined,
  });
  try {
    for (const call of [
      () => runtime.files.resolveWorkspaceGitRoot({ workspace_id: "w1" }),
      () => runtime.files.readGitDiffSummary({ workspace_id: "w1" }),
      () => runtime.worktreeHooks.readWorktreeHooks("/repo"),
      () => runtime.agentSessions.readHistory({ pane_id: "w1:p1" }),
    ])
      expect(call).toThrow("unavailable on Windows");
  } finally {
    await runtime.stop();
  }
});

test("legacy runtime exposes tabAutoRenamer for automatic tab renaming", async () => {
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    config: {
      socketPath: "/tmp/m3-runtime-autorename-control.sock",
      clientSocketPath: "/tmp/m3-runtime-autorename-client.sock",
      sshHost: undefined,
      session: undefined,
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => true,
    clientLabel: () => "browser",
    markRpcError: () => undefined,
    onEvent: () => undefined,
  });
  try {
    expect(runtime.tabAutoRenamer).toBeDefined();
    expect(runtime.tabAutoRenamer.isManuallyRenamed("tab-1")).toBe(false);
    runtime.tabAutoRenamer.markManualRename("tab-1");
    expect(runtime.tabAutoRenamer.isManuallyRenamed("tab-1")).toBe(true);
  } finally {
    await runtime.stop();
  }
});

test("a refused event stream is reported as the runtime's transport lost (#1919)", async () => {
  const lost = Promise.withResolvers<Error>();
  const runtime = createLegacyConnectionRuntime({
    clock: systemClock,
    scheduler: systemScheduler,
    runtimeStatus: memoryRuntimeStatus(),
    settings,
    config: {
      socketPath: "/tmp/herdr-world-lost-control.sock",
      clientSocketPath: "/tmp/herdr-world-lost-client.sock",
      hasExplicitSocketPath: true,
      hasExplicitClientSocketPath: true,
    },
    safeSend: () => true,
    clientLabel: () => "test",
    markRpcError: () => undefined,
    onEvent: () => undefined,
    onTransportLost: (error) => lost.resolve(error),
  });
  runtime.workspaceAutoSync.start = () => undefined;
  runtime.herdr.ping = async () => ({ version: "0.9.1", protocol: 22 });
  runtime.herdr.call = async () => ({ panes: [] });
  const refused = Object.assign(new Error("connect ECONNREFUSED synthetic"), {
    code: "ECONNREFUSED",
  });
  runtime.herdr.subscribe = () => ({
    ready: Promise.reject(refused),
    closed: Promise.resolve(),
    close: () => undefined,
  });
  try {
    runtime.startBackground();
    expect(await lost.promise).toBe(refused);
  } finally {
    await runtime.stop();
  }
});
