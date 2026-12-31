import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStorage } from "./storage";
import { startTestService } from "./testing/services";
import {
  AcquisitionClock,
  AcquisitionHost,
} from "./testing/shared-acquisition-runtime";
import {
  guard,
  SocketBrowser,
  StoreBrowser,
} from "./testing/composed-acquisition-clients";
import { sortAgentPanes } from "../../../web/src/agentOrder";
import { deskSessionFingerprint } from "../world/desk-observation";
import {
  agentPane,
  gitStatus,
  layoutFor,
} from "../../../web/src/store/testing/syntheticHosts";
import { configureServerLogger } from "../utils/logger";
import { STORAGE_BOUNDS } from "../storage/world-protocol";

/** Runtime reads; Spaces makes none, World reads every host. */
const focused = new Set([
  "workspace.list",
  "tab.list",
  "pane.list",
  "agent.list",
  "pane.layout",
]);
const observations = (state: any, since: number, owner?: string) =>
  state.requests
    .slice(since)
    .filter(
      (request: any) =>
        focused.has(request.method) &&
        (owner === undefined || request.connection_id === owner),
    );

test("composed World publication: real Bridge/store and second socket over two runtimes", async () => {
  configureServerLogger("error");
  const top = mkdtempSync(join(tmpdir(), "world-shared-acquisition-")),
    root = join(top, "data");
  mkdirSync(root, { mode: 0o700 });
  const hosts = new Map(
    ["alpha", "beta"].map((id) => [id, new AcquisitionHost(id)]),
  );
  const alpha = hosts.get("alpha")!,
    beta = hosts.get("beta")!;
  const profiles = [...hosts.keys()].map((id) => ({
    id,
    label: id,
    type: "local",
    control_socket_path: join(top, `${id}-control.sock`),
    client_socket_path: join(top, `${id}-render.sock`),
    auto_connect: true,
  }));
  writeFileSync(
    join(root, "connections.json"),
    JSON.stringify({ version: 2, default_connection_id: "alpha", profiles }),
    { mode: 0o600 },
  );
  const clock = new AcquisitionClock();
  // Every await on the service or its scheduler is guarded, so a stall names
  // its step instead of reaching the test timeout.
  const advance = (ms: number) =>
    guard(clock.advance(ms), `scheduler advance ${ms} ms to ${clock.now} ms`);
  // World commits each complete listing's agents through the store's writer,
  // whose batches flush after STORAGE_BOUNDS.delayMs on this scheduler, and
  // publishes a revision when a record changed. Track those commits so the
  // test can let the ones a read started finish.
  const agentCommits = new Set<Promise<unknown>>();
  const started = await startTestService(
    root,
    {
      password: undefined,
      authRequired: false,
      taskNotificationSource: "status",
      hasExplicitSocketPath: false,
      hasExplicitClientSocketPath: false,
    },
    {},
    {
      clock: { now: () => 1000000 + clock.now, monotonic: () => clock.now },
      scheduler: clock,
      adapters: {
        herdr: {
          createRuntime: (options) =>
            hosts.get(options.identity!.id)!.runtime(options),
        },
      },
      storage: async (paths, ports) => {
        const storage = await openStorage(paths, ports);
        const agents = storage.agents!;
        const observe = agents.observe.bind(agents);
        agents.observe = (adapter, observation) => {
          const commit = observe(adapter, observation);
          agentCommits.add(commit);
          const done = () => agentCommits.delete(commit);
          void commit.then(done, done);
          return commit;
        };
        return storage;
      },
    },
  );
  /**
   * Every agent-record commit and terminal-settings observation a host read
   * started has finished, and every revision they published has reached the
   * second browser. A commit waits for the writer's flush on this clock,
   * and World's agent records take the next queued listing as soon as one
   * commit ends: run each flush as it is scheduled until none is left.
   */
  const startedObservationsSettled = async () => {
    for (let commits = [...agentCommits]; commits.length; ) {
      if (clock.dueWithin(STORAGE_BOUNDS.delayMs))
        await advance(STORAGE_BOUNDS.delayMs);
      else
        await guard(
          Promise.race([Promise.allSettled(commits), clock.scheduled()]),
          "agent records committed",
        );
      commits = [...agentCommits];
    }
    // Answered once terminal settings settle; this socket's earlier
    // announcements arrive before the reply.
    await second!.call("world.profiles.get", {});
  };
  const browser = new StoreBrowser();
  let browserClosed = false;
  let second: SocketBrowser | undefined;
  let unblock: (() => void) | undefined, observing: Promise<void> | undefined;
  const owner = (id: string) => ({
    connection_id: id,
    connection_generation:
      hosts.get(id)!.instances[hosts.get(id)!.instances.length - 1]!
        .connectionGeneration!,
  });
  const wait = (path: (string | number)[], value: unknown) =>
    browser.command("wait", { path, value });
  try {
    await guard(started.connected, "service connected");
    let state = await browser
      .command("boot", { base: started.base })
      .catch(async (error) => {
        const current = await browser.command("snapshot");
        console.info(
          "Composed bootstrap",
          JSON.stringify({
            status: current.state.status,
            connections: current.state.connections.map((owner: any) => ({
              id: owner.id,
              state: owner.state,
              generation: owner.generation,
            })),
            active: current.state.activeConnectionId,
            panes: current.alpha.panes.length,
            requests: current.requests.map((request: any) => [
              request.method,
              request.connection_id,
            ]),
          }),
        );
        throw error;
      });
    expect(state.state.activeConnectionId).toBe("alpha");
    expect(state.alpha.panes[1].last_activity_at).toBe(1000);
    const idleFirst = (value: any) =>
      sortAgentPanes(
        value.alpha.panes.filter(
          (pane: any) => pane.agent && pane.agent_status === "idle",
        ),
        [],
        "attention",
      )[0]!.pane_id;
    expect(idleFirst(state)).toBe("p-alpha-b");
    expect(state.beta.panes).toHaveLength(5);
    expect(state.state.bridgeStatus.clients).toBe(1);
    second = new SocketBrowser(started.base);
    expect((await second.hello).capabilities.world_shared_acquisition).toBe(
      true,
    );
    await wait(["state", "bridgeStatus", "clients"], 2);
    const announcements = (from: number) =>
      second!.controls
        .slice(from)
        .filter((frame) => frame.type === "world_invalidated");
    const announced = () =>
      second!.next((frame) => frame.type === "world_invalidated");

    // Both browsers show one publication: every host with its navigation and
    // the active tab's geometry, read by World, never by a browser.
    const published = (
      (await second.call("world.snapshot", {})).connections as any[]
    ).find((host) => host.connection_id === "alpha");
    expect(state.alpha.layout).not.toBeNull();
    expect(
      published.snapshot.layouts.find(
        (layout: any) => layout.tab_id === state.alpha.layout.tab_id,
      ),
    ).toEqual(state.alpha.layout);

    // While browsers are connected, World re-reads its hosts: one physical
    // activity read per host however many browsers read, and nothing is
    // announced when nothing changed.
    // What the hosts' first reads started waits for the store's flush on this
    // clock; the next advance would publish it here. It belongs to the start,
    // not to a re-read, so it settles first.
    await startedObservationsSettled();
    const stats = [alpha.stats, beta.stats];
    const since = state.requests.length,
      frames = second.controls.length;
    await advance(5000);
    await second.call("world.snapshot", {});
    state = await browser.command("refresh", { id: "alpha" });
    expect([alpha.stats - stats[0]!, beta.stats - stats[1]!]).toEqual([1, 1]);
    expect(announcements(frames)).toEqual([]);
    expect(observations(state, since)).toEqual([]);

    // Session-file activity has no runtime event: World's read finds it,
    // announces one revision, and a browser's next read shows it.
    const activity = announced();
    alpha.model.activity.set("p-alpha-a", 3500);
    const activityStats = alpha.stats;
    await advance(5000);
    await activity;
    state = await browser.command("refresh", { id: "alpha" });
    expect(state.alpha.panes[1].last_activity_at).toBe(3500);
    expect(alpha.stats - activityStats).toBe(1);
    expect(idleFirst(state)).toBe("p-alpha-a");
    expect(observations(state, since)).toEqual([]);

    const idleAt = state.requests.length;
    state = await browser.command("advance", { ms: 60000 });
    expect(observations(state, idleAt)).toEqual([]);

    // Terminal output alone changes no published fact.
    Object.assign(alpha.pane("shell"), { scroll: { offset: 12 } });
    const outputFrames = second.controls.length;
    await advance(5000);
    expect(announcements(outputFrames)).toEqual([]);

    // Git status and endpoint availability change without an event; World's
    // read announces them and Spaces shows them.
    alpha.model.workspaces[0]!.worktree!.git_status = gitStatus(
      "feature",
      true,
    );
    alpha.model.endpointAvailability["term-alpha-b"] = {
      methods: ["pane.scroll"],
      capabilities: [],
    };
    const quiet = announced();
    await advance(5000);
    await quiet;
    state = await browser.command("refresh", { id: "alpha" });
    expect(state.alpha.workspaces[0].worktree.git_status.branch).toBe(
      "feature",
    );
    expect(state.alpha.endpointAvailability["term-alpha-b"].methods).toEqual([
      "pane.scroll",
    ]);

    // Real forwarded events keep status, inactive navigation and completions.
    state = await browser.command("navigation", {
      pane: "p-alpha-a",
      workspace: "w-alpha",
    });
    const navigation = (value: any) => ({
      active: value.state.activeConnectionId,
      selected: value.state.selectedPaneId,
      pending: value.state.pendingFocusWorkspaceId,
      layout: value.state.layout,
    });
    const beforeNavigation = navigation(state);
    beta.pane("status").agent_status = "working";
    beta.emit("pane.agent_status_changed", {
      pane_id: "p-beta-status",
      workspace_id: "w-beta",
      agent_status: "working",
    });
    await browser.command("flush");
    state = await wait(["beta", "panes", 3, "agent_status"], "working");
    expect(navigation(state)).toEqual(beforeNavigation);
    for (const pane of beta.model.panes)
      pane.focused = pane.pane_id === "p-beta-a";
    beta.model.layouts.set(
      "t-beta",
      layoutFor("beta", "t-beta", beta.model.panes, 80),
    );
    beta.emit("pane.focused", { pane_id: "p-beta-a", workspace_id: "w-beta" });
    await browser.command("flush");
    await wait(["beta", "panes", 1, "focused"], true);
    state = await browser.command("refresh", { id: "beta" });
    expect(navigation(state)).toEqual(beforeNavigation);

    beta.pane("task").agent_status = "idle";
    beta.emit("pane.agent_status_changed", {
      pane_id: "p-beta-task",
      workspace_id: "w-beta",
      agent_status: "idle",
    });
    await browser.command("flush");
    state = await wait(["completions", "beta"], 1);
    beta.emit("pane.updated", { pane: beta.pane("a") });
    await browser.command("flush");
    state = await browser.command("refresh", { id: "beta" });
    expect(state.completions.beta).toBe(1);
    const wider = layoutFor("alpha", "t-alpha", alpha.model.panes, 120);
    alpha.model.layouts.set("t-alpha", wider);
    alpha.emit("layout.updated", { layout: wider });
    await browser.command("flush");
    state = await wait(["alpha", "layout", "area", "width"], 120);

    alpha.model.workspaces[0]!.label = "After resynchronization";
    alpha.emit("session.resync_required", {});
    await browser.command("flush");
    state = await wait(
      ["alpha", "workspaces", 0, "label"],
      "After resynchronization",
    );

    // Browser-local attachment publication remains immediate, without a read.
    const attachmentSince = state.requests.length;
    const advertisement = { methods: ["pane.scroll"], capabilities: [] };
    state = await browser.command("attachment", {
      terminal: "term-alpha-a",
      advertisement,
    });
    expect(state.alpha.endpointAvailability["term-alpha-a"]).toEqual(
      advertisement,
    );
    expect(observations(state, attachmentSince)).toEqual([]);
    alpha.model.endpointAvailability["term-alpha-a"] = advertisement;

    // A failed World read of a host keeps what Spaces shows; World reads the
    // host again on the next request and Spaces never reads it itself.
    const shownPanes = state.alpha.panes.length,
      failedSince = state.requests.length;
    alpha.failNext.add("workspace.list");
    alpha.emit("pane.updated", { pane: alpha.pane("a") });
    await browser.command("flush");
    state = await browser.command("refresh", { id: "alpha" });
    expect(alpha.failNext.has("workspace.list")).toBe(false);
    expect(state.alpha.error).toBeNull();
    expect(state.alpha.panes).toHaveLength(shownPanes);
    expect(observations(state, failedSince)).toEqual([]);

    // A hidden page reads nothing; showing it again refreshes every host it
    // shows, the Inspector's included.
    await browser.command("visible", { visible: false });
    const hidden = await browser.command("snapshot"),
      hiddenSince = hidden.requests.length;
    beta.model.activity.set("p-beta-a", 6000);
    beta.model.workspaces[0]!.worktree!.git_status = gitStatus("shown", true);
    const changed = announced();
    await advance(5000);
    await changed;
    state = await browser.command("fence");
    expect(state.beta.panes[1].last_activity_at).not.toBe(6000);
    expect(
      state.requests
        .slice(hiddenSince)
        .filter((request: any) => request.method === "world.snapshot"),
    ).toEqual([]);
    await browser.command("visible", { visible: true });
    await wait(
      ["beta", "workspaces", 0, "worktree", "git_status", "branch"],
      "shown",
    );
    state = await wait(["beta", "panes", 1, "last_activity_at"], 6000);
    expect(state.state.activeConnectionId).toBe("alpha");

    // Catalogue/profile notices use the actual composed profile service.
    await second.call("connections.disconnect", { id: "beta" });
    await second.call("connections.update", {
      id: "beta",
      profile: { ...profiles[1], label: "Renamed beta" },
    });
    state = await wait(["state", "connections", 1, "label"], "Renamed beta");
    expect(state.state.activeConnectionId).toBe("alpha");

    // Real Desk declarations share one physical screen and receipt reading.
    const pane = alpha.pane("a");
    const target = {
      ...owner("alpha"),
      pane_id: pane.pane_id,
      session: deskSessionFingerprint(pane.agent_session),
    };
    const declaration = {
      screens: [target],
      receipts: [{ ...target, trigger: "stop-a" }],
    };
    await browser.command("call", {
      method: "world.desk.observe",
      params: declaration,
    });
    await second.call("world.desk.observe", declaration);
    const screen = second.next(
      (frame) => frame.type === "world_desk_reads" && frame.kind === "screen",
    );
    const turn = second.next(
      (frame) => frame.type === "world_desk_reads" && frame.kind === "receipt",
    );
    const storeScreen = browser.command("waitControl", {
      type: "world_desk_reads",
      kind: "screen",
    });
    // Register the worker's waiter before the service can publish the reading.
    await browser.command("fence");
    await advance(0);
    const [screenFrame, turnFrame, storeFrame] = await Promise.all([
      screen,
      turn,
      storeScreen,
    ]);
    expect(alpha.screens).toBe(1);
    expect(alpha.turns).toBe(1);
    // Host observations publish timing metadata, never full Desk receipts.
    expect(alpha.turnMetadata).toBeGreaterThan(0);
    expect(storeFrame).toEqual(screenFrame);
    expect(turnFrame.trigger).toBe("stop-a");
    await browser.command("call", {
      method: "world.desk.observe",
      params: { screens: [], receipts: [] },
    });
    const nextScreen = second.next(
      (frame) => frame.type === "world_desk_reads" && frame.kind === "screen",
    );
    // Unchanged results are suppressed, so change the source for this read.
    alpha.screenText = "changed shared screen";
    await advance(4000);
    await nextScreen;
    expect(alpha.screens).toBe(2);
    await second.call("world.desk.observe", { screens: [], receipts: [] });
    const deskReads = [alpha.screens, alpha.turns];
    await advance(4000);
    expect([alpha.screens, alpha.turns]).toEqual(deskReads);

    // Retire a generation while World's read of it is in flight, then admit
    // the replacement from the catalogue. The old read never publishes.
    const oldOwner = owner("alpha"),
      gate = Promise.withResolvers<void>(),
      arrived = Promise.withResolvers<void>();
    unblock = gate.resolve;
    alpha.pending = {
      method: "workspace.list",
      arrived: arrived.resolve,
      promise: gate.promise,
    };
    observing = clock.advance(5000);
    await guard(arrived.promise, "retired generation read started");
    await second.call("connections.disconnect", { id: "alpha" });
    const added = agentPane("alpha", "new", "codex", "idle");
    alpha.model.panes.push(added);
    alpha.pane("task").agent_status = "idle";
    await second.call("connections.connect", { id: "alpha" });
    await browser.command("flush");
    await wait(
      ["alpha", "serverRuntimeGeneration"],
      owner("alpha").connection_generation,
    );
    state = await wait(["alpha", "panes", 5, "pane_id"], added.pane_id);
    expect(state.completions.alpha).toBe(0);
    gate.resolve();
    await guard(observing, "retired generation read");
    observing = undefined;
    state = await browser.command("refresh", { id: "alpha" });
    expect(state.alpha.panes[5].pane_id).toBe(added.pane_id);
    expect(state.alpha.panes[1].last_activity_at).toBe(3500);
    // A late notice for the old generation causes no read of it.
    const staleSince = state.requests.length;
    alpha.frame({ type: "world_invalidated", ...oldOwner });
    await browser.command("flush");
    state = await browser.command("fence");
    expect(
      state.requests
        .slice(staleSince)
        .filter(
          (request: any) =>
            request.connection_generation === oldOwner.connection_generation,
        ),
    ).toEqual([]);
    // Spaces never read a runtime list; World read every host.
    expect(
      state.requests.filter((request: any) =>
        [
          "workspace.list",
          "tab.list",
          "pane.list",
          "agent.list",
          "pane.layout",
        ].includes(request.method),
      ),
    ).toEqual([]);

    // Socket cleanup updates the real count. With no browser connected,
    // World reads no host.
    await second.close();
    second = undefined;
    await wait(["state", "bridgeStatus", "clients"], 1);
    await browser.close();
    browserClosed = true;
    // The worker's close returns before World handles the socket's close;
    // World tells each runtime when its last browser has gone.
    await guard(
      Promise.all([alpha.browserClientCount(0), beta.browserClientCount(0)]),
      "World saw the last browser leave",
    );
    const released = [
      alpha.calls.length,
      beta.calls.length,
      alpha.stats,
      beta.stats,
    ];
    await advance(20000);
    expect([
      alpha.calls.length,
      beta.calls.length,
      alpha.stats,
      beta.stats,
    ]).toEqual(released);
  } catch (error) {
    // A cleanup stall below would replace this failure; name it first.
    console.error("Composed World publication failed before cleanup:", error);
    throw error;
  } finally {
    unblock?.();
    try {
      await Promise.all([
        observing && guard(observing, "retired generation read"),
        browserClosed ? undefined : browser.close(),
        second?.close(),
      ]);
    } finally {
      try {
        await guard(started.service.stop(), "service stop");
      } finally {
        rmSync(top, { recursive: true, force: true });
        configureServerLogger("info");
      }
    }
  }
}, 40000);
