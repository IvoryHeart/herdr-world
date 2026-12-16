import type { HarnessWatch } from "../world/harness-watch";
import type { CoreConnectionRuntime } from "../herdr-core/runtime";
import type { ServerWebSocket } from "bun";
import type {
  ConnectionRpcRequest,
  resolveRpcRoute,
} from "../connections/rpc-routing";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import type { ProfileStorePort } from "../agent/profile-store";
import type { TerminalSettings } from "../agent/terminal-settings";
import type { createAssistantService } from "../assistant/service";
import type { WorldSnapshotAdmission } from "../terminal/world-snapshot-admission";
import type { ConnectionManager } from "../connections/manager";
import type { ConnectionProfileService } from "../connections/profile-service";
import type { Logger } from "../utils/logger";
import type { ObservedAgent } from "../world/board-recipient";
import type { BoardOp, BoardStorePort } from "../world/board-store";
import type { createMoveQueue } from "../world/desk-move";
import type { createWorldDeskService } from "../world/desk-service";
import type { WorldSnapshotService } from "../world/snapshot";
import type { AgentActivityCache } from "../world/agent-activity-cache";
import type { DeskWatches } from "../world/desk-watches";
import type { WorldWatchlistRegistry } from "../world/watchlist";
import type { createWorldCliService } from "../world/world-cli-service";

type Socket = ServerWebSocket<unknown>;
type DeskService = ReturnType<typeof createWorldDeskService>;

/** What the rpc/ namespace handlers share with their World service. */
/** World's aggregate snapshot over Herdr (TUI) and herdr-core connections. */
export type ObservedSnapshots = WorldSnapshotService<
  LegacyConnectionRuntime | CoreConnectionRuntime
>;

export type RpcServices = {
  featureRpc?: ReadonlyMap<
    string,
    import("../features/contract").FeatureRpcHandler
  >;
  persistentMarks?: import("../world/persistent-terminal-marks").PersistentTerminalMarks;
  clock: import("../service/ports").Clock;
  /** Deferred replies: only the `?latePing` testing switch (bridge.ts). */
  scheduler?: import("../service/clock").Scheduler;
  bindings?: import("../storage/world-bindings").WorldBindings;
  serviceIncarnation?: string;
  /**
   * This World instance, as a short hash of its data folder: whose per-launch
   * files on a shared host a sweep may delete (agent-university D7).
   */
  worldKey?: string;
  /**
   * World's watch of each host's harnesses: `claimed` ties a per-launch file
   * to its terminal (swept when it ends); `fresh` reads a host again now, the
   * same read World publishes in `world.snapshot` (`harnesses`), so the
   * launcher and every view agree.
   */
  hostHarnesses?(): Pick<HarnessWatch, "claimed" | "fresh"> | undefined;
  bindBoardRecipients(
    ops: readonly BoardOp[],
    observed: ReadonlyMap<string, ObservedAgent>,
  ): Promise<void>;
  board(): BoardStorePort;
  clients: Set<Socket>;
  connectionManager: ConnectionManager<LegacyConnectionRuntime>;
  connectionProfiles: ConnectionProfileService<
    LegacyConnectionRuntime,
    CoreConnectionRuntime
  >;
  /**
   * herdr-core connections (seen and favourite shared with Herdr's apps),
   * the in-process preview fixture (a testing switch), the pages watching
   * its terminals and World's float shells on core connections
   * (world.float.*).
   */
  core?: Pick<
    import("../herdr-core/connections").CoreConnections,
    "manager" | "fixture" | "floats" | "watches" | "importLayout"
  >;
  /** Control of herdr-core connections (world.core.*). */
  coreControl?: import("./core").CoreRpcServices;
  /** Confirmed herdr-core installs from World's UI (connections.core_install). */
  coreInstall?: import("../herdr-core/install").CoreInstall;
  agentActivity: AgentActivityCache;
  deskWatches: DeskWatches<Socket>;
  conversationWatchers: WeakMap<Socket, Set<{ unwatch(owner: object): void }>>;
  getAssistantService(): Promise<
    Awaited<ReturnType<typeof createAssistantService>>
  >;
  logger: Logger;
  markRpcError(
    ws: Socket,
    id: string | null | undefined,
    detail?: string,
  ): void;
  profiles(): ProfileStorePort;
  /** Per-terminal profile assignment and Town master, kept in Herdr. */
  terminalSettings(): TerminalSettings;
  publishBoardChanged(revision: number): void;
  publishProfilesChanged(revision: number): void;
  publishWatchlistChanged(revision: number): void;
  publishWorldInvalidation(
    connectionId: string,
    connectionGeneration: number,
    kind?: "late" | "activity",
  ): void;
  safeSend(
    ws: Socket,
    payload: string,
    context?: string,
    coalesceKey?: string,
  ): boolean;
  snapshotAdmission: WorldSnapshotAdmission;
  townMoveQueues: Map<string, ReturnType<typeof createMoveQueue>>;
  /** One runtime move per agent until it settles (world/move-settle.ts). */
  moveSettle?: import("../world/move-settle").MoveSettle;
  /** Server-wide interface preferences (bridge.ui_settings.*). */
  uiSettings: ReturnType<
    typeof import("../terminal/settings-rpc").createUiSettingsRpcHandler
  >;
  worldWatchlist: WorldWatchlistRegistry;
  /** The agent bin; absent without World storage's effect outbox. */
  bin?: import("../service/bin-service").BinService;
  /** Resident lookup for same-host resume; constructed by the Apartments feature. */
  apartments?: import("../features/apartments/service").ApartmentsService;
  worldDesk: DeskService["registry"];
  publishDeskChanged: DeskService["publish"];
  worldCli: ReturnType<typeof createWorldCliService>;
  worldSnapshots: ObservedSnapshots | null;
  /** Publish World's own values (settings, commands) under a new revision. */
  publishWorld?(): void;
  /** World's agent records; absent without World storage. */
  agents?(): import("../storage/agent-store").AgentsPort | undefined;
  /** World commands (world.command); absent in narrow test services. */
  worldCommands?: import("../world/commands").WorldCommands;
  /** World's own settings changed by command (world.command, setting). */
  settingCommands?: import("../world/setting-commands").SettingCommands;
  /** A share's task commands and task-bound runs (share-world 2.6). */
  shareTasks?: import("../share/tasks/compose").ShareTasksService | null;
  shareDrivers?: import("../share/drivers/compose").ShareDriversService | null;
  /** Shares with another person, once the feature has filled it (share-world D15). */
  sharing?: import("../share/grants/compose").SharingSlot &
    import("../containers/inventory").InventorySlot &
    import("../share/net/slot").DirectNetSlot;
  /** Teach a skill at another harness (agent-university D12). */
  skillTeach?: import("../world/skill-teach").SkillTeach;
  boardElements?: import("../world/board-element-service").BoardElementService;
  /** Installed web IDEs and their World-owned servers (world.ide.*). */
  ide?: import("../ide/service").IdeService;
  /** The owner's focus session (world.focus.*). */
  focus?: import("../world/focus").FocusService;
};

type RpcRoute = ReturnType<typeof resolveRpcRoute<LegacyConnectionRuntime>>;

/**
 * What one browser RPC hands to a namespace handler (see service/rpc-dispatch.ts).
 * Handlers return false synchronously when no branch matches, so dispatch
 * never yields before entering the matching handler on the captured runtime.
 */
export type BridgeRpcContext = {
  ws: ServerWebSocket<unknown>;
  req: ConnectionRpcRequest;
  id: string;
  method: string;
  params: ConnectionRpcRequest["params"];
  route: RpcRoute;
  connectionId: string | null;
  requestIsCurrent: () => boolean;
  sendReply: (message: Record<string, unknown>, context: string) => boolean;
  sendError: (context: string, error: unknown) => void;
  services: RpcServices;
};

/** A request routed to one connection's current runtime. */
export type ConnectionRpcContext = Omit<BridgeRpcContext, "route"> & {
  route: Extract<RpcRoute, { scope: "connection" }>;
  connection: LegacyConnectionRuntime;
};
