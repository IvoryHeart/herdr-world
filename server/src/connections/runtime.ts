import { DEFAULT_EVENTS } from "./runtime-events";
import { herdrAdapter } from "../adapters/herdr";
import { createMemoryHost, tuiMemoryFiles } from "../memory/host";
import { hostReach } from "../host-access/host";
import { tuiHostShell } from "../host-access/tui";
import { createTuiPassThrough } from "../adapters/herdr-runtime";
import type { Clock, Scheduler } from "../service/ports";
import {
  TERMINAL_DEFAULT_SIZE,
  terminalSqueezed,
} from "../../../shared/terminalSize";
import { createAgentWorktree } from "../agent/worktree";
import { createWorktreeGit } from "../agent/worktree-git";
import {
  createTaskEventTracker,
  type TaskEvent,
} from "../notifications/task-events";
import {
  createHerdrNotificationListener,
  taskEventFromSemanticNotification,
  type TaskNotificationSource,
} from "../notifications/herdr-notification-listener";
import {
  assertEndpointCreationSource,
  createEmptyWorkspaceCreator,
} from "../terminal/endpoint-creation";
import type { ServerWebSocket } from "bun";
import { createAgentSessionHandlers } from "../agent/agent-sessions";
import type { PublishedConversations } from "../agent/published-conversation";
import { createAgentSessionFileAccess } from "../agent/session-file-access";
import { createAgentCheckoutContext } from "../agent/checkout-context";
import { HerdrClient } from "../terminal/herdr-client";
import {
  EndpointClient,
  type EndpointSnapshot,
} from "../terminal/endpoint-client";
import {
  assertSupportedHerdrProtocol,
  HerdrCompatibilityError,
  isTerminalHelloProtocol,
} from "../terminal/protocol-compat";
import { worldEnv } from "../config/environment";
import { createSettingsRpcHandler } from "../terminal/settings-rpc";
import { createForwardRpcHandler } from "../terminal/forward-rpc";
import type { SshForwards } from "../terminal/ssh-forward";
import {
  type GuiSettingsStore,
  repoWorktreeHooksEnabled,
  terminalSurfaceCodecsEnabled,
} from "../config/gui-settings";
import {
  createSshTunnelManager,
  type SshTunnelConfig,
  type SshTunnelError,
} from "../terminal/ssh-tunnel";
import { dropCoalescedMessage } from "../terminal/websocket-send";
import { annotateSshArgv } from "../terminal/ssh-metrics";
import { bindSshCommand } from "../terminal/ssh-sessions";
import { createTerminalBridge } from "../terminal/terminal-bridge";
import { createHerdrInfoHandler } from "../http/herdr-info";
import { createImageUploadHandler } from "../http/image-upload";
import { createTerminalUploadHandler } from "../http/terminal-upload";
import { createPaneActivityClassifier } from "../utils/herdr-events";
import {
  createRecoveryReporter,
  type Logger,
  silentLogger,
} from "../utils/logger";
import {
  runProcess as runProcessBase,
  runProcessWithCode as runProcessWithCodeBase,
  runProcessWithCodeTimeout as runProcessWithCodeTimeoutBase,
  shQuote,
} from "../utils/process-utils";
import { createWorkspaceAutoSync } from "../workspace/auto-sync";
import { createFileHandlers } from "../workspace/files";
import {
  createLastStepBaselineStore,
  type LastStepBaselineStore,
} from "../workspace/git-diff";
import { createLastStepTurnTracker } from "../workspace/last-step-turns";
import {
  runBinaryProcessWithTimeout as runBinaryProcessWithTimeoutBase,
  runProcessWithInputTimeout as runProcessWithInputTimeoutBase,
} from "../workspace/process";
import { createStatusEnricher } from "../workspace/status";
import { createWorktreeHookRunner } from "../worktree/worktree-hooks";
import { createWorktreeParentStore } from "../worktree/parents";
import {
  createWorktreeRemovalCoordinator,
  createWorktreeRemovalRuntime,
} from "../worktree/remove";
import { createAgentStatusSubscriptionLoop } from "./agent-status-subscription";
import { createTabAutoRenamer } from "./tab-auto-rename";
import { createAgentTabTitleReader } from "./agent-tab-title";
import { sanitizeConnectionError } from "./manager";
import {
  createEventSubscriptionLoop,
  deferredSubscription,
} from "./subscription-loop";
import {
  type ConnectionIdentity,
  type MarkRpcError,
  type SafeSend,
  STARTUP_DEFAULT_CONNECTION,
} from "./types";
import { unixOnlyHandlers } from "./unix-only";
import { createRuntimeUsage } from "../usage/host";
import { sshUsageHost } from "../usage/host-fs";

export function createLegacyConnectionRuntime(args: {
  clock: Clock;
  scheduler: Scheduler;
  identity?: ConnectionIdentity;
  connectionGeneration?: number;
  /** World's published conversations, which Chat reads (every runtime). */
  conversations?: PublishedConversations;
  config: SshTunnelConfig;
  /** The owning service's settings file. */
  settings: GuiSettingsStore;
  runtimeStatus: import("../storage/runtime-status").RuntimeStatusPort;
  logger?: Logger;
  safeSend: SafeSend;
  broadcast?: (payload: string, context?: string) => void;
  clientLabel: (ws: ServerWebSocket<unknown>) => string;
  markRpcError: MarkRpcError;
  onEvent: (
    event: unknown,
    identity: ConnectionIdentity,
    kind?: "activity",
  ) => void;
  onTaskEvent?: (event: TaskEvent) => void;
  /** A tab rename through World; without it no tab is auto-renamed. */
  renameTab?: (tabId: string, expected: string, label: string) => Promise<void>;
  /** Defaults to `status`; the server entrypoint selects `herdr` by default. */
  taskNotificationSource?: TaskNotificationSource;
  onError?: (error: unknown, identity: ConnectionIdentity) => void;
  onTransportExit?: (error: SshTunnelError) => void;
  /** Shared across connections: local ports are a single machine-wide space. */
  forwards?: SshForwards;
  /** Test seam for deterministic shutdown coverage. */
  lastStepBaselines?: LastStepBaselineStore;
  resolveLastStepWorkspaceGitRoot?: (workspaceId: string) => Promise<string>;
  lastStepTransitionDebounceMs?: number;
  /** Test seam for the background git status reads. */
  runGitStatusProcess?: typeof runProcessWithCodeTimeoutBase;
}) {
  const { config } = args;
  const remotePlatform = config.remotePlatform;
  const logger = args.logger ?? silentLogger;
  const identity = { ...(args.identity ?? STARTUP_DEFAULT_CONNECTION) };
  const socketPath = config.socketPath;
  const clientSocketPath = config.clientSocketPath;
  const sshHost = () => config.sshHost;
  const processAbort = new AbortController();
  // Label this runtime's ssh children and its log lines with its connection.
  const tag = () => ({ connection: identity.id });
  const forConnection = (argv: string[]) =>
    annotateSshArgv(
      bindSshCommand(argv, config.masterControlPath, processAbort.signal),
      tag(),
    );
  const runProcess: typeof runProcessBase = (argv, ...rest) =>
    runProcessBase(forConnection(argv), ...rest);
  const runProcessWithCode: typeof runProcessWithCodeBase = (argv, ...rest) =>
    runProcessWithCodeBase(forConnection(argv), ...rest);
  const runProcessWithCodeTimeout: typeof runProcessWithCodeTimeoutBase = (
    argv,
    ...rest
  ) => runProcessWithCodeTimeoutBase(forConnection(argv), ...rest);
  const runBinaryProcessWithTimeout: typeof runBinaryProcessWithTimeoutBase = (
    argv,
    ...rest
  ) => runBinaryProcessWithTimeoutBase(forConnection(argv), ...rest);
  const runProcessWithInputTimeout: typeof runProcessWithInputTimeoutBase = (
    argv,
    ...rest
  ) => runProcessWithInputTimeoutBase(forConnection(argv), ...rest);
  const herdr = new HerdrClient(socketPath, {
    logger: logger.child("herdr"),
    connectionId: identity.id,
  });
  const { operations, sessions, resources, terminals } = herdrAdapter.runtime!({
    client: herdr,
    terminalBridge: () => terminalBridge,
  });
  const tui = createTuiPassThrough("herdr", herdr);
  // This object is owned by this connection generation, shared by every reader.
  const hostShell = tuiHostShell(
    config.sshHost,
    remotePlatform === "windows",
    runBinaryProcessWithTimeout,
  );
  const agentSessionFiles = createAgentSessionFileAccess({
    shell: hostShell,
    sshHost: config.sshHost,
    now: () => args.clock.now(),
    runBinaryProcessWithTimeout,
    shQuote,
  });
  const usage = createRuntimeUsage({
    host: sshUsageHost(config, remotePlatform, runBinaryProcessWithTimeout),
  });
  // These helper groups run Unix shell commands over SSH.
  const agentSessions = unixOnlyHandlers(
    remotePlatform,
    "Agent history",
    createAgentSessionHandlers({
      herdrCall: (...args) => tui.call(...args),
      conversations: args.conversations,
      files: agentSessionFiles,
      runtimeScope: {
        connectionId: identity.id,
        generation: args.connectionGeneration ?? 0,
      },
      remotePlatform,
      onConversationChanged: (paneId, owners) => {
        const line = JSON.stringify({
          control: {
            type: "agent_conversation_changed",
            connection_id: identity.id,
            connection_generation: args.connectionGeneration,
            pane_id: paneId,
          },
        });
        for (const owner of owners)
          args.safeSend(
            owner as ServerWebSocket<unknown>,
            line,
            "agent-conversation",
          );
      },
    }),
  );
  const agentCheckout = createAgentCheckoutContext({
    resources,
    sshHost,
    runProcessWithCodeTimeout,
    shQuote,
  });
  const agentWorktree = unixOnlyHandlers(
    remotePlatform,
    "Agent worktree",
    createAgentWorktree({
      connectionId: identity.id,
      generation: args.connectionGeneration ?? 0,
      resources,
      ...createWorktreeGit({ sshHost, runProcessWithCodeTimeout, shQuote }),
      readSessionMetadata: agentSessions.readWorktreeMetadata,
    }),
  );
  const readSettings = () => args.settings.read();
  const updateSettings: GuiSettingsStore["update"] = (update, shouldCommit) =>
    args.settings.update(update, shouldCommit);
  const worktreeParents = createWorktreeParentStore({
    connectionId: identity.id,
    resources,
    sshHost,
    readSettings,
    updateSettings,
  });
  const { handleHerdrInfo } = createHerdrInfoHandler({
    ping: () => herdr.ping(),
  });
  const lastStepBaselines =
    args.lastStepBaselines ??
    createLastStepBaselineStore({
      host: sshHost(),
      runProcessWithCodeTimeout,
      shQuote,
    });
  const files = unixOnlyHandlers(
    remotePlatform,
    "Workspace file and Git access",
    createFileHandlers({
      hostShell: () => hostShell,
      resources,
      sshHost,
      runProcessWithCodeTimeout,
      runProcessWithInputTimeout,
      runBinaryProcessWithTimeout,
      bindProcess: forConnection,
      shQuote,
      lastStepBaselines,
      resolveAgentWorktreeTarget: agentWorktree.resolve,
    }),
  );
  const status = createStatusEnricher({
    connectionId: identity.id,
    sshHost,
    readSettings,
    runProcessWithCodeTimeout:
      args.runGitStatusProcess ?? runProcessWithCodeTimeout,
    shQuote,
    onGitStatusChanged: (updates) => {
      if (disposed) return;
      args.onEvent(
        {
          event: "workspace.git_status",
          data: { type: "workspace.git_status", statuses: updates },
        },
        identity,
      );
    },
    onRefreshError: (error) =>
      logger.warn("git status refresh failed", {
        connection: identity.id,
        error: sanitizeConnectionError(error),
      }),
  });
  const workspaceAutoSync = createWorkspaceAutoSync({
    clock: args.clock,
    scheduler: args.scheduler,
    connectionId: identity.id,
    logger: logger.child("auto-sync"),
    formatError: sanitizeConnectionError,
    resources,
    sshHost,
    runProcessWithCodeTimeout,
    shQuote,
    invalidateGitStatus: status.invalidateGitStatus,
    resolveWorkspaceGitRoot: async (workspaceId) =>
      files.resolveWorkspaceGitRoot({ workspace_id: workspaceId }),
    readSettings,
    runtimeStatus: args.runtimeStatus,
  });
  const worktreeHooks = unixOnlyHandlers(
    remotePlatform,
    "Worktree hook access",
    createWorktreeHookRunner({
      connectionId: identity.id,
      resources,
      sshHost,
      runProcess,
      runProcessWithCode,
      shQuote,
      hooksEnabled: (repoKey) =>
        repoWorktreeHooksEnabled(readSettings, repoKey),
    }),
  );
  const worktreeRemovalCoordinator = createWorktreeRemovalCoordinator();
  const worktreeRemovalRuntime = createWorktreeRemovalRuntime({
    host: sshHost(),
    runProcessWithCodeTimeout,
    shQuote,
  });
  const handleImageUpload = createImageUploadHandler({
    sshHost,
    sshControlPath: config.masterControlPath,
    runtimeSignal: processAbort.signal,
  });
  const onUploadCleanupError = (error: unknown) =>
    logger.warn("terminal upload cleanup failed", {
      connection: identity.id,
      error: sanitizeConnectionError(error),
    });
  const handleTerminalUpload = createTerminalUploadHandler({
    sshHost,
    sshControlPath: config.masterControlPath,
    runtimeSignal: processAbort.signal,
    onCleanupError: onUploadCleanupError,
  });
  const sshTunnel = createSshTunnelManager({
    connectionId: identity.id,
    logger: logger.child("ssh"),
    formatError: sanitizeConnectionError,
    config,
    runProcess,
    onUnexpectedExit: args.onTransportExit,
  });
  const handleSettingsRpc = createSettingsRpcHandler({
    runtimeStatus: args.runtimeStatus,
    connectionId: identity.id,
    connectionGeneration: args.connectionGeneration,
    settings: args.settings,
    resources,
    sshHost,
    readWorktreeHooks: worktreeHooks.readWorktreeHooks,
    resolveWorkspaceGitRoot: async (workspaceId) =>
      files.resolveWorkspaceGitRoot({ workspace_id: workspaceId }),
    workspaceAutoSyncIsRunning: workspaceAutoSync.isRunning,
    onWorkspaceAutoSyncSettingsChanged: workspaceAutoSync.settingsChanged,
    onAgentAutoRenameSettingsChanged: () => tabAutoRenamer.settingsChanged(),
    onTerminalTransportSettingsChanged: (enabled) => {
      if (disposed) return;
      terminalBridge.refreshSurfaceCodecs();
      args.onEvent(
        {
          event: "settings.terminal_transport.updated",
          data: { surface_codecs: enabled },
        },
        identity,
      );
    },
    safeSend: args.safeSend,
    markRpcError: args.markRpcError,
  });
  const handleForwardRpc = args.forwards
    ? createForwardRpcHandler({
        connectionId: identity.id,
        connectionGeneration: args.connectionGeneration,
        sshHost,
        runProcess,
        forwards: args.forwards,
        safeSend: args.safeSend,
        markRpcError: args.markRpcError,
      })
    : null;

  const terminalBridge = createTerminalBridge({
    connectionId: identity.id,
    broadcast: args.broadcast,
    logger: logger.child("terminal"),
    connectionGeneration: args.connectionGeneration,
    formatError: sanitizeConnectionError,
    clientSocketPath,
    surfaceCodecsEnabled: async () =>
      terminalSurfaceCodecsEnabled(await readSettings(), identity.id),
    herdrProtocol: async () => {
      const protocol: unknown = (await herdr.ping()).protocol;
      assertSupportedHerdrProtocol(protocol);
      return protocol;
    },
    createEmptyWorkspace: createEmptyWorkspaceCreator(
      (method, params, timeoutMs) => tui.call(method, params, timeoutMs),
    ),
    validateCreationSource: async (source) => {
      const result = await operations.getTerminal(
        { pane_id: source.pane_id },
        { timeoutMs: 5000 },
      );
      assertEndpointCreationSource(source, result?.pane);
    },
    focusedWorkspaceId: async () => {
      const result = await operations.listWorkspaces({}, { timeoutMs: 5000 });
      return (
        result?.workspaces?.find(
          (workspace: { focused?: boolean }) => workspace.focused,
        )?.workspace_id ?? null
      );
    },
    appViewportSize: async () => {
      const panes = (await operations.listTerminals({}, { timeoutMs: 5000 }))
        ?.panes;
      const pane = Array.isArray(panes)
        ? (panes.find((item: { focused?: boolean }) => item?.focused) ??
          panes[0])
        : null;
      if (typeof pane?.pane_id !== "string") return null;
      const area = (
        await operations.terminalLayout(
          { pane_id: pane.pane_id },
          { timeoutMs: 5000 },
        )
      )?.layout?.area;
      // A squeezed area is never the observer's size: keep the app offsets
      // around the default area instead.
      const [width, height] = terminalSqueezed({
        cols: Number(area?.width),
        rows: Number(area?.height),
      })
        ? [TERMINAL_DEFAULT_SIZE.cols, TERMINAL_DEFAULT_SIZE.rows]
        : [Number(area?.width), Number(area?.height)];
      const cols = Number(area?.x) + width;
      const rows = Number(area?.y) + height;
      return Number.isInteger(cols) &&
        Number.isInteger(rows) &&
        cols > 0 &&
        rows > 0 &&
        cols <= 65_535 &&
        rows <= 65_535
        ? { cols, rows }
        : null;
    },
    lookupPaneId: async (terminalId) => {
      try {
        const result = await operations.listTerminals({}, { timeoutMs: 5000 });
        const panes = (result as { panes?: unknown } | null)?.panes;
        if (!Array.isArray(panes)) return null;
        for (const pane of panes) {
          if (!pane || typeof pane !== "object" || Array.isArray(pane))
            continue;
          const record = pane as { pane_id?: unknown; terminal_id?: unknown };
          if (
            record.terminal_id === terminalId &&
            typeof record.pane_id === "string" &&
            record.pane_id.length > 0
          ) {
            return record.pane_id;
          }
        }
        return null;
      } catch {
        return null;
      }
    },
    safeSend: args.safeSend,
    dropCoalesced: dropCoalescedMessage,
    clientLabel: args.clientLabel,
    markRpcError: args.markRpcError,
    confirmRelayResize: async ({ cols, rows, paneId }) => {
      if (!paneId) return false;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          const result = await operations.terminalLayout({ pane_id: paneId });
          const area = result?.layout?.area;
          if (
            area &&
            Number(area.x) + Number(area.width) === cols &&
            Number(area.y) + Number(area.height) === rows
          ) {
            return true;
          }
        } catch {
          return false;
        }
        await Bun.sleep(50);
      }
      return false;
    },
  });

  const lastStepTurns = createLastStepTurnTracker({
    captureWorkspaceBaseline: async (workspaceId) => {
      if (remotePlatform === "windows") return;
      await lastStepBaselines.captureWorkspace(workspaceId, async () => {
        if (args.resolveLastStepWorkspaceGitRoot) {
          return args.resolveLastStepWorkspaceGitRoot(workspaceId);
        }
        const { root } = await files.resolveWorkspaceGitRoot({
          workspace_id: workspaceId,
        });
        return root;
      });
    },
    completeWorkspaceStep: async (workspaceId) => {
      // A finished agent turn is the likeliest moment for the tree to change.
      status.invalidateWorkspaceGitStatus(workspaceId);
      try {
        await lastStepBaselines.completeWorkspace(workspaceId);
      } finally {
        // File refresh depends on step completion, not Git snapshot availability.
        if (!disposed) {
          args.onEvent(
            {
              event: "workspace.last_step_completed",
              data: {
                type: "workspace.last_step_completed",
                workspace_id: workspaceId,
              },
            },
            identity,
          );
        }
      }
    },
    onCaptureError: (error, workspaceId) =>
      logger.warn("last-step baseline failed", {
        connection: identity.id,
        workspace: workspaceId,
        error: sanitizeConnectionError(error),
      }),
    onCompleteError: (error, workspaceId) =>
      logger.warn("last-step completion failed", {
        connection: identity.id,
        workspace: workspaceId,
        error: sanitizeConnectionError(error),
      }),
    transitionDebounceMs: args.lastStepTransitionDebounceMs ?? 150,
  });
  const agentStatusRecovery = createRecoveryReporter({
    logger: logger.child("agent-status"),
    failureMessage: "agent status subscription failed",
    recoveryMessage: "agent status subscription recovered",
  });
  const taskNotificationSource = args.taskNotificationSource ?? "status";
  // Set when Herdr lacks endpoint support (< 0.9 or endpoints disabled); a
  // temporarily disconnected 0.9 server does not fall back, avoiding duplicates.
  let herdrNotificationsUnavailable = false;
  const relayTaskEvent = (event: TaskEvent) => {
    args.onTaskEvent?.(event);
    // Pages disable their own tracker when the bridge relays notifications.
    args.onEvent(
      {
        event: "herdr-world.task_notification",
        data: {
          type: "herdr-world.task_notification",
          kind: event.kind,
          agent: event.agent,
          sender: event.sender ?? { known: false },
          title:
            event.title ??
            (event.kind === "blocked"
              ? "Agent needs input"
              : event.kind === "message"
                ? "Message for you"
                : "Task completed"),
          body:
            event.body ??
            ([event.workspaceLabel?.trim(), event.tabLabel?.trim()]
              .filter(Boolean)
              .join(" \u00b7 ") ||
              null),
          workspace_id: event.workspaceId ?? null,
          tab_id: event.tabId ?? null,
          pane_id: event.paneId ?? null,
          ...(!event.agentSessionId && event.paneId
            ? { session_identity_unavailable: true }
            : {}),
          ...(event.agentSessionId
            ? { agent_session_id: event.agentSessionId }
            : {}),
        },
      },
      identity,
    );
  };
  const pendingTaskEvents = new Map<string, TaskEvent>();
  const taskEvents = createTaskEventTracker(async (event) => {
    // Status events publish in status mode, or as the legacy-Herdr fallback.
    const publishes =
      taskNotificationSource === "status"
        ? Boolean(args.onTaskEvent)
        : herdrNotificationsUnavailable;
    const paneId = event.paneId;
    if (!publishes || disposed || !paneId) return;
    pendingTaskEvents.set(paneId, event);
    // Resolve labels on demand so push works without a browser and after renames.
    const [workspaceResult, tabResult] = await Promise.all([
      operations
        .getWorkspace({ workspace_id: event.workspaceId }, { timeoutMs: 5000 })
        .catch(() => null),
      operations
        .listTabs({ workspace_id: event.workspaceId }, { timeoutMs: 5000 })
        .catch(() => null),
    ]);
    // An older lookup must not publish over a newer notification for this pane.
    if (disposed || pendingTaskEvents.get(paneId) !== event) return;
    pendingTaskEvents.delete(paneId);
    const workspaceLabel = workspaceResult?.workspace?.label;
    const tab = Array.isArray(tabResult?.tabs)
      ? tabResult.tabs.find(
          (tab: { tab_id?: unknown; workspace_id?: unknown } | null) =>
            tab?.tab_id === event.tabId &&
            tab?.workspace_id === event.workspaceId,
        )
      : undefined;
    const labeled: TaskEvent = {
      ...event,
      workspaceLabel:
        typeof workspaceLabel === "string" ? workspaceLabel : undefined,
      tabLabel: typeof tab?.label === "string" ? tab.label : undefined,
    };
    if (taskNotificationSource === "status") args.onTaskEvent?.(labeled);
    else if (herdrNotificationsUnavailable) relayTaskEvent(labeled);
  });
  const herdrNotificationRecovery = createRecoveryReporter({
    logger: logger.child("notifications"),
    failureMessage: "Herdr notification shell failed",
    recoveryMessage: "Herdr notification shell recovered",
  });
  const herdrNotifications =
    taskNotificationSource === "herdr"
      ? createHerdrNotificationListener({
          clientSocketPath,
          // Same gate as endpoint terminal sessions (see navigationMode).
          isAvailable: async () =>
            worldEnv("DISABLE_ENDPOINT") !== "1" &&
            isTerminalHelloProtocol((await herdr.ping()).protocol),
          onUnavailable: () => {
            if (!herdrNotificationsUnavailable)
              logger.info(
                "Herdr notifications need Herdr >= 0.9; using agent status",
                { connection: identity.id },
              );
            herdrNotificationsUnavailable = true;
          },
          onConnected: () => {
            herdrNotificationsUnavailable = false;
            if (
              !herdrNotificationRecovery.recovered({ connection: identity.id })
            ) {
              logger.info("listening for Herdr notifications", tag());
            }
          },
          onError: (error) =>
            herdrNotificationRecovery.failure(sanitizeConnectionError(error), {
              connection: identity.id,
            }),
          onNotification: (notification) => {
            if (disposed) return;
            const event = taskEventFromSemanticNotification(notification);
            logger.debug("Herdr notification", {
              connection: identity.id,
              kind: notification.kind,
              forwarded: event !== null,
            });
            if (event) {
              const agentSessionId =
                event.workspaceId && event.paneId
                  ? taskEvents.captureAgentSession(
                      event.workspaceId,
                      event.paneId,
                    )
                  : undefined;
              relayTaskEvent({
                ...event,
                ...(agentSessionId ? { agentSessionId } : {}),
              });
            }
          },
        })
      : null;
  let taskListRevision = 0;
  const agentStatusSubscriptions = createAgentStatusSubscriptionLoop({
    herdr,
    operations,
    connectionId: identity.id,
    onSubscribeError: (error) =>
      agentStatusRecovery.failure(sanitizeConnectionError(error), tag()),
    onListError: (error) =>
      agentStatusRecovery.failure(sanitizeConnectionError(error), {
        connection: identity.id,
        operation: "pane list",
      }),
    onPaneListStart: () => {
      taskListRevision = taskEvents.beginPaneList();
      return lastStepTurns.beginPaneList();
    },
    onPaneList: (result, revision) => {
      taskEvents.reconcilePaneList(result, taskListRevision);
      lastStepTurns.reconcilePaneList(result, revision);
    },
    log: (message) => {
      agentStatusRecovery.recovered({ connection: identity.id });
      logger.debug(message, { connection: identity.id });
    },
  });

  const paneActivity = createPaneActivityClassifier();
  const { renameTab } = args;
  const tabAutoRenamer = createTabAutoRenamer({
    herdr,
    // Off without World: only a World command renames a runtime tab.
    rename: (tabId, seen, label) => renameTab!(tabId, seen, label),
    getAgentTitleForPane: createAgentTabTitleReader({
      shell: hostShell,
      herdrCall: (method, params) => herdr.call(method, params, 5000),
      readSummary: agentSessions.readSummary,
      sshHost: config.sshHost,
      remotePlatform,
      run: runBinaryProcessWithTimeout,
    }),
    isEnabled: async () =>
      !!renameTab && (await readSettings()).auto_rename_agent_tabs !== false,
    pollIntervalMs: 30_000,
    log: (message) => logger.debug(message, { connection: identity.id }),
  });
  const onHerdrEvent = (event: unknown) => {
    taskEvents.handleHerdrEvent(event);
    lastStepTurns.handleHerdrEvent(event);
    agentStatusSubscriptions.handleHerdrEvent(event);
    agentSessions.conversationWatch.herdrEvent();
    tabAutoRenamer.handleHerdrEvent(event);
    if ((event as { event?: string })?.event === "workspace.focused")
      terminalBridge.refreshPopupObserverFocus();
    args.onEvent(event, identity, paneActivity.classify(event));
  };
  const onHerdrError = (error: unknown) => args.onError?.(error, identity);
  herdr.on("event", onHerdrEvent);
  herdr.on("error", onHerdrError);

  const eventSubscriptionRecovery = createRecoveryReporter({
    logger: logger.child("events"),
    failureMessage: "event subscription failed",
    recoveryMessage: "event subscription recovered",
  });
  const subscriptionLoop = createEventSubscriptionLoop({
    // Herdr refuses a subscription that names an event it does not know, so
    // tab order events are asked for only where tab.move exists. A failed
    // probe fails this attempt and the loop retries; only a Herdr this build
    // does not support is subscribed without them.
    subscribe: () =>
      deferredSubscription(
        terminalBridge
          .tabMoveSupported()
          .catch((error) => {
            if (error instanceof HerdrCompatibilityError) return false;
            throw error;
          })
          .then((tabMove) =>
            herdr.subscribe(
              tabMove ? [...DEFAULT_EVENTS, "tab.moved"] : DEFAULT_EVENTS,
            ),
          ),
      ),
    onReady: () => {
      paneActivity.reset();
      // Browser snapshots may start before the subscription ACK. Reconcile
      // after every ACK (including reconnect) to close that missed-event gap.
      // The browser's generic refresh path queues another snapshot if busy.
      args.onEvent({ event: "session.resync_required", data: {} }, identity);
      if (!eventSubscriptionRecovery.recovered({ connection: identity.id })) {
        logger.info("subscribed to Herdr events", { connection: identity.id });
      }
    },
    onSubscribeError: (error) =>
      eventSubscriptionRecovery.failure(sanitizeConnectionError(error), {
        connection: identity.id,
        retry_ms: 2_000,
      }),
    onSubscriptionClosed: () =>
      eventSubscriptionRecovery.failure("subscription closed", {
        connection: identity.id,
        retry_ms: 2_000,
      }),
  });

  let transportStart: Promise<void> | null = null;
  let transportStarted = false;
  let backgroundStarted = false;
  let disposed = false;
  let stopTask: Promise<void> | null = null;

  async function recoveryIdentity(
    signal?: AbortSignal,
  ): Promise<string | null> {
    signal?.throwIfAborted();
    if (disposed) throw new Error("connection runtime is disposed");
    if (worldEnv("DISABLE_ENDPOINT") === "1") return null;
    const ping = await tui.call("ping", {}, 5_000);
    signal?.throwIfAborted();
    if (disposed) throw new Error("connection runtime is disposed");
    if (!isTerminalHelloProtocol(ping.protocol)) return null;
    // A passive handshake reads the existing server boot identity without a
    // terminal attachment or another long-lived background connection.
    const client = new EndpointClient(clientSocketPath, false, "notifications");
    let bootId: string | null = null;
    client.on("snapshot", (snapshot: EndpointSnapshot) => {
      bootId = snapshot.bootId || null;
    });
    client.on("error", () => {});
    const abort = () => client.close();
    signal?.addEventListener("abort", abort, { once: true });
    try {
      signal?.throwIfAborted();
      await client.connect(80, 24);
      signal?.throwIfAborted();
      if (disposed) throw new Error("connection runtime is disposed");
      return bootId;
    } finally {
      signal?.removeEventListener("abort", abort);
      client.close();
    }
  }

  async function startTransport() {
    if (disposed) throw new Error("connection runtime is disposed");
    if (transportStarted) return;
    if (transportStart) return transportStart;
    transportStart = sshTunnel
      .startAutoSshTunnel()
      .then(() => {
        if (!disposed) transportStarted = true;
      })
      .finally(() => {
        transportStart = null;
      });
    return transportStart;
  }

  function startBackground() {
    if (disposed) throw new Error("connection runtime is disposed");
    if (backgroundStarted) return;
    backgroundStarted = true;
    if (remotePlatform !== "windows") {
      void handleTerminalUpload.startCleanup().catch(onUploadCleanupError);
      workspaceAutoSync.start();
    }
    subscriptionLoop.start();
    agentStatusSubscriptions.start();
    tabAutoRenamer.start();
    herdrNotifications?.start();
  }

  function stop() {
    if (stopTask) return stopTask;
    if (disposed) return Promise.resolve();
    disposed = true;
    processAbort.abort(new Error("connection runtime retired"));
    backgroundStarted = false;
    // Calls still waiting on Herdr belong to this retired runtime: fail them
    // now rather than at their timeout, so their callers can settle.
    herdr.close();
    const usageStop = usage.close();
    handleTerminalUpload.stopCleanup();
    tabAutoRenamer.dispose();
    herdr.off("event", onHerdrEvent);
    herdr.off("error", onHerdrError);
    agentSessions.conversationWatch.stop();
    taskEvents.stop();
    pendingTaskEvents.clear();
    herdrNotifications?.stop();
    status.dispose();
    const autoSyncStop = workspaceAutoSync.stop();
    // A forward outlives nothing: its ssh process rides the same credentials
    // and host as the connection that asked for it. Listed as lost, not
    // removed, so a reconnect does not make forwards vanish unexplained.
    args.forwards?.loseConnection(identity.id, args.connectionGeneration ?? 0);
    const forwardStop = args.forwards?.drainConnection(
      identity.id,
      args.connectionGeneration ?? 0,
    );
    terminals.dispose();
    const subscriptionStop = subscriptionLoop.stop();
    const agentStatusStop = agentStatusSubscriptions.stop();
    const lastStepStop = lastStepTurns
      .stop()
      .then(() => lastStepBaselines.dispose());
    const transportCleanup = sshTunnel.cleanupAutoSshTunnel();
    const transportStop =
      transportStart?.catch(() => undefined) ?? Promise.resolve();
    stopTask = Promise.all([
      forwardStop,
      usageStop,
      autoSyncStop,
      subscriptionStop,
      agentStatusStop,
      lastStepStop,
      transportCleanup,
      transportStop,
    ]).then(() => undefined);
    return stopTask;
  }

  return {
    identity,
    socketPath,
    clientSocketPath,
    remotePlatform,
    sshHost,
    runProcessWithCodeTimeout,
    runProcessWithInputTimeout,
    fileReach: () =>
      hostShell
        ? hostReach(hostShell)
        : Promise.resolve({
            route: "local" as const,
            windows: process.platform === "win32",
          }),
    memoryHost: createMemoryHost({
      files: tuiMemoryFiles({
        shell: hostShell,
        sshHost,
        remotePlatform,
        run: runProcessWithInputTimeout,
      }),
    }),
    herdr,
    tui,
    operations,
    sessions,
    resources,
    terminals,
    worktreeParents,
    handleHerdrInfo,
    handleImageUpload,
    handleTerminalUpload,
    handleSettingsRpc,
    handleForwardRpc,
    files,
    status,
    workspaceAutoSync,
    worktreeHooks,
    /** The owning service's settings, read-only. */
    readSettings,
    worktreeRemovalCoordinator,
    worktreeRemovalRuntime,
    terminalBridge,
    agentSessions,
    /** Agents' transcript files on this host (Apartments' history). */
    agentSessionFiles,
    usage,
    agentCheckout,
    agentWorktree,
    tabAutoRenamer,
    recoveryIdentity,
    taskNotificationSource,
    startTransport,
    startBackground,
    stop,
  };
}

export type LegacyConnectionRuntime = ReturnType<
  typeof createLegacyConnectionRuntime
>;
