import { join } from "node:path";
import { composeBoardData } from "./board-element-sources";
import { weatherCliHandler } from "../weather/cli";
import { composeFeatures } from "../features/compose";
import { featureKernel } from "../features/contract";
import { findHerdrBinary } from "../herdr/bootstrap";
import { composeWorldPublication } from "./world-commands";
import { savedBoardRows } from "./world-appearance";
import {
  composeAgentRecords,
  createPublishedConversations,
} from "./world-agents";
import { AgentActivityCache } from "../world/agent-activity-cache";
import { createSkillTeach } from "../world/skill-teach";
import { watchWorld } from "../world/world-watches";
import { createCoreInstall } from "../herdr-core/install";
import { createSharedTerminalMarks } from "./terminal-mark-service";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import type { Server, ServerWebSocket } from "bun";
import { appearanceKey } from "../features/appearance/register";
import { republishingProfileServices } from "../features/appearance/service";
import { createDesk } from "../features/desk/service";
import { createRuntimeAssistantContext } from "./assistant-context";
import { createServiceForwards } from "./forward-service";
import { sweepOrphanedSshMasters } from "../terminal/ssh-master";
import { WorldSnapshotAdmission } from "../terminal/world-snapshot-admission";
import { acquireInstanceLock } from "../config/instance-lock";
import { publishInstanceAddress } from "./instance-address";
import { listenerSessionSecret } from "../config/session-secret";
import {
  ConnectionManager,
  type ConnectionRuntimeContext,
  sanitizeConnectionError,
} from "../connections/manager";
import {
  ConnectionProfileService,
  connectionIdentityForProfile,
  type StartupLocalProfile,
} from "../connections/profile-service";
import { bootstrapConnectionProfiles } from "../connections/first-run";
import { connectionFailureReporters } from "../connections/failure-reporters";
import { type TuiConnectionProfile } from "../connections/profiles";
import { composeCore } from "../rpc/core";
import { coreCallerSource } from "../herdr-core/ask-caller";
import { ownedBy, worldRuntimeRegistry } from "../world/runtime-registry";
import { createLegacyRoutingLogger } from "../connections/protocol";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import { bindListenerBeforeConnectionStart } from "../connections/startup";
import { STARTUP_DEFAULT_CONNECTION_ID } from "../connections/types";
import type { IdeService } from "../ide/service";
import { createWorldIde } from "../ide/world-ide";
import { createWebPushService } from "../notifications/web-push";
import { sourceVault } from "../sources/secrets";
import { VaultWatch } from "../vault/vault-watch";
import { connectionTaskPush } from "../notifications/task-push";
import type { ObservedSnapshots, RpcServices } from "../rpc/context";
import { composeSources, runSourceProcess } from "../sources/composition";
import { composeShipyard } from "../shipyard/composition";
import { profileCheckoutHost, WorldProjects } from "../world/projects";
import { integrationsKey } from "../features/integrations/register";
import { createIntegrations } from "../features/integrations/service";
import { herdrEventName } from "../utils/herdr-events";
import { serverLogger } from "../utils/logger";
import { afterHerdrClose } from "../world/board-closing";
import { apartmentsKey } from "../features/apartments/register";
import { sharesKey } from "../features/shares/register";
import { logHerdrReachable } from "./herdr-reachable";
import { republishingApartmentsService } from "../features/apartments/service";
import { createArtefactShelf } from "../world/artefact-shelf";
import { createBinService } from "./bin-service";
import { composeHerdrSetup } from "./herdr-setup-service";
import { inFlightWork } from "./in-flight";
import type { createMoveQueue } from "../world/desk-move";
import { createMoveSettle } from "../world/move-settle";
import { reconcileReadyInterest } from "../world/interest-prune";
import { serializeWorldInvalidation } from "../world/invalidation";
import { usageKey } from "../features/usage/register";
import { composeWorldUsage, type ComposedWorldUsage } from "./usage-analytics";
import { createUsageTelemetry } from "./usage-telemetry";
import { createRevisionPublisher } from "../world/revision-publisher";
import { startSettingsFocus } from "../world/focus";
import { profileRuntimeConfig } from "./profile-runtime-config";
import { WorldSnapshotService } from "../world/snapshot";
import { createWorldCliService } from "../world/world-cli-service";
import { ownerAlertConnection } from "../world/owner-alert-connection";
import { createWorldAskPeers } from "./world-ask-peers";
import { createAssistantLoader } from "./assistant-loader";
import { createBrowserClients, relayHerdrEvent } from "./clients";
import { createServiceHttpHandlers } from "./http-handlers";
import { listen } from "./listener";
import type { WorldServiceDeps } from "./ports";
import { createRpcDispatcher } from "./rpc-dispatch";
import type { WorldStorage } from "./storage";
import { launchWorldKey } from "../agent/profile-attach";

export type { WorldServiceDeps } from "./ports";

export type WorldService = Awaited<ReturnType<typeof createWorldService>>;

/** Claim storage; start listens/connects, stop drains/releases. */
export async function createWorldService(deps: WorldServiceDeps) {
  const { config, paths } = deps;
  // One live World per data folder; nothing in it is written before this.
  const releaseDataFolder = acquireInstanceLock(paths.root, config.port);
  let storage: WorldStorage;
  let sessionSecret: string;
  try {
    sessionSecret = listenerSessionSecret(config, paths.sessionSecret);
    storage = await deps.storage(paths, {
      clock: deps.clock,
      scheduler: deps.scheduler,
    });
  } catch (error) {
    releaseDataFolder();
    throw error;
  }
  try {
    await storage.connections.acquireServiceOwnership();
    return await compose(deps, storage, sessionSecret, releaseDataFolder);
  } catch (error) {
    await storage.close().catch(() => {});
    releaseDataFolder();
    throw error;
  }
}

async function compose(
  deps: WorldServiceDeps,
  storage: WorldStorage,
  sessionSecret: string,
  releaseDataFolder: ReturnType<typeof acquireInstanceLock>,
) {
  const { config, paths, clock, scheduler, adapters } = deps;
  const logger = serverLogger;
  const settings = storage.settings;
  // Stop fences admission/startup; storage closure fences writes to the folder.
  let stopping = false;
  let storageOpen = true;
  const serviceIncarnation = storage.incarnation ?? randomUUID();
  const snapshotAdmission = new WorldSnapshotAdmission();
  /** Town moves run one at a time per connection (see world/desk-move). */
  const townMoveQueues = new Map<string, ReturnType<typeof createMoveQueue>>();
  const moveSettle = createMoveSettle();
  let publishFocusChanged: (revision: number) => void = () => {};
  const watch: { now?: ReturnType<typeof watchWorld> } = {};
  const focus = await startSettingsFocus({
    clock,
    scheduler,
    settings,
    publish: (revision) => publishFocusChanged(revision),
    log: (message) => logger.warn(message),
  });
  const webPush = createWebPushService({
    path: paths.webPush,
    vaultRoot: paths.root,
    warn: (message) => logger.warn(message),
    held: () => focus.held(),
  });
  // One vault status every browser shows (world-vault), read again when a
  // write here or a changed file (another World process) can change it.
  const vaultWatch = new VaultWatch({
    scheduler: deps.scheduler,
    watching: () => !stopping && clients.size > 0,
    vault: sourceVault(paths.sourceSecrets),
    path: join(paths.root, "vault.json"),
    files: [
      join(paths.root, "vault.json"),
      join(paths.root, "vault.key"),
      join(paths.root, "auth-token"),
      paths.sourceSecrets,
      paths.sessionSecret,
      paths.webPush,
    ],
    publish: () => republishWorld(),
  });
  const { officeObservability, handleOfficeObservability } =
    await createUsageTelemetry(settings, () => clock.now(), logger);
  const { auth, signIns, network, update } = createServiceHttpHandlers(
    config,
    sessionSecret,
    deps.scheduleProcessExit,
    { clock, scheduler, paths, log: (message) => logger.info(message) },
  );
  let connectionRevision = 0;
  let worldIde: IdeService | null = null;
  function publishConnectionsChanged() {
    if (stopping) return;
    watch.now?.reconcile();
    vaultWatch.reconcile();
    // Detach IDEs from a replaced connection (they run on); reattach returns.
    void worldIde?.reconcile();
    broadcast(
      JSON.stringify({
        control: {
          type: "world_connections_changed",
          revision: ++connectionRevision,
        },
      }),
      "world-connections-changed",
    );
  }
  const browsers = createBrowserClients({
    logger,
    clock,
    forEachRuntime: (visit) => connectionManager.forEachCurrentRuntime(visit),
    sockets: () => [...(features?.acquisitions ?? []), core.pages],
    countChanged: publishConnectionsChanged,
  });
  const { clients, safeSend, broadcast, clientLabel, markRpcError } = browsers;
  const forwards = createServiceForwards(
    config,
    logger,
    broadcast,
    () => stopping,
  );
  const legacyRoutingLogger = createLegacyRoutingLogger({
    log: (message) =>
      logger.warn("deprecated request routing", { detail: message }),
  });

  const connectionBootstrap = await bootstrapConnectionProfiles(
    config,
    storage.connections,
    logger,
  );

  const readyConnectionGenerations = new Map<string, number>();
  let worldSnapshots: ObservedSnapshots | null = null;
  let worldUsage: ComposedWorldUsage | null = null;
  let features: ReturnType<typeof composeFeatures> | undefined = undefined;
  const apartments = () => features!.get(apartmentsKey);
  const board = () => storage.board();
  const revisionPublisher = createRevisionPublisher(clients, safeSend);
  publishFocusChanged = revisionPublisher("world_focus_changed", "world-focus");
  const appearance = () => features!.get(appearanceKey);
  const publishBoardRevision = revisionPublisher(
    "world_board_changed",
    "world-board",
  );
  /** World's publication, composed below; until then World is starting. */
  const late: { world?: ReturnType<typeof composeWorldPublication> } = {};
  const republishWorld = () => late.world?.publishWorld();
  const boardRows = savedBoardRows(board);
  // A Board commit that changes a pin, colour or look republishes World.
  const publishBoardChanged = (revision: number) => {
    publishBoardRevision(revision);
    if (boardRows.refresh()) republishWorld();
  };
  const { boardElements, bindBoardRecipients, remapLayout } = composeBoardData({
    board,
    publish: publishBoardChanged,
    sources: () => ({ connectionManager, coreControl: coreRpc }),
  });
  // herdr-core has no toasts: alert through a Herdr connection (#1156).
  const ownerAlert = () =>
    ownerAlertConnection(
      connectionManager.list(),
      connectionManager.defaultId(),
      connectionProfiles.profilesById(),
    );
  const askPeers = createWorldAskPeers({
    titleSuffix: async () => (await settings.read()).title_suffix,
    profiles: () => connectionProfiles.profilesById(),
    coreIds: () => connectionProfiles.coreList().map((entry) => entry.id),
    alertConnectionId: () => ownerAlert(),
    ledger: () => storage.ledger(),
  });
  const worldCli = createWorldCliService({
    features: (key) => features!.get(key),
    elements: boardElements,
    peers: askPeers.peers,
    homeName: askPeers.homeName,
    askRuntimes: askPeers.askRuntimes,
    ownerAlertConnection: ownerAlert,
    core: () => coreCallers,
    board,
    ledger: () => storage.ledger(),
    attention: () => storage.attention(),
    effects: () => storage.effects(),
    clock,
    scheduler,
    now: () => clock.now(),
    incarnation: storage.incarnation,
    connections: () => connectionManager,
    snapshots: () => worldSnapshots,
    sources: async () => worldSources.current(),
    townMoveQueues,
    publishBoard: publishBoardChanged,
    appearance: (request, actor) => publication.appearance(request, actor),
    undoSetting: (record, actor) => publication.undoSetting(record, actor),
    broadcast: (line) => {
      broadcast(line, "world-ledger");
      // The open questions changed: World republishes who needs you.
      const notice = JSON.parse(line) as { control?: { asks?: unknown } };
      if (notice.control?.asks === true) republishWorld();
    },
  });
  // The bin is made below; a core runtime seen before then holds nothing.
  const binCore: {
    generation?(connectionId: string, generation: number): void;
  } = {};
  // World's published conversations: Chat on every runtime reads these.
  const conversations = createPublishedConversations();
  const { core, rpc: coreRpc } = composeCore({
    conversations: conversations.port,
    logger: logger.child("connections"),
    changed: publishConnectionsChanged,
    observed: (connectionId, generation) => {
      binCore.generation?.(connectionId, generation);
      publishWorldInvalidation(connectionId, generation);
    },
    profiles: () => connectionProfiles,
    topology: storage.coreTopology,
    remapLayout,
    // Its pages are always this service's sockets.
    sendToPage: (ws, line) =>
      safeSend(ws as ServerWebSocket<unknown>, line, "core-terminal"),
    push: (task, isCurrent) => webPush.notify(task, isCurrent),
    readSettings: () => settings.read(),
  });
  const coreCallers = coreCallerSource(() => coreRpc);
  /** The agent bin: reversible holding, a scheduled bus, then a durable fenced close. */
  const bin = createBinService({
    core: () => core.manager, // herdr-core closes are native kills
    incarnation: serviceIncarnation,
    clock,
    scheduler,
    ledger: () => storage.ledger(),
    outbox: () => storage.attention(),
    effects: () => storage.effects(),
    connections: () => connectionManager,
    publish: revisionPublisher("world_bin_changed", "world-bin"),
    log: (message) => logger.warn(message),
    info: (message) => logger.info(message),
    retiring: (entries) => apartments().apartments.retire(entries),
    // World's one pin; until World first publishes no tab is known.
    tabPinned: (connectionId, tabId) =>
      late.world?.tabPinned(connectionId, tabId),
  });
  binCore.generation = (connectionId, generation) =>
    bin.registry.retireConnectionGeneration(connectionId, generation);
  void bin.start();
  // Shared mark recovery needs Desk before connection profiles emit status.
  const desk = createDesk({
    scheduler,
    clients,
    send: safeSend,
    connections: () => connectionManager,
    core: () => core.manager,
    // A review mark or stop can change who World publishes as finished.
    changed: () => late.world?.deskChanged(),
    turns: {
      saved: () => storage.agents?.savedTurns() ?? [],
      save: async (operation) =>
        (await storage.agents?.saveTurns(operation)) ?? [],
    },
  });
  // What the service's reads saw, on both runtimes (shared/worldFinished.ts).
  const finishes = desk.finishes;
  const {
    observe: observeHost,
    retire: retireTerminalMarks,
    close: closeTerminalMarks,
    ...terminalMarks
  } = createSharedTerminalMarks({
    scheduler,
    storage: storage.terminalMarks,
    incarnation: serviceIncarnation,
    publisher: revisionPublisher,
    desk: desk.service,
    // A connection removed while its marks work was queued has no lease.
    lease: (id) =>
      connectionManager.has(id)
        ? connectionManager.readyRuntimeLease(id)
        : null,
    now: () => clock.now(),
    invalidate: publishWorldInvalidation,
    logger,
    stop: () => (stopTask ??= stopService()),
  });

  function publishWorldInvalidation(
    connectionId: string,
    connectionGeneration: number,
    kind?: "late" | import("../connections/types").RuntimeEventInvalidation,
  ) {
    if (kind !== "late" && kind !== "activity") {
      worldUsage?.activity.invalidate(connectionId, clock.now());
      watch.now?.harnesses.invalidated(connectionId); // launch files (D7)
    }
    const revision = worldSnapshots?.invalidate(connectionId, kind);
    if (revision === undefined) return;
    const line = serializeWorldInvalidation(
      connectionId,
      connectionGeneration,
      revision,
      observedConnections,
    );
    broadcast(line, "world-invalidation");
  }

  const connectionFailureReporter = connectionFailureReporters(
    logger.child("connections"),
  );
  const connectionManager = new ConnectionManager<LegacyConnectionRuntime>(
    connectionBootstrap.defaultConnectionId,
    (status) => {
      features?.connectionStatus(status);
      for (const acquisition of features?.acquisitions ?? [])
        acquisition.reconcile();
      publishConnectionsChanged();
      retireTerminalMarks(
        status.id,
        status.generation,
        status.state === "ready",
        !["error", "disconnected"].includes(status.state),
      );
      bin.connectionStatus(status);
      publishWorldInvalidation(status.id, status.generation);
      const fields = {
        connection: status.id,
        state: status.state,
        generation: status.generation,
      };
      logger.debug("connection status", {
        ...fields,
        error: status.error?.message,
      });
      const reporter = connectionFailureReporter(status.id);
      if (
        (status.state === "error" || status.state === "reconnecting") &&
        status.error
      ) {
        reporter.failure(status.error.message, fields);
        return;
      }
      if (status.state !== "ready") return;
      void reconcileReadyInterest(
        board(),
        connectionManager.readyRuntimeLease(status.id),
        publishBoardChanged,
      );
      assistant.resumeIfLoaded();
      if (reporter.recovered(fields)) {
        readyConnectionGenerations.set(status.id, status.generation);
      } else if (
        readyConnectionGenerations.get(status.id) !== status.generation
      ) {
        readyConnectionGenerations.set(status.id, status.generation);
        logger.info("connection ready", fields);
      }
    },
    logger.child("connections"),
  );
  const observedConnections = worldRuntimeRegistry(
    connectionManager,
    core.manager,
    () => connectionProfiles.hosts.list(),
  );
  // Session-file activity, shared by World's host reads and agent.list.
  const agentActivity = new AgentActivityCache({ clock });
  const agentRecords = composeAgentRecords({
    storage,
    connectionManager,
    core: () => coreRpc,
    observedConnections,
    publication: () => publication,
    log: (message) => logger.warn(message),
    clock,
    agentsChanged: () => features && apartments().apartments.agentsChanged(),
    conversations,
  });
  worldSnapshots = new WorldSnapshotService(
    observedConnections,
    () => clock.now(),
    (connectionId, generation) =>
      publishWorldInvalidation(connectionId, generation, "late"),
    undefined,
    () => terminalMarks.worldWatchlist.list(),
    (...args) =>
      apartments().fresh((id, generation, panes, at, agents) => {
        if (connectionManager.has(id))
          observeHost(id, generation, panes, at, agents);
        finishes.observe(id, generation, panes, at, agents);
        worldUsage?.activity.observeFresh(id, generation, panes, at, agents);
      })(...args),
    (...args) => {
      // Both runtimes: a held agent that ended by itself leaves the bin.
      bin.registry.observeComplete(args[0], args[1], args[2], args[3]);
      agentRecords.observeComplete(args[0], args[1], args[2], args[4], args[3]);
      apartments().complete(
        ownedBy(connectionManager, (id, generation, panes) =>
          appearance().observeTerminalSettings(id, generation, panes),
        ),
      )(...args);
    },
    serviceIncarnation,
    deps.scheduler,
  );
  const worldKey = launchWorldKey(paths.root);
  watch.now = watchWorld({
    scheduler: deps.scheduler,
    now: () => clock.now(),
    watching: () => !stopping && clients.size > 0,
    hosts: connectionManager,
    core: () => coreRpc,
    world: worldKey,
    activity: agentActivity,
    snapshots: worldSnapshots,
    connections: async () => (await worldSnapshots!.snapshot()).connections,
    broadcast,
    publish: republishWorld,
    features: () => features,
  });
  const publication = composeWorldPublication({
    agents: agentRecords,
    ...watch.now.published,
    usage: () => worldUsage,
    asks: () => worldCli.openAsks(),
    finishes: {
      records: () => desk.service.registry.list().records,
      seen: finishes.finish,
      waiting: finishes.waitingSince,
    },
    settings,
    broadcast,
    now: () => clock.now(),
    connectionManager,
    core: () => coreRpc,
    snapshots: worldSnapshots,
    ledger: () => storage.ledger(),
    invalidate: (id, generation) => publishWorldInvalidation(id, generation),
    log: (message) => logger.warn(message),
    profiles: () => connectionProfiles,
    agentStore: () => storage.agents,
    board,
    publishBoard: publishBoardChanged,
    deskPins: boardRows.saved,
    moves: { queues: townMoveQueues, settle: moveSettle, board },
    boardAppearance: boardRows.appearance,
    boardRelations: boardRows.relations,
    agentProfiles: () => storage.profiles().get(),
    terminalProfiles: () => appearance().terminalSettings().get(),
    apartments: () => features?.get(apartmentsKey) ?? null,
    shares: () => features?.get(sharesKey).published() ?? [],
    networkAccess: network,
    vault: vaultWatch,
  });
  late.world = publication;

  const assistantContext = createRuntimeAssistantContext({
    profiles: () => [
      ...connectionProfiles.list(),
      ...connectionProfiles.coreList(),
    ],
    tui: connectionManager,
    core: coreRpc,
  });
  const assistant = createAssistantLoader({
    context: assistantContext,
    directory: paths.assistant,
    stopping: () => stopping,
    warn: (message) => logger.warn(message),
    publish: (snapshot) => {
      broadcast(
        JSON.stringify({ assistant: snapshot }),
        "assistant",
        "assistant",
      );
    },
    notify: (notification) => {
      broadcast(
        JSON.stringify({ assistant_notification: notification }),
        "assistant_notification",
      );
      webPush.notify(notification, () => true);
    },
  });

  const herdrSetup = composeHerdrSetup({
    config,
    connectionManager,
    profiles: () => connectionProfiles,
  });

  function runtimeFactoryForProfile(
    profile: TuiConnectionProfile | StartupLocalProfile,
  ) {
    const identity = connectionIdentityForProfile(profile);
    return (context: ConnectionRuntimeContext) => {
      const profileConfig = profileRuntimeConfig(profile, config);
      let runtime: LegacyConnectionRuntime;
      try {
        runtime = adapters.herdr.createRuntime({
          clock,
          scheduler,
          identity,
          connectionGeneration: context.generation,
          conversations: conversations.port,
          config: profileConfig,
          settings,
          runtimeStatus: storage.runtimeStatus,
          forwards: forwards.registry,
          logger: logger.child("connection"),
          safeSend,
          broadcast,
          clientLabel,
          markRpcError,
          taskNotificationSource: config.taskNotificationSource,
          // Herdr's agent auto-rename, as a World rename command.
          renameTab: async (tab_id, seen, label) => {
            if (!late.world) throw new Error("World is starting");
            const { generation } = context;
            const tab = { connection_id: identity.id, generation, tab_id };
            const entity = { kind: "tab" as const, ...tab };
            await late.world.autoRenameTab(entity, seen, label);
          },
          onTaskEvent: (event) => {
            if (context.isCurrent()) askPeers.observeAlert(event);
            webPush.notify(
              connectionTaskPush(
                event,
                identity.id,
                context.generation,
                [
                  ...connectionProfiles.list(),
                  ...connectionProfiles.coreList(),
                ],
                identity.label,
              ),
              context.isCurrent,
            );
          },
          onEvent: (event, eventIdentity, kind) => {
            if (!context.isCurrent()) return;
            publishWorldInvalidation(
              eventIdentity.id,
              context.generation,
              kind,
            );
            afterHerdrClose(
              board(),
              eventIdentity.id,
              herdrEventName(event),
              event,
              {
                call: (rpc, rpcParams) =>
                  runtime.tui.call(rpc, rpcParams, 10_000),
                isCurrent: context.isCurrent,
                changed: publishBoardChanged,
                placeClosed: (kind, id) =>
                  agentRecords.placeClosed(eventIdentity.id, kind, id),
              },
            );
            relayHerdrEvent(
              logger,
              broadcast,
              eventIdentity.id,
              event,
              context.generation,
            );
          },
          onTransportExit: profileConfig.sshHost
            ? (error) => {
                if (!context.isCurrent()) return;
                const reconnecting = connectionProfiles.willRetry(
                  profile.id,
                  error,
                );
                context.reportError(error, { reconnecting });
                connectionProfiles.runtimeFailed(profile.id, error);
              }
            : undefined,
        });
      } catch (error) {
        if (profileConfig.ownedRuntimeDirectory) {
          rmSync(profileConfig.ownedRuntimeDirectory, {
            recursive: true,
            force: true,
          });
        }
        throw error;
      }
      return runtime;
    };
  }

  const connectionProfiles = new ConnectionProfileService({
    manager: connectionManager,
    core: core.support,
    store: storage.connections,
    changed: publishConnectionsChanged,
    bootstrap: connectionBootstrap,
    discoverHost: deps.adapters.herdr.discoverHost,
    createRuntime: runtimeFactoryForProfile,
    // The setup card's lookup; a ready implicit local server is Herdr (#935).
    noHerdrTui: () =>
      findHerdrBinary() === null &&
      !(
        connectionManager.has(STARTUP_DEFAULT_CONNECTION_ID) &&
        connectionManager.status(STARTUP_DEFAULT_CONNECTION_ID).state ===
          "ready"
      ),
    retry: {
      schedule: (callback, delayMs) => scheduler.schedule(callback, delayMs),
    },
  });

  const worldSources = await composeSources({
    settings,
    paths,
    storageOpen: () => storageOpen,
    topology: async () =>
      worldSnapshots ? (await worldSnapshots.snapshot()).connections : [],
    runtimeOwners: () =>
      connectionManager
        .list()
        .flatMap(({ id, generation }) =>
          connectionManager.currentRuntime(id)
            ? [{ connection_id: id, generation }]
            : [],
        ),
    hostOf: (connectionId) => {
      if (connectionId === STARTUP_DEFAULT_CONNECTION_ID && config.sshHost)
        return { kind: "ssh", destination: config.sshHost };
      const profile = connectionProfiles
        .list()
        .find((entry) => entry.id === connectionId);
      if (profile?.type === "local") return { kind: "local" };
      if (profile?.type === "ssh" && profile.remote_platform !== "windows")
        return { kind: "ssh", destination: profile.ssh_destination };
      return null;
    },
    now: () => clock.now(),
    scheduler,
    notify: (line) => stopping || broadcast(line, "world-sources-changed"),
  });
  // Which project a folder belongs to, once for every view.
  const worldProjects = new WorldProjects({
    run: runSourceProcess,
    topology: async () =>
      worldSnapshots ? (await worldSnapshots.snapshot()).connections : [],
    hostOf: (id) =>
      id === STARTUP_DEFAULT_CONNECTION_ID && config.sshHost
        ? { kind: "ssh", destination: config.sshHost }
        : profileCheckoutHost(connectionProfiles.profilesById().get(id)),
    now: () => clock.now(),
    scheduler,
  });
  const shipyard = await composeShipyard({
    directory: paths.instanceRegistry,
    dataRoot: paths.root,
    incarnation: serviceIncarnation,
    version: config.appVersion,
    run: runSourceProcess,
    source: () => worldSources.shipyardSource(),
    projects: (retry) => worldProjects.open(retry),
    now: () => clock.now(),
    scheduler,
  });

  const ide = (worldIde = createWorldIde({
    root: paths.root,
    sshHost: config.sshHost,
    profiles: connectionProfiles,
    notify: (message) => stopping || broadcast(message, "world-ide-changed"),
  }));
  const rpcServices: RpcServices = {
    clock,
    scheduler,
    bindings: storage.bindings,
    agents: () => storage.agents,
    serviceIncarnation,
    worldKey,
    hostHarnesses: () => watch.now?.harnesses,
    skillTeach: createSkillTeach({
      now: () => clock.now(),
      ledger: () => storage.ledger(),
      read: (id) => watch.now?.harnesses.read(id) ?? null,
      teach: (target, input) => watch.now!.teach(target, input),
      refresh: (id) => watch.now?.harnesses.refresh(id),
      log: (message) => logger.warn(message),
    }),
    bindBoardRecipients,
    board,
    clients,
    connectionManager,
    connectionProfiles,
    core,
    coreControl: coreRpc,
    coreInstall: createCoreInstall({
      profiles: () => connectionProfiles,
      fixture: core.fixture,
    }),
    agentActivity,
    deskWatches: desk.watches,
    conversationWatchers: browsers.conversationWatchers,
    getAssistantService: assistant.get,
    logger,
    markRpcError,
    profiles: () => appearance().profiles(),
    terminalSettings: () => appearance().terminalSettings(),
    publishBoardChanged,
    publishProfilesChanged: (r) => appearance().publishProfilesChanged(r),
    publishWorldInvalidation,
    safeSend,
    snapshotAdmission,
    townMoveQueues,
    moveSettle,
    ...publication,
    ...terminalMarks,
    bin,
    focus,
    worldCli,
    worldSnapshots,
    ide,
    boardElements,
  };
  features = composeFeatures(
    featureKernel(
      deps,
      storage,
      rpcServices,
      () => worldSources,
      {
        observedConnections,
        worldSnapshots,
        officeObservability,
        conversations: conversations.port,
      },
      composeWorldUsage,
      republishingApartmentsService(() => republishWorld()),
      desk,
      republishingProfileServices(() => republishWorld()),
      createArtefactShelf,
      createIntegrations,
      worldProjects,
    ),
  );
  const handleWorldSources = features.get(integrationsKey).http;
  worldUsage = features.get(usageKey);
  rpcServices.apartments = features.get(apartmentsKey);
  rpcServices.featureRpc = features.rpc;
  const shares = features.get(sharesKey);
  shares.onChange(() => republishWorld()); // to every view
  const handleRpc = createRpcDispatcher(rpcServices, legacyRoutingLogger);

  const { track, drained } = inFlightWork(scheduler, (requests) =>
    logger.warn("World stopped with requests still running", { requests }),
  );

  let server: Server<{ sessionToken: string | null }> | null = null;
  let startTask: Promise<void> | null = null;
  let stopTask: Promise<void> | null = null;
  void storage.failed
    ?.then(async (error) => {
      logger.error("World storage failed; stopping this service", {
        error: sanitizeConnectionError(error),
      });
      stopTask ??= stopService();
      await stopTask;
    })
    .catch((error) =>
      logger.error("Storage-failure shutdown failed", {
        error: sanitizeConnectionError(error),
      }),
    );

  return {
    paths,
    storage,
    failed: storage.failed,
    /**
     * @internal Settles after `count` more reads of sibling Worlds'
     * questions: tests count reads instead of pausing (#1419).
     */
    afterAskPeerReads: askPeers.afterReads,
    /** The listener's port once started. */
    get port(): number | undefined {
      return server?.port;
    },
    /** Bind before starting connections/Ranger: a port conflict starts neither. */
    start(): { port: number; connected: Promise<void> } {
      if (stopTask) throw new Error("World service is stopped");
      if (server) throw new Error("World service already started");
      server = bindListenerBeforeConnectionStart({
        bindListener: () =>
          listen({
            serviceIncarnation,
            config,
            clock,
            logger,
            auth,
            signIns,
            networkReady: network.ready,
            browsers,
            connectionManager,
            core: coreRpc,
            legacyRoutingLogger,
            snapshotAdmission,
            handleRpc,
            webPush,
            worldCli,
            connectionCli: {
              profiles: connectionProfiles,
              registryPath: paths.connections,
              snapshot: () => worldSnapshots!.snapshot(),
            },
            settings,
            update,
            herdrSetup,
            officeObservability: handleOfficeObservability,
            sources: handleWorldSources,
            shares,
            ide,
            weatherCli: weatherCliHandler(worldSources),
            shipyard,
            track,
            stopping: () => stopping,
          }),
        startConnection: () => {
          startTask = startConnections();
          return startTask;
        },
        onConnectionError: (error) => {
          logger.warn("default connection startup failed", {
            error: sanitizeConnectionError(error),
          });
        },
      });
      publishInstanceAddress(releaseDataFolder, config, server);
      const listenPort = server.port ?? config.port;
      const asksReport = askPeers.start(listenPort, {
        cert: config.tls?.cert,
        localhost: config.host === "localhost",
        directory: paths.instanceRegistry,
        selfId: shipyard.id,
        now: () => clock.now(),
        scheduler,
        any: ["0.0.0.0", "::"].includes(config.host),
        changed: () => worldCli.peersChanged(),
        reportChanged: () => shipyard.republish(),
        log: (message) => logger.warn(message),
      });
      shipyard.start(listenPort, config.host, !!config.tls, asksReport);
      worldCli.start();
      forwards.listeningOn(server.port ?? config.port);
      features!.listening(listenPort);
      return {
        port: server.port ?? config.port,
        connected: startTask!.catch(() => {}),
      };
    },
    /** Drain once, listener last; keepListener lets launchd wait for process exit. */
    async stop(options: { keepListener?: boolean } = {}): Promise<void> {
      stopTask ??= stopService();
      await stopTask;
      network.stop();
      if (!options.keepListener) await server?.stop(true);
    },
    /** For a dying process: release the data folder without draining. */
    releaseDataFolder,
  };

  async function startConnections() {
    await sweepOrphanedSshMasters({ root: deps.sshRuntimeRoot });
    if (stopping) return;
    await connectionProfiles.startConfigured();
    // Stopping fences startup: Ranger must not start after stop began.
    if (stopping) return;
    // Resume saved work even when no browser has opened Ranger yet.
    await assistant.get();
    assistant.resumeIfLoaded();
    browsers.notifyBrowserClientCount();
    await logHerdrReachable(
      connectionManager.defaultReadyRuntime(),
      logger,
      () => stopping,
    );
  }

  async function stopService() {
    // Refuse requests (503), reconnects, pushes, Ranger starts and new answer waits.
    stopping = true;
    watch.now?.stop();
    vaultWatch.stop();
    worldSources.close();
    shipyard.stop();
    askPeers.stop();
    const featuresStopped = features!.stop("quiesce");
    for (const acquisition of features!.acquisitions) acquisition.stop();
    connectionProfiles.stopSupervision();
    webPush.stop();
    focus.stop();
    await worldCli.stop();
    await bin.stop();
    // Drop browser sockets as a process exit does; pages reconnect.
    for (const ws of [...browsers.clients]) ws.terminate();
    try {
      // Stop Ranger then runtimes, failing pending Herdr calls; fenced startup/requests settle.
      await forwards.stop();
      ide.closeAll(); // IDE servers run on; World only lets go.
      await assistant.dispose();
      if (features!.hasStop("drain")) await features!.stop("drain");
      await connectionManager.stopAll();
      await core.stop();
      await featuresStopped;
      await startTask?.catch(() => {});
      await assistant.dispose();
      await drained();
    } finally {
      try {
        // Write finished agents before storage closes; a reading census stops.
        await features!.stop("close");
        await closeTerminalMarks();
        storageOpen = false;
        await storage.close();
      } finally {
        releaseDataFolder();
      }
    }
  }
}
