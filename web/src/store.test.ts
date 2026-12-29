import { actingHost } from "./testing/actingHost";
import { describe, expect, jest, spyOn, test, afterAll } from "bun:test";
import { bridge, type ConnectionClient, UncertainRequestError } from "./api";
import {
  __storeTesting,
  operationalStore,
  activateConnectionState,
  automaticUpdateChecksEnabledFromStorage,
  bindTaskNotificationActivation,
  connectionEventIsActive,
  DEFAULT_NOTICE_AUTO_DISMISS_MS,
  emptyServerSessionState,
  healthMatchesUpdateVersion,
  type HerdrStatusUpgrade,
  herdrUpgradeMenuEntry,
  herdrUpgradeOffered,
  herdrTaskNotificationsActive,
  isTaskNotificationTarget,
  mergeConnectionCatalog,
  nextRecentPaneIds,
  noticeAutoDismissDelay,
  reconcileConnectionCatalogSessions,
  stabilizeRefreshPatch,
  type ServerSessionState,
  type State,
  store,
  summarizeDirectHookResult,
  TaskCompletionTracker,
  taskNotificationTag,
  taskNotificationTarget,
  taskNotificationTargetFromNotice,
  taskNotificationTargetIsCurrent,
  worktreeRemovalCompletionNotice,
} from "./store";
import { notifyWorldAsk } from "./store/notifications";
import { resetFocusForTests } from "./world/focus";
import { parseHerdrTaskNotification } from "./herdrTaskNotification";
import { openRoomShell } from "./world/floatShell";
import type { Pane } from "./types";
import type { WorldAgentStatus } from "../../shared/agentStatus";
import { removeTemporaryWorkspaceSafely } from "./worktreeLifecycle";
import { registerTerminalConnectionDisposer } from "./terminalConnection";
import {
  worldRuntimeStore,
  type WorldRuntimeState,
} from "./world/runtimeStore";
import { serveWorldFromRuntimeFakes } from "./store/testing/worldService";

// World reads each host on its fake runtime client, as the service does.
afterAll(serveWorldFromRuntimeFakes());

describe("upstream actions retain their World owner", () => {
  async function withOwners(
    run: (calls: Array<{ host: string; method: string }>) => Promise<void>,
  ) {
    const previous = store.get();
    const connection = bridge.connection;
    const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const values = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    });
    const calls: Array<{ host: string; method: string }> = [];
    const snapshot = partitionState();
    snapshot.tabMoveSupported = true;
    snapshot.sessionsByConnectionId.beta = {
      ...snapshot.sessionsByConnectionId.beta!,
      tabMoveSupported: true,
    };
    __storeTesting.replaceState(snapshot);
    bridge.connection = ((host = "alpha", generation = 1) => ({
      connectionId: host,
      generation: 10,
      serverRuntimeGeneration: generation,
      isCurrent: () =>
        store
          .get()
          .connections.some(
            (item) =>
              item.id === host &&
              item.generation === generation &&
              item.state === "ready",
          ),
      acceptsServerGeneration: (value: unknown) => value === generation,
      call: actingHost(async (method: string) => {
        calls.push({ host, method });
        const own = snapshot.sessionsByConnectionId[host]!;
        if (method === "workspace.list")
          return { workspaces: own.workspaces, tab_move_supported: true };
        if (method === "tab.list") return { tabs: own.tabs };
        if (method === "pane.list") return { panes: own.panes };
        return {};
      }),
    })) as typeof bridge.connection;
    try {
      await run(calls);
    } finally {
      bridge.connection = connection;
      __storeTesting.replaceState(previous);
      if (storage) Object.defineProperty(globalThis, "localStorage", storage);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  }

  // Tab order moves through World on its own connection and generation
  // (world-one-object 9.2, server/src/service/world-order.test.ts).
  test("pane movement on an inactive host never uses the focused host", async () => {
    await withOwners(async (calls) => {
      const beta = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      await beta.movePane("same-pane", "right");
      expect(calls.filter((item) => item.method === "pane.swap")).toEqual([
        { host: "beta", method: "pane.swap" },
      ]);
      expect(store.get().activeConnectionId).toBe("alpha");
    });
  });

  test("cross-tab pane moves and breakout retain an inactive host and reject its replacement", async () => {
    await withOwners(async (calls) => {
      const snapshot = store.get();
      const betaSession = snapshot.sessionsByConnectionId.beta!;
      const source = betaSession.panes[0]!;
      betaSession.panes = [
        source,
        { ...source, pane_id: "sibling" },
        { ...source, pane_id: "destination", tab_id: "other-tab" },
      ];
      __storeTesting.replaceState({
        ...snapshot,
        sessionsByConnectionId: {
          ...snapshot.sessionsByConnectionId,
          beta: { ...betaSession },
        },
      });
      const beta = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      await beta.movePaneBeside("same-pane", "destination", "left");
      expect(
        calls.filter(
          (item) => item.method === "pane.move" || item.method === "pane.swap",
        ),
      ).toEqual([
        { host: "beta", method: "pane.move" },
        { host: "beta", method: "pane.swap" },
      ]);
      calls.length = 0;
      await beta.movePaneToNewTab("same-pane");
      expect(calls.filter((item) => item.method === "pane.move")).toEqual([
        { host: "beta", method: "pane.move" },
      ]);
      calls.length = 0;
      __storeTesting.replaceState({
        ...store.get(),
        connections: store
          .get()
          .connections.map((item) =>
            item.id === "beta" ? { ...item, generation: 2 } : item,
          ),
      });
      await beta.movePaneToTab("same-pane", "other-tab");
      expect(calls).toEqual([]);
      expect(store.get().activeConnectionId).toBe("alpha");
    });
  });

  test("a pin protects only its owning host's tab and last pane", async () => {
    await withOwners(async (calls) => {
      // World publishes beta's tab pinned; alpha shows the same tab ID.
      const shown = (connectionId: string) => ({
        connectionId,
        snapshot: { workspaces: [], tabs: [{ tab_id: "same-tab" }], panes: [] },
      });
      const state = {
        status: "ready",
        connections: [shown("alpha"), shown("beta")],
        pins: { tabs: { "beta:same-tab": { rank: null } }, rooms: [] },
      } as unknown as WorldRuntimeState;
      const pinned = spyOn(worldRuntimeStore, "get").mockImplementation(
        () => state,
      );
      try {
        const beta = operationalStore({
          connectionId: "beta",
          runtimeGeneration: 1,
        });
        const alpha = operationalStore({
          connectionId: "alpha",
          runtimeGeneration: 1,
        });
        expect(beta.guardTabClose("same-tab")).toBe(false);
        expect(beta.guardPaneClose("same-pane")).toBe(false);
        expect(alpha.guardTabClose("same-tab")).toBe(true);
        await beta.closeTab("same-tab");
        await beta.closePane("same-pane");
        expect(calls).toEqual([]);
      } finally {
        pinned.mockRestore();
      }
    });
  });

  test("retiring the captured host prevents a move from falling back", async () => {
    await withOwners(async (calls) => {
      const beta = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      __storeTesting.replaceState({
        ...store.get(),
        connections: store
          .get()
          .connections.map((item) =>
            item.id === "beta" ? { ...item, generation: 2 } : item,
          ),
      });
      await beta.movePane("same-pane", "right");
      expect(calls).toEqual([]);
    });
  });
});

describe("current transport catalogue admission", () => {
  test("a failed or duplicate-ID refresh preserves the admitted catalogue", async () => {
    const previous = store.get();
    const call = bridge.call;
    try {
      __storeTesting.replaceState(partitionState());
      bridge.call = (async () => {
        throw Error("synthetic unavailable list");
      }) as typeof bridge.call;
      expect(await store.refreshConnections()).toBe(false);
      expect(store.get().catalogueReady).toBe(true);
      bridge.call = (async () => ({
        connections: [
          partitionState().connections[0],
          partitionState().connections[0],
        ],
      })) as typeof bridge.call;
      expect(await store.refreshConnections()).toBe(false);
      expect(
        store.get().connections.map((connection) => connection.id),
      ).toEqual(["alpha", "beta"]);
      expect(store.get().catalogueReady).toBe(true);
    } finally {
      bridge.call = call;
      __storeTesting.replaceState(previous);
    }
  });
  test("an old transport reply cannot admit or replace the new catalogue", async () => {
    const previous = store.get();
    const call = bridge.call;
    let epoch = bridge.connectionEpoch;
    Object.defineProperty(bridge, "connectionEpoch", {
      configurable: true,
      get: () => epoch,
    });
    const old = Promise.withResolvers<any>();
    const current = Promise.withResolvers<any>();
    let n = 0;
    bridge.call = (() =>
      ++n === 1 ? old.promise : current.promise) as typeof bridge.call;
    try {
      __storeTesting.replaceState({
        ...partitionState(),
        connections: [],
        catalogueReady: false,
      });
      const a = store.refreshConnections();
      epoch++;
      const b = store.refreshConnections();
      old.resolve({ connections: partitionState().connections });
      expect(await a).toBe(false);
      expect(store.get().catalogueReady).toBe(false);
      expect(store.get().connections).toEqual([]);
      current.resolve({ connections: [] });
      expect(await b).toBe(true);
      expect(store.get().catalogueReady).toBe(true);
      expect(store.get().connections).toEqual([]);
    } finally {
      delete (bridge as any).connectionEpoch;
      bridge.call = call;
      __storeTesting.replaceState(previous);
    }
  });
  test("reversed same-transport catalogues preserve the newest valid admission", async () => {
    const previous = store.get();
    const call = bridge.call;
    const old = Promise.withResolvers<any>();
    const current = Promise.withResolvers<any>();
    let n = 0;
    bridge.call = (() =>
      ++n === 1 ? old.promise : current.promise) as typeof bridge.call;
    try {
      __storeTesting.replaceState({
        ...partitionState(),
        catalogueReady: false,
      });
      const a = store.refreshConnections();
      const b = store.refreshConnections();
      current.resolve({ connections: partitionState().connections.slice(1) });
      await b;
      old.resolve({ connections: partitionState().connections });
      await a;
      expect(store.get().connections.map((c) => c.id)).toEqual(["beta"]);
      expect(store.get().catalogueReady).toBe(true);
    } finally {
      bridge.call = call;
      __storeTesting.replaceState(previous);
    }
  });
  test("a delayed initial catalogue stays unready until a successful empty admission", async () => {
    const previous = store.get();
    const call = bridge.call;
    const held = Promise.withResolvers<any>();
    bridge.call = (() => held.promise) as typeof bridge.call;
    try {
      __storeTesting.replaceState({ ...partitionState(), connections: [] });
      __storeTesting.markTerminalReattachPending();
      const request = __storeTesting.refreshBridgeStatus();
      expect((store.get() as any).catalogueReady).toBe(false);
      let publications = 0;
      const unsubscribe = store.subscribe(() => publications++);
      held.resolve({ connections: [], clients: 0, terminals: [] });
      await request;
      unsubscribe();
      expect((store.get() as any).catalogueReady).toBe(true);
      expect(publications).toBeGreaterThan(0);
    } finally {
      bridge.call = call;
      __storeTesting.replaceState(previous);
    }
  });
  test("malformed newer replies cannot suppress a valid earlier catalogue", async () => {
    const previous = store.get();
    const call = bridge.call;
    const first = Promise.withResolvers<any>();
    const second = Promise.withResolvers<any>();
    let n = 0;
    bridge.call = (() =>
      ++n === 1 ? first.promise : second.promise) as typeof bridge.call;
    try {
      __storeTesting.replaceState({ ...partitionState(), connections: [] });
      __storeTesting.markTerminalReattachPending();
      const a = __storeTesting.refreshBridgeStatus();
      const b = __storeTesting.refreshBridgeStatus();
      second.resolve({ connections: [{ id: "invalid" }] });
      await b;
      expect((store.get() as any).catalogueReady).toBe(false);
      first.resolve({ connections: partitionState().connections });
      await a;
      expect(store.get().connections.map((c) => c.id)).toEqual([
        "alpha",
        "beta",
      ]);
      expect((store.get() as any).catalogueReady).toBe(true);
    } finally {
      bridge.call = call;
      __storeTesting.replaceState(previous);
    }
  });
});

describe("automatic update check preference", () => {
  test("defaults to enabled and honors an explicit disabled value", () => {
    expect(automaticUpdateChecksEnabledFromStorage(undefined)).toBe(true);
    expect(
      automaticUpdateChecksEnabledFromStorage({
        getItem: () => "false",
      }),
    ).toBe(false);
    expect(
      automaticUpdateChecksEnabledFromStorage({
        getItem: () => "true",
      }),
    ).toBe(true);
  });

  test("falls back to enabled when browser storage is unavailable", () => {
    expect(
      automaticUpdateChecksEnabledFromStorage({
        getItem: () => {
          throw new Error("storage denied");
        },
      }),
    ).toBe(true);
  });

  test("cancels polling and ignores an in-flight automatic result when disabled", async () => {
    const previousState = store.get();
    const previousFetch = globalThis.fetch;
    const previousLocalStorage = globalThis.localStorage;
    let resolveFetch!: (response: Response) => void;
    globalThis.fetch = (() =>
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      })) as unknown as typeof fetch;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { setItem: () => undefined },
    });
    try {
      __storeTesting.replaceState(partitionState());
      const automaticCheck = __storeTesting.startUpdatePolling();
      expect(__storeTesting.updatePollingActive()).toBe(true);

      store.setAutomaticUpdateChecksEnabled(false);
      expect(__storeTesting.updatePollingActive()).toBe(false);
      expect(store.get().automaticUpdateChecksEnabled).toBe(false);

      resolveFetch(
        Response.json({
          current_version: "0.4.5",
          latest_version: "0.5.0",
          update_available: true,
          can_auto_update: true,
          platform: "darwin-arm64",
        }),
      );
      await automaticCheck;
      expect(store.get().updateInfo).toBeNull();
    } finally {
      __storeTesting.replaceState(previousState);
      globalThis.fetch = previousFetch;
      if (previousLocalStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        Object.defineProperty(globalThis, "localStorage", {
          configurable: true,
          value: previousLocalStorage,
        });
      }
    }
  });

  test("restarts polling when enabled while manual checks bypass the preference", async () => {
    const previousState = store.get();
    const previousFetch = globalThis.fetch;
    const previousLocalStorage = globalThis.localStorage;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return Response.json({
        current_version: "0.4.5",
        latest_version: "0.4.5",
        update_available: false,
        can_auto_update: true,
        platform: "darwin-arm64",
      });
    }) as unknown as typeof fetch;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { setItem: () => undefined },
    });
    try {
      __storeTesting.replaceState({
        ...partitionState(),
        automaticUpdateChecksEnabled: false,
      });

      store.setAutomaticUpdateChecksEnabled(true);
      expect(fetchCalls).toBe(1);
      expect(__storeTesting.updatePollingActive()).toBe(true);
      store.setAutomaticUpdateChecksEnabled(false);
      expect(__storeTesting.updatePollingActive()).toBe(false);

      await store.checkForUpdate();
      expect(fetchCalls).toBe(2);
      expect(store.get().notice?.message).toBe("Herdr World is up to date");
    } finally {
      __storeTesting.replaceState(previousState);
      globalThis.fetch = previousFetch;
      if (previousLocalStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        Object.defineProperty(globalThis, "localStorage", {
          configurable: true,
          value: previousLocalStorage,
        });
      }
    }
  });
});

describe("available update notification lifetime", () => {
  test("notifies once per version while dismissal, reload and failure keep the offer", async () => {
    const previous = store.get();
    const originalFetch = globalThis.fetch;
    const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const values = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
    let latest = "1.2.3-notification-test";
    let available = true;
    let installFails = true;
    globalThis.fetch = (async (url: string) =>
      url === "/api/update/install"
        ? Response.json(
            installFails
              ? { error: "Synthetic install failure" }
              : { installed: true, installed_version: latest },
            { status: installFails ? 500 : 200 },
          )
        : Response.json({
            current_version: "1.0.0",
            latest_version: latest,
            update_available: available,
            can_auto_update: true,
            platform: "linux-x64",
          })) as typeof fetch;
    try {
      __storeTesting.replaceState({
        ...previous,
        connectionPaused: false,
        updateInfo: null,
        dismissedUpdateVersion: null,
        updateInstalling: false,
      });
      await store.checkForUpdate();
      expect(store.get().updateInfo?.latest_version).toBe(latest);
      expect(store.get().dismissedUpdateVersion).toBeNull();
      await store.checkForUpdate();
      expect(store.get().dismissedUpdateVersion).toBeNull();
      store.dismissUpdate();
      expect(store.get().updateInfo?.latest_version).toBe(latest);
      expect(store.get().dismissedUpdateVersion).toBe(latest);
      await store.checkForUpdate();
      expect(store.get().dismissedUpdateVersion).toBe(latest);
      // A fresh store reads the same browser-origin notification history.
      __storeTesting.replaceState({
        ...store.get(),
        updateInfo: null,
        dismissedUpdateVersion: null,
      });
      await store.checkForUpdate();
      expect(store.get().updateInfo?.latest_version).toBe(latest);
      expect(store.get().dismissedUpdateVersion).toBe(latest);
      expect(store.get().notice?.message).toBe("Update check complete");
      expect(store.get().notice?.detail).toContain(latest);
      store.setAutomaticUpdateChecksEnabled(false);
      expect(store.get().updateInfo?.latest_version).toBe(latest);
      await store.installUpdate();
      expect(store.get().notice?.message).toBe("Update install failed");
      expect(store.get().updateInfo?.update_available).toBe(true);
      latest = "1.2.4-notification-test";
      await store.checkForUpdate();
      expect(store.get().dismissedUpdateVersion).toBeNull();
      installFails = false;
      await store.installUpdate();
      expect(store.get().updateInfo).toBeNull();
      available = false;
      await store.checkForUpdate();
      expect(store.get().updateInfo).toBeNull();
    } finally {
      __storeTesting.replaceState(previous);
      globalThis.fetch = originalFetch;
      if (storage) Object.defineProperty(globalThis, "localStorage", storage);
      else delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });
});

describe("update checks across installation", () => {
  test.each([false, true])(
    "retires a held pre-install reply (error=%s)",
    async (errorReply) => {
      const previous = store.get();
      const originalFetch = globalThis.fetch;
      const held = Promise.withResolvers<Response>();
      const offer = {
        current_version: "1.0.0",
        latest_version: "2.0.0-held-test",
        update_available: true,
        can_auto_update: true,
        platform: "linux-x64",
      };
      let hold = true;
      globalThis.fetch = (async (url: string) =>
        url === "/api/update/install"
          ? Response.json({
              installed: true,
              installed_version: offer.latest_version,
            })
          : hold
            ? held.promise
            : Response.json({
                ...offer,
                latest_version: "3.0.0-held-test",
              })) as typeof fetch;
      try {
        __storeTesting.replaceState({
          ...previous,
          connectionPaused: false,
          updateInstalling: false,
          updateInfo: offer,
          notice: null,
        });
        const checking = store.checkForUpdate();
        await store.installUpdate();
        expect(store.get().updateInfo).toBeNull();
        held.resolve(
          errorReply
            ? Response.json(
                { error: "Obsolete check failure" },
                { status: 500 },
              )
            : Response.json(offer),
        );
        await checking;
        expect(store.get().updateInfo).toBeNull();
        expect(store.get().notice?.message).toBe(
          `Herdr World ${offer.latest_version} installed`,
        );
        hold = false;
        await store.checkForUpdate();
        expect(store.get().updateInfo?.latest_version).toBe("3.0.0-held-test");
      } finally {
        __storeTesting.replaceState(previous);
        globalThis.fetch = originalFetch;
      }
    },
  );
});

describe("task notification activation", () => {
  test("notification creation and notice activation retain the original agent session", () => {
    const source = {
      ...pane("beta", "done"),
      agent_session: { value: "synthetic-original" },
    };
    const target = taskNotificationTarget("beta", 1, source);
    expect(target).toMatchObject({ agentSessionId: "synthetic-original" });
    const notice = {
      actionConnectionId: "beta",
      actionRuntimeGeneration: 1,
      actionWorkspaceId: source.workspace_id,
      actionPaneId: source.pane_id,
      actionAgentSessionId: "synthetic-original",
    };
    expect(taskNotificationTargetFromNotice(notice)).toMatchObject({
      agentSessionId: "synthetic-original",
    });
  });
  test("closes the system notification, focuses the window, and dispatches its pane target", () => {
    const calls: string[] = [];
    const targets: Array<{
      connectionId: string;
      runtimeGeneration: number;
      workspaceId: string;
      paneId: string;
    }> = [];
    const notification = {
      onclick: null as ((event: Event) => void) | null,
      close: () => calls.push("close"),
    };

    bindTaskNotificationActivation(
      notification,
      {
        connectionId: "alpha",
        runtimeGeneration: 1,
        workspaceId: "w1",
        paneId: "p2",
      },
      (target) => {
        calls.push("activate");
        targets.push(target);
      },
      () => calls.push("focus"),
    );
    notification.onclick?.(new Event("click"));

    expect(calls).toEqual(["close", "focus", "activate"]);
    expect(targets).toEqual([
      {
        connectionId: "alpha",
        runtimeGeneration: 1,
        workspaceId: "w1",
        paneId: "p2",
      },
    ]);
  });

  test("still dispatches navigation when browser window focus is denied", () => {
    let activated = false;
    const notification = {
      onclick: null as ((event: Event) => void) | null,
      close: () => undefined,
    };

    bindTaskNotificationActivation(
      notification,
      {
        connectionId: "alpha",
        runtimeGeneration: 1,
        workspaceId: "w1",
        paneId: "p2",
      },
      () => {
        activated = true;
      },
      () => {
        throw new Error("focus denied");
      },
    );

    expect(() => notification.onclick?.(new Event("click"))).not.toThrow();
    expect(activated).toBe(true);
  });

  test("rejects malformed notification targets", () => {
    expect(isTaskNotificationTarget(null)).toBe(false);
    expect(isTaskNotificationTarget({ workspaceId: "w1" })).toBe(false);
    expect(isTaskNotificationTarget({ workspaceId: "", paneId: "p2" })).toBe(
      false,
    );
    expect(
      isTaskNotificationTarget({
        connectionId: "alpha",
        runtimeGeneration: 1,
        workspaceId: "w1",
        paneId: "p2",
      }),
    ).toBe(true);
  });
});

/** A pane row as World publishes it: the runtime's word and World's status. */
function pane(connectionLabel: string, status: WorldAgentStatus): Pane {
  return {
    pane_id: "same-pane",
    terminal_id: "same-terminal",
    workspace_id: "same-workspace",
    tab_id: "same-tab",
    focused: false,
    agent: connectionLabel,
    agent_status: status,
    status,
    revision: 1,
  };
}

function session(
  label: string,
  runtimeGeneration = 1,
  overrides: Partial<ServerSessionState> = {},
): ServerSessionState {
  return {
    ...emptyServerSessionState(runtimeGeneration),
    lastRefresh: 1,
    workspaces: [
      {
        workspace_id: "same-workspace",
        number: 1,
        label,
        focused: true,
        pane_count: 1,
        tab_count: 1,
        active_tab_id: "same-tab",
        agent_status: "idle",
      },
    ],
    tabs: [
      {
        tab_id: "same-tab",
        workspace_id: "same-workspace",
        number: 1,
        label,
        focused: true,
        pane_count: 1,
        agent_status: "idle",
      },
    ],
    panes: [pane(label, "idle")],
    selectedPaneId: "same-pane",
    recentPaneIds: [`${label}-recent`, "same-pane"],
    pendingFocusWorkspaceId: `${label}-pending`,
    ...overrides,
  };
}

function partitionState(): State {
  const alpha = session("alpha");
  const beta = session("beta");
  return {
    ...alpha,
    status: "connected",
    catalogueReady: true,
    connectionPaused: false,
    bridgeStatus: null,
    connections: [
      {
        id: "alpha",
        label: "Alpha",
        source: "test",
        is_default: true,
        state: "ready",
        generation: 1,
      },
      {
        id: "beta",
        label: "Beta",
        source: "test",
        is_default: false,
        state: "ready",
        generation: 1,
      },
    ],
    defaultConnectionId: "alpha",
    activeConnectionId: "alpha",
    connectionGeneration: 10,
    sessionsByConnectionId: { alpha, beta },
    notice: null,
    taskNotificationsEnabled: false,
    taskNotificationPreferences: { completed: true, blocked: true },
    taskNotificationTransport: "local",
    taskNotificationBusy: false,
    taskNotificationPermission: "unsupported",
    automaticUpdateChecksEnabled: true,
    updateInfo: null,
    updateInstalling: false,
    herdrUpgrading: false,
    pendingRestartVersion: null,
    dismissedUpdateVersion: null,
  };
}

describe("independent qualified operational sessions", () => {
  async function withIndependentClients(
    run: (
      calls: Array<{ host: string; method: string }>,
      held: ReturnType<typeof Promise.withResolvers<unknown>>,
    ) => Promise<void>,
  ) {
    const previous = store.get();
    const originalConnection = bridge.connection;
    const calls: Array<{ host: string; method: string }> = [];
    const held = Promise.withResolvers<unknown>();
    const jobs: Promise<unknown>[] = [];
    bridge.connection = ((connectionId = "alpha", runtimeGeneration = 1) => ({
      connectionId,
      generation: store.get().connectionGeneration,
      serverRuntimeGeneration: runtimeGeneration,
      isCurrent: () =>
        store
          .get()
          .connections.some(
            (entry) =>
              entry.id === connectionId &&
              entry.state === "ready" &&
              entry.generation === runtimeGeneration,
          ),
      acceptsServerGeneration: (value: unknown) => value === runtimeGeneration,
      call: actingHost(async (method: string) => {
        calls.push({ host: connectionId, method });
        if (method === "workspace.focus") {
          const job = held.promise;
          jobs.push(job);
          return job;
        }
        if (method === "pane.get") return { pane: pane(connectionId, "idle") };
        if (method === "agent_session.get")
          return {
            status: "ok",
            pane_id: "same-pane",
            agent: connectionId,
            session: { value: "synthetic-replacement-session" },
            path: "/synthetic/session",
          };
        if (method === "workspace.list")
          return { workspaces: session(connectionId).workspaces };
        if (method === "tab.list") return { tabs: session(connectionId).tabs };
        if (method === "pane.list")
          return { panes: session(connectionId).panes };
        return {};
      }),
    })) as typeof bridge.connection;
    try {
      __storeTesting.replaceState(partitionState());
      await run(calls, held);
    } finally {
      held.resolve({});
      await Promise.allSettled(jobs);
      bridge.connection = originalConnection;
      __storeTesting.replaceState(previous);
    }
  }

  test.each(
    ["create", "open", "open-from-cwd"].flatMap((operation) =>
      [false, true].map((superseded) => ({ operation, superseded })),
    ),
  )(
    "worktree navigation survives metadata refresh without overriding newer selection: %j",
    async ({ operation, superseded }) => {
      await withIndependentClients(async (_calls, held) => {
        const snapshot = store.get();
        const navigation = {
          revision: 10,
          workspaceId: "same-workspace",
          tabIds: { "same-workspace": "same-tab" },
          paneIds: { "same-tab": "same-pane" },
        };
        __storeTesting.replaceState({
          ...snapshot,
          sessionsByConnectionId: {
            ...snapshot.sessionsByConnectionId,
            beta: {
              ...snapshot.sessionsByConnectionId.beta!,
              navigationMode: "browser-local",
              browserNavigation: navigation,
            },
          },
        });
        const connection = bridge.connection;
        bridge.connection = ((id, generation) => {
          const client = connection(id, generation);
          return {
            ...client,
            call: actingHost(
              async (method: string, params: Record<string, unknown>) => {
                const result = await client.call(method, params);
                if (method === "worktree.create" || method === "worktree.open")
                  return held.promise;
                if (method === "workspace.list")
                  return {
                    navigation_mode: "browser-local",
                    workspaces: [
                      ...session("beta").workspaces,
                      {
                        ...session("beta").workspaces[0]!,
                        workspace_id: "created-workspace",
                        active_tab_id: "created-tab",
                      },
                    ],
                  };
                if (method === "tab.list")
                  return {
                    tabs: [
                      ...session("beta").tabs,
                      {
                        ...session("beta").tabs[0]!,
                        workspace_id: "created-workspace",
                        tab_id: "created-tab",
                      },
                    ],
                  };
                if (method === "pane.list")
                  return {
                    panes: [
                      ...session("beta").panes,
                      {
                        ...pane("beta", "idle"),
                        workspace_id: "created-workspace",
                        tab_id: "created-tab",
                        pane_id: "created-pane",
                        terminal_id: "created-terminal",
                      },
                    ],
                  };
                return result;
              },
            ),
          };
        }) as typeof bridge.connection;
        const owned = operationalStore({
          connectionId: "beta",
          runtimeGeneration: 1,
        });
        const pending =
          operation === "create"
            ? owned.createWorktree("same-workspace", "synthetic-branch")
            : operation === "open"
              ? owned.openWorktree("same-workspace", "synthetic-branch")
              : owned.openWorktreeFromCwd(
                  "/synthetic/repository",
                  "synthetic-branch",
                );
        void pending.catch(() => {});
        await owned.refresh();
        expect(owned.get().browserNavigation).not.toBe(navigation);
        expect(owned.get().browserNavigation.revision).toBe(10);
        if (superseded) {
          const current = store.get();
          __storeTesting.replaceState({
            ...current,
            sessionsByConnectionId: {
              ...current.sessionsByConnectionId,
              beta: {
                ...current.sessionsByConnectionId.beta!,
                browserNavigation: {
                  ...owned.get().browserNavigation,
                  revision: 11,
                },
              },
            },
          });
        }
        held.resolve({
          root_pane: {
            workspace_id: "created-workspace",
            tab_id: "created-tab",
            pane_id: "created-pane",
          },
        });
        await pending;
        expect(owned.get().browserNavigation.workspaceId).toBe(
          superseded ? "same-workspace" : "created-workspace",
        );
        expect(store.get().activeConnectionId).toBe("alpha");
      });
    },
  );

  test("a worktree reply from a retired owner cannot report successful completion or replay", async () => {
    await withIndependentClients(async (calls, held) => {
      const connection = bridge.connection;
      bridge.connection = ((id, generation) => {
        const client = connection(id, generation);
        return {
          ...client,
          call: actingHost(async (method: string, ...args: unknown[]) => {
            const result = await client.call(
              method,
              ...(args as [Record<string, unknown>]),
            );
            return method === "worktree.open" ? held.promise : result;
          }),
        };
      }) as typeof bridge.connection;
      const owned = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      const pending = owned.openWorktree(
        "same-workspace",
        "/synthetic/checkout",
      );
      const snapshot = store.get();
      __storeTesting.replaceState({
        ...snapshot,
        connections: snapshot.connections.map((owner) =>
          owner.id === "beta" ? { ...owner, generation: 2 } : owner,
        ),
      });
      held.resolve({ workspace_id: "same-workspace" });
      await expect(pending).rejects.toThrow();
      expect(calls.filter((call) => call.method === "worktree.open")).toEqual([
        { host: "beta", method: "worktree.open" },
      ]);
      expect(store.get().activeConnectionId).toBe("alpha");
    });
  });

  test.each(["single", "batch", "repo"])(
    "retired %s Git mutations preserve owning-host uncertainty without replay",
    async (kind) => {
      await withIndependentClients(async (calls, held) => {
        const connection = bridge.connection;
        const sent = Promise.withResolvers<void>();
        let submitted = 0;
        bridge.connection = ((id, generation) => {
          const client = connection(id, generation);
          return {
            ...client,
            call: actingHost(
              async (method: string, params?: Record<string, unknown>) => {
                if (
                  method === "git.file_action" ||
                  method === "git.repo_action"
                ) {
                  calls.push({ host: id!, method });
                  if (kind === "batch" && ++submitted === 1) return {};
                  sent.resolve();
                  return held.promise;
                }
                return client.call(method, params);
              },
            ),
          };
        }) as typeof bridge.connection;
        const owned = operationalStore({
          connectionId: "beta",
          runtimeGeneration: 1,
        });
        const entry = { path: "synthetic.txt", size: 1, mtime_ms: 1 };
        const pending =
          kind === "single"
            ? owned.runGitFileAction("same-workspace", "stage", entry)
            : kind === "batch"
              ? owned.runGitFileActionBatch("same-workspace", "stage", [
                  entry,
                  { ...entry, path: "second.txt" },
                  { ...entry, path: "third.txt" },
                ])
              : owned.runGitRepoAction(
                  "same-workspace",
                  "discard_all_unstaged",
                );
        await sent.promise;
        const before = store.get();
        __storeTesting.replaceState({
          ...before,
          connections: before.connections.map((owner) =>
            owner.id === "beta"
              ? { ...owner, generation: 2, label: "Replacement" }
              : owner,
          ),
        });
        const count = calls.length;
        held.reject(
          new UncertainRequestError(
            "git mutation",
            "Synthetic runtime retired",
          ),
        );
        expect(await pending).toBeUndefined();
        expect(store.get().notice?.message).toBe("Action outcome is uncertain");
        expect(store.get().notice?.detail).toContain(
          "A change on Beta may have completed",
        );
        expect(store.get().notice?.detail).not.toContain("Replacement");
        if (kind === "batch")
          expect(store.get().notice?.detail).toContain(
            "1 of 3 files completed",
          );
        expect(calls.length).toBe(count);
        expect(store.get().activeConnectionId).toBe("alpha");
        expect(store.get().error).toBeNull();
      });
    },
  );

  test.each(["definite", "uncertain"])(
    "%s workspace focus failure stops the popup command chain",
    async (kind) => {
      await withIndependentClients(async (calls) => {
        const connection = bridge.connection;
        bridge.connection = ((id, generation) => ({
          ...connection(id, generation),
          call: actingHost(async (method: string) => {
            calls.push({ host: id!, method });
            if (method === "popup.close") throw new Error("popup_not_open");
            if (method === "workspace.focus")
              throw kind === "uncertain"
                ? new UncertainRequestError(method, "Synthetic focus failure")
                : new Error("Synthetic focus failure");
            return {};
          }),
        })) as typeof bridge.connection;
        const owned = operationalStore({
          connectionId: "beta",
          runtimeGeneration: 1,
        });
        expect(
          await owned.togglePluginPopup(
            "synthetic-plugin",
            "synthetic-action",
            { workspace_id: "same-workspace" },
          ),
        ).toBeUndefined();
        expect(calls.map((call) => call.method)).toEqual([
          "popup.close",
          "workspace.focus",
        ]);
        expect(store.get().notice?.message).toBe(
          kind === "uncertain"
            ? "Action outcome is uncertain"
            : "Plugin action failed",
        );
        const notice = store.get().notice;
        expect(
          kind === "uncertain" ? notice?.detail : notice?.hostLabel,
        ).toContain("Beta");
      });
    },
  );

  test("opening a room shell without Herdr Float explains the unavailable action on its own host", async () => {
    await withIndependentClients(async (calls) => {
      const connection = bridge.connection;
      bridge.connection = ((id, generation) => ({
        ...connection(id, generation),
        call: actingHost(async (method: string) => {
          calls.push({ host: id!, method });
          if (method === "popup.close") throw new Error("popup_not_open");
          if (method === "plugin.action.invoke")
            throw new Error("plugin_not_found: plugin not found");
          return {};
        }),
      })) as typeof bridge.connection;
      await openRoomShell({
        connectionId: "beta",
        generation: 1,
        workspaceId: "same-workspace",
        pane: { cwd: "/synthetic/room" },
      } as Parameters<typeof openRoomShell>[0]);
      expect(calls).toEqual([
        { host: "beta", method: "terminal.watch_popup" },
        { host: "beta", method: "popup.close" },
        { host: "beta", method: "workspace.focus" },
        { host: "beta", method: "plugin.action.invoke" },
      ]);
      expect(store.get().notice).toMatchObject({
        kind: "error",
        message: "Room shell unavailable",
        hostLabel: "Beta",
        rawDetail: "plugin_not_found: plugin not found",
        detail:
          "Herdr Float is not installed on this host. Install it to use Shell.",
      });
      expect(
        operationalStore({ connectionId: "beta", runtimeGeneration: 1 }).get()
          .error,
      ).toBe(
        "Herdr Float is not installed on this host. Install it to use Shell.",
      );
      expect(store.get().activeConnectionId).toBe("alpha");
    });
  });

  test.each(["skipped", "incomplete"])(
    "temporary workspace %s removal retains qualified cleanup failures",
    async (kind) => {
      await withIndependentClients(async (calls) => {
        const connection = bridge.connection;
        bridge.connection = ((id, generation) => ({
          ...connection(id, generation),
          call: actingHost(async (method: string) => {
            calls.push({ host: id!, method });
            throw new Error("Synthetic temporary workspace close failure");
          }),
        })) as typeof bridge.connection;
        const owned = operationalStore({
          connectionId: "beta",
          runtimeGeneration: 1,
        });
        await expect(
          removeTemporaryWorkspaceSafely({
            workspaceId: "temporary",
            temporary: true,
            remove: async () =>
              kind === "skipped" ? { skipped_remove: true } : undefined,
            close: async (id) => {
              await owned.closeWorkspaceOrThrow(id);
            },
          }),
        ).rejects.toThrow("Synthetic temporary workspace close failure");
        expect(calls).toEqual([{ host: "beta", method: "workspace.close" }]);
        expect(store.get().activeConnectionId).toBe("alpha");
      });
    },
  );

  test("qualified fire-and-forget commands handle failures with owning-host feedback", async () => {
    await withIndependentClients(async () => {
      const connection = bridge.connection;
      bridge.connection = ((id, generation) => ({
        ...connection(id, generation),
        call: actingHost(async () => {
          throw new Error("Synthetic workspace command failed");
        }),
      })) as typeof bridge.connection;
      const owned = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      for (const pending of [() => owned.closeWorkspace("same-workspace")]) {
        expect(await pending()).toBeUndefined();
        expect(owned.get().error).toBe("Synthetic workspace command failed");
        expect(store.get().notice).toMatchObject({
          kind: "error",
          message: "Command failed",
          detail: "Synthetic workspace command failed",
          hostLabel: "Beta",
        });
        expect(store.get().error).toBeNull();
      }
    });
  });

  test("qualified pull retains progress, output and handled failure feedback", async () => {
    await withIndependentClients(async (_calls, held) => {
      const connection = bridge.connection;
      bridge.connection = ((id, generation) => {
        const client = connection(id, generation);
        return {
          ...client,
          call: actingHost(
            async (method: string, params?: Record<string, unknown>) =>
              method === "git.pull"
                ? held.promise
                : client.call(method, params),
          ),
        };
      }) as typeof bridge.connection;
      const owned = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      const pending = owned.gitPullWorkspace("same-workspace");
      expect(store.get().notice?.message).toBe("Running git pull");
      expect(store.get().notice?.loading).toBe(true);
      held.resolve({ stdout: "Synthetic pull output", stderr: "" });
      await pending;
      expect(store.get().notice).toMatchObject({
        kind: "success",
        message: "Git pull completed",
        detail: "Synthetic pull output",
      });
      bridge.connection = ((id, generation) => ({
        ...connection(id, generation),
        call: actingHost(async () => {
          throw new Error("Synthetic pull conflict");
        }),
      })) as typeof bridge.connection;
      const failed = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      expect(await failed.gitPullWorkspace("same-workspace")).toBeUndefined();
      expect(store.get().notice).toMatchObject({
        kind: "error",
        message: "Git pull failed",
      });
      expect(store.get().notice?.detail).toContain("Synthetic pull conflict");
      expect(failed.get().error).toBe("Synthetic pull conflict");
      expect(store.get().activeConnectionId).toBe("alpha");
    });
  });

  test("captured worktree and destructive commands stay on beta and reject its replacement without replay", async () => {
    await withIndependentClients(async (calls) => {
      const owned = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      await owned.openWorktree("same-workspace", "/synthetic/checkout");
      await owned.closeTab("same-tab");
      expect(
        calls
          .filter((call) =>
            ["worktree.open", "tab.close"].includes(call.method),
          )
          .map((call) => call.host),
      ).toEqual(["beta", "beta"]);
      expect(store.get().activeConnectionId).toBe("alpha");
      const snapshot = store.get();
      __storeTesting.replaceState({
        ...snapshot,
        connections: snapshot.connections.map((owner) =>
          owner.id === "beta" ? { ...owner, generation: 2 } : owner,
        ),
      });
      const count = calls.length;
      await expect(
        owned.openWorktree("same-workspace", "/synthetic/checkout"),
      ).rejects.toThrow();
      await expect(owned.closeTab("same-tab")).resolves.toBeUndefined();
      expect(calls.length).toBe(count);
      expect(store.get().activeConnectionId).toBe("alpha");
    });
  });

  test("a pane picked from a list on screen opens at once in browser-local mode", async () => {
    await withIndependentClients(async (calls, held) => {
      held.resolve({});
      const snapshot = partitionState();
      __storeTesting.replaceState({
        ...snapshot,
        sessionsByConnectionId: {
          ...snapshot.sessionsByConnectionId,
          beta: session("beta", 1, {
            navigationMode: "browser-local",
            selectedPaneId: null,
          }),
        },
      });
      const owned = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      const target = {
        connectionId: "beta",
        runtimeGeneration: 1,
        workspaceId: "same-workspace",
        paneId: "same-pane",
      };
      const paneReads = () =>
        calls.filter(
          (call) => call.host === "beta" && call.method === "pane.get",
        );
      // Listed on screen: shown at once, without asking the host first.
      expect(
        await store.focusWorkspaceSource(target, { fromKnownList: true }),
      ).toBe(true);
      expect(paneReads()).toEqual([]);
      expect(owned.get().selectedPaneId).toBe("same-pane");
      // Other callers still check the pane with its host first.
      expect(await store.focusWorkspaceSource(target)).toBe(true);
      expect(paneReads()).toHaveLength(1);
      expect(store.get().activeConnectionId).toBe("alpha");
    });
  });

  // #1356: Cmd+K's Open terminal on an agent of the host Spaces already
  // showed focused its tab, then said it could not open it.
  test("opening a Spaces target succeeds on the host Spaces already shows, as on another", async () => {
    await withIndependentClients(async (calls, held) => {
      held.resolve({});
      const target = (connectionId: string, runtimeGeneration = 1) => ({
        connectionId,
        runtimeGeneration,
        workspaceId: "same-workspace",
        paneId: "same-pane",
        terminalId: "same-terminal",
      });
      expect(store.get().activeConnectionId).toBe("alpha");
      expect(await store.activateQualifiedSpacesTarget(target("alpha"))).toBe(
        true,
      );
      expect(store.get().activeConnectionId).toBe("alpha");
      expect(
        calls.filter((call) => call.method === "tab.focus").map((c) => c.host),
      ).toEqual(["alpha"]);
      expect(await store.activateQualifiedSpacesTarget(target("beta"))).toBe(
        true,
      );
      expect(store.get().activeConnectionId).toBe("beta");
      // Another runtime generation is never opened, active or not.
      expect(await store.activateQualifiedSpacesTarget(target("beta", 2))).toBe(
        false,
      );
      expect(store.get().activeConnectionId).toBe("beta");
    });
  });

  test("opening a cold host waits for its already running topology refresh", async () => {
    await withIndependentClients(async (_calls, held) => {
      held.resolve({});
      const connection = bridge.connection;
      const topology = Promise.withResolvers<unknown>();
      let first = true;
      bridge.connection = ((...args: Parameters<typeof bridge.connection>) => {
        const client = connection(...args);
        return {
          ...client,
          call: actingHost(async (method: string, params = {}) => {
            if (method === "workspace.list" && first) {
              first = false;
              return topology.promise;
            }
            return client.call(method, params);
          }),
        };
      }) as typeof bridge.connection;
      const snapshot = partitionState();
      __storeTesting.replaceState({
        ...snapshot,
        sessionsByConnectionId: {
          ...snapshot.sessionsByConnectionId,
          beta: emptyServerSessionState(1),
        },
      });
      const owned = operationalStore({
        connectionId: "beta",
        runtimeGeneration: 1,
      });
      const refresh = owned.refresh();
      const focused = store.focusQualifiedTarget({
        connectionId: "beta",
        runtimeGeneration: 1,
        workspaceId: "same-workspace",
        paneId: "same-pane",
      });
      try {
        topology.resolve({
          workspaces: snapshot.sessionsByConnectionId.beta.workspaces,
          navigation_mode: "browser-local",
        });
        expect(await focused).toBe(true);
        expect(owned.get().selectedPaneId).toBe("same-pane");
        expect(store.get().activeConnectionId).toBe("alpha");
      } finally {
        topology.resolve({ workspaces: [] });
        await refresh;
        bridge.connection = connection;
      }
    });
  });

  test.each(
    [
      { name: "unchanged", change: {}, expected: "opened" },
      {
        name: "changed value",
        change: { value: "new-synthetic-id" },
        expected: "refused",
      },
      {
        name: "changed harness",
        change: { source: "herdr:claude_code", agent: "claude_code" },
        expected: "refused",
      },
      {
        name: "changed source",
        change: { source: "synthetic-replacement-source" },
        expected: "refused",
      },
      { name: "changed kind", change: { kind: "path" }, expected: "refused" },
    ].flatMap((scenario) =>
      ["pane", "session"].map((replaceAt) => ({ ...scenario, replaceAt })),
    ),
  )(
    "queued reveal preserves complete session identity: %j",
    async ({ change, expected, replaceAt }) => {
      const { revealDeskAgent } = await import("./world/deskReveal");
      const { focusWorldNode } = await import(
        "./world/worldInspectorSelection"
      );
      const { taskSummarySessionFingerprint } = await import(
        "./world/worldObject"
      );
      await withIndependentClients(async (calls, held) => {
        held.resolve({});
        const capturedSession = {
          source: "herdr:codex",
          agent: "codex",
          kind: "id",
          value: "shared-synthetic-id",
        };
        const replacementSession = { ...capturedSession, ...change };
        const captured = {
          id: "beta-agent",
          nativeId: "same-pane",
          kind: "agent",
          connectionId: "beta",
          generation: 1,
          hostLabel: "Synthetic beta",
          actionable: true,
          stale: false,
          terminalId: "same-terminal",
          workspaceId: "same-workspace",
          tabId: "same-tab",
          agentSessionFingerprint:
            taskSummarySessionFingerprint(capturedSession),
          pane: { ...pane("codex", "idle"), agent_session: capturedSession },
        } as any;
        const original = bridge.connection;
        let paneReads = 0;
        bridge.connection = ((id, generation) => {
          const client = original(id, generation);
          return {
            ...client,
            call: actingHost(
              async (method: string, params?: Record<string, unknown>) => {
                if (id === "beta" && method === "pane.get") {
                  paneReads++;
                  calls.push({ host: id, method });
                  return {
                    pane: {
                      ...captured.pane,
                      agent_session:
                        paneReads === 1 || replaceAt === "session"
                          ? capturedSession
                          : replacementSession,
                    },
                  };
                }
                if (id === "beta" && method === "agent_session.get") {
                  calls.push({ host: id, method });
                  return { session: replacementSession };
                }
                return client.call(method, params);
              },
            ),
          };
        }) as typeof bridge.connection;
        const world = { nodeById: new Map([[captured.id, captured]]) } as any;
        const result = await revealDeskAgent(captured, {
          signal: new AbortController().signal,
          world: () => world,
          filter: () => ["alpha"],
          client: () => bridge.connection("beta", 1),
          reveal: () => {},
          open: async (leaf, _world, session, signal) => {
            await focusWorldNode(leaf, store, session, () => !signal.aborted);
            return "opened";
          },
        }).catch(() => "refused");
        expect(result).toBe(expected);
        if (expected === "refused")
          expect(
            calls.some(
              (c) =>
                c.host === "beta" &&
                (c.method === "workspace.focus" || c.method === "tab.focus"),
            ),
          ).toBe(false);
      });
    },
  );
  test.each(["pane.get", "agent_session.get", "workspace.focus", "tab.focus"])(
    "aborting qualified focus during %s prevents subsequent dispatch and selection",
    async (heldMethod) => {
      await withIndependentClients(async (calls, heldWorkspace) => {
        heldWorkspace.resolve({});
        const snapshot = store.get();
        __storeTesting.replaceState({
          ...snapshot,
          sessionsByConnectionId: {
            ...snapshot.sessionsByConnectionId,
            beta: {
              ...snapshot.sessionsByConnectionId.beta,
              selectedPaneId: null,
            },
          },
        });
        const original = bridge.connection;
        const started = Promise.withResolvers<void>();
        const held = Promise.withResolvers<void>();
        const controller = new AbortController();
        bridge.connection = ((id, generation) => {
          const client = original(id, generation);
          return {
            ...client,
            call: actingHost(
              async (method: string, params?: Record<string, unknown>) => {
                if (id === "beta" && method === heldMethod) {
                  started.resolve();
                  await held.promise;
                }
                return client.call(method, params);
              },
            ),
          };
        }) as typeof bridge.connection;
        try {
          const focus = store.focusQualifiedTarget({
            connectionId: "beta",
            runtimeGeneration: 1,
            workspaceId: "same-workspace",
            paneId: "same-pane",
            agentSessionId: "synthetic-replacement-session",
            isCurrent: () => !controller.signal.aborted,
          });
          await started.promise;
          controller.abort();
          held.resolve();
          expect(await focus).toBe(false);
          const sequence = [
            "pane.get",
            "agent_session.get",
            "workspace.focus",
            "tab.focus",
          ];
          const forbidden = sequence.slice(sequence.indexOf(heldMethod) + 1);
          expect(
            calls.some(
              (call) => call.host === "beta" && forbidden.includes(call.method),
            ),
          ).toBe(false);
          expect(
            store.get().sessionsByConnectionId.beta.selectedPaneId,
          ).toBeNull();
        } finally {
          held.resolve();
          bridge.connection = original;
        }
      });
    },
  );

  test("focuses a ready sibling host's colliding pane without replacing another session", async () => {
    await withIndependentClients(async (calls, held) => {
      const snapshot = partitionState();
      const beta = {
        ...snapshot.sessionsByConnectionId.beta,
        navigationMode: "browser-local" as const,
      };
      __storeTesting.replaceState({
        ...snapshot,
        sessionsByConnectionId: { ...snapshot.sessionsByConnectionId, beta },
      });
      const alphaBefore = structuredClone(
        store.get().sessionsByConnectionId.alpha,
      );
      held.resolve({});
      expect(
        await store.focusQualifiedTarget({
          connectionId: "beta",
          runtimeGeneration: 1,
          workspaceId: "same-workspace",
          paneId: "same-pane",
        }),
      ).toBe(true);
      expect(
        calls.some(
          (call) => call.host === "beta" && call.method === "pane.get",
        ),
      ).toBe(true);
      expect(calls.some((call) => call.host === "alpha")).toBe(false);
      expect(store.get().sessionsByConnectionId.alpha).toEqual(alphaBefore);
      expect(store.get().sessionsByConnectionId.beta.selectedPaneId).toBe(
        "same-pane",
      );
    });
  });
  test("notification navigation retains a sibling owner's context without activating it globally", async () => {
    await withIndependentClients(async (calls, held) => {
      held.resolve({});
      const before = structuredClone(store.get().sessionsByConnectionId.alpha);
      const target = taskNotificationTarget("beta", 1, pane("beta", "done"));
      expect(await store.focusTaskNotificationTarget(target)).toMatchObject({
        pane_id: target.paneId,
        workspace_id: target.workspaceId,
        agent: "beta",
      });
      expect(
        calls.some(
          (call) => call.host === "beta" && call.method === "pane.get",
        ),
      ).toBe(true);
      expect(calls.some((call) => call.host === "alpha")).toBe(false);
      expect(store.get().activeConnectionId).toBe("alpha");
      expect(store.get().sessionsByConnectionId.alpha).toEqual(before);
    });
  });
  test("Spaces notification enters only its admitted host after prechecks", async () => {
    await withIndependentClients(async (calls, held) => {
      held.resolve({});
      const original = bridge.setActiveConnection;
      bridge.setActiveConnection = (() =>
        10) as typeof bridge.setActiveConnection;
      let retired = 0;
      try {
        const target = taskNotificationTarget("beta", 1, pane("beta", "done"));
        expect(
          await store.focusTaskNotificationTarget(target, {
            activateConnection: true,
            beforeFocus: () => {
              retired++;
              expect(
                calls.some(
                  (call) => call.host === "beta" && call.method === "pane.get",
                ),
              ).toBe(true);
              expect(
                calls.some((call) => call.method === "workspace.focus"),
              ).toBe(false);
            },
          }),
        ).toMatchObject({ pane_id: target.paneId, agent: "beta" });
        expect(retired).toBe(1);
        expect(store.get().activeConnectionId).toBe("beta");
      } finally {
        bridge.setActiveConnection = original;
      }
    });
  });
  test("refused notification prechecks leave the current presentation and Spaces owner alone", async () => {
    await withIndependentClients(async (_calls, held) => {
      held.resolve({});
      let retired = false;
      const result = await store.focusTaskNotificationTarget(
        {
          ...taskNotificationTarget("beta", 1, pane("beta", "done")),
          agentSessionId: "retired-session",
        },
        {
          activateConnection: true,
          beforeFocus: () => {
            retired = true;
          },
        },
      );
      expect(result).toBeUndefined();
      expect(retired).toBe(false);
      expect(store.get().activeConnectionId).toBe("alpha");
    });
  });
  test.each(["resolve", "reject"] as const)(
    "an older delayed Beta notification cannot leave a newer admitted Gamma host (%s)",
    async (completion) => {
      await withIndependentClients(async (calls, held) => {
        held.resolve({});
        const state = store.get();
        __storeTesting.replaceState({
          ...state,
          connections: [
            ...state.connections,
            {
              id: "gamma",
              label: "Gamma",
              source: "test",
              is_default: false,
              state: "ready",
              generation: 1,
            },
          ],
          sessionsByConnectionId: {
            ...state.sessionsByConnectionId,
            gamma: session("gamma"),
          },
        });
        const connection = bridge.connection;
        const activate = bridge.setActiveConnection;
        const betaStarted = Promise.withResolvers<void>();
        const betaLookup = Promise.withResolvers<void>();
        bridge.setActiveConnection = (() =>
          10) as typeof bridge.setActiveConnection;
        bridge.connection = ((id, generation) => {
          const client = connection(id, generation);
          return {
            ...client,
            call: actingHost(
              async (method: string, params?: Record<string, unknown>) => {
                if (id === "beta" && method === "pane.get") {
                  betaStarted.resolve();
                  await betaLookup.promise;
                }
                return client.call(method, params);
              },
            ),
          };
        }) as typeof bridge.connection;
        let request = 1;
        let obsoleteRetired = false;
        try {
          const beta = store.focusTaskNotificationTarget(
            taskNotificationTarget("beta", 1, pane("beta", "idle")),
            {
              activateConnection: true,
              isCurrent: () => request === 1,
              beforeFocus: () => {
                obsoleteRetired = true;
              },
            },
          );
          await betaStarted.promise;
          request = 2;
          expect(
            await store.focusTaskNotificationTarget(
              taskNotificationTarget("gamma", 1, pane("gamma", "idle")),
              {
                activateConnection: true,
                isCurrent: () => request === 2,
              },
            ),
          ).toMatchObject({ agent: "gamma" });
          expect(store.get().activeConnectionId).toBe("gamma");
          if (completion === "reject")
            betaLookup.reject(new Error("Superseded lookup failed"));
          else betaLookup.resolve();
          expect(await beta).toBe(false);
          expect(store.get().activeConnectionId).toBe("gamma");
          expect(obsoleteRetired).toBe(false);
          expect(store.get().notice).toBeNull();
          expect(
            calls.some(
              (call) =>
                call.host === "beta" && call.method === "workspace.focus",
            ),
          ).toBe(false);
        } finally {
          betaLookup.resolve();
          bridge.setActiveConnection = activate;
        }
      });
    },
  );
  test("a superseded notification already queued behind native focus does not dispatch", async () => {
    await withIndependentClients(async (calls, held) => {
      const connection = bridge.connection;
      const alphaStarted = Promise.withResolvers<void>();
      bridge.connection = ((id, generation) => {
        const client = connection(id, generation);
        return {
          ...client,
          call: actingHost(
            async (method: string, params?: Record<string, unknown>) => {
              if (id === "alpha" && method === "workspace.focus")
                alphaStarted.resolve();
              return client.call(method, params);
            },
          ),
        };
      }) as typeof bridge.connection;
      const first = store.focusQualifiedTarget({
        connectionId: "alpha",
        runtimeGeneration: 1,
        workspaceId: "same-workspace",
        paneId: null,
      });
      await alphaStarted.promise;
      const beforeFocus = Promise.withResolvers<void>();
      let current = true;
      const obsolete = store.focusTaskNotificationTarget(
        taskNotificationTarget("beta", 1, pane("beta", "idle")),
        {
          isCurrent: () => current,
          beforeFocus: () => beforeFocus.resolve(),
          activateConnection: true,
        },
      );
      await beforeFocus.promise;
      current = false;
      held.resolve({});
      await first;
      expect(await obsolete).toBe(false);
      expect(
        calls.some(
          (call) => call.host === "beta" && call.method === "workspace.focus",
        ),
      ).toBe(false);
      expect(store.get().activeConnectionId).toBe("alpha");
    });
  });
  test("supersession after native focus succeeds still prevents host activation", async () => {
    await withIndependentClients(async (_calls, held) => {
      held.resolve({});
      const focus = store.focusQualifiedTarget;
      const activate = bridge.setActiveConnection;
      bridge.setActiveConnection = (() =>
        10) as typeof bridge.setActiveConnection;
      let current = true;
      store.focusQualifiedTarget = async (target) => {
        const admitted = await focus(target);
        current = false;
        return admitted;
      };
      try {
        expect(
          await store.focusTaskNotificationTarget(
            taskNotificationTarget("beta", 1, pane("beta", "idle")),
            {
              activateConnection: true,
              isCurrent: () => current,
            },
          ),
        ).toBe(false);
        expect(store.get().activeConnectionId).toBe("alpha");
        expect(store.get().notice).toBeNull();
      } finally {
        store.focusQualifiedTarget = focus;
        bridge.setActiveConnection = activate;
      }
    });
  });
  test("a queued notification cannot focus a replacement session after its original lookup was admitted", async () => {
    await withIndependentClients(async (calls, held) => {
      const connection = bridge.connection;
      const focusStarted = Promise.withResolvers<void>();
      const sessionRead = Promise.withResolvers<void>();
      let identity = "synthetic-original";
      bridge.connection = ((id, generation) => {
        const client = connection(id, generation);
        return {
          ...client,
          call: actingHost(
            async (method: string, params?: Record<string, unknown>) => {
              if (method === "workspace.focus") focusStarted.resolve();
              if (method === "agent_session.get") {
                const captured = identity;
                sessionRead.resolve();
                return { session: { value: captured } };
              }
              const result = await client.call(method, params);
              return method === "pane.get"
                ? {
                    ...result,
                    pane: {
                      ...result.pane,
                      agent_session: { value: identity },
                    },
                  }
                : result;
            },
          ),
        };
      }) as typeof bridge.connection;
      const first = store.focusQualifiedTarget({
        connectionId: "beta",
        runtimeGeneration: 1,
        workspaceId: "same-workspace",
        paneId: null,
      });
      await focusStarted.promise;
      const notification = store.focusTaskNotificationTarget({
        connectionId: "beta",
        runtimeGeneration: 1,
        workspaceId: "same-workspace",
        paneId: "same-pane",
        agentSessionId: identity,
      });
      await sessionRead.promise;
      identity = "synthetic-replacement";
      held.resolve({});
      await first;
      expect(await notification).toBe(false);
      expect(calls.filter((call) => call.method === "workspace.focus")).toEqual(
        [{ host: "beta", method: "workspace.focus" }],
      );
      expect(calls.some((call) => call.method === "tab.focus")).toBe(false);
      expect(store.get().notice?.message).toBe(
        "Notification target is unavailable",
      );
    });
  });
  test("browser-observed completion without an original session remains visible without a replacement target", async () => {
    await withIndependentClients(async () => {
      const connection = bridge.connection;
      let status: WorldAgentStatus = "working";
      bridge.connection = ((id, generation) => {
        const client = connection(id, generation);
        return {
          ...client,
          call: actingHost(
            async (method: string, params?: Record<string, unknown>) =>
              method === "pane.list"
                ? { panes: [pane("alpha", status)] }
                : client.call(method, params),
          ),
        };
      }) as typeof bridge.connection;
      __storeTesting.replaceState({
        ...store.get(),
        taskNotificationsEnabled: true,
        taskNotificationTransport: "push",
      });
      await store.refresh();
      status = "done";
      await store.refresh();
      expect(store.get().notice?.message).toBe("alpha · finished");
      expect(store.get().notice?.actionPaneId).toBeUndefined();
      expect(store.get().notice?.detail).toContain(
        "session identity is unavailable",
      );
    });
  });
  test("a missing creation capability on beta does not block an independently admitted alpha creation", async () => {
    await withIndependentClients(async (calls, held) => {
      held.resolve({});
      const before = store.get();
      const beta = {
        ...before.sessionsByConnectionId.beta,
        navigationMode: "browser-local" as const,
        browserNavigation: {
          revision: 1,
          workspaceId: "same-workspace",
          tabIds: { "same-workspace": "same-tab" },
          paneIds: { "same-tab": "same-pane" },
        },
        endpointAvailability: {
          "same-terminal": { methods: ["pane.focus"], capabilities: [] },
        },
      };
      __storeTesting.replaceState({
        ...before,
        sessionsByConnectionId: { ...before.sessionsByConnectionId, beta },
      });
      await expect(
        store.createQualifiedTab(
          { connectionId: "beta", runtimeGeneration: 1 },
          "same-workspace",
        ),
      ).rejects.toThrow("tab.create");
      expect(
        calls.some(
          (call) => call.host === "beta" && call.method === "tab.create",
        ),
      ).toBe(false);
      await store.createQualifiedTab(
        { connectionId: "alpha", runtimeGeneration: 1 },
        "same-workspace",
      );
      expect(calls.filter((call) => call.method === "tab.create")).toEqual([
        { host: "alpha", method: "tab.create" },
      ]);
    });
  });
  test("a notification cannot navigate to a reused pane in a different workspace", async () => {
    await withIndependentClients(async (calls, held) => {
      held.resolve({});
      const target = taskNotificationTarget("beta", 1, {
        ...pane("beta", "done"),
        workspace_id: "retired-workspace",
      });
      await store.focusTaskNotificationTarget(target);
      expect(
        calls.filter(
          (call) =>
            call.method === "workspace.focus" || call.method === "tab.focus",
        ),
      ).toEqual([]);
      expect(store.get().activeConnectionId).toBe("alpha");
      expect(store.get().notice?.kind === "error" || !!store.get().error).toBe(
        true,
      );
    });
  });
  test("a session-qualified notification cannot open a replacement agent session in the same pane", async () => {
    await withIndependentClients(async (calls, held) => {
      held.resolve({});
      // Additive target identity; the wire spelling may evolve with the
      // producer, but losing the captured session must never admit its successor.
      const target = {
        ...taskNotificationTarget("beta", 1, pane("beta", "done")),
        agentSessionId: "synthetic-original-session",
      };
      await store.focusTaskNotificationTarget(target);
      expect(
        calls.some(
          (call) =>
            call.method === "workspace.focus" || call.method === "tab.focus",
        ),
      ).toBe(false);
      expect(store.get().activeConnectionId).toBe("alpha");
      expect(store.get().notice?.kind === "error" || !!store.get().error).toBe(
        true,
      );
    });
  });
  test.each(["disconnected", "error"] as const)(
    "notification admission rejects a %s owner even when its generation is unchanged",
    (state) => {
      const snapshot = partitionState();
      const target = taskNotificationTarget("beta", 1, pane("beta", "done"));
      expect(
        taskNotificationTargetIsCurrent(
          {
            connections: snapshot.connections.map((connection) =>
              connection.id === "beta" ? { ...connection, state } : connection,
            ),
          },
          target,
        ),
      ).toBe(false);
    },
  );

  test("a stalled focus on alpha does not serialize independent beta focus behind it", async () => {
    await withIndependentClients(async (calls, held) => {
      const alpha = store.focusQualifiedTarget({
        connectionId: "alpha",
        runtimeGeneration: 1,
        workspaceId: "same-workspace",
        paneId: null,
      });
      const beta = store.focusQualifiedTarget({
        connectionId: "beta",
        runtimeGeneration: 1,
        workspaceId: "same-workspace",
        paneId: null,
      });
      try {
        // Flush the existing async focus dispatch chain, without a timeout or status loop.
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        expect(
          calls
            .filter((call) => call.method === "workspace.focus")
            .map((call) => call.host)
            .sort(),
        ).toEqual(["alpha", "beta"]);
      } finally {
        held.resolve({});
        await Promise.allSettled([alpha, beta]);
      }
    });
  });

  test("captured operational commands and endpoint publication stay on alpha after beta focus", async () => {
    await withIndependentClients(async (calls) => {
      const alpha = operationalStore({
        connectionId: "alpha",
        runtimeGeneration: 1,
      });
      __storeTesting.replaceState(
        activateConnectionState(store.get(), "beta", 11),
      );
      await alpha.zoomPane("same-pane");
      expect(calls.filter((call) => call.method === "pane.zoom")).toEqual([
        { host: "alpha", method: "pane.zoom" },
      ]);
      const client = bridge.connection("alpha", 1);
      store.setTerminalEndpoint(client, "same-terminal", {
        methods: ["pane.focus"],
        capabilities: [],
      });
      expect(
        alpha.get().endpointAvailability["same-terminal"]?.methods,
      ).toContain("pane.focus");
      expect(store.get().endpointAvailability["same-terminal"]).toBeUndefined();
      const current = store.get();
      __storeTesting.replaceState({
        ...current,
        connections: current.connections.map((connection) =>
          connection.id === "alpha"
            ? { ...connection, generation: 2 }
            : connection,
        ),
      });
      const before = calls.length;
      await expect(alpha.zoomPane("same-pane")).resolves.toBeUndefined();
      expect(calls).toHaveLength(before);
    });
  });

  test.each(["replacement", "removal"] as const)(
    "catalogue %s retires beta terminal presenters without detaching alpha",
    async (transition) => {
      const previous = store.get();
      const disposals: Array<{ host: string; remote: boolean }> = [];
      const releaseAlpha = registerTerminalConnectionDisposer(
        { connectionId: "alpha", generation: 1 },
        (remote) => disposals.push({ host: "alpha", remote }),
      );
      const releaseBeta = registerTerminalConnectionDisposer(
        { connectionId: "beta", generation: 1 },
        (remote) => disposals.push({ host: "beta", remote }),
      );
      try {
        const snapshot = partitionState();
        __storeTesting.replaceState(snapshot);
        __storeTesting.applyCatalog(
          transition === "removal"
            ? snapshot.connections.filter((entry) => entry.id !== "beta")
            : snapshot.connections.map((entry) =>
                entry.id === "beta" ? { ...entry, generation: 2 } : entry,
              ),
          "alpha",
        );
        expect(disposals).toEqual([{ host: "beta", remote: false }]);
        expect(store.get().sessionsByConnectionId.alpha.panes).toEqual(
          snapshot.sessionsByConnectionId.alpha.panes,
        );
        if (transition === "removal")
          expect(store.get().sessionsByConnectionId.beta).toBeUndefined();
        else expect(store.get().sessionsByConnectionId.beta.panes).toEqual([]);
      } finally {
        releaseAlpha();
        releaseBeta();
        __storeTesting.replaceState(previous);
      }
    },
  );
});

describe("Git folder actions", () => {
  test.each([
    ["stage", -1],
    ["unstage", 0],
    ["discard_unstaged", 1],
    ["delete_untracked", 2],
  ] as const)(
    "%s reports progress and refreshes after failure at %d",
    async (gitAction, failAt) => {
      const previousState = store.get();
      const originalConnection = bridge.connection;
      const entries = ["one.ts", "two.ts", "three.ts"].map((path) => ({
        path,
        old_path: `old/${path}`,
        mtime_ms: 123,
        size: 456,
      }));
      const mutations: Record<string, unknown>[] = [];
      const refreshCalls: string[] = [];
      bridge.connection = () => ({
        connectionId: "alpha",
        generation: 10,
        serverRuntimeGeneration: 1,
        isCurrent: () => true,
        acceptsServerGeneration: (generation) => generation === 1,
        call: actingHost(async (method, params) => {
          if (method === "git.file_action") {
            mutations.push(params!);
            if (mutations.length - 1 === failAt)
              throw new Error("File changed");
            return {};
          }
          refreshCalls.push(method);
          return {};
        }),
      });
      try {
        __storeTesting.replaceState(partitionState());
        const result = await store.runGitFileActionBatch(
          "same-workspace",
          gitAction,
          entries,
        );
        const completed = failAt < 0 ? entries.length : failAt;
        expect(result).toBe(failAt < 0 ? completed : undefined);
        expect(mutations).toEqual(
          entries
            .slice(0, failAt < 0 ? entries.length : failAt + 1)
            .map((entry) => ({
              workspace_id: "same-workspace",
              action: gitAction,
              ...entry,
            })),
        );
        expect(refreshCalls).toEqual(
          completed
            ? ["workspace.list", "tab.list", "pane.list", "agent.list"]
            : [],
        );
        expect(store.get().notice?.kind).toBe(failAt < 0 ? "success" : "error");
        if (failAt >= 0) {
          expect(store.get().notice?.detail).toBe(
            `${completed} of 3 files completed. File changed`,
          );
        }
      } finally {
        bridge.connection = originalConnection;
        __storeTesting.replaceState(previousState);
      }
    },
  );
});

describe("connection-partitioned store state", () => {
  test("keeps the store generation aligned when pausing an already-disconnected bridge", () => {
    const previousLocalStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { setItem: () => undefined },
    });
    try {
      const before = bridge.clientGeneration;
      expect(bridge.status).toBe("disconnected");
      store.pauseConnection();
      expect(bridge.clientGeneration).toBe(before + 1);
      expect(store.get().connectionGeneration).toBe(bridge.clientGeneration);
    } finally {
      if (previousLocalStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        Object.defineProperty(globalThis, "localStorage", {
          configurable: true,
          value: previousLocalStorage,
        });
      }
    }
  });

  test("uses distinct notices for reconnecting and resuming browser sync", () => {
    const previousState = store.get();
    const previousLocalStorage = globalThis.localStorage;
    const originalConnect = bridge.connect;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { setItem: () => undefined },
    });
    bridge.connect = () => undefined;
    try {
      __storeTesting.replaceState({
        ...partitionState(),
        status: "disconnected",
        automaticUpdateChecksEnabled: false,
      });
      store.resumeConnection();
      expect(store.get().notice?.message).toBe("Reconnecting browser");

      __storeTesting.replaceState({
        ...partitionState(),
        status: "disconnected",
        connectionPaused: true,
        automaticUpdateChecksEnabled: false,
      });
      store.resumeConnection();
      expect(store.get().notice?.message).toBe("Resuming browser sync");
    } finally {
      bridge.connect = originalConnect;
      __storeTesting.replaceState(previousState);
      if (previousLocalStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        Object.defineProperty(globalThis, "localStorage", {
          configurable: true,
          value: previousLocalStorage,
        });
      }
    }
  });

  test("rearms terminal attachment when status polling recovers a failed catalog", async () => {
    const previousState = store.get();
    const originalCall = bridge.call;
    const snapshot = {
      ...partitionState(),
      terminalAttachEpoch: 7,
    };
    bridge.call = (async (method: string) => {
      expect(method).toBe("bridge.status");
      return {
        clients: 2,
        terminals: [],
        connections: snapshot.connections,
        default_connection_id: snapshot.defaultConnectionId,
      };
    }) as typeof bridge.call;
    try {
      __storeTesting.replaceState(snapshot);
      __storeTesting.markTerminalReattachPending();

      await __storeTesting.refreshBridgeStatus();

      expect(store.get().terminalAttachEpoch).toBe(8);
      expect(store.get().bridgeStatus?.clients).toBe(2);
      expect(__storeTesting.rearmTerminalAttachmentsAfterCatalog(true)).toBe(
        false,
      );
    } finally {
      bridge.call = originalCall;
      __storeTesting.replaceState(previousState);
    }
  });

  test("preserves profile DTO fields across transition bridge-status catalogs", () => {
    const previous = [
      {
        ...partitionState().connections[0],
        type: "local" as const,
        read_only: false,
        auto_connect: true,
        control_socket_path: "/tmp/alpha.sock",
        client_socket_path: "/tmp/alpha-client.sock",
      },
    ];
    const merged = mergeConnectionCatalog(previous, [
      {
        id: "alpha",
        label: "Alpha renamed",
        source: "local-profile",
        is_default: true,
        state: "connecting",
        generation: 2,
      },
    ]);
    expect(merged[0]).toMatchObject({
      label: "Alpha renamed",
      state: "connecting",
      generation: 2,
      type: "local",
      read_only: false,
      auto_connect: true,
      control_socket_path: "/tmp/alpha.sock",
      client_socket_path: "/tmp/alpha-client.sock",
    });
  });

  test("preserves SSH profile DTO fields across transition status catalogs", () => {
    const previous = [
      {
        ...partitionState().connections[0],
        source: "ssh-profile",
        type: "ssh" as const,
        read_only: false,
        auto_connect: true,
        ssh_destination: "operator@dev-box",
        remote_control_socket_path: "/remote/herdr.sock",
        remote_client_socket_path: "/remote/herdr-client.sock",
      },
    ];
    const merged = mergeConnectionCatalog(previous, [
      {
        id: "alpha",
        label: "Remote renamed",
        source: "ssh-profile",
        is_default: true,
        state: "connecting",
        generation: 2,
      },
    ]);
    expect(merged[0]).toMatchObject({
      label: "Remote renamed",
      type: "ssh",
      ssh_destination: "operator@dev-box",
      remote_control_socket_path: "/remote/herdr.sock",
      remote_client_socket_path: "/remote/herdr-client.sock",
    });
  });

  test("drops opposite transport fields when a profile changes type", () => {
    const previous = [
      {
        ...partitionState().connections[0],
        type: "local" as const,
        read_only: false,
        auto_connect: false,
        control_socket_path: "/tmp/old-control.sock",
        client_socket_path: "/tmp/old-render.sock",
      },
    ];
    const [changed] = mergeConnectionCatalog(previous, [
      {
        id: "alpha",
        label: "Remote Alpha",
        source: "ssh-profile",
        is_default: true,
        state: "disconnected",
        generation: 2,
        type: "ssh",
        read_only: false,
        auto_connect: false,
        ssh_destination: "operator@dev-box",
        remote_control_socket_path: "/remote/herdr.sock",
        remote_client_socket_path: "/remote/herdr-client.sock",
      },
    ]);
    expect(changed.type).toBe("ssh");
    expect(changed.control_socket_path).toBeUndefined();
    expect(changed.client_socket_path).toBeUndefined();
    expect(changed.ssh_destination).toBe("operator@dev-box");
  });

  test("restores sessions whose server resource IDs deliberately collide", () => {
    const alpha = partitionState();
    const beta = activateConnectionState(alpha, "beta", 11);

    expect(beta.activeConnectionId).toBe("beta");
    expect(beta.workspaces[0]?.label).toBe("beta");
    expect(beta.pendingFocusWorkspaceId).toBe("beta-pending");
    expect(beta.recentPaneIds).toEqual(["beta-recent", "same-pane"]);

    const restoredAlpha = activateConnectionState(beta, "alpha", 12);
    expect(restoredAlpha.workspaces[0]?.label).toBe("alpha");
    expect(restoredAlpha.pendingFocusWorkspaceId).toBe("alpha-pending");
    expect(restoredAlpha.recentPaneIds).toEqual(["alpha-recent", "same-pane"]);
  });

  test("empties active resources on a runtime replacement", () => {
    const snapshot = partitionState();
    const connections = snapshot.connections.map((connection) =>
      connection.id === "alpha" ? { ...connection, generation: 2 } : connection,
    );
    const reconciliation = reconcileConnectionCatalogSessions(
      snapshot,
      connections,
    );

    expect(reconciliation.activeRuntimeChanged).toBe(true);
    expect(reconciliation.activeSession).toMatchObject({
      serverRuntimeGeneration: 2,
      workspaces: [],
      tabs: [],
      panes: [],
      layout: null,
      selectedPaneId: null,
      pendingFocusWorkspaceId: null,
    });
    expect(reconciliation.activeSession?.panes).not.toContainEqual(
      expect.objectContaining({ terminal_id: "same-terminal" }),
    );
  });

  test("falls back to the default when the active profile is removed", () => {
    const originalSetActiveConnection = bridge.setActiveConnection;
    bridge.setActiveConnection = (() =>
      22) as typeof bridge.setActiveConnection;
    try {
      const snapshot = activateConnectionState(partitionState(), "beta", 11);
      __storeTesting.replaceState(snapshot);
      __storeTesting.applyCatalog(
        snapshot.connections.filter((connection) => connection.id === "alpha"),
        "alpha",
      );
      expect(store.get().activeConnectionId).toBe("alpha");
      expect(store.get().connectionGeneration).toBe(22);
      expect(store.get().workspaces[0]?.label).toBe("alpha");
    } finally {
      bridge.setActiveConnection = originalSetActiveConnection;
      __storeTesting.replaceState(partitionState());
    }
  });

  test("opens the connection this browser was last on, else the default", () => {
    const originalSetActiveConnection = bridge.setActiveConnection;
    bridge.setActiveConnection = (() =>
      22) as typeof bridge.setActiveConnection;
    const previousStorage = globalThis.localStorage;
    const stored = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => stored.set(key, value),
        removeItem: (key: string) => stored.delete(key),
      },
    });
    try {
      const pick = (last: string) => {
        stored.set("herdr-world:foundation-v2:lastConnection", last);
        const snapshot = { ...partitionState(), activeConnectionId: "gone" };
        __storeTesting.replaceState(snapshot);
        __storeTesting.applyCatalog(snapshot.connections, "alpha");
        return store.get().activeConnectionId;
      };
      expect(pick("beta")).toBe("beta");
      // One the catalog no longer has gives way to the default.
      expect(pick("removed")).toBe("alpha");
      expect(stored.get("herdr-world:foundation-v2:lastConnection")).toBe(
        "alpha",
      );
      store.selectConnection("beta");
      expect(stored.get("herdr-world:foundation-v2:lastConnection")).toBe(
        "beta",
      );

      __storeTesting.replaceState({
        ...partitionState(),
        activeConnectionId: "startup-default",
        connections: [],
      });
      __storeTesting.handleBridgeHello({
        default_connection_id: "startup-default",
      });
      expect(store.get().activeConnectionId).toBe("beta");
      // Reconnecting preserves this tab's choice even if another tab switched.
      store.selectConnection("startup-default");
      stored.set("herdr-world:foundation-v2:lastConnection", "beta");
      __storeTesting.handleBridgeHello({
        default_connection_id: "startup-default",
      });
      expect(store.get().activeConnectionId).toBe("startup-default");
    } finally {
      bridge.setActiveConnection = originalSetActiveConnection;
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: previousStorage,
      });
      __storeTesting.replaceState(partitionState());
    }
  });

  test("publishes an empty active session before replacement refresh", () => {
    const originalAdvanceGeneration = bridge.advanceActiveConnectionGeneration;
    bridge.advanceActiveConnectionGeneration = (() =>
      99) as typeof bridge.advanceActiveConnectionGeneration;
    try {
      const snapshot = partitionState();
      __storeTesting.replaceState(snapshot);
      __storeTesting.applyCatalog(
        snapshot.connections.map((connection) =>
          connection.id === "alpha"
            ? { ...connection, generation: 2 }
            : connection,
        ),
        "alpha",
      );
      expect(store.get()).toMatchObject({
        activeConnectionId: "alpha",
        connectionGeneration: 99,
        serverRuntimeGeneration: 2,
        workspaces: [],
        tabs: [],
        panes: [],
        layout: null,
        selectedPaneId: null,
      });
    } finally {
      bridge.advanceActiveConnectionGeneration = originalAdvanceGeneration;
      __storeTesting.replaceState(partitionState());
    }
  });

  test("invalidates an inactive replacement before it can be restored", () => {
    const snapshot = partitionState();
    const connections = snapshot.connections.map((connection) =>
      connection.id === "beta" ? { ...connection, generation: 2 } : connection,
    );
    const reconciliation = reconcileConnectionCatalogSessions(
      snapshot,
      connections,
    );
    const reconciled: State = {
      ...snapshot,
      ...(reconciliation.activeSession ?? {}),
      connections,
      sessionsByConnectionId: reconciliation.sessionsByConnectionId,
    };
    const beta = activateConnectionState(reconciled, "beta", 11);

    expect(beta.serverRuntimeGeneration).toBe(2);
    expect(beta.workspaces).toEqual([]);
    expect(beta.tabs).toEqual([]);
    expect(beta.panes).toEqual([]);
    expect(beta.selectedPaneId).toBeNull();
    expect(beta.sessionsByConnectionId.beta?.panes).toEqual([]);
  });

  test("drives real refresh and action paths without stale publication after a switch", async () => {
    const originalConnection = bridge.connection;
    const originalSetActiveConnection = bridge.setActiveConnection;
    let activeConnectionId = "alpha";
    let browserGeneration = 10;
    let mode: "refresh" | "action" = "refresh";
    let startedRefreshCalls = 0;
    let signalRefreshStarted!: () => void;
    const refreshStarted = new Promise<void>((resolve) => {
      signalRefreshStarted = resolve;
    });
    let resolveWorkspaces!: (value: unknown) => void;
    let resolveTabs!: (value: unknown) => void;
    let resolvePanes!: (value: unknown) => void;
    let resolveAction!: (value: unknown) => void;
    const workspaceResult = new Promise((resolve) => {
      resolveWorkspaces = resolve;
    });
    const tabResult = new Promise((resolve) => {
      resolveTabs = resolve;
    });
    const paneResult = new Promise((resolve) => {
      resolvePanes = resolve;
    });
    const actionResult = new Promise((resolve) => {
      resolveAction = resolve;
    });
    const callsFor = ((method: string) => {
      if (mode === "action") return actionResult;
      startedRefreshCalls += 1;
      if (startedRefreshCalls === 3) signalRefreshStarted();
      if (method === "workspace.list") return workspaceResult;
      if (method === "tab.list") return tabResult;
      if (method === "pane.list") return paneResult;
      return Promise.reject(new Error(`unexpected method: ${method}`));
    }) as ConnectionClient["call"];

    bridge.connection = ((
      connectionId = activeConnectionId,
      serverRuntimeGeneration: number | null = 1,
    ) => {
      const generation = browserGeneration;
      return {
        connectionId,
        generation,
        serverRuntimeGeneration,
        call: callsFor,
        isCurrent: () =>
          activeConnectionId === connectionId &&
          browserGeneration === generation,
        acceptsServerGeneration: (value: unknown) =>
          value === serverRuntimeGeneration,
      };
    }) as typeof bridge.connection;
    bridge.setActiveConnection = ((connectionId: string) => {
      if (connectionId !== activeConnectionId) {
        activeConnectionId = connectionId;
        browserGeneration += 1;
      }
      return browserGeneration;
    }) as typeof bridge.setActiveConnection;

    try {
      __storeTesting.replaceState(partitionState());
      const refresh = store.refresh();
      await refreshStarted;
      expect(store.selectConnection("beta")).toBe(true);
      resolveWorkspaces({ workspaces: session("stale-refresh").workspaces });
      resolveTabs({ tabs: session("stale-refresh").tabs });
      resolvePanes({ panes: session("stale-refresh").panes });
      await refresh;
      expect(store.get().activeConnectionId).toBe("beta");
      expect(store.get().workspaces[0]?.label).toBe("beta");
      expect(store.get().error).toBeNull();
      expect(store.get().notice).toBeNull();

      activeConnectionId = "alpha";
      browserGeneration = 20;
      mode = "action";
      __storeTesting.replaceState({
        ...partitionState(),
        connectionGeneration: browserGeneration,
      });
      const action = store.createWorkspace("stale-action");
      expect(store.selectConnection("beta")).toBe(true);
      resolveAction({ workspace: { workspace_id: "same-workspace" } });
      await action;
      expect(store.get().activeConnectionId).toBe("beta");
      expect(store.get().workspaces[0]?.label).toBe("beta");
      expect(store.get().error).toBeNull();
      expect(store.get().notice).toBeNull();
    } finally {
      bridge.connection = originalConnection;
      bridge.setActiveConnection = originalSetActiveConnection;
      __storeTesting.replaceState(partitionState());
    }
  });

  test("filters inactive events and keeps task transitions partitioned", () => {
    const snapshot = activateConnectionState(partitionState(), "beta", 11);
    expect(connectionEventIsActive(snapshot, "alpha")).toBe(false);
    expect(connectionEventIsActive(snapshot, "beta")).toBe(true);
    expect(connectionEventIsActive(snapshot, "beta", 0, true)).toBe(false);
    expect(connectionEventIsActive(snapshot, "beta", 1, true)).toBe(true);

    const tracker = new TaskCompletionTracker();
    expect(tracker.update("alpha", [pane("alpha", "working")])).toEqual([]);
    expect(tracker.update("beta", [pane("beta", "done")])).toEqual([]);
    expect(tracker.update("alpha", [pane("alpha", "done")])).toEqual([
      pane("alpha", "done"),
    ]);
    expect(tracker.update("beta", [pane("beta", "working")])).toEqual([]);
    expect(tracker.update("beta", [pane("beta", "idle")])).toEqual([
      pane("beta", "idle"),
    ]);
    tracker.reset("alpha");
    expect(tracker.update("alpha", [pane("alpha", "done")])).toEqual([]);
  });

  test("fences room mutations and preserves acknowledged creation after runtime retirement", async () => {
    const previousState = store.get();
    const originalConnection = bridge.connection;
    const target = { connectionId: "alpha", runtimeGeneration: 1 };
    const mutations: Array<{
      method: string;
      run: () => Promise<unknown>;
    }> = [
      {
        method: "tab.create",
        run: () => store.createQualifiedTab(target, "same-workspace"),
      },
      {
        method: "workspace.create",
        run: () => store.createQualifiedWorkspace(target, "New room"),
      },
      {
        method: "workspace.close",
        run: () => store.closeQualifiedWorkspace(target, "same-workspace"),
      },
    ];

    try {
      const preDispatchCalls: string[] = [];
      bridge.connection = (() => ({
        connectionId: "beta",
        generation: 11,
        serverRuntimeGeneration: 1,
        call: actingHost(async (method: string) => {
          preDispatchCalls.push(method);
          return {};
        }),
        isCurrent: () => true,
        acceptsServerGeneration: (generation: unknown) => generation === 1,
      })) as typeof bridge.connection;
      __storeTesting.replaceState(
        activateConnectionState(partitionState(), "beta", 11),
      );
      for (const mutation of mutations) {
        await expect(mutation.run()).rejects.toThrow("selected host changed");
      }
      expect(preDispatchCalls).toEqual([]);

      for (const mutation of mutations) {
        __storeTesting.replaceState(partitionState());
        const gate = Promise.withResolvers<void>();
        const started = Promise.withResolvers<void>();
        const calls: Array<{ connectionId: string; method: string }> = [];
        bridge.connection = ((connectionId = "alpha") => ({
          connectionId,
          generation: 10,
          serverRuntimeGeneration: 1,
          call: actingHost(async (method: string) => {
            calls.push({ connectionId, method });
            started.resolve();
            await gate.promise;
            return {};
          }),
          isCurrent: () => true,
          acceptsServerGeneration: (generation: unknown) => generation === 1,
        })) as typeof bridge.connection;

        const pending = mutation.run();
        await started.promise;
        const replaced = partitionState();
        __storeTesting.replaceState({
          ...replaced,
          connections: replaced.connections.map((connection) =>
            connection.id === "alpha"
              ? { ...connection, generation: 2 }
              : connection,
          ),
        });
        gate.resolve();

        if (
          mutation.method === "tab.create" ||
          mutation.method === "workspace.create"
        ) {
          // Acknowledged: World's reply names only the connection it ran on.
          expect(await pending).toEqual({
            created: { connection_id: "alpha", connection_generation: 1 },
          });
        } else {
          await expect(pending).rejects.toThrow("selected host changed");
        }
        expect(calls).toEqual([
          { connectionId: "alpha", method: mutation.method },
        ]);
      }
    } finally {
      bridge.connection = originalConnection;
      __storeTesting.replaceState(previousState);
    }
  });

  test("carries runtime identity in browser and toast activation targets", () => {
    const target = {
      connectionId: "alpha",
      runtimeGeneration: 1,
      workspaceId: "same-workspace",
      paneId: "same-pane",
    };
    expect(taskNotificationTarget("alpha", 1, pane("alpha", "done"))).toEqual(
      target,
    );
    expect(
      taskNotificationTargetFromNotice({
        actionConnectionId: "alpha",
        actionRuntimeGeneration: 1,
        actionWorkspaceId: "same-workspace",
        actionPaneId: "same-pane",
      }),
    ).toEqual(target);
    expect(
      taskNotificationTargetFromNotice({
        actionConnectionId: "alpha",
        actionWorkspaceId: "same-workspace",
        actionPaneId: "same-pane",
      }),
    ).toBeNull();
    expect(taskNotificationTargetIsCurrent(partitionState(), target)).toBe(
      true,
    );
    expect(
      taskNotificationTargetIsCurrent(
        {
          connections: partitionState().connections.map((connection) =>
            connection.id === "alpha"
              ? { ...connection, generation: 2 }
              : connection,
          ),
        },
        target,
      ),
    ).toBe(false);
    expect(taskNotificationTag(target)).not.toBe(
      taskNotificationTag({
        ...target,
        connectionId: "alpha-1",
        paneId: "same-pane",
      }),
    );
    expect(taskNotificationTag(target)).not.toBe(
      taskNotificationTag({ ...target, runtimeGeneration: 2 }),
    );
  });

  test("rejects disconnected and replaced notification owners without selecting a host", async () => {
    const originalConnection = bridge.connection;
    const originalSetActiveConnection = bridge.setActiveConnection;
    let activeConnectionId = "beta";
    let browserGeneration = 11;
    const calls: string[] = [];
    bridge.connection = ((connectionId = activeConnectionId) => {
      const generation = browserGeneration;
      return {
        connectionId,
        generation,
        isCurrent: () =>
          activeConnectionId === connectionId &&
          browserGeneration === generation,
        call: actingHost((async (method: string) => {
          calls.push(`${connectionId}:${method}`);
          if (method === "pane.get") return { pane: pane("alpha", "idle") };
          return {};
        }) as ConnectionClient["call"]),
      };
    }) as typeof bridge.connection;
    bridge.setActiveConnection = ((connectionId: string) => {
      if (connectionId !== activeConnectionId) {
        activeConnectionId = connectionId;
        browserGeneration += 1;
      }
      return browserGeneration;
    }) as typeof bridge.setActiveConnection;

    const target = taskNotificationTarget("alpha", 1, pane("alpha", "done"));
    try {
      __storeTesting.replaceState({
        ...activateConnectionState(partitionState(), "beta", 11),
        status: "disconnected",
      });
      await store.focusTaskNotificationTarget(target);
      expect(store.get().activeConnectionId).toBe("beta");
      expect(calls).toEqual([]);

      calls.length = 0;
      activeConnectionId = "beta";
      browserGeneration = 20;
      const beta = activateConnectionState(partitionState(), "beta", 20);
      __storeTesting.replaceState({
        ...beta,
        status: "disconnected",
        connections: beta.connections.map((connection) =>
          connection.id === "alpha"
            ? { ...connection, generation: 2 }
            : connection,
        ),
      });
      await store.focusTaskNotificationTarget(target);
      expect(store.get().activeConnectionId).toBe("beta");
      expect(calls).toEqual([]);
    } finally {
      bridge.connection = originalConnection;
      bridge.setActiveConnection = originalSetActiveConnection;
      __storeTesting.replaceState(partitionState());
    }
  });
});

describe("plugin popup toggle", () => {
  test("focuses the target Space even when this browser already shows it", async () => {
    const previousState = store.get();
    const originalConnection = bridge.connection;
    const methods: string[] = [];
    bridge.connection = ((connectionId = "alpha", runtimeGeneration = 1) => ({
      connectionId,
      generation: 10,
      serverRuntimeGeneration: runtimeGeneration,
      isCurrent: () => true,
      acceptsServerGeneration: (value: unknown) => value === runtimeGeneration,
      call: actingHost(async (method: string) => {
        methods.push(method);
        if (method === "popup.close") throw new Error("popup_not_open");
        return {};
      }),
    })) as typeof bridge.connection;
    try {
      // The workspace is already marked focused, as browser-local navigation
      // projects it, but Herdr's own focus may sit on another Space.
      __storeTesting.replaceState(partitionState());
      expect(store.get().workspaces[0]?.focused).toBe(true);
      await store.togglePluginPopup("float", "toggle", {
        workspace_id: "same-workspace",
      });
      expect(methods.slice(0, 3)).toEqual([
        "popup.close",
        "workspace.focus",
        "plugin.action.invoke",
      ]);
    } finally {
      bridge.connection = originalConnection;
      __storeTesting.replaceState(previousState);
    }
  });
});

describe("stabilizeRefreshPatch", () => {
  test("establishes hydration once after first observation or reconnect even with identical topology", () => {
    const snapshot = { ...partitionState(), lastRefresh: 0 };
    const observation = {
      workspaces: structuredClone(snapshot.workspaces),
      tabs: structuredClone(snapshot.tabs),
      panes: structuredClone(snapshot.panes),
      layout: structuredClone(snapshot.layout),
      error: snapshot.error,
      lastRefresh: 123,
    };
    const patch = stabilizeRefreshPatch(snapshot, observation);
    expect(patch?.lastRefresh).toBe(123);
    expect(patch?.workspaces).toBe(snapshot.workspaces);
    expect(
      stabilizeRefreshPatch({ ...snapshot, ...patch }, observation),
    ).toBeNull();
  });

  test("returns null when a refresh reproduces the current state", () => {
    const snapshot = partitionState();
    expect(
      stabilizeRefreshPatch(snapshot, {
        workspaces: structuredClone(snapshot.workspaces),
        tabs: structuredClone(snapshot.tabs),
        panes: structuredClone(snapshot.panes),
        layout: structuredClone(snapshot.layout),
        error: null,
        lastRefresh: Date.now(),
      }),
    ).toBeNull();
  });

  test("keeps unchanged slice references and adopts changed ones", () => {
    const snapshot = partitionState();
    const panes = [pane("alpha", "working")];
    const patch = stabilizeRefreshPatch(snapshot, {
      workspaces: structuredClone(snapshot.workspaces),
      tabs: structuredClone(snapshot.tabs),
      panes,
      layout: null,
      error: null,
      lastRefresh: 123,
    });

    expect(patch?.workspaces).toBe(snapshot.workspaces);
    expect(patch?.tabs).toBe(snapshot.tabs);
    expect(patch?.layout).toBe(snapshot.layout);
    expect(patch?.panes).toBe(panes);
    expect(patch?.lastRefresh).toBe(123);
    expect(patch).not.toHaveProperty("error");
  });

  test("publishes scalar-only transitions like selection or error moves", () => {
    const snapshot = partitionState();
    const cleared = stabilizeRefreshPatch(snapshot, {
      selectedPaneId: null,
      error: null,
      lastRefresh: 5,
    });
    expect(cleared).toMatchObject({ selectedPaneId: null, lastRefresh: 5 });

    const failed = stabilizeRefreshPatch(snapshot, {
      error: "boom",
      lastRefresh: 6,
    });
    expect(failed).toMatchObject({ error: "boom", lastRefresh: 6 });
    expect(failed).not.toHaveProperty("selectedPaneId");
  });

  test("returns null when scalar values already match", () => {
    const snapshot = partitionState();
    expect(
      stabilizeRefreshPatch(snapshot, {
        selectedPaneId: snapshot.selectedPaneId,
        error: snapshot.error,
        lastRefresh: Date.now(),
      }),
    ).toBeNull();
  });

  test("publishes a focused-list observation without replacing unchanged topology", async () => {
    const originalConnection = bridge.connection;
    const snapshot = partitionState();
    bridge.connection = (() => ({
      connectionId: "alpha",
      generation: 10,
      isCurrent: () => true,
      call: actingHost((async (method: string) => {
        if (method === "workspace.list") {
          return { workspaces: structuredClone(snapshot.workspaces) };
        }
        if (method === "tab.list") {
          return { tabs: structuredClone(snapshot.tabs) };
        }
        if (method === "pane.list") {
          return { panes: structuredClone(snapshot.panes) };
        }
        if (method === "pane.layout") return { layout: null };
        return {};
      }) as ConnectionClient["call"]),
    })) as typeof bridge.connection;
    try {
      __storeTesting.replaceState(snapshot);
      let emissions = 0;
      const unsubscribe = store.subscribe(() => {
        emissions += 1;
      });
      try {
        const before = store.get();
        await store.refresh();
        const after = store.get();
        expect(after.workspaces).toBe(before.workspaces);
        expect(after.tabs).toBe(before.tabs);
        expect(after.panes).toBe(before.panes);
        expect(after.layout).toBe(before.layout);
        expect(after.lastRefresh).toBe(before.lastRefresh);
        expect(after.lastTopologyObservationStartedAt).toBeGreaterThan(
          before.lastTopologyObservationStartedAt,
        );
        expect(emissions).toBe(1);
      } finally {
        unsubscribe();
      }
    } finally {
      bridge.connection = originalConnection;
      __storeTesting.replaceState(partitionState());
    }
  });
});

describe("worktree hook notices", () => {
  test("dismisses successful hook output after a short actionable window", () => {
    expect(
      summarizeDirectHookResult({
        event: "worktree.created",
        status: "succeeded",
        stdout: "configured checkout",
      }),
    ).toMatchObject({
      kind: "success",
      autoDismissMs: 15_000,
    });
  });

  test("leaves failed hooks on the shared default timeout", () => {
    const notice = summarizeDirectHookResult({
      event: "worktree.before_remove",
      status: "failed",
      exit_code: 1,
      stderr: "cleanup failed",
    });
    expect(notice).toMatchObject({ kind: "error" });
    expect(notice?.autoDismissMs).toBeUndefined();
  });
});

describe("notice dismissal policy", () => {
  test("uses 15 seconds for an ordinary toast", () => {
    expect(DEFAULT_NOTICE_AUTO_DISMISS_MS).toBe(15_000);
    expect(noticeAutoDismissDelay({ kind: "info", message: "Saved" })).toBe(
      15_000,
    );
  });

  test("honors explicit durations and keeps loading notices visible", () => {
    expect(
      noticeAutoDismissDelay({
        kind: "success",
        message: "Copied",
        autoDismissMs: 5_000,
      }),
    ).toBe(5_000);
    expect(
      noticeAutoDismissDelay({
        kind: "info",
        message: "Working",
        loading: true,
      }),
    ).toBeNull();
  });
});

describe("recent pane history", () => {
  const panes = Array.from({ length: 14 }, (_, index) => ({
    pane_id: `pane-${index + 1}`,
  }));

  test("moves the selected pane to the front without duplicates", () => {
    expect(
      nextRecentPaneIds("pane-2", ["pane-1", "pane-2", "pane-3"], panes),
    ).toEqual(["pane-2", "pane-1", "pane-3"]);
  });

  test("prunes missing panes and keeps the history bounded", () => {
    expect(
      nextRecentPaneIds(
        "pane-14",
        ["missing", ...panes.map((pane) => pane.pane_id)],
        panes,
      ),
    ).toEqual([
      "pane-14",
      "pane-1",
      "pane-2",
      "pane-3",
      "pane-4",
      "pane-5",
      "pane-6",
      "pane-7",
      "pane-8",
      "pane-9",
      "pane-10",
      "pane-11",
    ]);
  });

  test("does not add a pane that is no longer live", () => {
    expect(nextRecentPaneIds("missing", ["pane-1", "missing"], panes)).toEqual([
      "pane-1",
    ]);
  });
});

describe("update restart verification", () => {
  test("matches only the expected running server version", () => {
    expect(healthMatchesUpdateVersion({ version: "0.3.0" }, "0.3.0")).toBe(
      true,
    );
    expect(healthMatchesUpdateVersion({ version: "0.2.9" }, "0.3.0")).toBe(
      false,
    );
    expect(healthMatchesUpdateVersion({ ok: true }, "0.3.0")).toBe(false);
  });
});

describe("Herdr upgrade", () => {
  const status = (
    upgrade: HerdrStatusUpgrade | undefined,
    version = "0.9.5",
  ) => ({
    state: "running",
    version,
    verified_version: "0.9.5",
    upgrade,
  });

  test("is offered when Herdr, its server or this release's integrations are behind", () => {
    for (const upgrade of <HerdrStatusUpgrade[]>[
      { state: "outdated", version: "0.9.3", pending: [] },
      {
        state: "current",
        version: "0.9.5",
        server_outdated: true,
        pending: [],
      },
      {
        state: "current",
        version: "0.9.5",
        pending: ["ivoryheart.herdr-world"],
      },
      { state: "newer", version: "0.10.0", pending: ["claude"] },
    ])
      expect(herdrUpgradeOffered(status(upgrade))).toBe(true);
    for (const upgrade of <(HerdrStatusUpgrade | undefined)[]>[
      { state: "current", version: "0.9.5", pending: [] },
      { state: "newer", version: "0.10.0", pending: [] },
      { state: "package-managed", command: "brew upgrade herdr", pending: [] },
      { state: "missing", pending: [] },
      undefined,
    ])
      expect(herdrUpgradeOffered(status(upgrade))).toBe(false);
    expect(herdrUpgradeOffered(null)).toBe(false);
  });

  test("names the step by what is behind", () => {
    expect(
      herdrUpgradeMenuEntry(
        status({ state: "outdated", version: "0.9.3", pending: [] }),
      ),
    ).toEqual({
      label: "Upgrade Herdr to 0.9.5",
      description:
        "Herdr 0.9.3 is installed or running; this release verified 0.9.5",
    });
    expect(
      herdrUpgradeMenuEntry(
        status({
          state: "current",
          version: "0.9.5",
          pending: ["codex", "ivoryheart.herdr-world"],
        }),
      ),
    ).toEqual({
      label: "Update Herdr integrations",
      description:
        "For this release: codex harness integration, Herdr World plugin",
    });
  });

  /** Fakes the upgrade API; the job reports `done` on the second poll. */
  function fakeUpgradeApi(done: Record<string, unknown>) {
    const requests: string[] = [];
    let polls = 0;
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      requests.push(`${method} ${input}`);
      if (method === "POST") {
        expect(
          new Headers(init?.headers).get("x-herdr-world-herdr-upgrade"),
        ).toBe("1");
        return Response.json({ ok: true, status: "running" }, { status: 202 });
      }
      polls += 1;
      return Response.json(polls < 2 ? { status: "running" } : done);
    }) as unknown as typeof globalThis.fetch;
    return { requests, fetch };
  }

  async function withApi(
    done: Record<string, unknown>,
    action: () => Promise<void>,
  ) {
    const previousState = store.get();
    const previousFetch = globalThis.fetch;
    const api = fakeUpgradeApi(done);
    globalThis.fetch = api.fetch;
    __storeTesting.setHerdrUpgradePollMs(0);
    try {
      __storeTesting.replaceState({ ...partitionState(), notice: null });
      await action();
      return api.requests;
    } finally {
      __storeTesting.setHerdrUpgradePollMs(1000);
      globalThis.fetch = previousFetch;
      queueMicrotask(() => __storeTesting.replaceState(previousState));
    }
  }

  test("after a World update it reconciles even when Herdr itself is current", async () => {
    let notice: unknown;
    const requests = await withApi(
      {
        status: "done",
        report: { server: { outcome: "current" } },
        lines: ["Herdr World plugin: updated (v0.3.0)"],
        changed: true,
        failed: [],
      },
      async () => {
        await store.upgradeHerdr({ automatic: true });
        notice = store.get().notice;
      },
    );
    // No status pre-check: the plugin and integrations follow the release.
    expect(requests).toEqual([
      "POST /api/herdr/upgrade",
      "GET /api/herdr/upgrade",
      "GET /api/herdr/upgrade",
    ]);
    expect(notice).toMatchObject({
      kind: "success",
      message: "Herdr is up to date",
      detail: "Herdr World plugin: updated (v0.3.0)",
      detailMode: "output",
    });
  });

  test("after a World update it stays quiet when nothing changed", async () => {
    let notice: unknown = "unset";
    await withApi(
      {
        status: "done",
        report: { server: { outcome: "current" } },
        lines: [],
        changed: false,
        failed: [],
      },
      async () => {
        await store.upgradeHerdr({ automatic: true });
        notice = store.get().notice;
      },
    );
    expect(notice).toBeNull();
  });

  test("a restart or a failed step is never reported as success", async () => {
    let restart: unknown;
    await withApi(
      {
        status: "done",
        report: { server: { outcome: "restart-required" } },
        lines: [
          "Upgraded Herdr 0.9.3 -> 0.9.5.",
          "Restart the server when convenient.",
        ],
        changed: true,
        failed: [],
      },
      async () => {
        await store.upgradeHerdr();
        restart = store.get().notice;
      },
    );
    expect(restart).toMatchObject({
      kind: "info",
      message: "Herdr upgraded; restart needed",
      detail:
        "Upgraded Herdr 0.9.3 -> 0.9.5.\nRestart the server when convenient.",
    });
    let partial: unknown;
    await withApi(
      {
        status: "done",
        report: { server: { outcome: "handed-off" } },
        lines: [
          "codex harness integration: failed",
          "Not completed: codex harness integration.",
        ],
        changed: true,
        failed: ["codex harness integration"],
      },
      async () => {
        await store.upgradeHerdr({ automatic: true });
        partial = store.get().notice;
      },
    );
    expect(partial).toMatchObject({
      kind: "error",
      message: "Herdr upgrade incomplete",
      detail:
        "codex harness integration: failed\nNot completed: codex harness integration.",
    });
  });

  test("reports a failed upgrade", async () => {
    let notice: unknown;
    await withApi(
      { status: "failed", error: "checksum does not match" },
      async () => {
        await store.upgradeHerdr();
        notice = store.get().notice;
      },
    );
    expect(notice).toMatchObject({
      kind: "error",
      message: "Herdr upgrade failed",
      detail: "checksum does not match",
    });
  });
});

describe("worktree removal notices", () => {
  test("keeps a removed-hook failure visible after stale checkout recovery", () => {
    expect(
      worktreeRemovalCompletionNotice(
        {
          recovered_stale_checkout: true,
          terminated_processes: 2,
          preserved_path: "/work/repo.recovered",
        },
        {
          kind: "error",
          message: "Worktree removed hook failed (exit 1)",
          detail: "cleanup failed",
          detailMode: "output",
          detailTitle: "Worktree removed hook output",
        },
      ),
    ).toEqual({
      kind: "error",
      message: "Worktree removed hook failed (exit 1)",
      detail:
        "cleanup failed\nStopped 2 processes still using the checkout.\nStale files were preserved at /work/repo.recovered.",
      detailMode: "output",
      detailTitle: "Worktree removal details",
    });
  });

  test("summarizes recovery when no removed hook ran", () => {
    expect(
      worktreeRemovalCompletionNotice(
        {
          recovered_stale_checkout: true,
          terminated_processes: 0,
        },
        null,
      ),
    ).toEqual({
      kind: "success",
      message: "Worktree removed",
      detail:
        "The checkout was already absent; stale Herdr state was reconciled.",
    });
  });

  test("reports a successful Herdr remove with incomplete local cleanup", () => {
    expect(
      worktreeRemovalCompletionNotice(
        {
          terminated_processes: 0,
          warning: "process 42 survived",
        },
        {
          kind: "success",
          message: "Worktree removed hook completed",
        },
      ),
    ).toEqual({
      kind: "error",
      message: "Worktree removed with cleanup warning",
      detail: "Worktree removed hook completed\nprocess 42 survived",
      detailTitle: "Worktree removal details",
    });
  });
});

describe("pending workspace focus settlement", () => {
  function mockFocusConnection(workspacesFocused: () => unknown[]) {
    const originalConnection = bridge.connection;
    const focusDeferreds: Array<{
      resolve: (value: unknown) => void;
      promise: Promise<unknown>;
    }> = [];
    bridge.connection = ((connectionId = "alpha", generation = 10) => ({
      connectionId,
      generation,
      isCurrent: () => true,
      call: actingHost((async (method: string) => {
        if (method === "workspace.focus") {
          const deferred = Promise.withResolvers<unknown>();
          focusDeferreds.push(deferred);
          return deferred.promise;
        }
        if (method === "workspace.list") {
          return { workspaces: workspacesFocused() };
        }
        if (method === "tab.list") return { tabs: [] };
        if (method === "pane.list") return { panes: [] };
        if (method === "pane.layout") return { layout: null };
        return {};
      }) as ConnectionClient["call"]),
    })) as typeof bridge.connection;
    return {
      focusDeferreds,
      async resolveFocus(index: number, value: unknown = {}) {
        while (!focusDeferreds[index]) {
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        focusDeferreds[index].resolve(value);
      },
      restore() {
        bridge.connection = originalConnection;
      },
    };
  }

  function unfocusedWorkspaces(): unknown[] {
    return structuredClone(partitionState().workspaces);
  }

  test("does not retry a qualified workspace focus on a newly selected host", async () => {
    const originalConnection = bridge.connection;
    const originalSetActiveConnection = bridge.setActiveConnection;
    const firstAttempt = Promise.withResolvers<unknown>();
    const calls: string[] = [];
    let activeConnectionId = "alpha";
    let browserGeneration = 10;
    bridge.connection = ((connectionId = activeConnectionId) => {
      const generation = browserGeneration;
      return {
        connectionId,
        generation,
        isCurrent: () =>
          connectionId === activeConnectionId &&
          generation === browserGeneration,
        call: actingHost((async (method: string) => {
          if (method !== "workspace.focus") return {};
          calls.push(connectionId);
          return connectionId === "alpha" ? firstAttempt.promise : {};
        }) as ConnectionClient["call"]),
      };
    }) as typeof bridge.connection;
    bridge.setActiveConnection = ((connectionId: string) => {
      activeConnectionId = connectionId;
      browserGeneration += 1;
      return browserGeneration;
    }) as typeof bridge.setActiveConnection;
    try {
      __storeTesting.replaceState(partitionState());
      const focusing = store.focusWorkspace("same-workspace", {
        retryOnReconnect: false,
      });
      while (!calls.length) await Bun.sleep(0);
      expect(store.selectConnection("beta")).toBe(true);
      firstAttempt.reject(new Error("connection changed during request"));
      await focusing;
      expect(calls).toEqual(["alpha"]);
    } finally {
      firstAttempt.resolve({});
      bridge.connection = originalConnection;
      bridge.setActiveConnection = originalSetActiveConnection;
      __storeTesting.replaceState(partitionState());
    }
  });

  test("releases a settled pending focus that a fresh observation still misses", async () => {
    const mock = mockFocusConnection(unfocusedWorkspaces);
    try {
      __storeTesting.replaceState(partitionState());
      const action = store.focusWorkspace("other-workspace");
      await mock.resolveFocus(0);
      await action;
      await store.refresh();
      await store.refresh();
      expect(store.get().pendingFocusWorkspaceId).toBeNull();
      expect(store.get().pendingFocusWorkspaceSettledAt).toBeNull();
    } finally {
      mock.restore();
      __storeTesting.replaceState(partitionState());
    }
  });

  test("keeps an unsettled pending focus across mid-flight refreshes", async () => {
    const mock = mockFocusConnection(unfocusedWorkspaces);
    try {
      __storeTesting.replaceState(partitionState());
      const action = store.focusWorkspace("other-workspace");
      await store.refresh();
      expect(store.get().pendingFocusWorkspaceId).toBe("other-workspace");
      expect(store.get().pendingFocusWorkspaceSettledAt).toBeNull();
      await mock.resolveFocus(0);
      await action;
      await store.refresh();
      await store.refresh();
      expect(store.get().pendingFocusWorkspaceId).toBeNull();
    } finally {
      mock.restore();
      __storeTesting.replaceState(partitionState());
    }
  });

  test("never lets a first same-id attempt settle or clear the second", async () => {
    const mock = mockFocusConnection(unfocusedWorkspaces);
    try {
      __storeTesting.replaceState(partitionState());
      const first = store.focusWorkspace("other-workspace");
      const second = store.focusWorkspace("other-workspace");
      await mock.resolveFocus(0);
      await first;
      expect(store.get().pendingFocusWorkspaceId).toBe("other-workspace");
      expect(store.get().pendingFocusWorkspaceSettledAt).toBeNull();
      await store.refresh();
      expect(store.get().pendingFocusWorkspaceId).toBe("other-workspace");
      await mock.resolveFocus(1);
      await second;
      await store.refresh();
      await store.refresh();
      expect(store.get().pendingFocusWorkspaceId).toBeNull();
    } finally {
      mock.restore();
      __storeTesting.replaceState(partitionState());
    }
  });

  test("clears the pending focus as soon as the workspace is observed focused", async () => {
    const mock = mockFocusConnection(() => [
      { ...partitionState().workspaces[0], focused: false },
      {
        ...partitionState().workspaces[0],
        workspace_id: "other-workspace",
        focused: true,
      },
    ]);
    try {
      __storeTesting.replaceState(partitionState());
      const action = store.focusWorkspace("other-workspace");
      await mock.resolveFocus(0);
      await action;
      await store.refresh();
      await store.refresh();
      expect(store.get().pendingFocusWorkspaceId).toBeNull();
    } finally {
      mock.restore();
      __storeTesting.replaceState(partitionState());
    }
  });

  for (const observedFocused of [false, true]) {
    for (const sameWorkspace of [false, true]) {
      test(`layout publication preserves a newer ${sameWorkspace ? "same-id" : "different-id"} focus after a ${observedFocused ? "positive" : "negative"} observation`, async () => {
        const originalConnection = bridge.connection;
        const layoutEntered = Promise.withResolvers<void>();
        const layoutResult = Promise.withResolvers<unknown>();
        const focusResult = Promise.withResolvers<unknown>();
        const snapshot = partitionState();
        const oldTarget = observedFocused ? "same-workspace" : "old-target";
        const newTarget = sameWorkspace ? oldTarget : "new-target";
        const workspaces = snapshot.workspaces.map((workspace) => ({
          ...workspace,
          label: "fresh observation",
        }));
        let focus: Promise<unknown> | undefined;
        let refresh: Promise<unknown> | undefined;
        bridge.connection = ((connectionId = "alpha", generation = 10) => ({
          connectionId,
          generation,
          isCurrent: () => true,
          call: actingHost((async (method: string) => {
            if (method === "workspace.list") return { workspaces };
            if (method === "tab.list") return { tabs: snapshot.tabs };
            if (method === "pane.list") return { panes: snapshot.panes };
            if (method === "pane.layout") {
              layoutEntered.resolve();
              return layoutResult.promise;
            }
            if (method === "workspace.focus") return focusResult.promise;
            return {};
          }) as ConnectionClient["call"]),
        })) as typeof bridge.connection;
        try {
          __storeTesting.replaceState({
            ...snapshot,
            pendingFocusWorkspaceId: oldTarget,
            pendingFocusWorkspaceSeq: -1,
            pendingFocusWorkspaceSettledAt: 1,
          });
          refresh = store.refresh();
          await layoutEntered.promise;
          focus = store.focusWorkspace(newTarget);
          const newSeq = store.get().pendingFocusWorkspaceSeq;
          expect(newSeq).not.toBe(-1);
          layoutResult.resolve({ layout: null });
          await refresh;
          expect(store.get().pendingFocusWorkspaceId).toBe(newTarget);
          expect(store.get().pendingFocusWorkspaceSeq).toBe(newSeq);
          expect(store.get().pendingFocusWorkspaceSettledAt).toBeNull();
          expect(store.get().workspaces).toEqual(workspaces);
        } finally {
          layoutResult.resolve({ layout: null });
          focusResult.resolve({});
          await refresh;
          await focus;
          await store.refresh();
          bridge.connection = originalConnection;
          __storeTesting.replaceState(partitionState());
        }
      });
    }
  }

  test("restores pending focus deterministically and preserves settled tokens", () => {
    for (const settledAt of [null, 0, 123]) {
      const withPending: State = {
        ...partitionState(),
        lastRefresh: 42,
        pendingFocusWorkspaceId: "alpha-pending",
        pendingFocusWorkspaceSeq: 7,
        pendingFocusWorkspaceSettledAt: settledAt,
      };
      const beta = activateConnectionState(withPending, "beta", 11);
      const restored = activateConnectionState(beta, "alpha", 12);
      expect(restored.pendingFocusWorkspaceId).toBe("alpha-pending");
      expect(restored.pendingFocusWorkspaceSettledAt).toBe(settledAt ?? 42);
      expect(activateConnectionState(beta, "alpha", 12)).toEqual(restored);
    }
  });

  test("clears a failed focus attempt even when the lease is already dead", async () => {
    const originalConnection = bridge.connection;
    bridge.connection = ((connectionId = "alpha", generation = 10) => ({
      connectionId,
      generation,
      isCurrent: () => false,
      call: actingHost((async (method: string) => {
        if (method === "workspace.focus") {
          throw new Error("socket gone");
        }
        return {};
      }) as ConnectionClient["call"]),
    })) as typeof bridge.connection;
    try {
      __storeTesting.replaceState(partitionState());
      await store.focusWorkspace("other-workspace");
      expect(store.get().pendingFocusWorkspaceId).toBeNull();
      expect(store.get().pendingFocusWorkspaceSettledAt).toBeNull();
    } finally {
      bridge.connection = originalConnection;
      __storeTesting.replaceState(partitionState());
    }
  });

  test("releases a stamped marker when the connection is paused", async () => {
    const originalConnection = bridge.connection;
    bridge.connection = ((connectionId = "alpha", generation = 10) => ({
      connectionId,
      generation,
      isCurrent: () => true,
      call: actingHost((async () => ({})) as ConnectionClient["call"]),
    })) as typeof bridge.connection;
    try {
      __storeTesting.replaceState({
        ...partitionState(),
        connectionPaused: true,
      });
      await store.focusWorkspace("other-workspace");
      expect(store.get().pendingFocusWorkspaceId).toBeNull();
      expect(store.get().pendingFocusWorkspaceSettledAt).toBeNull();
    } finally {
      bridge.connection = originalConnection;
      __storeTesting.replaceState(partitionState());
    }
  });

  test("marks a completed focus attempt settled even when the lease is dead", async () => {
    const originalConnection = bridge.connection;
    bridge.connection = ((connectionId = "alpha", generation = 10) => ({
      connectionId,
      generation,
      isCurrent: () => false,
      call: actingHost((async () => ({})) as ConnectionClient["call"]),
    })) as typeof bridge.connection;
    try {
      __storeTesting.replaceState(partitionState());
      await store.focusWorkspace("other-workspace");
      expect(store.get().pendingFocusWorkspaceId).toBe("other-workspace");
      expect(store.get().pendingFocusWorkspaceSettledAt).not.toBeNull();
    } finally {
      bridge.connection = originalConnection;
      __storeTesting.replaceState(partitionState());
    }
  });
});

describe("basic Herdr 0.9 compatibility", () => {
  test("safe workspace close reports grouped-close refusal without closing the group", async () => {
    const previousState = store.get();
    const originalConnection = bridge.connection;
    const calls: unknown[] = [];
    bridge.connection = (() => ({
      connectionId: "alpha",
      generation: 10,
      isCurrent: () => true,
      call: actingHost((async (method, params) => {
        calls.push({ method, params });
        throw new Error(
          "workspace_group_close_required: workspace has linked worktrees",
        );
      }) as ConnectionClient["call"]),
    })) as typeof bridge.connection;
    try {
      __storeTesting.replaceState(partitionState());
      await store.closeWorkspace("workspace_1");
      expect(calls).toEqual([
        { method: "workspace.close", params: { workspace_id: "workspace_1" } },
      ]);
      expect(store.get().notice).toMatchObject({
        kind: "error",
        message: "Workspace belongs to a group",
        detail: expect.stringContaining("Herdr CLI with --group"),
      });
      expect(store.get().workspaces).toEqual(partitionState().workspaces);
    } finally {
      bridge.connection = originalConnection;
      __storeTesting.replaceState(previousState);
    }
  });

  for (const event of ["layout_updated", "session.resync_required"]) {
    test(`${event} uses generic refresh and queues reconciliation during an in-flight snapshot`, async () => {
      jest.useFakeTimers();
      const previousState = store.get();
      const originalConnection = bridge.connection;
      const snapshot = partitionState();
      const refreshedWorkspaces = snapshot.workspaces.map((workspace) => ({
        ...workspace,
        label: "after-layout-event",
      }));
      let lists = 0;
      let published!: () => void;
      let publicationTimer!: ReturnType<typeof setTimeout>;
      const publication = new Promise<void>((resolve, reject) => {
        published = resolve;
        publicationTimer = setTimeout(
          () => reject(new Error("follow-up snapshot was not published")),
          2_000,
        );
      });
      const unsubscribe = store.subscribe(() => {
        if (store.get().workspaces[0]?.label === "after-layout-event") {
          published();
        }
      });
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      bridge.connection = (() => ({
        connectionId: "alpha",
        generation: 10,
        isCurrent: () => true,
        call: actingHost((async (method) => {
          if (method === "workspace.list") {
            lists += 1;
            if (lists === 1) await gate;
            return {
              workspaces:
                lists === 1 ? snapshot.workspaces : refreshedWorkspaces,
            };
          }
          if (method === "tab.list") return { tabs: snapshot.tabs };
          if (method === "pane.list") return { panes: snapshot.panes };
          if (method === "pane.layout") return { layout: null };
          return {};
        }) as ConnectionClient["call"]),
      })) as typeof bridge.connection;
      try {
        __storeTesting.replaceState(snapshot);
        const refreshing = store.refresh();
        __storeTesting.handleHerdrEvent({
          event,
          connection_id: "alpha",
          connection_generation: 1,
          data: {},
        });
        jest.advanceTimersByTime(100); // The production 80ms event debounce fires while busy.
        expect(lists).toBe(1);
        release();
        await refreshing;
        await publication;
        expect(lists).toBe(2); // No five-second metadata poll needed.
      } finally {
        clearTimeout(publicationTimer);
        jest.useRealTimers();
        unsubscribe();
        release();
        bridge.connection = originalConnection;
        __storeTesting.replaceState(previousState);
      }
    });
  }
});

describe("agent activity refresh", () => {
  // World keeps each session's maximum (server agent-activity-cache.ts); Spaces
  // shows what World publishes and keeps no activity history of its own.
  test("reloads recency and shows the activity World publishes, older or unavailable included", async () => {
    const originalConnection = bridge.connection;
    const snapshot = partitionState();
    let sequence = 42;
    let activity = 1234;
    let unavailable = false;
    bridge.connection = (() => ({
      connectionId: "alpha",
      generation: 10,
      isCurrent: () => true,
      call: actingHost((async (method) => {
        if (method === "workspace.list")
          return { workspaces: structuredClone(snapshot.workspaces) };
        if (method === "tab.list")
          return { tabs: structuredClone(snapshot.tabs) };
        if (method === "pane.list")
          return { panes: structuredClone(snapshot.panes) };
        if (method === "agent.list") {
          if (unavailable) throw new Error("Unsupported method");
          return {
            agents: snapshot.panes.map((pane) => ({
              ...pane,
              state_change_seq: sequence,
              last_activity_at: activity,
            })),
          };
        }
        if (method === "pane.layout") return { layout: null };
        return {};
      }) as ConnectionClient["call"]),
    })) as typeof bridge.connection;
    try {
      __storeTesting.replaceState(snapshot);
      await store.refresh();
      expect(store.get().panes[0]?.state_change_seq).toBe(42);
      expect(store.get().panes[0]?.last_activity_at).toBe(1234);
      __storeTesting.replaceState(snapshot); // A fresh browser shows the same.
      await store.refresh();
      expect(store.get().panes[0]?.state_change_seq).toBe(42);
      expect(store.get().panes[0]?.last_activity_at).toBe(1234);
      sequence = 2; // Herdr restarted: accept its new sequence rather than a cached maximum.
      await store.refresh();
      expect(store.get().panes[0]?.state_change_seq).toBe(2);
      expect(store.get().panes[0]?.last_activity_at).toBe(1234);
      activity = 2345;
      await store.refresh();
      expect(store.get().panes[0]?.last_activity_at).toBe(2345);
      activity = 1234; // This stand-in World publishes its reading as is.
      await store.refresh();
      expect(store.get().panes[0]?.last_activity_at).toBe(1234);
      unavailable = true;
      await store.refresh();
      expect(store.get().error).toBeNull();
      expect(store.get().panes).toEqual(snapshot.panes);
    } finally {
      bridge.connection = originalConnection;
      __storeTesting.replaceState(partitionState());
    }
  });
});

describe("Herdr task notifications", () => {
  test("browser completion observation does not invent a transition across reused workspace or session identities", () => {
    const tracker = new TaskCompletionTracker();
    const original = {
      ...pane("beta", "working"),
      agent_session: { value: "synthetic-original" },
    };
    expect(tracker.update("beta", [original])).toEqual([]);
    expect(
      tracker.update("beta", [
        {
          ...original,
          workspace_id: "replacement-workspace",
          agent_status: "done",
          status: "done",
        },
      ]),
    ).toEqual([]);
    tracker.reset("beta");
    tracker.update("beta", [original]);
    expect(
      tracker.update("beta", [
        {
          ...original,
          agent_status: "done",
          status: "done",
          agent_session: { value: "synthetic-replacement" },
        },
      ]),
    ).toEqual([]);
  });
  const herdrEvent = (data: Record<string, unknown>, connection = "alpha") => ({
    connection_id: connection,
    connection_generation: 1,
    event: "herdr-world.task_notification",
    data: { type: "herdr-world.task_notification", ...data },
  });

  function enabledState(overrides: Partial<State> = {}): State {
    return {
      ...partitionState(),
      taskNotificationsEnabled: true,
      // Push transport keeps the browser Notification API out of unit tests.
      taskNotificationTransport: "push",
      ...overrides,
    };
  }

  test("a new ask names its asker, quotes its first line and opens its captured host, runtime and session", () => {
    const ask = {
      id: "q-example",
      at: 1,
      question: "READY #7: ship it?",
      options: [],
      owner_only: true,
      actor: {
        label: "Example watcher",
        verified: true,
        connection_id: "beta",
        connection_generation: 1,
        terminal_id: "beta-terminal",
        workspace_id: "w1",
        pane_id: "w1:p9",
        agent: "codex",
        agent_session_id: "original-session",
      },
    };
    try {
      __storeTesting.replaceState(enabledState({ notice: null }));
      notifyWorldAsk({ ...ask, question: `${ask.question}\nMore detail.` });
      expect(store.get().notice).toMatchObject({
        message: "Example watcher · for you: READY #7: ship it?",
        detail: "READY #7: ship it?",
        actionLabel: "Open agent",
        actionConnectionId: "beta",
        actionRuntimeGeneration: 1,
        actionPaneId: "w1:p9",
        actionAgentSessionId: "original-session",
      });
      // Herdr's agent name wins; an unverified asker World placed is marked.
      __storeTesting.replaceState(enabledState({ notice: null }));
      notifyWorldAsk({
        ...ask,
        actor: { ...ask.actor, verified: false, name: "dispatch" },
      });
      expect(store.get().notice).toMatchObject({
        message: "dispatch (unverified) · for you: READY #7: ship it?",
        actionLabel: "Open agent",
        actionPaneId: "w1:p9",
      });
      // An ask World could not place, or a closed one, raises nothing.
      __storeTesting.replaceState(enabledState({ notice: null }));
      notifyWorldAsk({
        ...ask,
        actor: { label: "unverified w1:p9", verified: false, pane_id: "w1:p9" },
      });
      expect(store.get().notice).toBeNull();
      notifyWorldAsk({ ...ask, dismissed: { at: 2, by: "owner" } });
      expect(store.get().notice).toBeNull();
      notifyWorldAsk({
        ...ask,
        actor: { ...ask.actor, connection_generation: 0 },
      });
      expect(store.get().notice).toBeNull();
    } finally {
      __storeTesting.replaceState(partitionState());
    }
  });

  test("a focus session holds the toast and notification for a new ask (#1131)", () => {
    const ask = {
      id: "q-focus",
      at: 1,
      question: "Ship it?",
      options: [],
      owner_only: true,
      actor: {
        label: "Example watcher",
        verified: true,
        connection_id: "beta",
        connection_generation: 1,
        terminal_id: "beta-terminal",
        workspace_id: "w1",
        pane_id: "w1:p9",
        agent: "codex",
        agent_session_id: "original-session",
      },
    };
    const now = Date.now();
    try {
      resetFocusForTests({
        revision: 1,
        now,
        session: { id: "focus-a", started_at: now, ends_at: now + 60_000 },
        last: null,
      });
      __storeTesting.replaceState(enabledState({ notice: null }));
      notifyWorldAsk(ask);
      expect(store.get().notice).toBeNull();
      // Once it ends, the next one raises its toast again.
      resetFocusForTests();
      notifyWorldAsk(ask);
      expect(store.get().notice).toMatchObject({
        message: "Example watcher · for you: Ship it?",
      });
    } finally {
      resetFocusForTests();
      __storeTesting.replaceState(partitionState());
    }
  });

  test("parses relayed events and rejects malformed ones", () => {
    expect(
      parseHerdrTaskNotification({
        kind: "blocked",
        agent: "claude",
        title: "claude needs attention",
        sender: { known: true, agent: "claude" },
        body: "",
        workspace_id: "w1",
        pane_id: "w1:p2",
        agent_session_id: "synthetic-session-original",
      }),
    ).toEqual({
      kind: "blocked",
      agent: "claude",
      agentKnown: true,
      sender: { known: true, agent: "claude" },
      title: "claude needs attention",
      body: null,
      workspaceId: "w1",
      paneId: "w1:p2",
      agentSessionId: "synthetic-session-original",
    });
    expect(parseHerdrTaskNotification({ kind: "update", title: "x" })).toBe(
      null,
    );
    expect(parseHerdrTaskNotification({ kind: "completed" })).toBeNull();
  });

  test("reads the bridge capability", () => {
    expect(herdrTaskNotificationsActive(null)).toBe(false);
    expect(
      herdrTaskNotificationsActive({
        hello: true,
        bridge_protocol_version: 2,
        default_connection_id: "alpha",
        capabilities: { herdr_task_notifications: true },
      }),
    ).toBe(true);
  });
  test("a relayed notification with unknown original session stays visible without a replacement action", () => {
    try {
      __storeTesting.replaceState(enabledState());
      __storeTesting.handleHerdrEvent(
        herdrEvent({
          kind: "completed",
          title: "Synthetic task finished",
          workspace_id: "w1",
          pane_id: "w1:p9",
          session_identity_unavailable: true,
        }),
      );
      expect(store.get().notice?.message).toBe("Finished · sender unknown");
      expect(store.get().notice?.actionPaneId).toBeUndefined();
      expect(store.get().notice?.detail).toContain(
        "session identity is unavailable",
      );
    } finally {
      __storeTesting.replaceState(partitionState());
    }
  });

  test("shows Herdr's text with a pane action, or none for pane-less alerts", () => {
    try {
      __storeTesting.replaceState(enabledState());
      __storeTesting.handleHerdrEvent(
        herdrEvent({
          kind: "completed",
          agent: "claude",
          title: "claude finished",
          sender: { known: true, agent: "claude" },
          body: "cvision",
          workspace_id: "w1",
          pane_id: "w1:p9",
        }),
      );
      expect(store.get().notice).toMatchObject({
        kind: "success",
        message: "claude · finished",
        detail: "cvision",
        actionLabel: "Open agent",
        actionConnectionId: "alpha",
        actionRuntimeGeneration: 1,
        actionWorkspaceId: "w1",
        actionPaneId: "w1:p9",
      });

      __storeTesting.handleHerdrEvent(
        herdrEvent({ kind: "blocked", title: "codex needs input" }),
      );
      const notice = store.get().notice;
      // Within the burst window both changes share one toast.
      expect(notice).toMatchObject({
        kind: "info",
        message: "2 changes",
        detail:
          "claude · finished · Needs you · sender unknown: codex needs input",
      });
      expect(notice?.actionPaneId).toBeUndefined();
    } finally {
      __storeTesting.replaceState(partitionState());
    }
  });

  test("respects preferences and retains a sibling notification's owning runtime", () => {
    const event = herdrEvent({
      kind: "blocked",
      title: "claude needs attention",
      workspace_id: "w1",
      pane_id: "w1:p9",
    });
    try {
      for (const snapshot of [
        enabledState({ taskNotificationsEnabled: false }),
        enabledState({
          taskNotificationPreferences: { completed: true, blocked: false },
        }),
      ]) {
        __storeTesting.replaceState(snapshot);
        __storeTesting.handleHerdrEvent(event);
        expect(store.get().notice).toBeNull();
      }
      __storeTesting.replaceState(enabledState());
      __storeTesting.handleHerdrEvent({ ...event, connection_id: "beta" });
      expect(store.get().notice).toMatchObject({
        actionConnectionId: "beta",
        actionRuntimeGeneration: 1,
      });
    } finally {
      __storeTesting.replaceState(partitionState());
    }
  });
});
