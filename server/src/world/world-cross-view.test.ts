import { publishedDeskLeaves } from "../../../web/src/world/deskPublished";
import { worldLs } from "./world-cli-ls";
import { readRuntimeSnapshot } from "../adapters/runtime-ports";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { harnessSupports } from "../../../shared/hostHarnesses";
import {
  harnessSessionFixtures,
  type HarnessSessionFixture,
} from "../agent/testing/harness-session-fixtures";
import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import { CODEX_SEVERAL_THREADS } from "../agent/process-transcript";
import { runWorldCommand } from "../cli/world";
import type { CliContext } from "../cli/command";
import { createGuiSettingsStore } from "../config/gui-settings";
import { createAgentsPort, type AgentsPort } from "../storage/agent-store";
import { openWorldWriter } from "../storage/world-writer";
import { composeAgentRecords } from "../service/world-agents";
import { readPlaces } from "../storage/place-store";
import { Database } from "bun:sqlite";
import { composeWorldPublication } from "../service/world-commands";
import { BoardStore } from "./board-store";
import { savedBoardRows } from "../service/world-appearance";
import { parseObservationBase } from "./observation-v1";
import { WorldSnapshotService, type WorldSnapshotResult } from "./snapshot";
import type { UsageLimit, WorldUsageSnapshot } from "../../../shared/usage";
import { AgentActivityCache } from "./agent-activity-cache";
import {
  readingPublishedConversations,
  type PublishedConversations,
} from "../agent/published-conversation";
import { reportedSessionId } from "../agent/harness-session-id";
import type { AgentSessionFileAccess } from "../agent/session-file-access";
import {
  createAgentSessionResolverContext,
  resolveAgentSession,
} from "../agent/session-resolver";
import { PROCESS_UNKNOWN_FIELD } from "../agent/process-transcript";
import { hostReader } from "./host-read";
import { PullRequestWatch } from "./pull-request-watch";
import { HarnessWatch } from "./harness-watch";
import { MemoryWatch, type MemoryShelves } from "./memory-watch";
import { createWorldCli } from "./world-cli";
import { clearHistory, historyPage } from "./world-history";
import { WorldLedger } from "./world-ledger";
import { handleWorldCreate } from "../rpc/world-create";
import { createRpcDispatcher } from "../service/rpc-dispatch";
import { createLegacyRoutingLogger } from "../connections/protocol";
import { worldAct } from "../../../shared/worldActions";
import { createApartmentsPort } from "../storage/apartments-port";
import { WorldApartments } from "./apartments";
import { bindResumedAgent } from "./agent-resume";
import type { ApartmentResident } from "../../../shared/apartments";
import {
  apartmentBlockName,
  apartmentCounts,
  type WorldApartmentCounts,
} from "../../../shared/apartmentBlocks";
import { harnessColour, harnessName } from "../../../shared/harnessLabels";
import { TOWN_PLAN } from "../../../shared/townPlan";
import type {
  GroupingProfile,
  HostGrouping,
} from "../../../shared/hostGrouping";
import type { ConnectionSummary } from "../../../web/src/api";
import {
  hostGroupCount,
  buildingGroupOf,
  hostGroupOf,
  hostGroupRows,
  worldHosts,
} from "../../../web/src/worldHosts";
import {
  groupBoardZones,
  projectBoard,
} from "../../../web/src/world/board/boardModel";
import {
  resolveTerminalByKeys,
  terminalColor,
} from "../../../web/src/world/terminalColor";
import {
  townDeskColors,
  townPlaceColors,
} from "../../../web/src/world/town/townModel";
import { createTownLookResolver } from "../../../web/src/world/town/townAppearance";
import { townLookOf } from "../../../web/src/world/agentProfiles";
import { townLookFor } from "../../../web/src/world/town/townSprites";
import { AVATAR_CHOICES } from "../../../shared/appearance";
import { SPAWN_TOKEN_SOURCE, terminalKey } from "../../../shared/relations";
import { recordLaunchSpawn } from "./relations";
import { orderInsert } from "../../../shared/worldOrder";
import {
  agentOrderOf,
  parseAgentOrderSetting,
} from "../../../shared/worldAgentOrder";
import { sortAgentPanes } from "../../../web/src/agentOrder";
import { otherHostSummaries } from "../../../web/src/world/deskOtherHostsModel";
import { projectWorldOffice } from "../../../web/src/world/herdrOfficeProjection";
import { navigatorHostGroups } from "../../../web/src/world/navigatorGroups";
import { WorldRuntimeStore } from "../../../web/src/world/runtimeStore";
import {
  createTownBuildings,
  townBuildingOf,
} from "../../../web/src/world/town/townBuildings";
import { projectWorldTree } from "../../../web/src/world/treeProjection";
import { where } from "../../../web/src/world/deskAgentLabels";
import {
  taskSummarySessionFingerprint,
  type WorldHostAuthority,
} from "../../../shared/worldFacts";
import { readWorldObject } from "../../../web/src/world/worldObject";
import {
  hostConnectionSentence,
  hostConnectionView,
} from "../../../web/src/world/hostConnection";
import {
  publishedHost,
  publishedPanes,
  publishedPaneStatus,
  publishedRoomName,
  publishedTabName,
  publishedTaskRun,
  worldPaneName,
} from "../../../web/src/world/publishedRows";
import { publishedStatus } from "../../../shared/agentStatus";
import { TaskCompletionTracker } from "../../../web/src/store/notifications";
import { paneJumpEntries } from "../../../web/src/paneJump";
import { needsYouItems } from "../../../web/src/world/needsYou";
import { townAskers } from "../../../web/src/world/town/townAskers";
import {
  townCalls,
  townSummary,
} from "../../../web/src/world/town/townSummary";
import { SourcesService } from "../sources/service";
import { CheckoutResolver } from "../sources/links";
import type { RunProcess } from "../sources/github";
import { parseWorldSources } from "../../../web/src/world/worldSources";
import {
  TOWN_WAREHOUSE_NO_FILTER,
  townWarehouse,
  townWarehouseFloor,
  townWarehouseStoreys,
} from "../../../web/src/world/town/townWarehouseModel";
import { EMPTY_OFFICE_OBSERVABILITY } from "../../../web/src/world/officeObservability";
import { asksForWorld } from "../../../web/src/world/worldAskTargets";
import type { WorldAsk } from "../../../web/src/world/worldAsks";
import type { LedgerAsk } from "./world-ledger";
import type { Pane } from "../../../web/src/types";
import { pinnedRoomIds, pinnedTabIds } from "../../../web/src/world/worldPins";
import { deskPinsOf, leafPinnedBy } from "../../../web/src/world/deskPins";
import { cardKey, hostColorKey } from "../../../shared/terminalColor";
import { relationsView } from "../../../web/src/world/relations";
import { withGroupWork } from "../../../shared/groupViews";
import {
  type ProfileInputs,
  isTownMaster,
  profileOf,
} from "../../../shared/worldProfiles";
import { pullRequestsByRoom } from "../../../shared/worldPullRequests";
import { senderOf } from "../../../web/src/chimes/chimeCenter";
import { profileLinkFor } from "../../../web/src/world/profileLink";
import { claimLegacyTownMaster } from "../rpc/world";
import {
  createAgentInterestReader,
  startAgentChimeInterest,
} from "../../../web/src/world/useAgentInterest";
import { createChimeCenter } from "../../../web/src/chimes/chimeCenter";
import { interestKey } from "../../../shared/interest";
import { workspaceTabChips } from "../../../web/src/workspaceTabChips";
import { WorldFinishes, type TurnStore } from "./world-finishes";
import { WorldDeskRegistry } from "./desk-state";
import { handleDeskRpc } from "../features/desk/rpc";
import { WorldDeskStore } from "../../../web/src/world/deskStateStore";
import {
  AGENT_SHARE_LIMIT,
  SHARE_FILES_LIMIT,
  shareOfSend,
  type WorldShare,
} from "../../../shared/worldShares";
import type { ArtefactShelf } from "../../../shared/agentArtefacts";
import { agentAt, agentShares } from "../../../web/src/world/agentShares";
import { feature as sharesFeature } from "../features/shares/register";
import { createSignIns } from "../http/sign-in";
import { memorySignInStorage } from "../http/sign-in-store";
import {
  createNetworkAccess,
  createNetworkListeners,
} from "../service/network-listeners";
import { parseSettingCommand } from "./setting-commands";
import { openVault } from "../vault/vault";
import { VaultWatch } from "../vault/vault-watch";
import { cli as sharesCli } from "../features/shares/cli";
import { testFeatureKernel } from "../testing/features";
import type { FeatureKernel } from "../features/contract";
import { reviewPublishedFinish } from "../../../web/src/world/finishedReview";
import { partitionTaskRuns } from "../../../web/src/world/deskTaskRuns";
import type { DeskIdentity } from "../../../shared/deskState";
import {
  townWaiting,
  withTownWaiting,
} from "../../../web/src/world/town/townWaiting";
import { boardFacts } from "../../../web/src/world/board/boardTownFacts";

// One World, every view (openspec world-one-object, task 2.2). The service
// publishes one snapshot; two browsers' replicas adopt it; Town, Desk, Board,
// the navigator (Spaces), the Hosts control and `herdr-world ls` each show
// the same facts. Facts so far: 1. grouping, 2. agents, 3. names, 4. renames,
// 5. status, 6. needs you, 7. pins, 8. colours and looks, 9. one agent,
// 10. relations and interest, 11. groups, 12. moves, 14. published facts
// (room names, terminal titles, host state). A host
// is a machine, always: every host list and count shows World's published
// machines; "Group runtimes" changes only Town's buildings and Board's zones.
//
// The shared-socket fixture: this computer's Herdr seen through two
// connections of one socket (a startup default and a saved profile), a
// second Herdr on another socket, and an SSH host. Each fact runs through the service composition
// (world-commands.ts), the browser's decoder and store (runtimeStore.ts) and
// each view's own projection; nothing below derives a fact itself.

const SOCKET = {
  control_socket_path: "/run/herdr-fixture/herdr.sock",
  client_socket_path: "/run/herdr-fixture/herdr-client.sock",
};
const catalogue: (GroupingProfile & ConnectionSummary)[] = [
  ["tui-default", "Studio", "startup-default", SOCKET],
  ["tui-profile", "Studio", "local-profile", SOCKET],
  [
    "second",
    "Second Herdr",
    "local-profile",
    {
      control_socket_path: "/run/herdr-fixture/second.sock",
      client_socket_path: "/run/herdr-fixture/second-client.sock",
    },
  ],
].map(([id, label, source, sockets]) => ({
  id: id as string,
  label: label as string,
  source: source as string,
  is_default: id === "tui-default",
  state: "ready" as const,
  generation: 1,
  type: "local",
  ...(sockets as typeof SOCKET),
}));
catalogue.push({
  id: "remote",
  label: "Remote",
  source: "ssh-profile",
  is_default: false,
  state: "ready",
  generation: 1,
  type: "ssh",
  ssh_destination: "dev.example.test",
  remote_control_socket_path: SOCKET.control_socket_path,
  remote_client_socket_path: SOCKET.client_socket_path,
});

/** What each runtime reports: the shared socket's two views report alike. */
const rooms: Record<string, string[]> = {
  "tui-default": ["Web", "Docs"],
  "tui-profile": ["Web", "Docs"],
  second: ["Lab"],
  remote: ["Api"],
};

type Fixture = {
  fileReach?: Record<string, Promise<{ route: "local"; windows: boolean }>>;
  catalogue: (GroupingProfile & ConnectionSummary)[];
  core: (GroupingProfile & ConnectionSummary & { runtime: "herdr-core" })[];
  rooms: Record<string, string[]>;
  harness?: HarnessSessionFixture;
  /**
   * Names each runtime gives: `agentList` is Herdr's `agent.list` (the name
   * `herdr agent start --name` set), `paneAgentName` core's terminal name,
   * `terminal` a plain terminal pane beside the agent, with its label, and
   * `tab` the label a person gave its desks (else Herdr's default number).
   */
  names?: Record<
    string,
    {
      agentList?: string;
      paneAgentName?: string;
      terminal?: string;
      tab?: string;
    }
  >;
  /** The status word each runtime reports for its agent; `idle` if none. */
  statuses?: Record<string, string>;
  /** When each runtime's agent was last active, if the runtime reports it. */
  activity?: Record<string, number>;
  /** Spawn stamps: by connection, the child room's desk names its parent room's. */
  spawnedBy?: Record<string, Record<string, string>>;
  /**
   * The Claude session record each runtime's foreground process holds
   * (`sessions/<pid>.json`), for agents the runtime reports no conversation
   * for: a Herdr TUI pane's foreground process, a herdr-core terminal's
   * listed foreground leader. An empty string: a Claude process in front
   * that holds no record.
   */
  processes?: Record<string, string>;
  /**
   * The Codex thread each runtime's foreground Codex process names (the
   * host's read of its locks and rollouts), for a Codex agent Herdr reports
   * no conversation for. The test changes it in place.
   */
  codexThreads?: Record<
    string,
    { kind: "id" | "path"; value: string } | { kind: "unknown"; reason: string }
  >;
  /**
   * World reads each Herdr TUI host as the service does (host-read.ts):
   * its lists, navigation facts and the geometry of its active tabs.
   */
  hostRead?: boolean;
  /**
   * The Pi session each connection's host saved for its agent's folder
   * (`/work/<connection>`): the agent is a Pi agent its runtime reports no
   * conversation for, with no Pi process record in front.
   */
  folders?: Record<string, string>;
  /**
   * Each connection's first room is a Git worktree on this branch, with
   * three changed files; World looks up its pull request (10.2).
   */
  branches?: Record<string, string>;
  /** World reads each host's harnesses (agent-university D5). */
  harnesses?: boolean;
  /**
   * herdr-core's program print for each core connection's agent: the
   * program at its address (herdr-core/topology.ts `core_program`). Its
   * occupant fingerprint carries the service's own occupancy token, as a
   * fresh mirror numbers it, so it differs on every service start.
   */
  occupants?: Record<string, string>;
  /**
   * A project task's terminal in each connection's first room (pane
   * `w1:p3`), carrying the run tokens its wrapper reported (openspec
   * project-tasks).
   */
  taskRuns?: Record<string, Record<string, string>>;
  /** The host catalogue: the names hosts were given (`connections add --label`). */
  hosts?: {
    label: string;
    type: "local" | "ssh";
    ssh_destination?: string;
    connection_ids: string[];
  }[];
};
const sharedSocket: Fixture = { catalogue, core: [], rooms };

/**
 * Two machines: this computer runs a Herdr TUI and a herdr-core, and an SSH
 * machine runs a Herdr TUI.
 */
const twoMachines: Fixture = {
  catalogue: [
    { ...catalogue[0]!, id: "tui", label: "Laptop" },
    { ...catalogue[3]!, id: "box", label: "Box" },
  ],
  core: [
    {
      id: "core",
      label: "Laptop core",
      source: "core-profile",
      runtime: "herdr-core",
      is_default: false,
      state: "ready",
      generation: 1,
      type: "local",
      core_state_dir: "/run/herdr-fixture/core",
      core_session: "fixture",
    },
  ],
  rooms: { tui: ["Web"], core: ["Lab"], box: ["Api"] },
};

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "world-cross-view-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/**
 * World's agent store over its real single writer, as the service runs it.
 * `settled` waits for the last write a complete listing started.
 */
function agentStore(database: string) {
  const writer = openWorldWriter(
    database,
    join(root, "agents-ledger.json"),
    1_000,
    "synthetic",
  );
  const pending: Promise<unknown>[] = [];
  const request = async <T>(
    request: Parameters<typeof writer.batch>[0][number]["request"],
  ) => {
    const [result] = writer.batch([{ ticket: 0, request }], 2_000);
    if (result!.error) throw new Error(result!.error);
    return result!.result as T;
  };
  // Apartments reads the same store; an agent write lists it again.
  const apartments = createApartmentsPort(
    writer.read().apartments ?? [],
    request,
  );
  const port = createAgentsPort(
    writer.read().agents ?? [],
    request,
    (each) => apartments.take(each),
    writer.read().agentTurns ?? [],
  );
  return {
    apartments,
    port: {
      ...port,
      observe: (adapter, observation) => {
        const write = port.observe(adapter, observation);
        pending.push(write);
        return write;
      },
      copy: (operation) => {
        const write = port.copy(operation);
        pending.push(write);
        return write;
      },
    } satisfies AgentsPort,
    settled: () => Promise.all(pending.splice(0)),
    close: () => {
      port.close();
      apartments.close();
      writer.close();
    },
  };
}

/** Service starts so far: each one's mirror numbers occupancy afresh. */
let serviceStarts = 0;

function service(
  {
    catalogue,
    core,
    rooms,
    harness,
    names,
    statuses,
    activity,
    spawnedBy,
    processes,
    codexThreads,
    hostRead,
    branches,
    harnesses,
    folders,
    occupants,
    fileReach,
    hosts,
    taskRuns,
  }: Fixture = sharedSocket,
  agents?: AgentsPort,
  /** Apartments' counts by harness, as the service publishes them. */
  apartments?: () => WorldApartmentCounts | null,
  /** Where herdr-core turns are saved across a restart (world-service.ts). */
  turns?: TurnStore,
  /**
   * Each host's own reads for the Library, Observatory and Apartments
   * sections (towns-per-host 2.7, 3.1–3.3).
   */
  towns?: {
    hostCounts?: ReturnType<
      NonNullable<Parameters<typeof composeWorldPublication>[0]["apartments"]>
    > extends infer A
      ? A extends { hostCounts: infer H }
        ? H
        : never
      : never;
    shelves?(target: {
      connection_id: string;
      generation: number;
    }): Promise<MemoryShelves | null>;
    usage?: NonNullable<
      ReturnType<
        NonNullable<Parameters<typeof composeWorldPublication>[0]["usage"]>
      >
    >;
  },
  /** Files agents shared, as the shares feature publishes them (#1837). */
  shares?: () => readonly WorldShare[],
  /** "Let devices on my network connect", as sign-in keeps it. */
  networkAccess?: ReturnType<typeof createNetworkAccess>,
  /** World's vault, as the service watches it (world-vault). */
  vault?: VaultWatch,
  /** The opt-in usage ping, as world-service.ts passes it (#1936). */
  usagePing?: Parameters<typeof composeWorldPublication>[0]["usagePing"],
) {
  /** The status word each runtime reports now. */
  const statusNow: Record<string, string> = { ...statuses };
  /** The task run tokens each connection's task terminal reports now. */
  const taskNow: Record<string, Record<string, string>> = { ...taskRuns };
  /** This service start: a fresh mirror's occupancy tokens. */
  const start = ++serviceStarts;
  /** Connections that answer, with their runtime generation. */
  const live = new Map([...catalogue, ...core].map(({ id }) => [id, 1]));
  // A host that is not live: retrying (when, and why) or in error (#1869).
  const down = new Map<
    string,
    { state: "reconnecting" | "error"; retry_at?: number; message: string }
  >();
  const lifecycle = (id: string) => {
    if (live.has(id)) return { state: "ready" as const };
    const why = down.get(id);
    if (!why) return { state: "error" as const };
    return {
      state: why.state,
      ...(why.retry_at === undefined ? {} : { retry_at: why.retry_at }),
      error: { message: why.message },
    };
  };
  /** Connections whose pane listing repeats a terminal. */
  const doubled = new Set<string>();
  /** Tab labels a `tab.rename` set, by `connection/tab`; the runtime calls it took. */
  const labels = new Map<string, string>();
  const writes: string[] = [];
  /** Each `pane.process_info` read, and the claim reads still running. */
  const processReads: string[] = [];
  /** Each `pane.layout` read World made, by `connection pane`. */
  const layoutReads: string[] = [];
  /**
   * Where a move took each room's own desk (one pane each), by
   * `connection/home workspace`, as Herdr reports it after `pane.move`.
   */
  const placed = new Map<
    string,
    { workspace_id: string; tab_id: string; pane_id: string }
  >();
  /** Rooms `workspace.close` closed, by `connection/room`. */
  const closedRooms = new Set<string>();
  /** The room order `workspace.move` left, by connection. */
  const roomOrders = new Map<string, string[]>();
  /** Rooms `workspace.create` added, by connection, after the fixture's own. */
  const roomsAdded = new Map<string, string[]>();
  /** Tabs `tab.create` added, by connection: a plain shell pane each. */
  const tabsAdded = new Map<
    string,
    { workspace_id: string; tab_id: string; pane_id: string }[]
  >();
  let now = 1_000;
  const lease = (id: string) => {
    const generation = live.get(id);
    if (generation === undefined) return null;
    const homes = [...rooms[id]!, ...(roomsAdded.get(id) ?? [])].map(
      (label, index) => ({
        workspace_id: `w${index + 1}`,
        label,
      }),
    );
    const desks = () =>
      homes
        .map(({ workspace_id: home }) => ({
          home,
          ...(placed.get(`${id}/${home}`) ?? {
            workspace_id: home,
            tab_id: `${home}:t1`,
            pane_id: `${home}:p1`,
          }),
        }))
        .filter((desk) => !closedRooms.has(`${id}/${desk.workspace_id}`));
    // Herdr closes a room when its last desk leaves; rooms show in the
    // order `workspace.move` left them, numbered as Herdr numbers them.
    const workspacesNow = () =>
      (roomOrders.get(id) ?? homes.map((room) => room.workspace_id))
        .map((room) => homes.find((each) => each.workspace_id === room)!)
        .filter(({ workspace_id }) =>
          desks().some((desk) => desk.workspace_id === workspace_id),
        )
        .map((room, index) => ({
          ...room,
          number: index + 1,
          ...(hostRead ? { active_tab_id: `${room.workspace_id}:t1` } : {}),
          ...(branches?.[id] && room.workspace_id === "w1"
            ? {
                worktree: {
                  git_status: { branch: branches[id], changed: 3 },
                },
              }
            : {}),
        }));
    return {
      connectionId: id,
      generation,
      isCurrent: () => live.get(id) === generation,
      runtime: {
        ...(fileReach?.[id] ? { fileReach: () => fileReach[id] } : {}),
        tabAutoRenamer: { markManualRename: () => {} },
        // A host with no local session or Git enrichment to stub.
        ...(hostRead
          ? {
              remotePlatform: "windows",
              terminalBridge: {
                navigationMode: async () => "browser-local",
                tabMoveSupported: async () => true,
                endpointAvailability: () => ({
                  [`${id}-w1`]: { methods: ["attach"] },
                }),
              },
            }
          : {}),
        ...herdrRuntimeFixture({
          async call(method: string, params?: Record<string, unknown>) {
            const workspaces = workspacesNow();
            if (method === "workspace.list") return { workspaces };
            if (method === "pane.layout") {
              layoutReads.push(`${id} ${String(params?.pane_id)}`);
              const desk = desks().find(
                (each) => each.pane_id === params?.pane_id,
              );
              if (!desk) throw new Error("pane not found");
              return {
                layout: {
                  workspace_id: desk.workspace_id,
                  tab_id: desk.tab_id,
                  zoomed: false,
                  area: { x: 0, y: 0, width: 80, height: 24 },
                  focused_pane_id: desk.pane_id,
                  panes: [
                    {
                      pane_id: desk.pane_id,
                      focused: true,
                      rect: { x: 0, y: 0, width: 80, height: 24 },
                    },
                  ],
                  splits: [],
                },
              };
            }
            if (method === "workspace.move") {
              const room = String(params?.workspace_id);
              const next = orderInsert(
                workspaces.map((each) => each.workspace_id),
                room,
                Number(params?.insert_index),
              );
              if (!next) throw new Error("workspace not found");
              writes.push(
                `${id} workspace.move ${room} ${String(params?.insert_index)}`,
              );
              roomOrders.set(id, next);
              return {};
            }
            if (method === "workspace.close") {
              const room = String(params?.workspace_id);
              if (!workspaces.some((each) => each.workspace_id === room))
                throw new Error("workspace not found");
              writes.push(`${id} workspace.close ${room}`);
              closedRooms.add(`${id}/${room}`);
              return {};
            }
            if (method === "layout.export") {
              const desk = desks().find(
                (each) => each.tab_id === params?.tab_id,
              );
              if (!desk) throw new Error("tab not found");
              return {
                type: "layout_export",
                layout: {
                  workspace_id: desk.workspace_id,
                  tab_id: desk.tab_id,
                  root: { type: "pane", pane_id: desk.pane_id },
                },
              };
            }
            if (method === "pane.move") {
              // A desk's pane opens a new tab in the other room, with new IDs.
              const desk = desks().find(
                (each) => each.pane_id === params?.pane_id,
              );
              const destination = params?.destination as {
                type: string;
                workspace_id: string;
                label?: string;
              };
              if (!desk || destination?.type !== "new_tab")
                throw new Error("pane not found");
              const to = destination.workspace_id;
              const index =
                desks().filter((each) => each.workspace_id === to).length + 1;
              const moved = {
                workspace_id: to,
                tab_id: `${to}:t${index}`,
                pane_id: `${to}:p${index}`,
              };
              writes.push(`${id} pane.move ${desk.pane_id} ${to}`);
              placed.set(`${id}/${desk.home}`, moved);
              if (destination.label)
                labels.set(`${id}/${moved.tab_id}`, destination.label);
              return {
                type: "pane_move",
                move_result: { previous_pane_id: desk.pane_id, pane: moved },
              };
            }
            if (method === "workspace.create") {
              // A new room with one plain shell, numbered after the others.
              const label = String(params?.label ?? "");
              writes.push(`${id} workspace.create ${label}`);
              roomsAdded.set(id, [...(roomsAdded.get(id) ?? []), label]);
              const room = `w${homes.length + 1}`;
              return {
                type: "workspace_created",
                workspace: { workspace_id: room, label },
                root_pane: {
                  workspace_id: room,
                  tab_id: `${room}:t1`,
                  pane_id: `${room}:p1`,
                  terminal_id: `${id}-${room}`,
                },
              };
            }
            if (method === "tab.create") {
              const room = String(params?.workspace_id);
              if (!workspaces.some((each) => each.workspace_id === room))
                throw new Error("workspace not found");
              const added = tabsAdded.get(id) ?? [];
              const number =
                desks().filter((desk) => desk.workspace_id === room).length +
                added.filter((tab) => tab.workspace_id === room).length +
                1;
              const tab = {
                workspace_id: room,
                tab_id: `${room}:t${number}`,
                pane_id: `${room}:p${number}`,
              };
              writes.push(`${id} tab.create ${room}`);
              tabsAdded.set(id, [...added, tab]);
              return {
                type: "tab_created",
                tab: { tab_id: tab.tab_id, workspace_id: room, number },
                root_pane: { ...tab, terminal_id: `${id}-${tab.tab_id}` },
              };
            }
            if (method === "tab.rename") {
              writes.push(`${id} ${method} ${String(params?.label)}`);
              labels.set(
                `${id}/${String(params?.tab_id)}`,
                String(params?.label),
              );
              return {};
            }
            if (method === "tab.list")
              return {
                tabs: [...desks(), ...(tabsAdded.get(id) ?? [])]
                  .filter(
                    (desk) =>
                      !params?.workspace_id ||
                      desk.workspace_id === params.workspace_id,
                  )
                  .map(({ workspace_id, tab_id }) => ({
                    workspace_id,
                    tab_id,
                    label:
                      labels.get(`${id}/${tab_id}`) ??
                      names?.[id]?.tab ??
                      // Herdr's default title: the desk's number.
                      tab_id.replace(/^.*:t/u, ""),
                  })),
              };
            if (method === "pane.process_info") {
              processReads.push(`${id} ${String(params?.pane_id)}`);
              return {
                process_info: {
                  foreground_processes: [
                    (({ pid, name }) => ({ pid, name }))(foregroundOf(id)),
                  ],
                },
              };
            }
            if (method === "pane.list") {
              const panes = desks().map(
                ({ home, workspace_id, tab_id, pane_id }) => ({
                  workspace_id,
                  tab_id,
                  pane_id,
                  terminal_id: `${id}-${home}`,
                  agent: codexThreads?.[id]
                    ? "codex"
                    : folders?.[id]
                      ? "pi"
                      : (harness?.reported ?? "claude"),
                  ...(folders?.[id] ? { cwd: `/work/${id}` } : {}),
                  ...(harness
                    ? {
                        agent_session: {
                          kind: core.some((row) => row.id === id)
                            ? "path"
                            : "id",
                          value: core.some((row) => row.id === id)
                            ? harness.path
                            : harness.id,
                          source: `runtime:${harness.harness}`,
                          agent: harness.harness,
                        },
                      }
                    : {}),
                  agent_status: statusNow[id] ?? "idle",
                  ...(occupants?.[id]
                    ? {
                        core_occupant_fingerprint: `${occupants[id]}#${start}`,
                        core_program: occupants[id],
                      }
                    : {}),
                  ...(activity?.[id] ? { last_activity_at: activity[id] } : {}),
                  ...(names?.[id]?.paneAgentName
                    ? { agent_name: names[id].paneAgentName }
                    : {}),
                  ...(spawnedBy?.[id]?.[home]
                    ? {
                        tokens: {
                          spawned_by_terminal: `${id}-${spawnedBy[id][home]}`,
                        },
                      }
                    : {}),
                }),
              );
              for (const tab of tabsAdded.get(id) ?? [])
                panes.push({
                  ...tab,
                  terminal_id: `${id}-${tab.tab_id}`,
                  agent: "",
                  agent_status: "idle",
                } as never);
              if (taskNow[id])
                panes.push({
                  ...panes[0]!,
                  pane_id: "w1:p3",
                  terminal_id: `${id}-w1-task`,
                  agent: "",
                  agent_status: "idle",
                  tokens: taskNow[id],
                } as never);
              const terminal = names?.[id]?.terminal;
              if (terminal)
                panes.push({
                  ...panes[0]!,
                  pane_id: "w1:p2",
                  terminal_id: `${id}-w1-shell`,
                  agent: "",
                  agent_status: "idle",
                  label: terminal,
                } as never);
              return {
                panes: doubled.has(id)
                  ? [...panes, { ...panes[0]!, pane_id: "copy" }]
                  : panes,
              };
            }
            if (method === "agent.list" && names?.[id]?.agentList)
              return {
                agents: [
                  {
                    pane_id: "w1:p1",
                    terminal_id: `${id}-w1`,
                    agent: harness?.reported ?? "claude",
                    name: names[id].agentList,
                  },
                ],
              };
            return { agents: [] };
          },
        }),
      },
    };
  };
  /** The agent's process records on a connection's host. */
  const hostFiles = (id: string) =>
    ({
      findClaudeSessionForProcess: async (pid: number) =>
        pid === 4242 ? processes?.[id] || null : null,
      findAgentSessionForProcess: async (agent: string, pid: number) =>
        agent === "codex" && pid === 4243 ? (codexThreads?.[id] ?? null) : null,
      findPiSessionForCwd: async (cwd: string) =>
        folders?.[id] && cwd === `/work/${id}`
          ? {
              path: `/home/example/.pi/agent/sessions/--work-${id}--/2026-12-01T09-00-00-000Z_${folders[id]}.jsonl`,
              mtimeMs: 1,
              size: 1,
            }
          : null,
    }) as never;
  /** The foreground process a connection's agent terminal runs. */
  const foregroundOf = (id: string) =>
    codexThreads?.[id]
      ? { pid: 4243, name: "codex", argv: ["codex"] }
      : processes?.[id] !== undefined
        ? { pid: 4242, name: "claude", argv: ["claude"] }
        : { pid: 4241, name: "zsh", argv: ["-zsh"] };
  // The service's agent records, with World's places (world-agent-identity
  // 7.2), each agent's own Board values (7.3) and the conversation an
  // agent's process names on either runtime (2.2–2.3).
  const records = composeAgentRecords({
    storage: { agents, board: () => board },
    // A Herdr TUI's lease, with the agent's process records on its host.
    connectionManager: {
      has: (id: string) => catalogue.some((each) => each.id === id),
      readyRuntimeLease(id: string) {
        const found = lease(id);
        return (
          found && {
            ...found,
            runtime: {
              ...found.runtime,
              agentSessionFiles: hostFiles(id),
            },
          }
        );
      },
    },
    // A herdr-core connection: core lists each terminal's foreground
    // leader itself, and its host holds the same process records.
    core: () => ({
      manager: {
        has: (id: string) => core.some((each) => each.id === id),
        readyRuntimeLease(id: string) {
          const found = lease(id);
          return (
            found && {
              ...found,
              runtime: {
                core: {
                  terminal: (address: string) =>
                    address === "w1:p1"
                      ? { address, foreground: foregroundOf(id) }
                      : undefined,
                  occupancy: () => 1,
                },
              },
            }
          );
        },
      },
      hostRuntime: (found: object) => ({
        agentSessionFiles: hostFiles(
          (found as { connectionId: string }).connectionId,
        ),
      }),
    }),
    observedConnections: {
      has: (id: string) => live.has(id),
      readyRuntimeLease: (id: string) => {
        const generation = live.get(id);
        return generation === undefined
          ? null
          : { generation, isCurrent: () => live.get(id) === generation };
      },
    },
    publication: () => world,
    log: () => {},
    clock: { now: () => now },
  });
  // What World's reads saw, and Desk's records (features/desk/service.ts).
  const finishes = new WorldFinishes(undefined, turns);
  const deskRegistry = new WorldDeskRegistry();
  /** A browser's Desk client: `world.desk.*` through the Desk feature. */
  const deskClient = {
    async call(method: string, params?: Record<string, unknown>) {
      let result: unknown, failure: unknown;
      await handleDeskRpc(
        {
          id: "desk",
          method,
          params,
          sendReply: (reply: { result: unknown }) => {
            result = reply.result;
            return true;
          },
          sendError: (_context: string, error: unknown) => {
            failure = error;
          },
        } as unknown as Parameters<typeof handleDeskRpc>[0],
        {
          worldDesk: deskRegistry,
          publishDeskChanged: () => world.deskChanged(),
          // As features/desk/service.ts reviewFinish: a review republishes.
          reviewFinish(
            identity: DeskIdentity,
            stop: string,
            reviewed: boolean,
          ) {
            if (!finishes.review(identity, stop, reviewed)) return false;
            world.deskChanged();
            return true;
          },
        } as unknown as Parameters<typeof handleDeskRpc>[1],
      );
      if (failure) throw failure;
      return result;
    },
    onControl: () => () => {},
    onStatus: () => () => {},
  };
  const snapshots = new WorldSnapshotService(
    {
      list: () => [
        ...catalogue.map(({ id, label, source, is_default }) => ({
          id,
          label,
          source,
          is_default,
          ...lifecycle(id),
          generation: live.get(id) ?? 1,
        })),
        ...core.map(({ id, label, source, is_default }) => ({
          id,
          label,
          source,
          is_default,
          runtime: "herdr-core" as const,
          ...lifecycle(id),
          generation: live.get(id) ?? 1,
        })),
      ],
      readyRuntimeLease: lease,
    } as never,
    // World's reads are stamped by the fixture's clock.
    () => now,
    undefined,
    undefined,
    undefined,
    // The turn ends World saw, on both runtimes (world-service.ts).
    (id, generation, panes, at, agents) =>
      finishes.observe(id, generation, panes, at, agents),
    (
      ...args: [
        string,
        number,
        readonly Record<string, unknown>[],
        unknown,
        (readonly Record<string, unknown>[])?,
      ]
    ) => {
      records.observeComplete(args[0], args[1], args[2], args[4]);
    },
  );
  if (hostRead)
    snapshots.readWith(
      hostReader({
        tui: (id) => catalogue.some((each) => each.id === id),
        activity: new AgentActivityCache({
          clock: { now: () => now, monotonic: () => now },
        }),
      }) as never,
    );
  const ledger = new WorldLedger(join(root, "ledger.json"), {
    persist: false,
    now: () => now,
  });
  const settings = createGuiSettingsStore(join(root, "settings.json"));
  const notices: number[] = [];
  /** The terminal settings World derives each agent's profile from. */
  let profileInputs: ProfileInputs = {
    profiles: [],
    assignments: [],
    town_master: null,
  };
  const board = new BoardStore(join(root, "board.json"));
  const deskPins = savedBoardRows(() => board);
  /** Each pull request lookup World made, by `connection generation room branch`. */
  const pullRequestReads: string[] = [];
  /** The lookups World has scheduled and not yet run. */
  const pullRequestTimers: (() => unknown)[] = [];
  const pullRequests = new PullRequestWatch({
    scheduler: {
      schedule(callback: () => unknown) {
        pullRequestTimers.push(callback);
        return { cancel: () => {} };
      },
    } as never,
    now: () => now,
    watching: () => true,
    async read(target) {
      pullRequestReads.push(
        `${target.connection_id} ${target.generation} ${target.workspace_id} ${target.branch}`,
      );
      return {
        state: "ready",
        provider: "github",
        refreshedAt: new Date(now).toISOString(),
        request: {
          id: `PR_${target.connection_id}`,
          number: 7,
          title: `Ship ${target.branch}`,
          author: "synthetic-author",
          source: target.branch,
          target: "main",
          state: "open",
          draft: false,
          url: `https://forge.example.test/${target.connection_id}/pull/7`,
        },
      };
    },
    publish: () => world.publishWorld(),
  });
  /** Each harness read World made, by `connection generation terminals`. */
  const harnessReads: string[] = [];
  const harnessTimers: (() => unknown)[] = [];
  const harnessWatch = new HarnessWatch({
    scheduler: {
      schedule(callback: () => unknown) {
        harnessTimers.push(callback);
        return { cancel: () => {} };
      },
    } as never,
    now: () => now,
    watching: () => true,
    async read(target) {
      harnessReads.push(
        `${target.connection_id} ${target.generation} ${target.terminals?.length ?? "-"}`,
      );
      return [
        {
          harness: "claude",
          readiness: null,
          // Derived once on the service (harnessState); views read it.
          state: target.connection_id === "box" ? "logged-out" : "ready",
          supports: harnessSupports("claude"),
          folders: [
            {
              key: "0123456789ab",
              label: "work",
              display: "~/.claude_work",
              default: false,
              found_by: ["marker"],
              skill: "missing",
            },
          ],
          skills: [{ name: `review-${target.connection_id}`, source: "user" }],
          servers: [
            {
              name: "docs",
              transport: "http",
              scope: "user",
              state: "enabled",
            },
          ],
        },
      ];
    },
    publish: () => world.publishWorld(),
  });
  /** Each Library read World made, by `connection generation`. */
  const shelfReads: string[] = [];
  const shelfTimers: (() => unknown)[] = [];
  const library = towns?.shelves
    ? new MemoryWatch({
        scheduler: {
          schedule(callback: () => unknown) {
            shelfTimers.push(callback);
            return { cancel: () => {} };
          },
        } as never,
        now: () => now,
        watching: () => true,
        list(target) {
          shelfReads.push(`${target.connection_id} ${target.generation}`);
          return towns.shelves!(target);
        },
        publish: () => world.publishWorld(),
      })
    : undefined;
  const world = composeWorldPublication({
    ...(shares ? { shares } : {}),
    ...(networkAccess ? { networkAccess } : {}),
    ...(vault ? { vault } : {}),
    ...(usagePing ? { usagePing } : {}),
    ...(branches ? { pullRequests } : {}),
    ...(library ? { library } : {}),
    ...(towns?.usage ? { usage: () => towns.usage! } : {}),
    ...(harnesses ? { harnesses: harnessWatch } : {}),
    now: () => (now += 1),
    board: () => board,
    publishBoard: () => void deskPins.refresh(),
    deskPins: deskPins.saved,
    boardAppearance: deskPins.appearance,
    // Herdr connections take a rename on their own lease (tab.rename).
    connectionManager: {
      list: () =>
        catalogue.map((row) => ({
          ...row,
          state: live.has(row.id) ? "ready" : "error",
          generation: live.get(row.id) ?? 1,
        })),
      has: (id: string) => catalogue.some((each) => each.id === id),
      readyRuntimeLease: lease,
    } as never,
    core: () => undefined,
    snapshots: snapshots as never,
    ledger: () => ledger,
    invalidate: () => {},
    log: () => {},
    settings,
    broadcast: (line) =>
      notices.push(JSON.parse(line).control.revision as number),
    profiles: () => ({
      list: () => catalogue,
      coreList: () => core,
      hosts: { list: () => hosts ?? [] },
    }),
    ...(agents ? { agents: records, agentStore: () => agents } : {}),
    // The open questions World holds (world-cli-service.ts openAsks).
    asks: () => ledger.openAsks().asks,
    // Who finished and is not reviewed: Desk's marks and World's reads.
    finishes: {
      records: () => deskRegistry.list().records,
      seen: finishes.finish,
      waiting: finishes.waitingSince,
    },
    // Desk and agent moves run on the entity's own lease (world-moves.ts).
    moves: { queues: new Map(), board: () => board },
    terminalProfiles: () => profileInputs,
    ...(apartments
      ? {
          apartments: () => ({
            counts: apartments,
            hostCounts: towns?.hostCounts ?? (() => null),
          }),
        }
      : {}),
  });
  const cli = createWorldCli({
    board,
    ledger,
    // Colour goes through World's commands (world-command-history.ts).
    appearance: world.appearance,
    undoSetting: world.undoSetting,
    // Each answering Herdr connection; no caller is looked up here.
    hosts: () =>
      catalogue.flatMap(({ id }) => {
        const generation = live.get(id);
        return generation === undefined
          ? []
          : [
              {
                connection_id: id,
                generation,
                local: true,
                call: () => Promise.reject(new Error("no caller lookups")),
              },
            ];
      }),
    defaultConnectionId: () => "tui-default",
    snapshot: () => snapshots.snapshot(),
    publishBoard: () => {},
    publishLedger: () => {},
    now: () => now,
  });
  return {
    snapshots,
    /** What World's reads saw of each agent's turn. */
    finishes,
    /** One `world.snapshot` reply, as the service sends it. */
    async reply(params?: unknown) {
      return snapshots.observation.reply(
        await snapshots.snapshot(params),
        parseObservationBase(params),
      );
    },
    ledger,
    notices,
    world,
    /** World's settings file (settings.json). */
    settings,
    /** The Herdr connections World runs commands on, each on its own lease. */
    connections: {
      defaultId: () => catalogue[0]!.id,
      has: (id: string) => catalogue.some((each) => each.id === id),
      readyRuntimeLease: lease,
    },
    /** World's Board document (its own pins). */
    board,
    /** The terminal settings changed (a launch, a Town master): World republishes. */
    setProfiles(inputs: ProfileInputs) {
      profileInputs = inputs;
      world.publishWorld();
    },
    /** The Board changed outside a command: World republishes (board.patch). */
    boardChanged() {
      if (deskPins.refresh()) world.publishWorld();
    },
    /** Every runtime write World made, in order. */
    writes,
    /** Every process read World made, in order. */
    processReads,
    /** Every geometry read World made, in order. */
    layoutReads,
    /** Every pull request lookup World made, in order. */
    pullRequestReads,
    /** World's due pull request lookups run and land. */
    async lookUpPullRequests() {
      for (const timer of pullRequestTimers.splice(0)) await timer();
    },
    /** Every harness read World made, in order. */
    harnessReads,
    /** World's due harness reads run and land. */
    async readHarnesses() {
      for (const timer of harnessTimers.splice(0)) await timer();
    },
    /** Every Library read World made, in order. */
    shelfReads,
    /** World's due Library reads run and land. */
    async readShelves() {
      for (const timer of shelfTimers.splice(0)) await timer();
    },
    /** The process reads World started have landed. */
    processesRead: () => records.processesRead(),
    /** What Chat reads on either runtime: World's published conversations. */
    conversations: records.conversations,
    /** The History panel's methods (world-cli-service.ts world.history.*). */
    page: {
      history: () => historyPage(ledger.get().changes),
      undo: (id: string) => cli.undoFromPage(id),
      clear: (days: number) => clearHistory(ledger, days, now),
    },
    /** World's clock moves on. */
    advance(ms: number) {
      now += ms;
    },
    /** A browser's Desk store over World's Desk feature. */
    desk: () => new WorldDeskStore(deskClient),
    /** A connection's task terminal reports new run tokens. */
    taskRun(id: string, tokens: Record<string, string>) {
      taskNow[id] = tokens;
      snapshots.invalidate(id);
    },
    /** The runtime reports a new status for a connection's agents. */
    status(id: string, status: string) {
      statusNow[id] = status;
      snapshots.invalidate(id);
    },
    /**
     * Someone moves a room's desk into another room in Herdr itself: the
     * same terminal under a new tab and pane ID; Herdr's event invalidates.
     */
    moveInHerdr(id: string, home: string, to: string, index: number) {
      placed.set(`${id}/${home}`, {
        workspace_id: to,
        tab_id: `${to}:t${index}`,
        pane_id: `${to}:p${index}`,
      });
      snapshots.invalidate(id);
    },
    /** Someone renames a tab in Herdr itself; Herdr's event invalidates. */
    renameInHerdr(id: string, tabId: string, label: string) {
      labels.set(`${id}/${tabId}`, label);
      snapshots.invalidate(id);
    },
    /** `herdr-world <args>` as the CLI prints it, JSON or human. */
    async cli(args: string[]) {
      const out: string[] = [];
      const context = {
        version: "0.0.0-test",
        runtime: { env: {} },
        log: (line: string) => out.push(line),
        error: (line: string) => out.push(line),
      } as unknown as CliContext;
      await runWorldCommand(
        args[0]!,
        args.slice(1),
        context,
        (command, params) =>
          cli.handle({ command, params: params ?? {}, caller: {} }, null),
        true,
      );
      return out.join("\n");
    },
    /** The host stops answering, or answers again under a new generation. */
    offline(id: string) {
      live.delete(id);
      snapshots.invalidate(id);
    },
    /** The host is down: World retries it at `retryAt`, or gave an error. */
    retrying(id: string, message: string, retryAt?: number) {
      live.delete(id);
      down.set(id, {
        state: retryAt === undefined ? "error" : "reconnecting",
        ...(retryAt === undefined ? {} : { retry_at: retryAt }),
        message,
      });
      snapshots.invalidate(id);
    },
    reconnect(id: string, generation: number) {
      live.set(id, generation);
      down.delete(id);
      snapshots.invalidate(id);
    },
    /** The host's next listing repeats a terminal: World cannot tell. */
    double(id: string) {
      doubled.add(id);
      snapshots.invalidate(id);
    },
  };
}

/** A browser: its own replica of World, fed by the service's replies. */
function browser(reply: (params?: unknown) => Promise<unknown>) {
  return new WorldRuntimeStore(
    {
      call: (_method, params) => reply(params),
      onControl: () => () => {},
      onStatus: () => () => {},
    },
    async () => {},
  );
}

type Partition = [group: string, connections: string[]][];
type Group = { key: string; members: { connection_id: string }[] };
const byKey = (a: TownBuilding, b: TownBuilding) => a[0].localeCompare(b[0]);
type TownBuilding = [group: string, keyedBy: string, connections: string[]];
const townBuilding = (
  group: string,
  keyedBy: string,
  ids: string[],
): TownBuilding => [group, keyedBy, [...ids].sort()];

/** Each view's groups, by connection, read off what the view renders. */
function views(replica: WorldRuntimeStore, fixture: Fixture = sharedSocket) {
  const state = replica.get();
  const grouping = state.hostGrouping!;
  const world = readWorldObject(state.connections);
  const groupOf = hostGroupOf(grouping);
  // Town's building of each connection: the published building it stands in.
  const buildingOf = new Map(
    grouping.groups.flatMap(({ key, members }) =>
      members.map((member) => [member.connection_id, key] as const),
    ),
  );
  const catalogued = worldHosts({
    connections: fixture.catalogue,
    coreConnections: fixture.core as never,
  });
  const partition = (
    entries: { key: string; ids: readonly string[] }[],
  ): Partition => entries.map(({ key, ids }) => [key, [...ids]]);

  const office = projectWorldOffice(world, 0);
  const town = createTownBuildings()(office, grouping);
  const hostOf = new Map(office.hosts.map((host) => [host.key, host]));
  // Town places buildings by their saved spots, so each building is
  // compared by its group, the runtime that keys it and who stands in it.
  const buildings = new Map<string, Set<string>>();
  for (const room of town.rooms)
    buildings.set(
      townBuildingOf(room),
      (buildings.get(townBuildingOf(room)) ?? new Set()).add(
        room.workspaceRef.connectionId,
      ),
    );
  return {
    grouping,
    town: [...buildings]
      .map(([building, ids]) =>
        townBuilding(
          buildingOf.get(hostOf.get(building)!.connectionId)!,
          hostOf.get(building)!.connectionId,
          [...ids],
        ),
      )
      .sort(byKey),
    /** Town's rooms: their own connection, never the anchor's. */
    townRooms: town.rooms.map(
      (room) => `${room.workspaceRef.connectionId}:${room.displayLabel}`,
    ),
    board: partition(
      groupBoardZones(projectBoard(world), buildingGroupOf(grouping)).zones.map(
        (zone) => ({
          key: zone.key,
          ids: zone.hosts.map((host) => host.connectionId),
        }),
      ),
    ),
    navigator: partition(
      navigatorHostGroups(projectWorldTree(world).hosts, groupOf).map(
        (group) => ({
          key: group.key,
          ids: group.members.map(({ source }) => source.connectionId),
        }),
      ),
    ),
    desk: partition(
      otherHostSummaries(world, { ...world, hosts: [] }, groupOf).map(
        (host) => ({
          key: host.key,
          ids: host.connectionIds,
        }),
      ),
    ),
    hosts: partition(hostGroupRows(catalogued, grouping)),
    /** The Hosts control's count, and its filter's "N hosts" (HostsControl.tsx). */
    hostCount: hostGroupCount(
      catalogued.map(({ id }) => id),
      grouping,
    ),
  };
}

/** Town's buildings as the CLI lists them, for the Herdr app's Town. */
async function listedTown(world: ReturnType<typeof service>) {
  const { town } = JSON.parse(await world.cli(["ls", "--json"])).result;
  return town.buildings
    .map((one: { key: string; connection_ids: string[] }) =>
      townBuilding(one.key, one.connection_ids[0]!, one.connection_ids),
    )
    .sort(byKey);
}

/** The published machines, by connection (all, or those a view shows). */
function published(grouping: HostGrouping, shows?: readonly string[]) {
  return partitionOf(grouping.hosts, shows);
}

/** Town's published buildings, by connection. */
function buildings(grouping: HostGrouping, shows?: readonly string[]) {
  return partitionOf(grouping.groups, shows);
}

function partitionOf(groups: readonly Group[], shows?: readonly string[]) {
  return groups.flatMap(({ key, members }): Partition => {
    const ids = members
      .map((member) => member.connection_id)
      .filter((id) => !shows || shows.includes(id));
    return ids.length ? [[key, ids]] : [];
  });
}

/**
 * Every view shows World's machines as its hosts, and Town World's
 * buildings: the same members, order and keys.
 */
function expectAgreement(
  replica: WorldRuntimeStore,
  fixture: Fixture = sharedSocket,
) {
  const seen = views(replica, fixture);
  const all = published(seen.grouping);
  expect(seen.hosts).toEqual(all);
  expect(seen.hostCount).toBe(all.length);
  // Each building stands on one published machine.
  const machineOf = new Map(
    all.flatMap(([key, ids]) => ids.map((id) => [id, key] as const)),
  );
  for (const { host, members } of seen.grouping.groups)
    for (const member of members)
      expect(machineOf.get(member.connection_id)).toBe(host);
  const held = replica.get().connections.map((each) => each.connectionId);
  // Board's zones split as Town's buildings do (world-agent-identity 8.4).
  expect(seen.board).toEqual(buildings(seen.grouping, held));
  expect(seen.navigator).toEqual(published(seen.grouping, held));
  // Desk lists hosts with agents World can show; a down host's are kept.
  expect(seen.desk).toEqual(published(seen.grouping, held));
  // Town shows one view per endpoint, the one World publishes as shown,
  // standing in its anchor's place.
  const standIn = new Map(
    seen.grouping.endpoints.map(({ anchor, shown }) => [anchor, shown]),
  );
  const hidden = seen.grouping.endpoints.flatMap(({ views, anchor }) =>
    views.filter((view) => view !== anchor),
  );
  expect(seen.town).toEqual(
    buildings(
      seen.grouping,
      held.filter((id) => !hidden.includes(id)),
    )
      .map(([key, ids]) => {
        const shown = ids.map((id) => standIn.get(id) ?? id);
        return townBuilding(key, shown[0]!, shown);
      })
      .sort(byKey),
  );
  return seen;
}

test("grouping: one snapshot, every view and the CLI show the same groups", async () => {
  const world = service();
  const first = browser(world.reply);
  await first.refresh();
  const machine = expectAgreement(first);
  expect(published(machine.grouping)).toEqual([
    ["local", ["tui-default", "second", "tui-profile"]],
    ["ssh:dev.example.test", ["remote"]],
  ]);
  // The shared socket shows once in Town: its anchor, the first writable view.
  expect(machine.grouping.endpoints).toEqual([
    {
      views: ["tui-default", "tui-profile"],
      anchor: "tui-default",
      shown: "tui-default",
    },
  ]);
  expect(machine.townRooms).toEqual([
    "tui-default:Web",
    "tui-default:Docs",
    "remote:Api",
    "second:Lab",
  ]);
  // `herdr-world ls` lists the same groups, JSON and human.
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result;
  expect(listed.grouping).toBe("machine");
  // The arrangement browser Town is laid out by (townCivicRow.test.ts).
  expect(listed.town).toMatchObject(TOWN_PLAN);
  expect(await listedTown(world)).toEqual(machine.town);
  expect(
    listed.groups.map(
      (group: { key: string; runtimes: { connection_id: string }[] }) => [
        group.key,
        group.runtimes.map((runtime) => runtime.connection_id),
      ],
    ),
  ).toEqual(published(machine.grouping));
  expect(await world.cli(["ls"])).toStartWith(
    "Group runtimes: one per machine (2 Town buildings)\nStudio\n",
  );

  // An explicit change is one World command: one revision, one history entry.
  const before = first.get().revision;
  const record = await world.world.settingCommands.submit({
    id: "cmd-1",
    entity: { kind: "setting", key: "runtimeGrouping" },
    field: "value",
    expected: "machine",
    value: "runtime",
  });
  expect(record).toMatchObject({
    state: "stored",
    before: null,
    observed: "runtime",
  });
  expect(world.notices.at(-1)).toBeGreaterThan(before);
  // A second browser opens after the change; the first follows the notice.
  const second = browser(world.reply);
  await Promise.all([first.refresh(), second.refresh()]);
  for (const replica of [first, second]) {
    const seen = expectAgreement(replica);
    expect(seen.grouping.grouping).toBe("runtime");
    // Hosts stay machines; Town draws one building and Board one zone per
    // runtime, the shared socket's two views being one runtime.
    expect(seen.navigator.map(([key]) => key)).toEqual([
      "local",
      "ssh:dev.example.test",
    ]);
    expect(seen.board).toEqual([
      ["runtime:tui-default", ["tui-default", "tui-profile"]],
      ["runtime:remote", ["remote"]],
      ["runtime:second", ["second"]],
    ]);
    expect(seen.town.map(([key]) => key)).toEqual([
      "runtime:remote",
      "runtime:second",
      "runtime:tui-default",
    ]);
  }
  expect(views(first)).toEqual(views(second));
  expect(await world.cli(["ls"])).toStartWith(
    "Group runtimes: one per runtime (3 Town buildings)\nStudio\n",
  );
  expect(await listedTown(world)).toEqual(views(first).town);
  const history = JSON.parse(await world.cli(["history", "--json"])).result;
  expect(
    history.map((change: { summary: string; world_command: unknown }) => [
      change.summary,
      change.world_command,
    ]),
  ).toEqual([
    [
      "Group runtimes unset → by runtime",
      expect.objectContaining({
        expected: "machine",
        value: "runtime",
        before: null,
        observed: "runtime",
        state: "stored",
      }),
    ],
  ]);
});

test("host aliases, first colour and generation reach are one published fact for both browsers and the CLI", async () => {
  const fixture: Fixture = {
    ...twoMachines,
    core: twoMachines.core.map((one) => ({
      ...one,
      observation: { core: { id: "example-core" } },
    })),
    fileReach: {
      tui: Promise.resolve({ route: "local", windows: false }),
      box: Promise.resolve({ route: "local", windows: false }),
    },
  };
  const world = service(fixture);
  const first = browser(world.reply),
    second = browser(world.reply);
  await first.refresh(); // Starts this generation's probe; no view probes a host.
  await fixture.fileReach!.tui;
  await first.refresh();
  await second.refresh();
  const published = ((await world.reply()) as WorldSnapshotResult)
    .host_grouping!;
  expect(first.get().hostGrouping).toEqual(published);
  expect(second.get().hostGrouping).toEqual(published);
  expect(published.hosts[0]!.aliases).toEqual(["example-core"]);
  // Which runtime is that core, so a view opens a terminal on no other.
  expect(
    published.hosts[0]!.members.map((one) => [one.runtime, one.core_id]),
  ).toEqual([
    ["herdr", undefined],
    ["herdr-core", "example-core"],
  ]);
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result.groups;
  expect(
    listed.map(({ key, aliases, reach, colour }: Record<string, unknown>) => ({
      key,
      aliases,
      reach,
      colour,
    })),
  ).toEqual(
    published.hosts.map(({ key, aliases, reach, colour }) => ({
      key,
      aliases,
      reach,
      colour,
    })),
  );
  expect(
    published.hosts.find((one) => one.key.startsWith("ssh:"))!.reach,
  ).toMatchObject({ connection_id: "box", generation: 1, state: "live" });
});

test("grouping: offline and stale hosts, a reconnect and a late reply change no group and record nothing", async () => {
  const world = service();
  const replica = browser(world.reply);
  await replica.refresh();
  const groups = published(replica.get().hostGrouping!);

  // The anchor goes down: Town shows the live view of its socket in its
  // place, the other views keep both connections, and the groups stand.
  world.offline("tui-default");
  // A reply taken now arrives after a newer one (a late reply).
  const late = (await world.reply()) as { revision: number };
  world.offline("remote");
  await replica.refresh();
  const down = expectAgreement(replica);
  expect(published(down.grouping)).toEqual(groups);
  expect(down.grouping.endpoints[0]).toMatchObject({
    anchor: "tui-default",
    shown: "tui-profile",
  });
  // A takeover never changes a room's own connection.
  expect(down.townRooms.filter((room) => room.endsWith(":Web"))).toEqual([
    "tui-profile:Web",
  ]);
  expect(await listedTown(world)).toEqual(down.town);
  const newer = replica.get().revision;
  expect(late.revision).toBeLessThan(newer);
  const replies = [await world.reply(), late];
  const ordered = browser(async () => replies.shift());
  await ordered.refresh();
  await ordered.refresh();
  expect(replies).toEqual([]);
  expect(ordered.get().revision).toBe(newer);
  expect(views(ordered)).toEqual(views(replica));

  // Both reconnect under new generations: the anchor shows again.
  world.reconnect("tui-default", 2);
  world.reconnect("remote", 2);
  await replica.refresh();
  const back = expectAgreement(replica);
  expect(published(back.grouping)).toEqual(groups);
  expect(back.grouping.endpoints[0]!.shown).toBe("tui-default");
  expect(back.townRooms.filter((room) => room.endsWith(":Web"))).toEqual([
    "tui-default:Web",
  ]);
  // Regrouping from topology is not a command: no history.
  expect(world.ledger.get().changes).toEqual([]);
});

test("grouping: two runtimes on one machine and a second machine are 2 hosts everywhere; Town and Board draw 3 buildings only one per runtime", async () => {
  const world = service(twoMachines);
  const replica = browser(world.reply);
  await replica.refresh();
  const lsHosts = async () =>
    JSON.parse(await world.cli(["ls", "--json"])).result.groups.map(
      (group: { key: string; runtimes: { connection_id: string }[] }) => [
        group.key,
        group.runtimes.map((runtime) => runtime.connection_id),
      ],
    );
  const machines: Partition = [
    ["local", ["tui", "core"]],
    ["ssh:dev.example.test", ["box"]],
  ];
  for (const [setting, town] of [
    [
      "machine",
      [
        ["local", "tui", ["core", "tui"]],
        ["ssh:dev.example.test", "box", ["box"]],
      ],
    ],
    [
      "runtime",
      [
        ["runtime:box", "box", ["box"]],
        ["runtime:core", "core", ["core"]],
        ["runtime:tui", "tui", ["tui"]],
      ],
    ],
  ] as const) {
    if (setting === "runtime")
      await world.world.settingCommands.submit({
        id: "cmd-runtime",
        entity: { kind: "setting", key: "runtimeGrouping" },
        field: "value",
        expected: "machine",
        value: "runtime",
      });
    await replica.refresh();
    const seen = expectAgreement(replica, twoMachines);
    expect(seen.grouping.grouping).toBe(setting);
    // 2 hosts in the Hosts control, its filter, Desk, the navigator and
    // `herdr-world ls`, whatever the setting.
    expect(seen.hosts).toEqual(machines);
    expect(seen.hostCount).toBe(2);
    for (const view of [seen.navigator, seen.desk])
      expect(view).toEqual(machines);
    expect(await lsHosts()).toEqual(machines);
    // Board's zones split as Town's buildings: 2 one per machine, 3 one per
    // runtime (world-agent-identity task 8.4).
    expect(seen.board).toEqual(
      buildings(seen.grouping).filter(([, ids]) => ids.length),
    );
    expect(seen.board.length).toBe(town.length);
    // Town: 2 buildings one per machine, 3 one per runtime.
    expect(seen.town).toEqual(
      town.map(([key, keyedBy, ids]) => townBuilding(key, keyedBy, [...ids])),
    );
    expect(await world.cli(["ls"])).toStartWith(
      `Group runtimes: one per ${setting} (${town.length} Town buildings)\nLaptop\n`,
    );
  }
});

// A remote host goes by its catalogue name: the one the user gave it, else
// its SSH destination; never its runtime's own label (#1919 R7).
for (const name of ["Build Box", "dev.example.test"])
  test(`grouping: a remote host called ${name} shows that name in Town, its sections, the Hosts control and the CLI`, async () => {
    const world = service({
      ...twoMachines,
      harnesses: true,
      hosts: [
        // This computer's default name leaves it its runtimes' name.
        {
          label: "This computer",
          type: "local",
          connection_ids: ["tui", "core"],
        },
        {
          label: name,
          type: "ssh",
          ssh_destination: "dev.example.test",
          connection_ids: ["box"],
        },
      ],
    });
    const replicas = [browser(world.reply), browser(world.reply)];
    await Promise.all(replicas.map((replica) => replica.refresh()));
    for (const replica of replicas) {
      const grouping = replica.get().hostGrouping!;
      expect(grouping.hosts.map(({ key, label }) => [key, label])).toEqual([
        ["local", "Laptop"],
        ["ssh:dev.example.test", name],
      ]);
      // Its runtime keeps its own name.
      expect(grouping.hosts[1]!.members[0]!.label).toBe("Box");
      // Town's building sign.
      const office = projectWorldOffice(
        readWorldObject(replica.get().connections),
        0,
      );
      const town = createTownBuildings()(office, grouping);
      expect(
        town.hosts.find((host) => host.connectionId === "box")!.displayLabel,
      ).toBe(name);
      // Library, Observatory, University and Apartments sections.
      const sections = (replica.get().sections ?? []).filter(
        (section) => section.host === "ssh:dev.example.test",
      );
      expect(sections.length).toBeGreaterThan(0);
      expect(new Set(sections.map((section) => section.label))).toEqual(
        new Set([name]),
      );
      // The Hosts control's machine row.
      const catalogued = worldHosts({
        connections: twoMachines.catalogue,
        coreConnections: twoMachines.core as never,
      });
      expect(
        hostGroupRows(catalogued, grouping).map((row) => row.label),
      ).toEqual(["Laptop", name]);
    }
    expect(await world.cli(["ls"])).toContain(`\n${name}\n`);
  });

// Fact 2. agents (world-agent-identity task 6.1): one record per agent, in
// the same reply and revision as the terminal rows it sits in.
for (const harness of harnessSessionFixtures)
  test(`agents: ${harness.harness} keeps one record across both runtimes, a reload and a service restart`, async () => {
    const database = join(root, "world.sqlite");
    type Reply = {
      revision: number;
      agents?: {
        agent_id: string;
        state: string;
        name: string | null;
        harness: string;
        conversation: { state: string; item: string | null };
        seat: { connection_id: string; terminal_id: string } | null;
      }[];
      connections: {
        connection_id: string;
        snapshot?: { panes: Record<string, unknown>[] };
      }[];
    };
    const look = (reply: Reply) =>
      Object.fromEntries(
        (reply.agents ?? []).map((agent) => [
          agent.seat!.connection_id,
          [agent.agent_id, agent.state, agent.name],
        ]),
      );
    /** Each terminal row's agent_id is its seated agent's, in the same reply. */
    const rowsAgree = (reply: Reply) => {
      const seated = new Map(
        (reply.agents ?? []).map((agent) => [
          `${agent.seat!.connection_id}/${agent.seat!.terminal_id}`,
          agent.agent_id,
        ]),
      );
      for (const connection of reply.connections)
        for (const pane of connection.snapshot?.panes ?? [])
          expect(pane.agent_id).toBe(
            seated.get(`${connection.connection_id}/${pane.terminal_id}`),
          );
    };

    let store = agentStore(database);
    const fixture = { ...twoMachines, harness };
    let world = service(fixture, store.port);
    // The first complete listing admits each agent; the reply that follows
    // the commit carries the records and the rows they sit in.
    await world.reply();
    await store.settled();
    const admitted = (await world.reply()) as Reply;
    const ids = look(admitted);
    expect(Object.keys(ids).sort()).toEqual(["box", "core", "tui"]);
    for (const [id, state, name] of Object.values(ids)) {
      expect(id).toMatch(/^a-[0-9a-z]{8}$/);
      // No runtime gave it a name: it is called by its harness.
      expect([state, name]).toEqual(["live", harness.reported]);
    }
    rowsAgree(admitted);
    for (const agent of admitted.agents ?? []) {
      expect(agent.harness).toBe(harness.harness);
      // The same conversation in the fixture's three live terminals conflicts;
      // each still has its own agent identity, through either report kind.
      expect(agent.conversation).toMatchObject({
        state: "conflict",
        item: `${harness.harness}/${harness.id}`,
      });
    }

    // A browser reload asks again: the same records, nothing written.
    const reloaded = (await world.reply()) as Reply;
    expect(look(reloaded)).toEqual(ids);

    // A host World cannot see: its agent is unresolved under the same ID.
    world.offline("box");
    const away = (await world.reply()) as Reply;
    expect(look(away).box).toEqual([ids.box![0], "unresolved", null]);
    expect(look(away).tui).toEqual(ids.tui);

    // A listing that repeats a terminal binds and ends nothing.
    world.double("tui");
    const doubled = (await world.reply()) as Reply;
    await store.settled();
    expect(look(doubled).tui).toEqual([ids.tui![0], "unresolved", null]);

    // A service restart: the same agents from the store, live again.
    store.close();
    store = agentStore(database);
    world = service(fixture, store.port);
    await world.reply();
    await store.settled();
    const restarted = (await world.reply()) as Reply;
    expect(look(restarted)).toEqual(ids);
    rowsAgree(restarted);
    store.close();
  });

test("agents: while World still records a read's agents, the reply, every browser and the CLI say so (#1928)", async () => {
  const store = agentStore(join(root, "world.sqlite"));
  // The store's writer is slower than the read: each commit waits here.
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  const writes: Promise<unknown>[] = [];
  const port: AgentsPort = {
    ...store.port,
    observe: (adapter, observation) => {
      const write = gate.then(() => store.port.observe(adapter, observation));
      writes.push(write);
      return write;
    },
  };
  const world = service(
    { ...twoMachines, harness: harnessSessionFixtures[0]! },
    port,
  );
  const replica = browser(world.reply);
  type Listed = {
    connection_id: string;
    agents_reading?: true;
    workspaces: {
      tabs: { panes: { agent?: string; agent_id?: string }[] }[];
    }[];
  };
  const agree = async (reading: string[]) => {
    await replica.refresh();
    // The browser replica every view reads holds the same fact.
    const published = replica
      .get()
      .connections.filter((connection) => connection.agentsReading)
      .map((connection) => connection.connectionId)
      .sort();
    const listed = JSON.parse(await world.cli(["ls", "--json"])).result
      .connections as Listed[];
    expect({
      published,
      cli: listed
        .filter((connection) => connection.agents_reading)
        .map((connection) => connection.connection_id)
        .sort(),
    }).toEqual({ published: reading, cli: reading });
    return listed;
  };
  try {
    // The first read after a start: no agent is recorded yet, and World
    // says it is still reading them rather than listing them as complete.
    const first = await agree(["box", "core", "tui"]);
    const seated = (listed: Listed[]) =>
      listed.flatMap((connection) =>
        connection.workspaces
          .flatMap((room) => room.tabs)
          .flatMap((tab) => tab.panes)
          .filter((pane) => pane.agent)
          .map((pane) => typeof pane.agent_id),
      );
    expect(new Set(seated(first))).toEqual(new Set(["undefined"]));
    // Once recorded, every agent has its ID and nobody says "reading".
    // World's writer commits one connection's listing after another.
    open();
    for (let batch = writes.splice(0); batch.length; batch = writes.splice(0))
      await Promise.all(batch);
    const recorded = await agree([]);
    expect(new Set(seated(recorded))).toEqual(new Set(["string"]));
  } finally {
    open();
    store.close();
  }
});

test("subscription closure: Town, Desk and CLI retain stale topology without actions until re-listed", async () => {
  const world = service(twoMachines);
  const replica = browser(world.reply);
  const inspect = async (stale: boolean) => {
    await replica.refresh();
    const object = readWorldObject(replica.get().connections);
    const host = object.hosts.find((host) => host.connectionId === "tui")!;
    expect(host.spaces.length).toBeGreaterThan(0);
    expect(host).toMatchObject({ stale, actionable: !stale });
    for (const node of object.nodes.filter(
      (node) => node.connectionId === "tui",
    )) {
      expect(node.stale).toBe(stale);
      expect(Object.values(node.capabilities).some(Boolean)).toBe(!stale);
    }
    const townHost = projectWorldOffice(object, 0).hosts.find(
      (host) => host.connectionId === "tui",
    )!;
    expect(townHost).toMatchObject({
      observed: true,
      stale,
      compatibleWithWorld: !stale,
    });
    expect(
      otherHostSummaries(object).find((host) =>
        host.connectionIds.includes("tui"),
      ),
    ).toMatchObject({ stale });
    const cli = JSON.parse(await world.cli(["ls", "--json"])).result;
    const runtimes = cli.groups.flatMap(
      (group: { runtimes: { connection_id: string }[] }) => group.runtimes,
    );
    expect(
      runtimes.find(
        (host: { connection_id: string }) => host.connection_id === "tui",
      ),
    ).toMatchObject({
      current: !stale,
      host_state: stale ? "offline-stale" : "ready",
    });
    if (stale) {
      const beforeWrites = world.writes.length;
      const leaf = object.leaves.find((leaf) => leaf.connectionId === "tui")!;
      const refused = JSON.parse(
        await world.cli([
          "colour",
          "set",
          `tab:${leaf.tabId}`,
          "blue",
          "--connection",
          "tui",
          "--json",
        ]),
      );
      expect(refused).toMatchObject({
        ok: false,
        code: "unavailable",
        error: "host tui has no current topology",
      });
      expect(world.writes).toHaveLength(beforeWrites);
    }
    expect(
      object.hosts.find((host) => host.connectionId === "box")!.actionable,
    ).toBe(true);
  };
  await inspect(false);
  world.snapshots.invalidate("tui", "subscription-closed");
  await inspect(true);
  world.snapshots.invalidate("tui", "activity");
  await inspect(true);
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  world.snapshots.readWith(async (lease) => {
    if (lease.connectionId === "tui") {
      started.resolve();
      await gate.promise;
    }
    return readRuntimeSnapshot(lease.runtime.operations);
  });
  world.snapshots.invalidate("tui", "subscription-ready");
  const relisted = world.snapshots.snapshot();
  await started.promise;
  expect(
    readWorldObject(replica.get().connections).hosts.find(
      (host) => host.connectionId === "tui",
    )!.actionable,
  ).toBe(false);
  gate.resolve();
  await relisted;
  await inspect(false);
});

const SPACES_ROW_TITLE = "../../../web/src/world/testing/spacesRowTitle.ts";

type Names = Record<string, [string, string[]]>;
/** connection/tab → [desk name, its panes' names], sorted for comparison. */
const sortedNames = (names: Names) =>
  Object.fromEntries(
    Object.entries(names)
      .map(([key, [desk, panes]]) => [key, [desk, [...panes].sort()]])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  );

/**
 * The desk and pane names each surface shows, from one published reply and
 * one browser replica: the reply itself, Town, Board, Spaces, Desk and
 * `herdr-world ls --json`.
 */
async function namesInEveryView(
  world: ReturnType<typeof service>,
  replica: ReturnType<typeof browser>,
) {
  const reply = (await world.reply()) as {
    connections: {
      connection_id: string;
      snapshot?: {
        tabs: { tab_id: string; name?: string }[];
        panes: { tab_id: string; name?: string }[];
      };
    }[];
  };
  const published: Names = {};
  for (const { connection_id, snapshot } of reply.connections)
    for (const tab of snapshot?.tabs ?? [])
      published[`${connection_id}/${tab.tab_id}`] = [
        tab.name!,
        (snapshot?.panes ?? [])
          .filter((pane) => pane.tab_id === tab.tab_id)
          .map((pane) => pane.name!),
      ];

  const state = replica.get();
  const worldObject = readWorldObject(state.connections);
  const leaves = worldObject.hosts.flatMap((host) =>
    host.spaces.flatMap((space) => space.children),
  );

  // Town: desks and the agents walking to them.
  const office = projectWorldOffice(worldObject, 0);
  const town: Names = {};
  for (const room of office.rooms)
    for (const desk of room.desks)
      town[`${room.workspaceRef.connectionId}/${desk.tabRef.nativeId}`] = [
        desk.displayLabel,
        desk.paneDevices.map((device) => {
          const leaf = leaves.find((each) => each.id === device.nodeId)!;
          return leaf.kind === "agent"
            ? device.displayLabel.replace(/^Pane \d+ · /, "")
            : leaf.name;
        }),
      ];
  const townAgents = [
    ...office.rooms.flatMap((room) => room.roomAgents),
    ...office.receptions.flatMap((reception) => reception.waitingAgents),
    ...office.barAgents,
  ].map((agent) => agent.displayLabel);

  // Board: its tabs and their panes.
  const board: Names = {};
  for (const tab of projectBoard(worldObject).tabs)
    board[`${tab.panes[0]!.leaf.connectionId}/${tab.nativeId}`] = [
      tab.label,
      tab.panes.map((pane) => pane.leaf.name),
    ];

  // Spaces (the navigator): its tab chips and the rows it renders.
  // The row is React, which the service package does not resolve: the web
  // test-support module renders it from the web package.
  const { spacesRowTitle: spacesRow, commandPlaceNames } = (await import(
    join(import.meta.dir, SPACES_ROW_TITLE)
  )) as {
    spacesRowTitle: (connectionId: string, pane: Pane) => string;
    commandPlaceNames: (
      connections: ReturnType<typeof replica.get>["connections"],
    ) => Names;
  };
  const spaces: Names = {};
  for (const host of projectWorldTree(worldObject).hosts)
    for (const space of host.spaces) {
      const panes = space.children.map((leaf) => leaf.pane);
      for (const chip of workspaceTabChips(space.source.tabs, panes).get(
        space.source.workspace.workspace_id,
      ) ?? [])
        spaces[`${host.source.connectionId}/${chip.tabId}`] = [
          chip.label,
          panes
            .filter((pane) => pane.tab_id === chip.tabId)
            .map((pane) => spacesRow(host.source.connectionId, pane)),
        ];
    }

  // Desk: each leaf's name, and its desk's in its place.
  const desk: Names = {};
  for (const leaf of leaves) {
    const key = `${leaf.connectionId}/${leaf.tabId}`;
    const deskName = published[key]![0];
    expect(where(leaf)).toContain(deskName);
    desk[key] = [deskName, [...(desk[key]?.[1] ?? []), leaf.name]];
  }

  // `herdr-world ls --json`.
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    groups: {
      runtimes: {
        connection_id: string;
        workspaces?: {
          tabs?: { tab_id: string; name: string; panes: { name: string }[] }[];
        }[];
      }[];
    }[];
  };
  const cli: Names = {};
  for (const group of listed.groups)
    for (const runtime of group.runtimes)
      for (const room of runtime.workspaces ?? [])
        for (const tab of room.tabs ?? [])
          cli[`${runtime.connection_id}/${tab.tab_id}`] = [
            tab.name,
            tab.panes.map((pane) => pane.name),
          ];
  // Chat and the Inspector: the pane map's tab and pane names, read from
  // the replica's published rows (web/src/world/publishedRows.ts).
  const inspector: Names = {};
  for (const host of state.connections)
    for (const tab of host.snapshot?.tabs ?? [])
      inspector[`${host.connectionId}/${tab.tab_id}`] = [
        publishedTabName(host.snapshot?.tabs, tab.tab_id)!,
        (host.snapshot?.panes ?? [])
          .filter((pane) => pane.tab_id === tab.tab_id)
          .map((pane) => worldPaneName(host.snapshot?.panes, pane)!),
      ];
  const views = {
    published,
    town,
    board,
    spaces,
    desk,
    inspector,
    cli,
    commandBox: commandPlaceNames(state.connections),
  };
  return {
    views: Object.fromEntries(
      Object.entries(views).map(([view, names]) => [view, sortedNames(names)]),
    ),
    townAgents: [...new Set(townAgents)].sort(),
  };
}

// Fact 3. names (world-one-object task 5.1): World names each agent,
// terminal and desk once; every view shows that name and none derives one.
test("names: one snapshot shows the same agent, terminal and desk names in every view and the CLI", async () => {
  const fixture: Fixture = {
    ...twoMachines,
    names: {
      // Herdr's agent.list name, beside a plain terminal with its label.
      tui: { agentList: "scout", terminal: "logs" },
      // herdr-core's terminal name.
      core: { paneAgentName: "otter" },
      // box gives no name: its agent is called by its harness.
    },
  };
  const world = service(fixture);
  const replica = browser(world.reply);
  await replica.refresh();
  const want = sortedNames({
    "tui/w1:t1": ["scout", ["logs", "scout"]],
    "core/w1:t1": ["otter", ["otter"]],
    "box/w1:t1": ["1", ["claude"]],
  });
  const seen = await namesInEveryView(world, replica);
  for (const view of Object.keys(seen.views))
    expect([view, seen.views[view]]).toEqual([view, want]);
  expect(seen.townAgents).toEqual(["claude", "otter", "scout"]);
  const human = await world.cli(["ls"]);
  for (const line of [
    "    Web\n      scout\n        scout\n",
    "    Lab\n      otter\n        otter\n",
    "    Api\n      1\n        claude",
  ])
    expect(human).toContain(line);
  // A plain terminal is listed by its desk, not as an agent.
  expect(human).not.toContain("        logs");
});

// A desk a person named (#1599): its one agent is called by the desk's
// name, over the runtime's default name and the harness, in every view.
test("names: a desk a person named names its one agent in every view and the CLI", async () => {
  const fixture: Fixture = {
    ...twoMachines,
    names: {
      // Named "Oracle" in Herdr after World started it as "designer-2".
      tui: { agentList: "designer-2", tab: "Oracle" },
      // A default desk number: core's terminal name.
      core: { paneAgentName: "otter" },
      // No runtime name at all: the desk's name, not "claude".
      box: { tab: "Designer" },
    },
  };
  const world = service(fixture);
  const replica = browser(world.reply);
  await replica.refresh();
  const want = sortedNames({
    "tui/w1:t1": ["Oracle", ["Oracle"]],
    "core/w1:t1": ["otter", ["otter"]],
    "box/w1:t1": ["Designer", ["Designer"]],
  });
  const seen = await namesInEveryView(world, replica);
  for (const view of Object.keys(seen.views))
    expect([view, seen.views[view]]).toEqual([view, want]);
  expect(seen.townAgents).toEqual(["Designer", "Oracle", "otter"]);
  const human = await world.cli(["ls"]);
  for (const line of [
    "    Web\n      Oracle\n        Oracle\n",
    "    Lab\n      otter\n        otter\n",
    "    Api\n      Designer\n        Designer",
  ])
    expect(human).toContain(line);
});

// Fact 14. published facts (world-one-object task 14.1): World publishes
// each room's name, each terminal's title and task summary, and what it may
// do on each host; Town, Board, Spaces, Desk and the CLI show those and
// derive none. A host that goes down reads offline in every view at once.
test("published facts: room names, terminal titles and host state agree in every view and the CLI", async () => {
  const fixture: Fixture = {
    ...twoMachines,
    names: {
      tui: { agentList: "scout", terminal: "logs" },
      core: { paneAgentName: "otter" },
    },
  };
  const world = service(fixture);
  const replica = browser(world.reply);
  await replica.refresh();

  async function factsInEveryView() {
    const reply = (await world.reply()) as {
      connections: {
        connection_id: string;
        authority?: { state: string; view_only?: string };
        snapshot?: {
          workspaces: { workspace_id: string; name?: string }[];
          panes: {
            pane_id: string;
            facts?: { title: string; task_summary?: string };
          }[];
        };
      }[];
    };
    const published = {
      hosts: Object.fromEntries(
        reply.connections.map((each) => [
          each.connection_id,
          each.authority?.state,
        ]),
      ),
      rooms: Object.fromEntries(
        reply.connections.flatMap((each) =>
          (each.snapshot?.workspaces ?? []).map((room) => [
            `${each.connection_id}/${room.workspace_id}`,
            room.name,
          ]),
        ),
      ),
      titles: Object.fromEntries(
        reply.connections.flatMap((each) =>
          (each.snapshot?.panes ?? []).map((pane) => [
            `${each.connection_id}/${pane.pane_id}`,
            pane.facts?.title,
          ]),
        ),
      ),
    };

    const worldObject = readWorldObject(replica.get().connections);
    const leaves = worldObject.hosts.flatMap((host) =>
      host.spaces.flatMap((space) => space.children),
    );
    const leafTitles = (list: typeof leaves) =>
      Object.fromEntries(
        list.map((leaf) => [
          `${leaf.connectionId}/${leaf.nativeId}`,
          leaf.label,
        ]),
      );
    // No browser focuses a host here, so a ready host is ready-inactive.
    const hostStates = (hosts: typeof worldObject.hosts) =>
      Object.fromEntries(
        hosts.map((host) => [
          host.connectionId,
          host.hostState === "ready-inactive" ? "ready" : host.hostState,
        ]),
      );

    // Chat's session tools, History, the session preview and the
    // Inspector: each pane's room, by its connection (publishedRows.ts).
    const connections = replica.get().connections;
    const chat = Object.fromEntries(
      connections.flatMap((host) =>
        (host.snapshot?.workspaces ?? []).map((room) => [
          `${host.connectionId}/${room.workspace_id}`,
          publishedRoomName(
            publishedHost(connections, host.connectionId),
            room.workspace_id,
          ),
        ]),
      ),
    );
    const town = Object.fromEntries(
      projectWorldOffice(worldObject, 0).rooms.map((room) => [
        `${room.workspaceRef.connectionId}/${room.workspaceRef.nativeId}`,
        room.displayLabel,
      ]),
    );
    const spaces = projectWorldTree(worldObject).hosts;
    const board = projectBoard(worldObject).tabs.flatMap((tab) =>
      tab.panes.map((pane) => pane.leaf),
    );

    const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
      groups: {
        runtimes: {
          connection_id: string;
          host_state?: string;
          workspaces?: {
            workspace_id: string;
            name?: string;
            tabs?: { panes: { pane_id: string; title?: string }[] }[];
          }[];
        }[];
      }[];
    };
    const runtimes = listed.groups.flatMap((group) => group.runtimes);
    const cli = {
      hosts: Object.fromEntries(
        runtimes.map((each) => [each.connection_id, each.host_state]),
      ),
      rooms: Object.fromEntries(
        runtimes.flatMap((each) =>
          (each.workspaces ?? []).map((room) => [
            `${each.connection_id}/${room.workspace_id}`,
            room.name,
          ]),
        ),
      ),
      titles: Object.fromEntries(
        runtimes.flatMap((each) =>
          (each.workspaces ?? []).flatMap((room) =>
            (room.tabs ?? []).flatMap((tab) =>
              tab.panes.map((pane) => [
                `${each.connection_id}/${pane.pane_id}`,
                pane.title,
              ]),
            ),
          ),
        ),
      ),
    };
    return {
      published,
      cli,
      town,
      chat,
      spaces: {
        hosts: hostStates(spaces.map((host) => host.source)),
        rooms: Object.fromEntries(
          spaces.flatMap((host) =>
            host.spaces.map((space) => [
              `${space.source.connectionId}/${space.source.nativeId}`,
              space.source.label,
            ]),
          ),
        ),
        titles: leafTitles(
          spaces.flatMap((host) =>
            host.spaces.flatMap((space) => space.children),
          ),
        ),
      },
      desk: {
        hosts: hostStates(worldObject.hosts),
        titles: leafTitles(leaves),
      },
      board: leafTitles(board),
      viewOnly: {
        published: Object.fromEntries(
          reply.connections
            .filter((each) => each.authority?.view_only)
            .map((each) => [each.connection_id, each.authority!.view_only]),
        ),
        leaves: Object.fromEntries(
          leaves
            .filter((leaf) => leaf.viewOnly)
            .map((leaf) => [leaf.connectionId, leaf.viewOnly]),
        ),
      },
    };
  }

  const expectAgreed = async () => {
    const seen = await factsInEveryView();
    const { published } = seen;
    expect(Object.keys(published.rooms).length).toBe(3);
    expect(Object.keys(published.titles).length).toBeGreaterThan(3);
    expect(seen.cli).toEqual(published);
    expect<unknown>(seen.town).toEqual(published.rooms);
    expect<unknown>(seen.chat).toEqual(published.rooms);
    expect<unknown>(seen.spaces).toEqual(published);
    expect<unknown>(seen.desk).toEqual({
      hosts: published.hosts,
      titles: published.titles,
    });
    // Board shows each published terminal it draws by World's title.
    for (const [key, title] of Object.entries(seen.board))
      expect<unknown>([key, title]).toEqual([key, published.titles[key]]);
    expect(Object.keys(seen.board).length).toBeGreaterThan(0);
    return seen;
  };

  const live = await expectAgreed();
  expect(live.published.hosts).toEqual({
    tui: "ready",
    core: "ready",
    box: "ready",
  });
  expect(live.published.rooms).toMatchObject({ "tui/w1": "Web" });
  expect(Object.values(live.published.titles)).toContain("scout · claude");
  // herdr-core is view-only by World's word, on every one of its leaves.
  expect(Object.keys(live.viewOnly.published)).toEqual(["core"]);
  expect(live.viewOnly.leaves).toEqual(live.viewOnly.published);

  // A host stops answering: World publishes it offline, and every view and
  // the CLI read it so, keeping its last rooms and titles.
  world.offline("box");
  await replica.refresh();
  const down = await expectAgreed();
  expect(down.published.hosts.box).toBe("offline-stale");
  expect(down.published.rooms).toEqual(live.published.rooms);
  expect(down.published.titles).toEqual(live.published.titles);
  // Reading facts is not a command: no history.
  expect(world.ledger.get().changes).toEqual([]);
});

// Connection state (#1869): a host that is down is one published state:
// "Reconnecting" with the next try, or down with its reason, and whether
// Reconnect can try it now. Every browser view and the CLI read the same,
// and a host that comes back is connected everywhere without a reload.
test("connection state: a down host shows the same next try, reason and Reconnect in every view and the CLI", async () => {
  const world = service(twoMachines);
  const replicas = [browser(world.reply), browser(world.reply)];
  const refresh = () => Promise.all(replicas.map((each) => each.refresh()));
  await refresh();

  async function seen() {
    const reply = (await world.reply()) as {
      connections: {
        connection_id: string;
        authority?: WorldHostAuthority;
      }[];
    };
    const published = reply.connections.find(
      (each) => each.connection_id === "box",
    )?.authority;
    const views = replicas.map((replica) => {
      const object = readWorldObject(replica.get().connections);
      const host = object.hosts.find((each) => each.connectionId === "box")!;
      const leaves = host.spaces.flatMap((space) => space.children);
      return {
        hostState: host.hostState,
        // Town, Board, Desk, Spaces and the agent window read the node's.
        authority: host.hostAuthority,
        leaves: [
          ...new Set(leaves.map((leaf) => JSON.stringify(leaf.hostAuthority))),
        ],
        notice: hostConnectionView(host.hostLabel, host.hostAuthority, 0),
        // Find and tooltips: the same state as one sentence.
        find: hostConnectionSentence(host.hostLabel, host.hostAuthority, 0),
        actionable: leaves.some((leaf) => leaf.actionable),
      };
    });
    const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
      groups: {
        runtimes: {
          connection_id: string;
          host_state?: string;
          host_connection?: object;
        }[];
      }[];
    };
    const cli = listed.groups
      .flatMap((group) => group.runtimes)
      .find((each) => each.connection_id === "box")!;
    expect(views[1]).toEqual(views[0]!);
    return { published, view: views[0]!, cli };
  }

  const retryAt = 4_102_444_800_000;
  world.retrying("box", "ssh tunnel did not create local socket(s)", retryAt);
  await refresh();
  const waiting = await seen();
  expect(waiting.published).toEqual({
    state: "reconnecting",
    retry_at: retryAt,
    reason: "ssh tunnel did not create local socket(s)",
    reconnect: true,
  });
  expect(waiting.view.hostState).toBe("reconnecting");
  expect(waiting.view.authority).toEqual(waiting.published!);
  expect(waiting.view.leaves).toEqual([JSON.stringify(waiting.published)]);
  expect(waiting.view.notice).toMatchObject({
    state: "reconnecting",
    title: "Reconnecting…",
    reconnect: true,
  });
  expect(waiting.view.find).toContain("Box is reconnecting. Next try at ");
  expect(waiting.view.find).toContain("choose Reconnect");
  expect(waiting.view.actionable).toBe(false);
  expect(waiting.cli).toMatchObject({
    host_state: "reconnecting",
    host_connection: {
      retry_at: retryAt,
      reason: "ssh tunnel did not create local socket(s)",
      reconnect: true,
    },
  });

  // In error: no retry time, its reason, and Reconnect.
  world.retrying("box", "Permission denied (publickey)");
  await refresh();
  const failed = await seen();
  expect(failed.published).toEqual({
    state: "offline-stale",
    reason: "Permission denied (publickey)",
    reconnect: true,
  });
  expect(failed.view.authority).toEqual(failed.published!);
  expect(failed.view.notice).toEqual({
    state: "down",
    title: "Can't reach Box",
    detail: "Permission denied (publickey).",
    short: "",
    reconnect: true,
    tryingNow: false,
  });
  expect(failed.cli).toMatchObject({
    host_state: "offline-stale",
    host_connection: {
      reason: "Permission denied (publickey)",
      reconnect: true,
    },
  });

  // It comes back: connected in every view and the CLI, no reload.
  world.reconnect("box", 2);
  await refresh();
  const back = await seen();
  expect(back.view.hostState).not.toBe("reconnecting");
  expect(back.view.authority).toBeUndefined();
  expect(back.view.notice).toBeNull();
  expect(back.view.actionable).toBe(true);
  expect(back.cli.host_connection).toBeUndefined();
  // Reading connection state is not a command: no history.
  expect(world.ledger.get().changes).toEqual([]);
});

// Fact 4. renames (world-one-object task 5.2, world-agent-identity 8.2):
// one rename command names the agent and its desk in every view and the
// CLI, and reaches the runtime; a rename made in the runtime comes back the
// same way. Reading writes nothing. `herdr-world undo` of a rename the
// runtime changed since is refused (task 13.1).
test("renames: one command renames an agent everywhere, a Herdr rename comes back, and reading writes nothing", async () => {
  const store = agentStore(join(root, "world.sqlite"));
  const fixture: Fixture = {
    ...twoMachines,
    names: { tui: { agentList: "scout", terminal: "logs" } },
  };
  const world = service(fixture, store.port);
  await world.reply();
  await store.settled();
  const replica = browser(world.reply);
  await replica.refresh();
  type Reply = {
    agents?: { agent_id: string; seat: { connection_id: string } | null }[];
  };
  const admitted = (await world.reply()) as Reply;
  const scout = admitted.agents!.find(
    (agent) => agent.seat?.connection_id === "tui",
  )!.agent_id;
  // Connecting and reading, a reload included, write no runtime name.
  await replica.refresh();
  expect(world.writes).toEqual([]);

  const desks = (tui: [string, string[]]) =>
    sortedNames({
      "tui/w1:t1": tui,
      "core/w1:t1": ["1", ["claude"]],
      "box/w1:t1": ["1", ["claude"]],
    });
  const agree = async (want: Names) => {
    await replica.refresh();
    const seen = await namesInEveryView(world, replica);
    for (const view of Object.keys(seen.views))
      expect([view, seen.views[view]]).toEqual([view, want]);
  };

  // The view sends the name it shows; World's record commits it.
  const answer = await world.world.worldCommands.submit({
    id: "r-1",
    entity: {
      kind: "agent",
      connection_id: "tui",
      generation: 1,
      agent_id: scout,
    },
    field: "name",
    expected: "scout",
    value: "Reviewer",
  });
  expect(answer).toMatchObject({ state: "stored", observed: "Reviewer" });
  // It reached Herdr on that connection alone: the agent's own tab.
  expect(world.writes).toEqual(["tui tab.rename Reviewer"]);
  await agree(desks(["Reviewer", ["Reviewer", "logs"]]));

  // Herdr's read now agrees; it changes nothing and writes nothing more.
  world.snapshots.invalidate("tui");
  await agree(desks(["Reviewer", ["Reviewer", "logs"]]));

  // Renamed in Herdr itself: the record follows the runtime.
  world.renameInHerdr("tui", "w1:t1", "Planner");
  await world.reply();
  await store.settled();
  await agree(desks(["Planner", ["Planner", "logs"]]));
  expect(world.writes).toEqual(["tui tab.rename Reviewer"]);
  expect(await world.cli(["ls"])).toContain(
    "    Web\n      Planner\n        Planner\n",
  );

  // History: World's command, then Herdr's own rename.
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
    actor?: { label: string };
  }[];
  expect(history.map((change) => change.summary)).toEqual([
    "Renamed agent “scout” to “Reviewer”",
    "Renamed agent “Reviewer” to “Planner” in Herdr",
  ]);
  // Undo (world-one-object 13.1) is refused: the name changed since.
  const first = (history[0] as unknown as { id: string }).id;
  const undo = JSON.parse(await world.cli(["undo", first, "--json"]));
  expect(undo).toMatchObject({ ok: false });
  await agree(desks(["Planner", ["Planner", "logs"]]));
  expect(world.writes).toEqual(["tui tab.rename Reviewer"]);

  // Herdr's agent auto-rename names a tab only through a World rename
  // command, under its own actor; a label it saw that World no longer
  // shows is refused and writes nothing.
  const tab = {
    kind: "tab" as const,
    connection_id: "tui",
    generation: 1,
    tab_id: "w1:t1",
  };
  await expect(
    world.world.autoRenameTab(tab, "Tab 1", "Fix login"),
  ).rejects.toThrow("A person named this tab in World.");
  expect(world.writes).toEqual(["tui tab.rename Reviewer"]);
  await world.world.autoRenameTab(tab, "Planner", "Fix login");
  expect(world.writes).toEqual([
    "tui tab.rename Reviewer",
    "tui tab.rename Fix login",
  ]);
  await agree(desks(["Fix login", ["Fix login", "logs"]]));
  const renamed = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
    actor?: { label: string };
  }[];
  expect(renamed.at(-1)).toMatchObject({
    summary: "Renamed tab “Planner” to “Fix login”",
    actor: { label: "Agent tab auto-rename" },
  });
  store.close();
});

// Fact 12. moves (world-one-object task 9.1): one placement command moves
// a desk to another room on its own connection and generation; every view
// and the CLI show it there, and World's history records the move.
test("moves: one World command moves a desk; every view and the CLI show it in its new room", async () => {
  const fixture: Fixture = {
    ...twoMachines,
    rooms: { ...twoMachines.rooms, tui: ["Web", "Docs"] },
  };
  const world = service(fixture);
  const replica = browser(world.reply);
  await replica.refresh();
  const keys = async () => {
    await replica.refresh();
    const seen = await namesInEveryView(world, replica);
    return Object.fromEntries(
      Object.entries(seen.views).map(([view, names]) => [
        view,
        Object.keys(names).sort(),
      ]),
    );
  };
  const before = ["box/w1:t1", "core/w1:t1", "tui/w1:t1", "tui/w2:t1"];
  for (const [view, seen] of Object.entries(await keys()))
    expect([view, seen]).toEqual([view, before]);

  // The view sends the room it shows the desk in; a stale room is refused.
  const desk = {
    kind: "tab" as const,
    connection_id: "tui",
    generation: 1,
    tab_id: "w1:t1",
  };
  await expect(
    world.world.worldCommands.submit({
      id: "m-0",
      entity: desk,
      field: "placement",
      expected: "w2",
      value: "w2",
      options: { allow_close_room: true },
    }),
  ).rejects.toThrow("changed since you looked");
  expect(world.writes).toEqual([]);

  const answer = await world.world.worldCommands.submit({
    id: "m-1",
    entity: desk,
    field: "placement",
    expected: "w1",
    value: "w2",
    options: { allow_close_room: true },
  });
  // Herdr moved it; the first read after the move settles the command.
  expect(answer).toMatchObject({
    state: "sent",
    result: { status: "moved", workspace_id: "w2", tab_id: "w2:t2" },
  });
  // It ran on that connection alone.
  expect(world.writes).toEqual(["tui pane.move w1:p1 w2"]);
  // Herdr's pane-moved event invalidates its host, as any runtime change.
  world.snapshots.invalidate("tui");

  // Every view and the CLI show the desk in its new room, the old room gone.
  const after = ["box/w1:t1", "core/w1:t1", "tui/w2:t1", "tui/w2:t2"];
  for (const [view, seen] of Object.entries(await keys()))
    expect([view, seen]).toEqual([view, after]);
  const published = (await world.reply()) as {
    connections: {
      connection_id: string;
      snapshot?: { tabs: { tab_id: string; workspace_id: string }[] };
    }[];
  };
  expect(
    published.connections
      .find((each) => each.connection_id === "tui")!
      .snapshot!.tabs.map((tab) => [tab.tab_id, tab.workspace_id])
      .sort(),
  ).toEqual([
    ["w2:t1", "w2"],
    ["w2:t2", "w2"],
  ]);
  expect(await world.cli(["ls"])).not.toContain("    Web\n");
  const settled = (await world.reply()) as {
    commands?: { id: string; state: string; observed?: string }[];
  };
  expect(settled.commands?.find((each) => each.id === "m-1")).toMatchObject({
    state: "observed",
    observed: "w2",
  });

  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    command: string;
    summary: string;
  }[];
  expect(history.map((change) => [change.command, change.summary])).toEqual([
    ["tab move", "Moved desk to room w2"],
  ]);
});

// Fact 13. order (world-one-object task 9.2): one order command reorders a
// host's rooms on its own connection and generation; the published snapshot,
// Town, Spaces and the CLI show the new order, a stale order is refused and
// World's history records the change. `herdr-world undo` puts the rooms back
// through World once, in every view (task 13.1).
test("order: one World command reorders a host's rooms; every view and the CLI show the new order", async () => {
  const fixture: Fixture = {
    ...twoMachines,
    rooms: { ...twoMachines.rooms, tui: ["Web", "Docs", "Ops"] },
  };
  const world = service(fixture);
  const replica = browser(world.reply);
  const orders = async () => {
    await replica.refresh();
    const reply = (await world.reply()) as {
      connections: {
        connection_id: string;
        snapshot?: { workspaces: { workspace_id: string; number?: number }[] };
      }[];
    };
    const tui = reply.connections.find((each) => each.connection_id === "tui");
    const published = [...(tui?.snapshot?.workspaces ?? [])]
      .sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
      .map((room) => room.workspace_id);
    const worldObject = readWorldObject(replica.get().connections);
    const town = projectWorldOffice(worldObject, 0)
      .rooms.filter((room) => room.workspaceRef.connectionId === "tui")
      .map((room) => room.workspaceRef.nativeId);
    const spaces = projectWorldTree(worldObject)
      .hosts.flatMap((host) => host.spaces)
      .filter((space) => space.source.connectionId === "tui")
      .map((space) => space.source.workspace.workspace_id);
    const listed = await world.cli(["ls"]);
    const cli = ["Web", "Docs", "Ops"]
      .map((label, index) => ({
        room: `w${index + 1}`,
        at: listed.indexOf(`    ${label}\n`),
      }))
      .sort((a, b) => a.at - b.at)
      .map((each) => each.room);
    return { published, town, spaces, cli };
  };
  for (const [view, order] of Object.entries(await orders()))
    expect([view, order]).toEqual([view, ["w1", "w2", "w3"]]);

  const host = { kind: "host" as const, connection_id: "tui", generation: 1 };
  // The view sends the order it shows; a stale one is refused, nothing moves.
  await expect(
    world.world.worldCommands.submit({
      id: "o-0",
      entity: host,
      field: "order",
      expected: JSON.stringify(["w2", "w1", "w3"]),
      value: JSON.stringify(["w3", "w2", "w1"]),
    }),
  ).rejects.toThrow("changed since you looked");
  expect(world.writes).toEqual([]);

  const answer = await world.world.worldCommands.submit({
    id: "o-1",
    entity: host,
    field: "order",
    expected: JSON.stringify(["w1", "w2", "w3"]),
    value: JSON.stringify(["w3", "w1", "w2"]),
  });
  expect(answer).toMatchObject({ state: "sent" });
  // It ran on that connection alone.
  expect(world.writes).toEqual(["tui workspace.move w3 0"]);
  world.snapshots.invalidate("tui");

  for (const [view, order] of Object.entries(await orders()))
    expect([view, order]).toEqual([view, ["w3", "w1", "w2"]]);
  const settled = (await world.reply()) as {
    commands?: { id: string; state: string; observed?: string }[];
  };
  expect(settled.commands?.find((each) => each.id === "o-1")).toMatchObject({
    state: "observed",
    observed: JSON.stringify(["w3", "w1", "w2"]),
  });
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    id: string;
    summary: string;
    undone_by?: string;
  }[];
  expect(history.map((change) => change.summary)).toHaveLength(1);

  // Undo (world-one-object 13.1): the inverse order, through World, on the
  // same connection; every view and the CLI show the order it replaced.
  const undo = JSON.parse(
    await world.cli(["undo", history[0]!.id, "--json"]),
  ) as { ok: boolean; result: { id: string } };
  expect(undo.ok).toBe(true);
  expect(world.writes).toEqual([
    "tui workspace.move w3 0",
    "tui workspace.move w1 0",
    "tui workspace.move w2 1",
  ]);
  world.snapshots.invalidate("tui");
  for (const [view, order] of Object.entries(await orders()))
    expect([view, order]).toEqual([view, ["w1", "w2", "w3"]]);
  const after = JSON.parse(await world.cli(["history", "--json"])).result as {
    id: string;
    summary: string;
    undone_by?: string;
  }[];
  expect(after).toHaveLength(2);
  expect(after[0]!.undone_by).toBe(undo.result.id);
  // Undone once only: a second undo is refused and moves nothing.
  expect(
    JSON.parse(await world.cli(["undo", history[0]!.id, "--json"])).ok,
  ).toBe(false);
  expect(world.writes).toHaveLength(3);
});

// Fact 16b. creation (world-one-object task 11.2): every view creates a
// room or a tab with one `world.create` on the host's own connection and
// the generation it showed. It runs on that connection alone, the reply
// names what was made there, the outcome is one history entry, and after
// the next read every view and the CLI show the new room and tab.
test("creation: one world.create makes a room and a tab on that host; every view and the CLI show them", async () => {
  const world = service({
    ...twoMachines,
    rooms: { ...twoMachines.rooms, tui: ["Web"] },
  });
  const replica = browser(world.reply);
  const create = async (params: Record<string, unknown>) => {
    const replies: Record<string, unknown>[] = [];
    const errors: string[] = [];
    await handleWorldCreate({
      id: "c",
      method: "world.create",
      params,
      requestIsCurrent: () => true,
      sendReply: (message: Record<string, unknown>) => {
        replies.push(message.result as Record<string, unknown>);
        return true;
      },
      sendError: (_context: string, error: unknown) => {
        errors.push((error as Error).message);
      },
      services: {
        connectionManager: world.connections,
        publishWorldInvalidation: (id: string) =>
          world.snapshots.invalidate(id),
        logger: { warn: () => {} },
        // World's history, as world-cli-service.ts records a runtime change.
        worldCli: {
          async recordRuntimeChange(entry: {
            command: string;
            summary: string;
            connection_id: string;
          }) {
            const id = await world.ledger.nextId("c");
            await world.ledger.update((document) => {
              document.changes.push({
                id,
                at: 1,
                actor: {
                  label: "World",
                  verified: false,
                  connection_id: entry.connection_id,
                },
                command: entry.command,
                summary: entry.summary,
                undo: null,
              });
            });
            return id;
          },
        },
      },
    } as never);
    return { reply: replies[0], error: errors[0] };
  };
  const seen = async () => {
    await replica.refresh();
    const worldObject = readWorldObject(replica.get().connections);
    const town = projectWorldOffice(worldObject, 0)
      .rooms.filter((room) => room.workspaceRef.connectionId === "tui")
      .map((room) => [
        room.displayLabel,
        room.desks.map((desk) => desk.tabRef.nativeId).sort(),
      ]);
    const spaces = projectWorldTree(worldObject)
      .hosts.flatMap((host) => host.spaces)
      .filter((space) => space.source.connectionId === "tui")
      .map((space) => [
        space.source.workspace.label,
        [...new Set(space.children.map((leaf) => leaf.tabId))].sort(),
      ]);
    return { town, spaces };
  };
  for (const [view, rooms] of Object.entries(await seen()))
    expect([view, rooms]).toEqual([view, [["Web", ["w1:t1"]]]]);

  // A changed generation is refused before anything is made or recorded.
  expect(
    (
      await create({
        connection_id: "tui",
        connection_generation: 2,
        kind: "room",
        label: "Ops",
      })
    ).error,
  ).toContain("generation changed");
  expect(world.writes).toEqual([]);
  expect(world.ledger.get().changes).toEqual([]);

  const room = await create({
    connection_id: "tui",
    connection_generation: 1,
    kind: "room",
    label: "Ops",
  });
  expect(room.error).toBeUndefined();
  expect(room.reply?.created).toEqual({
    connection_id: "tui",
    connection_generation: 1,
    workspace_id: "w2",
    tab_id: "w2:t1",
    pane_id: "w2:p1",
    terminal_id: "tui-w2",
  });
  const tab = await create({
    connection_id: "tui",
    connection_generation: 1,
    kind: "tab",
    workspace_id: "w2",
    numbered_label: true,
  });
  expect(tab.error).toBeUndefined();
  expect(tab.reply?.created).toMatchObject({
    connection_id: "tui",
    tab_id: "w2:t2",
    terminal_id: "tui-w2:t2",
  });
  // Both ran on that connection alone; the tab is named for its number.
  expect(world.writes).toEqual([
    "tui workspace.create Ops",
    "tui tab.create w2",
    "tui tab.rename Tab 2",
  ]);

  for (const [view, rooms] of Object.entries(await seen()))
    expect([view, rooms]).toEqual([
      view,
      [
        ["Web", ["w1:t1"]],
        ["Ops", ["w2:t1", "w2:t2"]],
      ],
    ]);
  const listed = await world.cli(["ls"]);
  expect(listed).toContain("    Ops\n");
  expect(listed).toContain("      Tab 2\n");
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
  }[];
  expect(history.map((change) => change.summary).sort()).toEqual([
    "Created a tab",
    "Created room “Ops”",
  ]);
});

// World's action route (world-one-object 14.1): a view closes a room only
// through World. The browser's own `workspace.close` is refused; its
// `world.act` runs on the room's connection and the generation it showed,
// is World's history, and every view and the CLI stop showing the room.
test("actions: one world.act closes a room on its own host; every view and the CLI stop showing it", async () => {
  const world = service({
    ...twoMachines,
    rooms: { ...twoMachines.rooms, tui: ["Web", "Ops"] },
  });
  const replica = browser(world.reply);
  const ws = {} as never;
  const replies: Record<string, any>[] = [];
  const dispatch = createRpcDispatcher(
    {
      clients: new Set([ws]),
      snapshotAdmission: { acknowledge: () => false },
      connectionManager: world.connections,
      safeSend: (_ws: unknown, payload: string) => {
        replies.push(JSON.parse(payload));
        return true;
      },
      markRpcError: () => {},
      publishWorldInvalidation: (id: string) => world.snapshots.invalidate(id),
      logger: { warn: () => {} },
      worldCli: {
        async recordRuntimeChange(entry: {
          command: string;
          summary: string;
          connection_id: string;
        }) {
          const id = await world.ledger.nextId("c");
          await world.ledger.update((document) => {
            document.changes.push({
              id,
              at: 1,
              actor: {
                label: "World",
                verified: false,
                connection_id: entry.connection_id,
              },
              command: entry.command,
              summary: entry.summary,
              undo: null,
            });
          });
          return id;
        },
      },
    } as never,
    createLegacyRoutingLogger({ log: () => {} }),
  );
  const send = async (
    method: string,
    params: Record<string, unknown>,
    generation = 1,
  ) => {
    await dispatch(
      ws,
      JSON.stringify({
        id: "a",
        method,
        params,
        connection_id: "tui",
        connection_generation: generation,
      }),
    );
    // History is written after the reply; let it land.
    await world.ledger.update(() => {});
    return replies.at(-1)!;
  };
  const seen = async () => {
    await replica.refresh();
    const worldObject = readWorldObject(replica.get().connections);
    return {
      town: projectWorldOffice(worldObject, 0)
        .rooms.filter((room) => room.workspaceRef.connectionId === "tui")
        .map((room) => room.displayLabel),
      spaces: projectWorldTree(worldObject)
        .hosts.flatMap((host) => host.spaces)
        .filter((space) => space.source.connectionId === "tui")
        .map((space) => space.source.workspace.label),
    };
  };
  for (const [view, rooms] of Object.entries(await seen()))
    expect([view, rooms]).toEqual([view, ["Web", "Ops"]]);

  // The runtime verb itself is closed to the browser, and a changed
  // generation is refused; neither closes anything or records anything.
  expect((await send("workspace.close", { workspace_id: "w2" })).error).toEqual(
    { message: "actor is denied this verb" },
  );
  expect(
    (
      await send(
        "world.act",
        worldAct("workspace.close", { workspace_id: "w2" }),
        2,
      )
    ).error?.message,
  ).toContain("generation changed");
  expect(world.writes).toEqual([]);
  expect(world.ledger.get().changes).toEqual([]);

  const closed = await send(
    "world.act",
    worldAct("workspace.close", { workspace_id: "w2" }),
  );
  expect(closed.error).toBeUndefined();
  expect(world.writes).toEqual(["tui workspace.close w2"]);
  for (const [view, rooms] of Object.entries(await seen()))
    expect([view, rooms]).toEqual([view, ["Web"]]);
  const listed = await world.cli(["ls"]);
  expect(listed).toContain("    Web\n");
  expect(listed).not.toContain("    Ops\n");
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
  }[];
  expect(history.map((change) => change.summary)).toEqual([
    "Ran workspace close",
  ]);
});

// Fact 17. history (world-one-object task 13.2): the History panel reads
// the same entries `herdr-world history` prints, newest first, with why an
// entry cannot be undone; its Undo goes through World like the CLI's, so
// every view and the CLI show the order put back; old history goes only
// when the user clears it.
test("history: the History panel shows the CLI's entries, undoes through World and clears only at the user's choice", async () => {
  const fixture: Fixture = {
    ...twoMachines,
    rooms: { ...twoMachines.rooms, tui: ["Web", "Docs", "Ops"] },
  };
  const world = service(fixture);
  const replica = browser(world.reply);
  const order = async () => {
    await replica.refresh();
    return projectWorldTree(readWorldObject(replica.get().connections))
      .hosts.flatMap((host) => host.spaces)
      .filter((space) => space.source.connectionId === "tui")
      .map((space) => space.source.workspace.workspace_id);
  };
  expect(await order()).toEqual(["w1", "w2", "w3"]);
  const host = { kind: "host" as const, connection_id: "tui", generation: 1 };
  await world.world.worldCommands.submit({
    id: "o-1",
    entity: host,
    field: "order",
    expected: JSON.stringify(["w1", "w2", "w3"]),
    value: JSON.stringify(["w3", "w1", "w2"]),
  });
  world.snapshots.invalidate("tui");
  expect(await order()).toEqual(["w3", "w1", "w2"]);
  await world.reply();

  const cli = () =>
    world.cli(["history", "--json"]).then(
      (out) =>
        JSON.parse(out).result as {
          id: string;
          summary: string;
          undone_by?: string;
        }[],
    );
  const listed = await cli();
  const panel = world.page.history();
  expect(panel.total).toBe(listed.length);
  expect(panel.entries.map((entry) => [entry.id, entry.summary])).toEqual(
    [...listed].reverse().map((change) => [change.id, change.summary]),
  );
  expect(panel.entries[0]).toMatchObject({ by: "World", refusal: null });

  // Undo from the panel: World's inverse command on the same connection.
  await world.page.undo(panel.entries[0]!.id);
  expect(world.writes.slice(1)).toEqual([
    "tui workspace.move w1 0",
    "tui workspace.move w2 1",
  ]);
  world.snapshots.invalidate("tui");
  expect(await order()).toEqual(["w1", "w2", "w3"]);
  await world.reply();
  const after = world.page.history();
  expect(after.entries.map((entry) => entry.id)).toEqual(
    [...(await cli())].reverse().map((change) => change.id),
  );
  const undone = after.entries.find(
    (entry) => entry.id === panel.entries[0]!.id,
  )!;
  expect(undone.undone_by).toBe(after.entries[0]!.id);
  expect(undone.refusal).toContain("was already undone");
  // A second undo is refused, from the panel as from the CLI.
  await expect(world.page.undo(undone.id)).rejects.toThrow("already undone");
  expect(world.writes).toHaveLength(3);

  // World never trims; the user clears what is older than they choose.
  expect((await world.page.clear(1)).removed).toBe(0);
  expect(world.page.history().total).toBe(2);
  world.advance(2 * 24 * 60 * 60 * 1000);
  expect((await world.page.clear(1)).removed).toBe(2);
  expect(world.page.history()).toEqual({ total: 0, entries: [] });
  expect(await cli()).toEqual([]);
  await expect(world.page.clear(3)).rejects.toThrow("older than");
  // Clearing history changes no view.
  expect(await order()).toEqual(["w1", "w2", "w3"]);
  expect(world.writes).toHaveLength(3);
});

// Fact 14. agent order (world-one-object task 9.2): Spaces' manual agent
// order is World's own setting; one setting command changes it, every
// browser's Spaces and `herdr-world ls --json` show it, and an order based
// on one that has changed since is refused and recorded nowhere.
// `herdr-world undo` restores the order before it through a setting command;
// a change with no earlier value is refused (task 13.1).
test("agent order: one World command reorders Spaces' agents; every browser and the CLI show it", async () => {
  const fixture: Fixture = {
    ...twoMachines,
    rooms: { ...twoMachines.rooms, tui: ["Web", "Docs", "Ops"] },
  };
  const world = service(fixture);
  const first = browser(world.reply);
  await first.refresh();
  const panes =
    first.get().connections.find((each) => each.connectionId === "tui")
      ?.snapshot?.panes ?? [];
  const ids = panes.map((pane) => pane.pane_id);
  expect(ids.length).toBeGreaterThan(1);
  /** Spaces' manual order for the connection, as WorkspaceTree draws it. */
  const spaces = (replica: ReturnType<typeof browser>) =>
    sortAgentPanes(
      panes,
      agentOrderOf(
        parseAgentOrderSetting(replica.get().uiSettings?.ui.agentOrder),
        "tui",
      ),
      "manual",
    ).map((pane) => pane.pane_id);
  const listed = async () =>
    (
      JSON.parse(await world.cli(["ls", "--json"])).result.connections as {
        connection_id: string;
        agent_order?: string[];
      }[]
    ).find((each) => each.connection_id === "tui")?.agent_order;
  expect(spaces(first)).toEqual(ids);
  expect(await listed()).toBeUndefined();

  const reversed = [...ids].reverse();
  const record = await world.world.settingCommands.submit({
    id: "ord-1",
    entity: { kind: "setting", key: "agentOrder" },
    field: "value",
    expected: null,
    value: reversed.map((id) => `tui/${id}`),
  });
  expect(record).toMatchObject({ state: "stored", before: null });
  // A second browser opens after the change; the first follows the notice.
  const second = browser(world.reply);
  await Promise.all([first.refresh(), second.refresh()]);
  expect(spaces(first)).toEqual(reversed);
  expect(spaces(second)).toEqual(reversed);
  expect((await world.reply()).ui_settings).toMatchObject({
    ui: { agentOrder: reversed.map((id) => `tui/${id}`) },
  });
  expect(await listed()).toEqual(reversed);

  // An order based on the one shown before is refused; nothing changes.
  const stale = await world.world.settingCommands.submit({
    id: "ord-2",
    entity: { kind: "setting", key: "agentOrder" },
    field: "value",
    expected: null,
    value: ids.map((id) => `tui/${id}`),
  });
  expect(stale).toMatchObject({
    state: "failed",
    detail: "The agent order changed since you looked; look again.",
  });
  await first.refresh();
  expect(spaces(first)).toEqual(reversed);
  expect(await listed()).toEqual(reversed);
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
  }[];
  expect(history.map((change) => change.summary)).toEqual([
    `Agent order (${ids.length} agents)`,
  ]);

  // Undo (world-one-object 13.1): a second order is undone through World's
  // setting command, back to the order it replaced, in every browser.
  const rotated = [...reversed.slice(1), reversed[0]!];
  await world.world.settingCommands.submit({
    id: "ord-3",
    entity: { kind: "setting", key: "agentOrder" },
    field: "value",
    expected: reversed.map((id) => `tui/${id}`),
    value: rotated.map((id) => `tui/${id}`),
  });
  await first.refresh();
  expect(spaces(first)).toEqual(rotated);
  const changes = JSON.parse(await world.cli(["history", "--json"])).result as {
    id: string;
  }[];
  const undo = JSON.parse(
    await world.cli(["undo", changes[1]!.id, "--json"]),
  ) as { ok: boolean; result: { id: string; actor: { label: string } } };
  expect(undo.ok).toBe(true);
  expect(undo.result.actor.label).not.toBe("World");
  await Promise.all([first.refresh(), second.refresh()]);
  expect(spaces(first)).toEqual(reversed);
  expect(spaces(second)).toEqual(reversed);
  expect(await listed()).toEqual(reversed);
  // The first order replaced none: there is nothing to go back to.
  expect(
    JSON.parse(await world.cli(["undo", changes[0]!.id, "--json"])),
  ).toMatchObject({ ok: false });
  await first.refresh();
  expect(spaces(first)).toEqual(reversed);
  // Topology itself was never written: the order is World's own fact.
  expect(world.writes).toEqual([]);
});

// Network access (world-easy-sign-in): "Let devices on my network connect" is
// World's own fact, kept in the sign-in store. World publishes it once as
// `network_access`; one setting command turns it on or off, opening or
// closing the network listeners, and every browser's switch shows the
// result. It is recorded in the history, and `herdr-world undo` refuses it:
// opening World to the network is chosen only in a signed-in browser.
test("network access: one World command opens World to the network; every browser and the history show it", async () => {
  const signIns = createSignIns({
    clock: { now: () => 1_900_000_000_000 },
    storage: memorySignInStorage(),
    secretId: "cross-view",
  });
  const listening: string[] = [];
  const listeners = createNetworkListeners({
    offered: true,
    addresses: () => ["192.0.2.20"],
    open: (address) => {
      listening.push(address);
      return { stop: () => listening.splice(listening.indexOf(address), 1) };
    },
    log: () => {},
  });
  const access = createNetworkAccess({
    config: { host: "127.0.0.1" },
    signIns,
    listeners: () => listeners,
  });
  const world = service(
    sharedSocket,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    access,
  );
  const first = browser(world.reply);
  const second = browser(world.reply);
  await Promise.all([first.refresh(), second.refresh()]);
  const shown = (replica: ReturnType<typeof browser>) =>
    replica.get().networkAccess;
  expect(shown(first)).toEqual({ offered: true, on: false });
  expect(shown(second)).toEqual({ offered: true, on: false });

  // The browser's command, as world.command receives it.
  const on = await world.world.settingCommands.submit(
    parseSettingCommand({
      id: "net-1",
      entity: { kind: "setting", key: "networkAccess" },
      field: "value",
      expected: false,
      value: true,
    })!,
  );
  expect(on).toMatchObject({ state: "stored", before: false, observed: true });
  await Promise.all([first.refresh(), second.refresh()]);
  expect(shown(first)).toEqual({ offered: true, on: true });
  expect(shown(second)).toEqual({ offered: true, on: true });
  expect(listening).toEqual(["192.0.2.20"]);
  expect(signIns.network()).toBe(true);

  const history = async () =>
    JSON.parse(await world.cli(["history", "--json"])).result as {
      id: string;
      summary: string;
    }[];
  expect((await history()).map((change) => change.summary)).toEqual([
    "Let devices on my network connect on",
  ]);
  // Undo from the CLI is refused; the switch stays on everywhere.
  expect(
    JSON.parse(await world.cli(["undo", (await history())[0]!.id, "--json"])),
  ).toMatchObject({ ok: false });
  await first.refresh();
  expect(shown(first)).toEqual({ offered: true, on: true });
  expect(listening).toEqual(["192.0.2.20"]);

  // Off closes the listeners; both browsers follow.
  const off = await world.world.settingCommands.submit(
    parseSettingCommand({
      id: "net-2",
      entity: { kind: "setting", key: "networkAccess" },
      field: "value",
      expected: true,
      value: false,
    })!,
  );
  expect(off).toMatchObject({ state: "stored", before: true, observed: false });
  await Promise.all([first.refresh(), second.refresh()]);
  expect(shown(first)).toEqual({ offered: true, on: false });
  expect(shown(second)).toEqual({ offered: true, on: false });
  expect(listening).toEqual([]);
  expect((await history()).map((change) => change.summary)).toEqual([
    "Let devices on my network connect on",
    "Let devices on my network connect off",
  ]);
  // Runtime topology was never written: the switch is World's own fact.
  expect(world.writes).toEqual([]);
});

// The vault (world-vault): where World keeps every secret is World's own fact.
// World publishes its status once as `vault` (the key's place and the
// secrets' names, never values); every browser's Vault tab shows that one
// value. A write by the service is published at once; a write by another
// World process (the CLI rotating the sign-in recovery key) is seen on the
// watch's next look, and every browser follows.
test("vault: every browser shows the one published vault, after the service's write and another process's", async () => {
  const root = mkdtempSync(join(tmpdir(), "world-cross-view-vault-"));
  try {
    const path = join(root, "vault.json");
    const older = join(root, "source-secrets.json");
    const timers: (() => void)[] = [];
    const late: { world?: ReturnType<typeof service> } = {};
    const watch = new VaultWatch({
      scheduler: {
        schedule(callback) {
          timers.push(callback);
          return {
            cancel: () => void timers.splice(timers.indexOf(callback), 1),
          };
        },
      },
      watching: () => true,
      vault: openVault({ path, keyStore: null }),
      path,
      files: [path, join(root, "vault.key"), older],
      publish: () => late.world?.world.publishWorld(),
    });
    const world = service(
      sharedSocket,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      watch,
    );
    late.world = world;
    watch.reconcile();
    const fire = () => {
      for (const timer of timers.splice(0)) timer();
    };
    const first = browser(world.reply);
    const second = browser(world.reply);
    await Promise.all([first.refresh(), second.refresh()]);
    const shown = (replica: ReturnType<typeof browser>) => {
      const vault = replica.get().vault;
      return (
        vault && {
          backend: vault.backend,
          state: vault.state,
          secrets: vault.secrets.map((secret) => secret.name),
          ...(vault.notMoved ? { notMoved: vault.notMoved } : {}),
        }
      );
    };
    expect(shown(first)).toEqual({
      backend: "file",
      state: undefined,
      secrets: [],
    });
    expect(shown(second)).toEqual(shown(first));
    // A look that finds nothing changed publishes nothing.
    const quiet = first.get().revision;
    fire();
    await first.refresh();
    expect(first.get().revision).toBe(quiet);

    // The service saves a Jira token: published at once, without a look.
    openVault({ path, keyStore: null }).set("jira.token", "synthetic-token");
    fire();
    await Promise.all([first.refresh(), second.refresh()]);
    expect(first.get().revision).toBeGreaterThan(quiet);
    expect(shown(first)?.secrets).toEqual(["jira.token"]);
    expect(shown(second)).toEqual(shown(first));

    // Another World process writes; the next look sees the changed files.
    const cli = Bun.spawnSync([
      process.execPath,
      "-e",
      `import { openVault } from ${JSON.stringify(join(import.meta.dir, "../vault/vault.ts"))};
       openVault({ path: process.argv[1], keyStore: null }).set("login.token", "a".repeat(64));`,
      path,
    ]);
    expect(cli.stderr.toString()).toBe("");
    expect(cli.exitCode).toBe(0);
    const saved = first.get().revision;
    fire();
    await Promise.all([first.refresh(), second.refresh()]);
    expect(first.get().revision).toBeGreaterThan(saved);
    expect(shown(first)?.secrets).toEqual(["jira.token", "login.token"]);
    expect(shown(second)).toEqual(shown(first));
    // Names only: no view is ever given a secret's value.
    expect(JSON.stringify(first.get().vault)).not.toContain("synthetic-token");
    expect(JSON.stringify(first.get().vault)).not.toContain("a".repeat(64));

    // An older file World can't read: every view names it, never its text.
    writeFileSync(older, '{"token": "synthetic-damaged');
    openVault({
      path,
      keyStore: null,
      legacy: {
        "jira.token": {
          read: () => JSON.parse(readFileSync(older, "utf8")).token,
          remove: () => rmSync(older, { force: true }),
        },
      },
    }).migrate();
    const damaged = first.get().revision;
    fire();
    await Promise.all([first.refresh(), second.refresh()]);
    expect(first.get().revision).toBeGreaterThan(damaged);
    expect(shown(first)?.notMoved).toEqual(["Jira API token"]);
    expect(shown(second)).toEqual(shown(first));
    expect(JSON.stringify(first.get().vault)).not.toContain(
      "synthetic-damaged",
    );
    // Runtime topology was never written: the vault is World's own fact.
    expect(world.writes).toEqual([]);
    watch.stop();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * Each agent's status, by `connection/pane`, as each surface shows it: the
 * published reply, Town, Board, Spaces, Desk and `herdr-world ls --json`.
 */
async function statusesInEveryView(
  world: ReturnType<typeof service>,
  replica: ReturnType<typeof browser>,
) {
  const reply = (await world.reply()) as {
    connections: {
      connection_id: string;
      stale: boolean;
      snapshot?: {
        panes: { pane_id: string; agent?: string; status?: unknown }[];
      };
    }[];
  };
  const published: Record<string, string> = {};
  for (const connection of reply.connections)
    for (const pane of connection.snapshot?.panes ?? [])
      if (pane.agent)
        published[`${connection.connection_id}/${pane.pane_id}`] =
          publishedStatus(pane.status, connection.stale);

  const worldObject = readWorldObject(replica.get().connections);
  const leaves = worldObject.hosts.flatMap((host) =>
    host.spaces.flatMap((space) => space.children),
  );
  const keyOf = (leaf: (typeof leaves)[number]) =>
    `${leaf.connectionId}/${leaf.nativeId}`;
  const agents = leaves.filter((leaf) => leaf.kind === "agent");

  const office = projectWorldOffice(worldObject, 0);
  const town: Record<string, string> = {};
  for (const agent of [
    ...office.rooms.flatMap((room) => room.roomAgents),
    ...office.receptions.flatMap((reception) => reception.waitingAgents),
    ...office.barAgents,
  ])
    town[keyOf(leaves.find((leaf) => leaf.id === agent.nodeId)!)] =
      agent.semanticStatus;

  const board: Record<string, string> = {};
  for (const tab of projectBoard(worldObject).tabs)
    for (const pane of tab.panes)
      if (pane.isAgent) board[keyOf(pane.leaf)] = pane.status;

  const spaces: Record<string, string> = {};
  for (const host of projectWorldTree(worldObject).hosts)
    for (const space of host.spaces)
      for (const leaf of space.children)
        if (leaf.kind === "agent") spaces[keyOf(leaf)] = leaf.status;

  const desk = Object.fromEntries(
    agents.map((leaf) => [keyOf(leaf), leaf.status]),
  );

  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    groups: {
      runtimes: {
        connection_id: string;
        workspaces?: {
          tabs?: {
            panes: { pane_id: string; agent?: string; status: string }[];
          }[];
        }[];
      }[];
    }[];
  };
  const cli: Record<string, string> = {};
  for (const group of listed.groups)
    for (const runtime of group.runtimes)
      for (const room of runtime.workspaces ?? [])
        for (const tab of room.tabs ?? [])
          for (const pane of tab.panes)
            if (pane.agent)
              cli[`${runtime.connection_id}/${pane.pane_id}`] = pane.status;
  // Chat's Now bar and the Inspector's pane map read each pane's status
  // from its connection's published rows (publishedRows.ts).
  const connections = replica.get().connections;
  const chat: Record<string, string> = {};
  for (const host of connections)
    for (const pane of host.snapshot?.panes ?? [])
      if (pane.agent)
        chat[`${host.connectionId}/${pane.pane_id}`] = publishedPaneStatus(
          publishedHost(connections, host.connectionId),
          pane,
        );
  return { published, town, board, spaces, desk, chat, cli };
}

// Fact 5. status (world-one-object task 7.1): the service maps each
// runtime's status word once; every view and the CLI show that status, and
// an agent on a host World can no longer read is `unknown` everywhere.
test("status: one snapshot shows the same status in every view and the CLI, and a stale host's agents are unknown", async () => {
  const world = service({
    ...twoMachines,
    // Each runtime's own words, in its own case.
    statuses: { tui: "busy", core: "ERROR", box: "completed" },
  });
  const replica = browser(world.reply);
  await replica.refresh();
  const agree = async (want: Record<string, string>) => {
    await replica.refresh();
    const seen = await statusesInEveryView(world, replica);
    for (const [view, statuses] of Object.entries(seen))
      expect([view, statuses]).toEqual([view, want]);
  };
  await agree({
    "tui/w1:p1": "working",
    "core/w1:p1": "blocked",
    "box/w1:p1": "done",
  });

  // core stops answering: its cached agent is shown, as `unknown`.
  world.offline("core");
  await agree({
    "tui/w1:p1": "working",
    "core/w1:p1": "unknown",
    "box/w1:p1": "done",
  });
  const reply = (await world.reply()) as {
    connections: { connection_id: string; stale: boolean }[];
  };
  expect(
    reply.connections.find((each) => each.connection_id === "core")?.stale,
  ).toBe(true);

  // It answers again: its own status is back in every view.
  world.reconnect("core", 2);
  await agree({
    "tui/w1:p1": "working",
    "core/w1:p1": "blocked",
    "box/w1:p1": "done",
  });
});

/** Each view's words for every task run it shows, and the CLI's. */
async function taskRunsInEveryView(
  world: ReturnType<typeof service>,
  replica: ReturnType<typeof browser>,
) {
  await replica.refresh();
  const connections = replica.get().connections;
  const worldObject = readWorldObject(connections);
  // Every badge reads the run from the connection's published rows.
  const words = (connectionId: string, paneId: string) =>
    publishedTaskRun(publishedHost(connections, connectionId), paneId)?.text;
  const town: Record<string, string> = {};
  for (const room of projectWorldOffice(worldObject, 0).rooms)
    for (const desk of room.desks)
      for (const device of desk.paneDevices) {
        const text = words(
          device.paneRef.connectionId,
          device.paneRef.nativeId,
        );
        if (text)
          town[`${device.paneRef.connectionId}/${device.paneRef.nativeId}`] =
            text;
      }
  const board: Record<string, string> = {};
  for (const tab of projectBoard(worldObject).tabs)
    for (const pane of tab.panes)
      if (pane.leaf.taskRun)
        board[`${pane.leaf.connectionId}/${pane.leaf.nativeId}`] = words(
          pane.leaf.connectionId,
          pane.leaf.nativeId,
        )!;
  const desk: Record<string, string> = {};
  for (const leaf of worldObject.leaves)
    if (leaf.taskRun)
      desk[`${leaf.connectionId}/${leaf.nativeId}`] = words(
        leaf.connectionId,
        leaf.nativeId,
      )!;
  // Desk's lane for each run, from World's published finished set.
  const deskLanes: Record<string, string> = {};
  const lanes = partitionTaskRuns(worldObject, replica.get().finished);
  for (const [lane, leaves] of Object.entries(lanes))
    for (const leaf of leaves)
      deskLanes[`${leaf.connectionId}/${leaf.nativeId}`] = lane;
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    groups: {
      runtimes: {
        connection_id: string;
        workspaces?: {
          tabs?: {
            panes: { pane_id: string; task_run?: string; finished?: true }[];
          }[];
        }[];
      }[];
    }[];
  };
  const cli: Record<string, string> = {};
  const cliFinished: string[] = [];
  for (const group of listed.groups)
    for (const runtime of group.runtimes)
      for (const room of runtime.workspaces ?? [])
        for (const tab of room.tabs ?? [])
          for (const pane of tab.panes) {
            const key = `${runtime.connection_id}/${pane.pane_id}`;
            if (pane.task_run) cli[key] = pane.task_run;
            if (pane.finished) cliFinished.push(key);
          }
  const reply = (await world.reply()) as {
    finished?: {
      entries: { connection_id: string; pane_id: string; task?: true }[];
    };
  };
  const finished = (reply.finished?.entries ?? [])
    .filter((entry) => entry.task)
    .map((entry) => `${entry.connection_id}/${entry.pane_id}`);
  return { town, board, desk, deskLanes, cli, finished, cliFinished };
}

// Project tasks (openspec project-tasks): a run is a fact of its terminal,
// derived from the tokens its wrapper reported (labels on herdr-core), and
// published once. Town's desk, Board's card, Desk and the CLI say the same
// words; a failed run is finished, never Needs you; a host World lost
// contact with shows the run as unknown everywhere.
test("task runs: one published run per terminal reads alike in Town, Board, Desk and the CLI; lost contact is unknown", async () => {
  const run = (exit?: string) => ({
    world_task: "test",
    world_task_from: "package.json",
    world_task_at: "100",
    ...(exit === undefined
      ? {}
      : { world_task_exit: exit, world_task_secs: "3" }),
  });
  const world = service({
    ...twoMachines,
    taskRuns: { tui: run(), core: run("0"), box: run("1") },
  });
  const replica = browser(world.reply);
  const want = (box: string) => ({
    "tui/w1:p3": "test: running",
    "core/w1:p3": "test: passed in 3 s",
    "box/w1:p3": box,
  });
  const failed = "test: failed (exit 1) after 3 s";
  const seen = await taskRunsInEveryView(world, replica);
  for (const view of ["town", "board", "desk", "cli"] as const)
    expect([view, seen[view]]).toEqual([view, want(failed)]);
  expect(seen.finished).toEqual(["box/w1:p3"]);
  // Desk: the failed run is to review, the running one in flight.
  expect(seen.deskLanes).toEqual({
    "tui/w1:p3": "working",
    "core/w1:p3": "ended",
    "box/w1:p3": "review",
  });
  expect(seen.cliFinished).toContain("box/w1:p3");
  expect(seen.cliFinished).not.toContain("core/w1:p3");

  // World loses the box: its run is unknown in every view and leaves the
  // finished set; the others are unchanged.
  world.offline("box");
  const lost = await taskRunsInEveryView(world, replica);
  for (const view of ["town", "board", "desk", "cli"] as const)
    expect([view, lost[view]]).toEqual([
      view,
      want("test: unknown, World lost contact"),
    ]);
  expect(lost.finished).toEqual([]);
  expect(lost.deskLanes["box/w1:p3"]).toBe("ended");

  // Back again, and Run again starts it: running everywhere, not finished.
  world.reconnect("box", 2);
  world.taskRun("box", run());
  const again = await taskRunsInEveryView(world, replica);
  for (const view of ["town", "board", "desk", "cli"] as const)
    expect([view, again[view]]).toEqual([view, want("test: running")]);
  expect(again.finished).toEqual([]);
  expect(again.deskLanes["box/w1:p3"]).toBe("working");
});

// A stale host's agents (#1710): Spaces' store shows World's rows with its
// stale rule (store/refresh.ts) and World's object carries the same status on
// each leaf's pane row (the navigator's tree reads it), so tab rows, tab chips,
// an open agent menu, notifications, Chat and the command box read what Town
// reads, never the runtime's last word, and going stale never reads as a
// finished task.
test("status: a stale host's working agent reads the same in Town, Spaces' tab rows and navigator, its agent menu, notifications, Chat and the command box", async () => {
  const world = service({
    ...twoMachines,
    statuses: { tui: "busy", core: "busy", box: "busy" },
  });
  const replica = browser(world.reply);
  const tracker = new TaskCompletionTracker();
  const finished: string[] = [];
  // An agent menu opened while every agent works keeps the rows it opened on
  // (WorkspaceTree's agentMenu state).
  const menuRows = new Map<string, Pane>();
  const seen = async () => {
    await replica.refresh();
    const { town } = await statusesInEveryView(world, replica);
    const connections = replica.get().connections;
    const views: Record<string, Record<string, string>> = {
      town,
      rows: {},
      chips: {},
      navigatorRows: {},
      navigatorChips: {},
      menu: {},
      notifications: {},
      chat: {},
      command: {},
    };
    // The navigator's tree (WorldNavigator) hands WorkspaceTree each leaf's
    // pane row from World's object, not the store's rows.
    for (const host of projectWorldTree(
      readWorldObject(replica.get().connections),
    ).hosts) {
      const key = (paneId: string) => `${host.source.connectionId}/${paneId}`;
      const panes = host.spaces.flatMap(({ children }) =>
        children.map((leaf) => leaf.pane),
      );
      const agents = panes.filter((pane) => pane.agent);
      for (const pane of agents)
        views.navigatorRows![key(pane.pane_id)] = publishedStatus(pane.status);
      const tabs = host.spaces.flatMap(({ source }) => source.tabs);
      for (const chips of workspaceTabChips(tabs, panes).values())
        for (const chip of chips)
          if (agents.some((pane) => pane.pane_id === chip.paneId))
            views.navigatorChips![key(chip.paneId!)] = chip.status;
    }
    for (const host of connections) {
      const snapshot = host.snapshot;
      if (!snapshot) continue;
      const key = (paneId: string) => `${host.connectionId}/${paneId}`;
      // The rows Spaces' store holds for this host.
      const panes = publishedPanes(snapshot.panes, host.stale);
      const agents = panes.filter((pane) => pane.agent);
      for (const pane of agents) {
        // The tab row (WorkspaceAgentRows) shows its row's status.
        views.rows![key(pane.pane_id)] = publishedStatus(pane.status);
        if (!menuRows.has(key(pane.pane_id)))
          menuRows.set(key(pane.pane_id), pane);
        // The open menu reads World's current status for its retained row.
        views.menu![key(pane.pane_id)] = publishedPaneStatus(
          publishedHost(connections, host.connectionId),
          menuRows.get(key(pane.pane_id))!,
        );
        views.chat![key(pane.pane_id)] = publishedPaneStatus(
          publishedHost(connections, host.connectionId),
          pane,
        );
      }
      for (const chips of workspaceTabChips(snapshot.tabs, panes).values())
        for (const chip of chips)
          if (agents.some((pane) => pane.pane_id === chip.paneId))
            views.chips![key(chip.paneId!)] = chip.status;
      const done = tracker.update(host.connectionId, panes);
      finished.push(...done.map((pane) => key(pane.pane_id)));
      for (const pane of agents)
        views.notifications![key(pane.pane_id)] = publishedStatus(pane.status);
      for (const entry of paneJumpEntries({
        panes,
        recentPaneIds: panes.map((pane) => pane.pane_id),
        tabs: snapshot.tabs,
        workspaces: snapshot.workspaces,
      }))
        if (entry.agent) views.command![key(entry.paneId)] = entry.agentStatus!;
    }
    return views;
  };
  const agree = async (want: Record<string, string>) => {
    for (const [view, statuses] of Object.entries(await seen()))
      expect([view, statuses]).toEqual([view, want]);
  };
  await agree({
    "tui/w1:p1": "working",
    "core/w1:p1": "working",
    "box/w1:p1": "working",
  });

  // The Herdr TUI host stops answering while its agent works: World shows
  // its cached rows, which still carry `working`; every view reads unknown.
  world.offline("tui");
  await agree({
    "tui/w1:p1": "unknown",
    "core/w1:p1": "working",
    "box/w1:p1": "working",
  });
  const reply = (await world.reply()) as {
    connections: {
      connection_id: string;
      stale: boolean;
      snapshot?: { panes: { agent?: string; status?: string }[] };
    }[];
  };
  const tui = reply.connections.find((each) => each.connection_id === "tui");
  expect(tui?.stale).toBe(true);
  expect(tui?.snapshot?.panes.find((pane) => pane.agent)?.status).toBe(
    "working",
  );
  // Going stale is not a finished task.
  expect(finished).toEqual([]);

  // It answers again, still working: nothing finished.
  world.reconnect("tui", 2);
  await agree({
    "tui/w1:p1": "working",
    "core/w1:p1": "working",
    "box/w1:p1": "working",
  });
  expect(finished).toEqual([]);
  // Its agent finishes: one notification, read from World's status. Not
  // reviewed yet, it is done (#1928).
  world.status("tui", "idle");
  await agree({
    "tui/w1:p1": "done",
    "core/w1:p1": "working",
    "box/w1:p1": "working",
  });
  expect(finished).toEqual(["tui/w1:p1"]);
});

// Spaces on the replica (world-one-object task 10.1): World reads each
// Herdr TUI host's navigation facts and the geometry of its active tabs
// once and publishes them; every browser's replica (which Spaces shows)
// reads the same values, and no browser reads the runtime. Activity alone
// reuses the geometry; a runtime event reads it again.
test("spaces: World publishes navigation and geometry once; every browser reads the same", async () => {
  const world = service({ ...twoMachines, hostRead: true });
  const replicas = [browser(world.reply), browser(world.reply)];
  const published = () =>
    replicas.map((replica) =>
      Object.fromEntries(
        replica.get().connections.map((host) => [
          host.connectionId,
          {
            navigation: host.snapshot?.navigation ?? null,
            layouts: (host.snapshot?.layouts ?? []).map(
              (layout) => `${layout.tab_id} ${layout.area.width}`,
            ),
          },
        ]),
      ),
    );
  const tuiHost = (id: string) => ({
    navigation: {
      mode: "browser-local" as const,
      tabMoveSupported: true,
      endpointAvailability: { [`${id}-w1`]: { methods: ["attach"] } },
    },
    layouts: ["w1:t1 80"],
  });
  const want = {
    tui: tuiHost("tui"),
    box: tuiHost("box"),
    // herdr-core publishes its own facts; it has no Herdr navigation.
    core: { navigation: null, layouts: [] as string[] },
  };
  for (const replica of replicas) await replica.refresh();
  expect(published()).toEqual([want, want]);
  // One read per host served both browsers.
  expect([...world.layoutReads].sort()).toEqual(["box w1:p1", "tui w1:p1"]);

  // Activity alone: World keeps the geometry it read.
  world.snapshots.invalidate("tui", "activity");
  for (const replica of replicas) await replica.refresh();
  expect(published()).toEqual([want, want]);
  expect(world.layoutReads).toHaveLength(2);

  // A runtime event: World reads that host's geometry again.
  world.status("tui", "busy");
  for (const replica of replicas) await replica.refresh();
  expect(published()).toEqual([want, want]);
  expect(world.layoutReads.filter((read) => read === "tui w1:p1")).toHaveLength(
    2,
  );
  expect(world.layoutReads.filter((read) => read === "box w1:p1")).toHaveLength(
    1,
  );
});

// Pull requests and changed files on the replica (world-one-object task
// 10.2): World looks up each worktree room's pull request once, on that
// room's own connection and generation, and publishes it with the room's
// changed-file count; every browser's replica (which Spaces' badges and
// menus read) shows the same, and no browser looks one up or keeps a copy.
test("pull requests: World publishes each room's pull request and changed files once; every browser reads the same", async () => {
  const world = service({
    ...twoMachines,
    branches: { tui: "feature/web", core: "feature/lab" },
  });
  const replicas = [browser(world.reply), browser(world.reply)];
  const published = () =>
    replicas.map((replica) => {
      const state = replica.get();
      return Object.fromEntries(
        state.connections.map((host) => [
          host.connectionId,
          {
            badges: Object.fromEntries(
              Object.entries(
                pullRequestsByRoom(
                  state.pullRequests,
                  host.connectionId,
                  host.generation ?? 0,
                ),
              ).map(([room, summary]) => [
                room,
                summary.state === "ready"
                  ? `#${summary.request?.number} ${summary.request?.title}`
                  : summary.state,
              ]),
            ),
            changed: (host.snapshot?.workspaces ?? []).flatMap((room) => {
              const changed = (
                room.worktree as { git_status?: { changed?: number } } | null
              )?.git_status?.changed;
              return changed === undefined
                ? []
                : [`${room.workspace_id} ${changed}`];
            }),
          },
        ]),
      );
    });
  for (const replica of replicas) await replica.refresh();
  // The rooms are published at once; their pull requests once found.
  const unread = {
    tui: { badges: {}, changed: ["w1 3"] },
    core: { badges: {}, changed: ["w1 3"] },
    box: { badges: {}, changed: [] as string[] },
  };
  expect(published()).toEqual([unread, unread]);

  await world.lookUpPullRequests();
  // One lookup per worktree room, on its own connection and generation.
  expect([...world.pullRequestReads].sort()).toEqual([
    "core 1 w1 feature/lab",
    "tui 1 w1 feature/web",
  ]);
  for (const replica of replicas) await replica.refresh();
  const want = {
    tui: { badges: { w1: "#7 Ship feature/web" }, changed: ["w1 3"] },
    core: { badges: { w1: "#7 Ship feature/lab" }, changed: ["w1 3"] },
    box: { badges: {}, changed: [] as string[] },
  };
  expect(published()).toEqual([want, want]);
  expect((await world.reply()).pull_requests).toEqual(
    replicas[0]!.get().pullRequests,
  );

  // Another read of the same rooms looks nothing up again.
  world.status("tui", "busy");
  for (const replica of replicas) await replica.refresh();
  await world.lookUpPullRequests();
  expect(published()).toEqual([want, want]);
  expect(world.pullRequestReads).toHaveLength(2);

  // A new generation inherits nothing: its room is looked up afresh.
  world.reconnect("tui", 2);
  for (const replica of replicas) await replica.refresh();
  expect(published().map((hosts) => hosts.tui)).toEqual([
    { badges: {}, changed: ["w1 3"] },
    { badges: {}, changed: ["w1 3"] },
  ]);
  await world.lookUpPullRequests();
  for (const replica of replicas) await replica.refresh();
  expect(published()).toEqual([want, want]);
  expect(world.pullRequestReads.at(-1)).toBe("tui 2 w1 feature/web");
});

// Harnesses (agent-university D5): the service reads each host's skills and
// MCP servers on that host's own connection and publishes them once, with
// each harness's state; the University, the diploma and `herdr-world
// harnesses` all read the same.
test("harnesses: World publishes each host's skills and MCP servers once; every browser and the CLI read the same", async () => {
  const world = service({ ...twoMachines, harnesses: true });
  const replicas = [browser(world.reply), browser(world.reply)];
  const shown = () =>
    replicas.map((replica) =>
      Object.fromEntries(
        (replica.get().harnesses ?? []).map((host) => [
          `${host.connection_id}#${host.generation}`,
          host.harnesses.flatMap((hostHarness) => [
            `${hostHarness.harness} ${hostHarness.state}`,
            ...hostHarness.skills.map(
              (skill) => `${hostHarness.harness} ${skill.name}`,
            ),
            ...hostHarness.servers.map(
              (server) =>
                `${hostHarness.harness} mcp ${server.name} ${server.state}`,
            ),
          ]),
        ]),
      ),
    );
  for (const replica of replicas) await replica.refresh();
  expect(shown()).toEqual([{}, {}]);
  await world.readHarnesses();
  // One read per host, on its own connection, with its own live terminals.
  expect([...world.harnessReads].sort()).toEqual([
    "box 1 1",
    "core 1 1",
    "tui 1 1",
  ]);
  for (const replica of replicas) await replica.refresh();
  const want = Object.fromEntries(
    ["tui", "box", "core"].map((id) => [
      `${id}#1`,
      [
        `claude ${id === "box" ? "logged-out" : "ready"}`,
        `claude review-${id}`,
        "claude mcp docs enabled",
      ],
    ]),
  );
  expect(shown()).toEqual([want, want]);
  // The CLI prints the same published harnesses.
  const printed = JSON.parse(await world.cli(["harnesses", "--json"]))
    .result as {
    hosts: {
      connection_id: string;
      harnesses: { skills: { name: string }[] }[];
    }[];
  };
  expect(
    Object.fromEntries(
      printed.hosts.map((host) => [
        host.connection_id,
        host.harnesses[0]?.skills[0]?.name,
      ]),
    ),
  ).toEqual({ tui: "review-tui", box: "review-box", core: "review-core" });
  expect(await world.cli(["harnesses", "--connection", "box"])).toContain(
    "Claude Code (Installed · signed out): skills review-box; MCP servers docs (http, enabled)",
  );
  expect(await world.cli(["harnesses", "--connection", "box"])).toContain(
    "folders work",
  );
  // A new generation inherits nothing: its host is read afresh.
  world.reconnect("tui", 2);
  for (const replica of replicas) await replica.refresh();
  expect(shown().map((hosts) => Object.keys(hosts).sort())).toEqual([
    ["box#1", "core#1"],
    ["box#1", "core#1"],
  ]);
  await world.readHarnesses();
  for (const replica of replicas) await replica.refresh();
  expect(world.harnessReads.at(-1)).toBe("tui 2 1");
  expect(shown()[0]!["tui#2"]).toEqual(want["tui#1"]);
  expect(shown()[0]).toEqual(shown()[1]);
});

// towns-per-host task 2.1: World publishes the University's section per
// host (label, colour, state, as_of, counts, needs-you) once; every browser
// reads the same, and an offline host keeps its last facts with its reason.
test("sections: World publishes each per-host building's section per host once; every browser and the CLI read the same, an offline one with its reason", async () => {
  const world = service({ ...twoMachines, harnesses: true });
  const replicas = [browser(world.reply), browser(world.reply)];
  const university = (replica: (typeof replicas)[number]) =>
    (replica.get().sections ?? []).filter(
      (section) => section.place === "university",
    );
  const shown = () =>
    replicas.map((replica) =>
      university(replica).map(
        (section) =>
          `${section.id} ${section.label} ${section.state} ${section.count ?? "-"}/${section.needs_you} ${section.actions.join("+") || "none"}${section.reason ? ` ${section.reason}` : ""}`,
      ),
    );
  // Before World has read a host, its section is reading, never zero.
  for (const replica of replicas) await replica.refresh();
  expect(shown()[0]!.map((line) => line.split(" ")[2])).toEqual([
    "reading",
    "reading",
  ]);
  await world.readHarnesses();
  for (const replica of replicas) await replica.refresh();
  const live = shown()[0]!;
  // One section per host, in World's host order: the laptop's two
  // runtimes are one host, the box another.
  expect(live).toHaveLength(2);
  expect(live.every((line) => line.includes(" live "))).toBe(true);
  expect(shown()[1]).toEqual(live);
  const asOf = university(replicas[0]!).map((section) => section.as_of);
  expect(asOf.every((at) => typeof at === "number")).toBe(true);

  // The Library, the Observatory and the Apartments: one section per host
  // too, in the same host order, live with what they can do there.
  const every = () => replicas[0]!.get().sections ?? [];
  const hostsOf = (place: string) =>
    every()
      .filter((section) => section.place === place)
      .map((section) => `${section.host} ${section.label}`);
  for (const place of ["library", "observatory", "apartments"]) {
    expect(hostsOf(place)).toEqual(hostsOf("university"));
    expect(
      every()
        .filter((section) => section.place === place)
        .map((section) => section.state),
    ).toEqual(["live", "live"]);
  }
  expect(
    every().find((section) => section.place === "library")!.actions,
  ).toEqual(["edit"]);
  // The CLI lists every host's sections with their status, as Town does.
  const cliSections = async () => {
    const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
      groups: {
        key: string;
        sections: {
          id: string;
          state: string;
          count: number | null;
          connection_id: string;
        }[];
      }[];
    };
    return listed.groups.flatMap((group) =>
      group.sections.map(
        (section) =>
          `${section.id} ${section.state} ${section.count ?? "-"} ${section.connection_id}`,
      ),
    );
  };
  const published = () =>
    every().map(
      (section) =>
        `${section.id} ${section.state} ${section.count ?? "-"} ${section.connection_id}`,
    );
  expect((await cliSections()).sort()).toEqual(published().sort());
  expect(published()).toHaveLength(8);

  world.offline("box");
  for (const replica of replicas) await replica.refresh();
  const [down, other] = shown();
  expect(down).toEqual(other);
  const boxAt = university(replicas[0]!).findIndex(
    (section) => section.connection_id === "box",
  );
  expect(boxAt).toBeGreaterThanOrEqual(0);
  expect(down![boxAt]).toContain(" offline ");
  expect(down![boxAt]).toContain(" none This host is offline.");
  // Its last facts stay, as of their read.
  expect(university(replicas[0]!)[boxAt]!.as_of).toBe(asOf[boxAt]!);
  expect(down![1 - boxAt]).toBe(live[1 - boxAt]);
  // The box is offline in every building, with no actions, and the CLI
  // says the same.
  const box = every().filter((section) => section.connections.includes("box"));
  expect(box.map((section) => section.place).sort()).toEqual([
    "apartments",
    "library",
    "observatory",
    "university",
  ]);
  expect(box.every((section) => section.state === "offline")).toBe(true);
  expect(box.every((section) => section.actions.length === 0)).toBe(true);
  expect((await cliSections()).sort()).toEqual(published().sort());
});

// towns-per-host 2.7 and 3.1–3.3: the Library, the Observatory and the
// Apartments publish each host's own counts, read on that host's own
// connection; the snapshot's `apartments.hosts`, the sections, every browser
// and the CLI agree, and no host shows another's.
test("sections: each host's Library, Observatory and Apartments counts are its own, alike in every browser and the CLI", async () => {
  const own = (total: number, harness: string): WorldApartmentCounts => ({
    total,
    today: total,
    yesterday: 0,
    away: 0,
    harnesses: [{ harness, total, today: total, yesterday: 0 }],
  });
  const whole: WorldApartmentCounts = {
    total: 5,
    today: 5,
    yesterday: 0,
    away: 0,
    harnesses: [
      { harness: "claude", total: 4, today: 4, yesterday: 0 },
      { harness: "pi", total: 1, today: 1, yesterday: 0 },
    ],
  };
  const onBox = (connections: readonly string[]) => connections.includes("box");
  let limits: { at: number; limits: UsageLimit[] } | null = null;
  let heard: (() => void) | undefined;
  const limit = (
    connection_id: string,
    harness: UsageLimit["harness"],
    reached: UsageLimit["reached"] = null,
  ): UsageLimit => ({
    connection_id,
    connection_generation: 1,
    harness,
    state: "available",
    source: harness === "claude" ? "claude-status-line" : "codex-session-log",
    reason: null,
    needs_sign_in: false,
    observed_at: 90,
    windows: reached
      ? []
      : [{ window_minutes: 10080, used_percent: 1, resets_at: 9e12 }],
    reached,
  });
  const world = service(
    { ...twoMachines, harnesses: true },
    undefined,
    () => whole,
    undefined,
    {
      hostCounts: (hosts) => ({
        at: 70,
        counts: Object.fromEntries(
          hosts.map((host) => [
            host.key,
            onBox(host.connections) ? own(1, "pi") : own(4, "claude"),
          ]),
        ),
        names: Object.fromEntries(
          hosts.map((host) => [
            host.key,
            onBox(host.connections) ? ["p1"] : ["c4", "c3", "c2", "c1"],
          ]),
        ),
      }),
      async shelves(target) {
        return {
          // The laptop's two runtimes run agents in different projects
          // that share one file: its Library counts each file once (#1919).
          entries:
            target.connection_id === "box"
              ? [{ path: "notes/deploy notes.md" }]
              : target.connection_id === "core"
                ? [{ path: "b.md" }, { path: "c.md" }]
                : [{ path: "a.md" }, { path: "b.md" }],
        };
      },
      usage: {
        lastLimits: () => limits,
        onLimits(listener) {
          heard = listener;
          return () => {
            heard = undefined;
          };
        },
      },
    },
  );
  const replicas = [browser(world.reply), browser(world.reply)];
  const refresh = async () => {
    for (const replica of replicas) await replica.refresh();
  };
  type Line = string;
  const shown = (replica: (typeof replicas)[number]): Line[] =>
    (replica.get().sections ?? [])
      .filter((section) => section.place !== "university")
      .map(
        (section) =>
          `${section.place} ${section.connections.includes("box") ? "box" : "laptop"} ${section.state} ${section.count ?? "-"}/${section.needs_you} ${(section.names ?? []).join(",")}`,
      );
  await refresh();
  // Before World has read a host's shelves its Library section is reading;
  // no usage read yet: the Observatory is live with no count, never zero.
  expect(
    shown(replicas[0]!).filter((line) => line.startsWith("library")),
  ).toEqual(["library laptop reading -/0 ", "library box reading -/0 "]);
  expect(
    shown(replicas[0]!).filter((line) => line.startsWith("observatory")),
  ).toEqual(["observatory laptop live -/0 ", "observatory box live -/0 "]);
  // Each host's shelves are read on each of its own connections.
  await world.readShelves();
  expect([...world.shelfReads].sort()).toEqual(["box 1", "core 1", "tui 1"]);
  // A usage read: World hears it and republishes, with no browser asking.
  const before = (await world.reply()) as { revision: number };
  limits = {
    at: 95,
    limits: [
      limit("tui", "claude"),
      limit("tui", "codex", { window_minutes: 300, resets_at: 9e12 }),
      limit("box", "codex"),
    ],
  };
  heard!();
  const after = (await world.reply()) as { revision: number };
  expect(after.revision).toBeGreaterThan(before.revision);
  await refresh();
  const want = [
    "library laptop live 3/0 a.md,b.md,c.md",
    "library box live 1/0 deploy notes.md",
    "observatory laptop live 2/1 Claude Code,Codex",
    "observatory box live 1/0 Codex",
    "apartments laptop live 4/0 c4,c3,c2,c1",
    "apartments box live 1/0 p1",
  ];
  expect(shown(replicas[0]!)).toEqual(want);
  expect(shown(replicas[1]!)).toEqual(want);
  // `apartments.hosts`: each host's own counts beside the whole town's, and
  // each Apartments section's count is its host's.
  const published = (await world.reply()) as {
    apartments?: WorldApartmentCounts;
  };
  const hosts = published.apartments?.hosts ?? {};
  expect(published.apartments?.total).toBe(5);
  expect(
    Object.values(hosts)
      .map((counts) => counts.total)
      .sort(),
  ).toEqual([1, 4]);
  for (const replica of replicas) {
    expect(replica.get().apartments?.hosts).toEqual(hosts);
    for (const section of (replica.get().sections ?? []).filter(
      (each) => each.place === "apartments",
    ))
      expect(hosts[section.host]?.total).toBe(section.count!);
  }
  // The CLI lists the same counts per host.
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    groups: { sections: { id: string; count: number | null }[] }[];
  };
  const cli = Object.fromEntries(
    listed.groups.flatMap((group) =>
      group.sections.map((section) => [section.id, section.count]),
    ),
  );
  for (const section of replicas[0]!.get().sections ?? [])
    expect(cli[section.id]).toBe(section.count);
});

// runtime-federation "An unavailable section": an Observatory section whose
// harness's limits World could not read stays live, with its count, and
// says which harness and why; a host read with none says so for each
// harness, never a bare 0. Every browser and the CLI show the same reason.
test("sections: a live Observatory section says which harness's limits were not read, and why, alike in every browser and the CLI", async () => {
  const keyring =
    "Codex keeps its sign-in in the system keyring (or in memory only) on this host, which World does not read; its limits come from Codex's session logs.";
  const limit = (
    connection_id: string,
    harness: UsageLimit["harness"],
    over: Partial<UsageLimit> = {},
  ): UsageLimit => ({
    connection_id,
    connection_generation: 1,
    harness,
    state: "available",
    source: harness === "claude" ? "claude-status-line" : "codex-session-log",
    reason: null,
    needs_sign_in: false,
    observed_at: 90,
    windows: [{ window_minutes: 10080, used_percent: 1, resets_at: 9e12 }],
    reached: null,
    ...over,
  });
  const none = { source: null, observed_at: null, windows: [] };
  let limits: { at: number; limits: UsageLimit[] } | null = null;
  let heard: (() => void) | undefined;
  const world = service(
    { ...twoMachines, harnesses: true },
    undefined,
    undefined,
    undefined,
    {
      usage: {
        lastLimits: () => limits,
        onLimits(listener) {
          heard = listener;
          return () => {
            heard = undefined;
          };
        },
      },
    },
  );
  const replicas = [browser(world.reply), browser(world.reply)];
  const observatory = (replica: (typeof replicas)[number]) =>
    (replica.get().sections ?? [])
      .filter((section) => section.place === "observatory")
      .map(
        (section) =>
          `${section.connections.includes("box") ? "box" : "laptop"} ${section.state} ${section.count ?? "-"} ${section.reason ?? "-"}`,
      );
  for (const replica of replicas) await replica.refresh();
  // Never read: live with no count and nothing said.
  expect(observatory(replicas[0]!)).toEqual([
    "laptop live - -",
    "box live - -",
  ]);
  limits = {
    at: 95,
    limits: [
      // The laptop's Codex keeps its login in the keyring; Claude Code's
      // limits are read.
      limit("tui", "claude"),
      limit("tui", "codex", { ...none, state: "unsupported", reason: keyring }),
      // The box: nothing recorded by either harness.
      limit("box", "codex", { ...none, state: "missing" }),
      limit("box", "claude", { ...none, state: "missing" }),
    ],
  };
  heard!();
  for (const replica of replicas) await replica.refresh();
  const want = [
    `laptop live 1 Codex limits not read: ${keyring}`,
    "box live 0 Codex limits not read: none recorded on this host yet. Claude Code limits not read: none recorded on this host yet.",
  ];
  expect(observatory(replicas[0]!)).toEqual(want);
  expect(observatory(replicas[1]!)).toEqual(want);
  // The CLI lists each section's reason beside its live state and count.
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    groups: {
      sections: {
        id: string;
        state: string;
        count: number | null;
        reason?: string;
      }[];
    }[];
  };
  const cli = listed.groups.flatMap((group) =>
    group.sections.filter((section) => section.id.startsWith("observatory/")),
  );
  for (const section of (replicas[0]!.get().sections ?? []).filter(
    (each) => each.place === "observatory",
  ))
    expect(cli.find((each) => each.id === section.id)).toMatchObject({
      state: "live",
      count: section.count,
      reason: section.reason!,
    });
});

// Fact 6. needs you (world-one-object task 7.2): the service derives one
// set of who needs you, its questions placed on their asking panes and its
// blocked agents, under the snapshot's revision; Needs you, Town (reception
// and board), Board, Desk, the app badge and `herdr-world ls` all read it.
test("needs you: one set places each question and blocked agent alike in every view and the CLI", async () => {
  const world = service({ ...twoMachines, statuses: { box: "blocked" } });
  const replica = browser(world.reply);
  const ask = (id: string, at: number, actor: LedgerAsk["actor"]) =>
    world.ledger.update((document) => {
      document.asks.push({
        id,
        at,
        actor,
        question: "Ship the synthetic change?",
        options: [],
        owner_only: true,
      });
    });
  // Asked from the laptop's agent pane, on its runtime and generation; and
  // a question naming only a pane, which World places nowhere.
  await ask("q-placed", 10, {
    label: "claude in w1:p1",
    verified: true,
    connection_id: "tui",
    connection_generation: 1,
    pane_id: "w1:p1",
    terminal_id: "tui-w1",
  });
  await ask("q-bare", 20, {
    label: "terminal with no pane",
    verified: false,
    pane_id: "w1:p1",
  });
  world.world.publishWorld();

  const everyView = async () => {
    await replica.refresh();
    const reply = (await world.reply()) as {
      needs_you: { entries: Record<string, unknown>[]; count: number };
    };
    const published = replica.get().needsYou!;
    const worldObject = readWorldObject(replica.get().connections);
    const asks = world.ledger.openAsks().asks as unknown as WorldAsk[];
    const where = (id: string | undefined) => {
      const leaf = worldObject.leaves.find((each) => each.id === id);
      return leaf ? `${leaf.connectionId}/${leaf.nativeId}` : null;
    };
    const office = projectWorldOffice(worldObject, 0);
    const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
      needs_you?: number;
      asks?: { ask_id: string; connection_id?: string; pane_id?: string }[];
      groups: {
        runtimes: {
          connection_id: string;
          workspaces?: {
            workspace_id: string;
            needs_you?: number;
            tabs?: { panes: { pane_id: string; needs_you?: true }[] }[];
          }[];
        }[];
      }[];
      town: {
        buildings: {
          key: string;
          connection_ids: string[];
          needs_you: number;
          unreachable_rooms: number;
        }[];
      };
    };
    // What needs you in each room and building, as `ls` publishes it for
    // the views that read it (the Herdr app view's rooms and Town).
    const rooms = Object.fromEntries(
      listed.groups.flatMap((group) =>
        group.runtimes.flatMap((runtime) =>
          (runtime.workspaces ?? []).flatMap((room) =>
            room.needs_you
              ? [
                  [
                    `${runtime.connection_id}/${room.workspace_id}`,
                    room.needs_you,
                  ],
                ]
              : [],
          ),
        ),
      ),
    );
    const buildings = listed.town.buildings.map((building) => ({
      runtimes: building.connection_ids,
      needs: building.needs_you,
      unreachable: building.unreachable_rooms,
      // The same count Desk's other hosts read from World's set.
      published: building.connection_ids.reduce(
        (sum, id) =>
          sum +
          (published.byConnection[id]?.asks ?? 0) +
          (published.byConnection[id]?.blocked ?? 0),
        0,
      ),
    }));
    const cliPanes = listed.groups.flatMap((group) =>
      group.runtimes.flatMap((runtime) =>
        (runtime.workspaces ?? []).flatMap((room) =>
          (room.tabs ?? []).flatMap((tab) =>
            tab.panes
              .filter((pane) => pane.needs_you)
              .map((pane) => `${runtime.connection_id}/${pane.pane_id}`),
          ),
        ),
      ),
    );
    const items = needsYouItems(worldObject, asks, () => false, published);
    return {
      service: reply.needs_you,
      count: {
        replica: published.count,
        needsYou: items.filter((item) => item.kind !== "done").length,
        town: townSummary(
          office,
          [],
          EMPTY_OFFICE_OBSERVABILITY,
          undefined,
          asks,
          published,
        ).counts.needsYou,
        // Desk's other hosts: what needs you on each, placed questions too.
        desk: otherHostSummaries(
          worldObject,
          { ...worldObject, hosts: [] },
          undefined,
          published,
        ).reduce((sum, host) => sum + host.needs, 0),
        cli: listed.needs_you,
      },
      // Where each question sits: Needs you, Town reception, Board/Desk.
      asks: {
        needsYou: Object.fromEntries(
          items.flatMap((item) =>
            item.kind === "asks" ? [[item.ask.id, where(item.leaf?.id)]] : [],
          ),
        ),
        town: Object.fromEntries(
          [...townAskers(asks, worldObject, office, published)].map(
            ([id, asker]) => [id, where(asker.key ?? undefined)],
          ),
        ),
        marked: [...asksForWorld(asks, worldObject, published)].map(
          ([leaf, each]) => [where(leaf), each.id],
        ),
        // `ls` lists every question it counts, where World placed it.
        cli: Object.fromEntries(
          (listed.asks ?? []).map((each) => [
            each.ask_id,
            each.connection_id ? `${each.connection_id}/${each.pane_id}` : null,
          ]),
        ),
      },
      blocked: items
        .filter((item) => item.kind === "needs")
        .map((item) => where(item.leaf?.id)),
      cli: cliPanes.sort(),
      rooms,
      buildings,
    };
  };

  expect(await everyView()).toEqual({
    service: {
      entries: [
        {
          kind: "ask",
          ask_id: "q-placed",
          at: 10,
          connection_id: "tui",
          pane_id: "w1:p1",
        },
        { kind: "ask", ask_id: "q-bare", at: 20 },
        // Its runtime reports no activity time: it waits from World's first
        // read that showed it blocked, on the fixture's clock.
        {
          kind: "blocked",
          connection_id: "box",
          pane_id: "w1:p1",
          at: 1_001,
        },
      ],
      count: 3,
      by_connection: {
        tui: { asks: 1, blocked: 0 },
        box: { asks: 0, blocked: 1 },
      },
    } as never,
    count: { replica: 3, needsYou: 3, town: 3, desk: 2, cli: 3 },
    asks: {
      needsYou: { "q-placed": "tui/w1:p1", "q-bare": null },
      town: { "q-placed": "tui/w1:p1", "q-bare": null },
      marked: [["tui/w1:p1", "q-placed"]],
      cli: { "q-placed": "tui/w1:p1", "q-bare": null },
    },
    blocked: ["box/w1:p1"],
    cli: ["box/w1:p1", "tui/w1:p1"],
    rooms: { "tui/w1": 1, "box/w1": 1 },
    buildings: [
      { runtimes: ["tui", "core"], needs: 1, published: 1, unreachable: 0 },
      { runtimes: ["box"], needs: 1, published: 1, unreachable: 0 },
    ],
  });

  // Both hosts stop answering: World cannot tell what they do now. The
  // blocked agent leaves the set and the question is unplaced, everywhere,
  // though it stays open and counted.
  world.offline("tui");
  world.offline("box");
  const away = await everyView();
  expect(away.service.entries).toEqual([
    { kind: "ask", ask_id: "q-placed", at: 10 },
    { kind: "ask", ask_id: "q-bare", at: 20 },
  ]);
  expect(away.count).toEqual({
    replica: 2,
    needsYou: 2,
    town: 2,
    desk: 0,
    cli: 2,
  });
  expect(away.asks).toEqual({
    needsYou: { "q-placed": null, "q-bare": null },
    town: { "q-placed": null, "q-bare": null },
    marked: [],
    cli: { "q-placed": null, "q-bare": null },
  });
  expect([away.blocked, away.cli]).toEqual([[], []]);
  // Nothing is placed in a room World cannot reach, and each building says
  // how many of its rooms it holds as World last saw them.
  expect([away.rooms, away.buildings]).toEqual([
    {},
    [
      { runtimes: ["tui", "core"], needs: 0, published: 0, unreachable: 1 },
      { runtimes: ["box"], needs: 0, published: 0, unreachable: 1 },
    ],
  ]);

  // The laptop answers again under a new generation: a question asked on
  // the old one never moves to whatever now runs at that pane.
  world.reconnect("tui", 2);
  world.reconnect("box", 1);
  const back = await everyView();
  expect(back.asks.needsYou).toEqual({ "q-placed": null, "q-bare": null });
  expect(back.blocked).toEqual(["box/w1:p1"]);
  expect(back.count.cli).toBe(3);

  // Two questions from the same pane count twice, and a blocked agent that
  // also asked counts for both, in its room and building alike.
  for (const [id, at] of [
    ["q-again", 30],
    ["q-twice", 40],
  ] as const)
    await ask(id, at, {
      label: "terminal in w1:p1",
      verified: true,
      connection_id: "tui",
      connection_generation: 2,
      pane_id: "w1:p1",
      terminal_id: "tui-w1",
    });
  await ask("q-box", 50, {
    label: "claude in w1:p1",
    verified: true,
    connection_id: "box",
    connection_generation: 1,
    pane_id: "w1:p1",
    terminal_id: "box-w1",
  });
  world.world.publishWorld();
  const again = await everyView();
  expect(again.count.cli).toBe(6);
  expect(again.asks.cli).toEqual({
    "q-placed": null,
    "q-bare": null,
    "q-again": "tui/w1:p1",
    "q-twice": "tui/w1:p1",
    "q-box": "box/w1:p1",
  });
  expect([again.rooms, again.buildings]).toEqual([
    { "tui/w1": 2, "box/w1": 2 },
    [
      { runtimes: ["tui", "core"], needs: 2, published: 2, unreachable: 0 },
      { runtimes: ["box"], needs: 2, published: 2, unreachable: 0 },
    ],
  ]);
});

/**
 * Reception as each surface shows it: the published reply's queue (blocked
 * in Needs you's order, then finished), Town's call rail in each browser,
 * Board's finished and presented statuses, and `herdr-world ls --json`'s
 * `reception` and pane marks. A queue entry reads "kind where @since".
 */
async function receptionInEveryView(
  world: ReturnType<typeof service>,
  replicas: ReturnType<typeof browser>[],
) {
  type Entry = {
    kind?: string;
    connection_id?: string;
    pane_id?: string;
    at?: number;
  };
  const reply = (await world.reply()) as {
    needs_you: { entries: Entry[] };
    finished: { entries: Entry[] };
  };
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    reception: Entry[];
    groups: {
      runtimes: {
        connection_id: string;
        workspaces?: {
          tabs?: {
            panes: { pane_id: string; needs_you?: true; finished?: true }[];
          }[];
        }[];
      }[];
    }[];
  };
  const shown = (kind: string, where: string, at: number | undefined) =>
    `${kind} ${where} @${at ?? "none"}`;
  const cliPanes = (mark: "needs_you" | "finished") =>
    listed.groups.flatMap((group) =>
      group.runtimes.flatMap((runtime) =>
        (runtime.workspaces ?? []).flatMap((room) =>
          (room.tabs ?? []).flatMap((tab) =>
            tab.panes
              .filter((pane) => pane[mark])
              .map((pane) => `${runtime.connection_id}/${pane.pane_id}`),
          ),
        ),
      ),
    );
  const browsers = await Promise.all(
    replicas.map(async (replica) => {
      await replica.refresh();
      const state = replica.get();
      const worldObject = readWorldObject(state.connections);
      const where = (key: string) => {
        const leaf = worldObject.leaves.find((each) => each.id === key)!;
        return `${leaf.connectionId}/${leaf.nativeId}`;
      };
      const office = projectWorldOffice(worldObject, 0);
      const waiting = townWaiting(state.needsYou!, state.finished, worldObject);
      const town = townCalls(withTownWaiting(office, waiting).roster);
      const board = boardFacts(
        office,
        waiting,
        worldObject,
        [],
        state.needsYou!,
      );
      return {
        town: town.map((call) =>
          shown(call.kind, where(call.agent.key), call.since),
        ),
        board: board.summary.finished.map((item) => where(item.agent.key)),
        presented: Object.fromEntries(
          office.roster.map(({ agent }): [string, string | undefined] => [
            where(agent.key),
            board.presented.get(agent.nodeId),
          ]),
        ),
      };
    }),
  );
  const queue = (entries: Entry[], kind?: string) =>
    entries.map((entry) =>
      shown(
        kind ?? entry.kind!,
        `${entry.connection_id}/${entry.pane_id}`,
        entry.at,
      ),
    );
  return {
    service: [
      ...queue(
        reply.needs_you.entries.filter((entry) => entry.kind === "blocked"),
      ),
      ...queue(reply.finished.entries, "done"),
    ],
    browsers,
    cli: {
      reception: queue(listed.reception),
      needsYou: cliPanes("needs_you").sort(),
      finished: cliPanes("finished"),
    },
  };
}

test("reception: World's queue order and finished agents are the same in two browsers, after a reload and in the CLI", async () => {
  // The box's agent was active before the laptop's: it waits first.
  const world = service({
    ...twoMachines,
    statuses: { tui: "working", box: "working", core: "working" },
    activity: { tui: 300, box: 100 },
  });
  const first = browser(world.reply);
  const second = browser(world.reply);
  // World reads every agent working.
  expect((await receptionInEveryView(world, [first])).service).toEqual([]);

  // Both TUI agents block; the herdr-core agent ends its turn, which only
  // World's own reads see (Desk observes Herdr TUI hosts).
  world.advance(1_000);
  world.status("tui", "blocked");
  world.status("box", "blocked");
  world.status("core", "idle");
  const read = (await receptionInEveryView(world, [first])).service;
  const finishedAt = Number(read[2]?.split("@")[1]);
  expect(finishedAt).toBeGreaterThan(0);
  const queue = [
    "blocked box/w1:p1 @100",
    "blocked tui/w1:p1 @300",
    `done core/w1:p1 @${finishedAt}`,
  ];
  const want = {
    town: queue,
    board: ["core/w1:p1"],
    presented: {
      "tui/w1:p1": "blocked",
      "box/w1:p1": "blocked",
      "core/w1:p1": "done",
    },
  };
  // Time passes before the second browser and the CLI read: nothing a page
  // saw first changes the queue or when each began waiting.
  world.advance(60_000);
  expect(await receptionInEveryView(world, [first, second])).toEqual({
    service: queue,
    browsers: [want, want],
    cli: {
      reception: queue,
      needsYou: ["box/w1:p1", "tui/w1:p1"],
      finished: ["core/w1:p1"],
    },
  });

  // A reload is a new replica: it reads the same order and finishes, kept
  // by World, not by the page that watched them happen.
  const reloaded = browser(world.reply);
  expect((await receptionInEveryView(world, [reloaded])).browsers).toEqual([
    want,
  ]);

  // Mark reviewed in the first browser: Desk has no stop for a
  // herdr-core finish, so the review names the stop World published with
  // it, through world.desk.review. World republishes, and every browser and
  // the CLI show the agent quiet and the queue without it.
  const desk = world.desk();
  await desk.refresh();
  const coreLeaf = () =>
    readWorldObject(first.get().connections).leaves.find(
      (leaf) => leaf.connectionId === "core",
    )!;
  const before = world.notices.length;
  // Board's markReviewed (useReviewedWork.ts) takes this path first.
  expect(
    await reviewPublishedFinish(desk, coreLeaf(), first.get().finished),
  ).toBe(true);
  expect(world.notices.length).toBeGreaterThan(before);
  const quietQueue = queue.slice(0, 2);
  const quiet = {
    town: quietQueue,
    board: [],
    presented: { ...want.presented, "core/w1:p1": "idle" },
  };
  expect(await receptionInEveryView(world, [first, reloaded])).toEqual({
    service: quietQueue,
    browsers: [quiet, quiet],
    cli: {
      reception: quietQueue,
      needsYou: ["box/w1:p1", "tui/w1:p1"],
      finished: [],
    },
  });

  // The herdr-core agent works again, then asks for permission. Its runtime
  // reports no activity time: World publishes when its read first saw it
  // blocked, and a reload much later shows the same start, not its own now.
  world.status("core", "working");
  await receptionInEveryView(world, [first]);
  world.advance(5_000);
  world.status("core", "blocked");
  const blockedAt = Number(
    (await receptionInEveryView(world, [first])).service[2]?.split("@")[1],
  );
  expect(blockedAt).toBeGreaterThan(finishedAt);
  world.advance(600_000);
  const waitingQueue = [...quietQueue, `blocked core/w1:p1 @${blockedAt}`];
  const later = await receptionInEveryView(world, [
    first,
    browser(world.reply),
  ]);
  expect(later.service).toEqual(waitingQueue);
  expect(later.cli.reception).toEqual(waitingQueue);
  expect(later.browsers.map((each) => each.town)).toEqual([
    waitingQueue,
    waitingQueue,
  ]);

  // A stale review stop, from the finish before the agent worked again, is
  // refused by the service rather than clearing a newer finish.
  world.status("core", "idle");
  await receptionInEveryView(world, [first]);
  const stale = first.get().finished!.entries[0]!.review!;
  world.status("core", "working");
  await receptionInEveryView(world, [first]);
  world.advance(1_000);
  world.status("core", "idle");
  await receptionInEveryView(world, [first]);
  expect(first.get().finished!.entries[0]!.review!.stop).not.toBe(stale.stop);
  expect(
    await desk.mutate("world.desk.review", stale.identity, {
      stop_id: stale.stop,
      reviewed: true,
    }),
  ).toBe(false);
  expect(first.get().finished!.entries).toHaveLength(1);
});

// #1928: a herdr-core agent that ends its turn is idle to its runtime and
// finished to World. World publishes it `done` on its row and in its counts,
// as a Herdr TUI agent's finished turn is, so Town, Board's cards and room
// counts, Spaces, Desk, Chat and the CLI say "done" until it is reviewed.
test("status: a finished, unreviewed herdr-core agent is done in every view, count and the CLI until reviewed", async () => {
  const world = service({
    ...twoMachines,
    statuses: { tui: "working", box: "working", core: "working" },
  });
  const replica = browser(world.reply);
  const agree = async (want: Record<string, string>) => {
    await replica.refresh();
    const seen = await statusesInEveryView(world, replica);
    for (const [view, statuses] of Object.entries(seen))
      expect([view, statuses]).toEqual([view, want]);
  };
  /** The core agent's published Desk column, as every Desk shows it. */
  const coreDesk = () => {
    const object = readWorldObject(replica.get().connections);
    const lanes = publishedDeskLeaves(object.leaves, object.deskColumns);
    return Object.entries(lanes).flatMap(([column, leaves]) =>
      leaves
        .filter((leaf) => leaf.connectionId === "core")
        .map((leaf) => ({ column, reviewed: leaf.desk.reviewed })),
    );
  };
  /** The core host's status counts: published, World's object, its room. */
  const coreCounts = async () => {
    const reply = (await world.reply()) as {
      connections: {
        connection_id: string;
        snapshot?: {
          coverage: {
            status: Record<string, number>;
            by_workspace: { status: Record<string, number> }[];
          };
        };
      }[];
    };
    const coverage = reply.connections.find(
      (each) => each.connection_id === "core",
    )!.snapshot!.coverage;
    const room = readWorldObject(replica.get().connections)
      .hosts.flatMap((host) => host.spaces)
      .find((space) => space.connectionId === "core")!;
    return {
      published: coverage.status,
      room: coverage.by_workspace[0]!.status,
      object: room.coverage.status,
    };
  };
  await agree({
    "tui/w1:p1": "working",
    "core/w1:p1": "working",
    "box/w1:p1": "working",
  });

  // The herdr-core agent ends its turn; nobody has reviewed it.
  world.advance(1_000);
  world.status("core", "idle");
  await agree({
    "tui/w1:p1": "working",
    "core/w1:p1": "done",
    "box/w1:p1": "working",
  });
  expect(coreDesk()).toEqual([{ column: "review", reviewed: false }]);
  const done = { working: 0, idle: 0, blocked: 0, done: 1, unknown: 0 };
  expect(await coreCounts()).toEqual({
    published: done,
    room: done,
    object: done,
  });

  // Reviewed: idle everywhere, as a reviewed Herdr TUI agent is.
  const desk = world.desk();
  await desk.refresh();
  const coreLeaf = readWorldObject(replica.get().connections).leaves.find(
    (leaf) => leaf.connectionId === "core",
  )!;
  expect(
    await reviewPublishedFinish(desk, coreLeaf, replica.get().finished),
  ).toBe(true);
  await agree({
    "tui/w1:p1": "working",
    "core/w1:p1": "idle",
    "box/w1:p1": "working",
  });
  // Desk keeps no stop of its own for a herdr-core agent, so it goes quiet.
  expect(coreDesk()).toEqual([{ column: "quiet", reviewed: false }]);
  const idle = { working: 0, idle: 1, blocked: 0, done: 0, unknown: 0 };
  expect(await coreCounts()).toEqual({
    published: idle,
    room: idle,
    object: idle,
  });
});

// #1756: herdr-core agents' turns, which only World's own reads see, are
// saved with their agents; a service restart publishes the same finished and
// waiting agents, at the times the first service saw, in every view.
test("reception: a World restart keeps each herdr-core agent's finished and waiting state in every view and the CLI", async () => {
  const database = join(root, "world.sqlite");
  const turnsOf = (port: AgentsPort): TurnStore => ({
    saved: () => port.savedTurns(),
    save: (operation) => port.saveTurns(operation),
  });
  const fixture: Fixture = {
    ...twoMachines,
    core: [
      ...twoMachines.core,
      {
        ...twoMachines.core[0]!,
        id: "lab",
        label: "Lab core",
        core_state_dir: "/run/herdr-fixture/lab",
        core_session: "fixture-lab",
      },
    ],
    rooms: { ...twoMachines.rooms, lab: ["Bench"] },
    statuses: {
      tui: "working",
      box: "working",
      core: "working",
      lab: "working",
    },
    occupants: { core: "program-core", lab: "program-lab" },
  };
  let store = agentStore(database);
  let world = service(fixture, store.port, undefined, turnsOf(store.port));
  // The first complete listing seats each agent; the next read saves the
  // herdr-core agents' working turns with them.
  await world.reply();
  await store.settled();
  await world.reply();
  await world.finishes.settled();

  // The core agent's turn ends between two reads, so herdr-core reports it
  // done, and the lab agent asks for permission.
  world.advance(1_000);
  world.status("core", "done");
  world.status("lab", "blocked");
  const before = await receptionInEveryView(world, [browser(world.reply)]);
  await world.finishes.settled();
  const finishedAt = Number(before.service[1]?.split("@")[1]);
  const blockedAt = Number(before.service[0]?.split("@")[1]);
  expect(before.service).toEqual([
    `blocked lab/w1:p1 @${blockedAt}`,
    `done core/w1:p1 @${finishedAt}`,
  ]);
  expect(before.cli.finished).toEqual(["core/w1:p1"]);
  expect(before.cli.needsYou).toEqual(["lab/w1:p1"]);
  expect(before.browsers[0]!.board).toEqual(["core/w1:p1"]);

  // A service restart, while the lab host is down: its saved turn is not
  // published until a read at the new generation shows the same program.
  // The restarted service's first sight reads the core agent's unchanged
  // turn idle, and its mirror numbers occupancy afresh.
  store.close();
  store = agentStore(database);
  const now = { ...fixture.statuses!, core: "idle", lab: "blocked" };
  world = service(
    { ...fixture, statuses: now },
    store.port,
    undefined,
    turnsOf(store.port),
  );
  world.offline("lab");
  const down = await receptionInEveryView(world, [browser(world.reply)]);
  expect(down.service).toEqual([`done core/w1:p1 @${finishedAt}`]);
  expect(down.cli.needsYou).toEqual([]);

  // The lab host answers again: every view and the CLI show what the first
  // service showed, at the times it saw, not the restarted service's now.
  world.reconnect("lab", 1);
  const desk = browser(world.reply);
  const after = await receptionInEveryView(world, [desk, browser(world.reply)]);
  expect(after).toEqual({
    ...before,
    browsers: [before.browsers[0], before.browsers[0]],
  });

  // Desk reviews the restored finish by the stop World published for it.
  const coreLeaf = readWorldObject(desk.get().connections).leaves.find(
    (leaf) => leaf.connectionId === "core",
  )!;
  const deskStore = world.desk();
  await deskStore.refresh();
  expect(
    await reviewPublishedFinish(deskStore, coreLeaf, desk.get().finished),
  ).toBe(true);
  await world.finishes.settled();
  expect((await receptionInEveryView(world, [desk])).cli.finished).toEqual([]);

  // Reviewed, the finish is not saved: another restart keeps only the wait.
  store.close();
  store = agentStore(database);
  world = service(
    { ...fixture, statuses: now },
    store.port,
    undefined,
    turnsOf(store.port),
  );
  const again = await receptionInEveryView(world, [browser(world.reply)]);
  expect(again.service).toEqual([`blocked lab/w1:p1 @${blockedAt}`]);
  expect(again.cli.finished).toEqual([]);
  store.close();
});

/**
 * Pinned tabs and rooms by card key, as each surface shows them: the
 * published reply, the replica, Spaces (tab bar and room list), Town's and
 * Desk's desks, Board's tab cards and `herdr-world ls --json`.
 */
async function pinsInEveryView(
  world: ReturnType<typeof service>,
  replica: ReturnType<typeof browser>,
) {
  await replica.refresh();
  const reply = (await world.reply()) as {
    pins: { tabs: Record<string, unknown>; rooms: string[] };
  };
  const state = replica.get();
  const worldObject = readWorldObject(state.connections);
  const ids = state.connections.map((each) => each.connectionId);
  const pinnedLeaf = leafPinnedBy(deskPinsOf(state.pins!), worldObject.spaces);
  const sorted = (keys: Iterable<string>) => [...new Set(keys)].sort();
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    connections: {
      connection_id: string;
      workspaces: {
        workspace_id: string;
        pinned?: true;
        tabs: { tab_id: string; pinned?: true }[];
      }[];
    }[];
  };
  const board = projectBoard(worldObject);
  return {
    tabs: {
      service: sorted(Object.keys(reply.pins.tabs)),
      replica: sorted(Object.keys(state.pins!.tabs)),
      spaces: sorted(
        ids.flatMap((id) =>
          [...pinnedTabIds(state, id)].map((tab) => cardKey(id, tab)),
        ),
      ),
      town: sorted(
        worldObject.leaves
          .filter(pinnedLeaf)
          .map((leaf) => cardKey(leaf.connectionId, leaf.tabId)),
      ),
      board: sorted(
        [...board.tabByKey.keys()].filter((key) => state.pins!.tabs[key]),
      ),
      cli: sorted(
        listed.connections.flatMap((connection) =>
          connection.workspaces.flatMap((room) =>
            room.tabs
              .filter((tab) => tab.pinned)
              .map((tab) => cardKey(connection.connection_id, tab.tab_id)),
          ),
        ),
      ),
    },
    rooms: {
      service: sorted(reply.pins.rooms),
      replica: sorted(state.pins!.rooms),
      spaces: sorted(
        ids.flatMap((id) =>
          [...pinnedRoomIds(state, id)].map((room) => cardKey(id, room)),
        ),
      ),
      cli: sorted(
        listed.connections.flatMap((connection) =>
          connection.workspaces
            .filter((room) => room.pinned)
            .map((room) =>
              cardKey(connection.connection_id, room.workspace_id),
            ),
        ),
      ),
    },
  };
}

test("pins: one pin per tab and room shows alike in every view and the CLI, kept once per endpoint", async () => {
  const world = service();
  const replica = browser(world.reply);
  const agree = async (tabs: string[], rooms: string[]) => {
    const seen = await pinsInEveryView(world, replica);
    for (const [view, keys] of Object.entries(seen.tabs))
      expect([view, keys]).toEqual([view, tabs]);
    for (const [view, keys] of Object.entries(seen.rooms))
      expect([view, keys]).toEqual([view, rooms]);
  };
  await agree([], []);
  const pin = (
    id: string,
    connection: string,
    entity: { kind: "tab"; tab_id: string } | { kind: "room"; room_id: string },
    expected: string,
    value: string,
  ) =>
    world.world.worldCommands.submit({
      id,
      entity: { ...entity, connection_id: connection, generation: 1 },
      field: "pinned",
      expected,
      value,
    } as never);

  // A Herdr tab's and a room's pin are World's own: the commit settles them.
  expect(
    await pin(
      "p-1",
      "tui-default",
      { kind: "tab", tab_id: "w1:t1" },
      "false",
      "true",
    ),
  ).toMatchObject({ state: "stored", observed: "true" });
  expect(
    await pin(
      "p-2",
      "tui-default",
      { kind: "room", room_id: "w2" },
      "false",
      "true",
    ),
  ).toMatchObject({ state: "stored" });
  // Both views of the shared socket show it; the second Herdr does not.
  await agree(
    ["tui-default:w1:t1", "tui-profile:w1:t1"],
    ["tui-default:w2", "tui-profile:w2"],
  );
  // Kept once, under the endpoint's anchor, never written to a runtime.
  const { endpoints } = (
    (await world.reply()) as {
      host_grouping: { endpoints: { views: string[]; anchor: string }[] };
    }
  ).host_grouping;
  const { anchor } = endpoints.find((each) =>
    each.views.includes("tui-default"),
  )!;
  expect(Object.keys(world.board.get().layout.desk_pins).sort()).toEqual([
    `${anchor}:w1:t1`,
    `${anchor}:w2`,
  ]);
  expect(world.writes).toEqual([]);

  // The other view unpins it; a stale view's "unpinned" is refused.
  await expect(
    pin("p-3", "tui-profile", { kind: "room", room_id: "w2" }, "false", "true"),
  ).rejects.toThrow("pin changed since you looked");
  expect(
    await pin(
      "p-4",
      "tui-profile",
      { kind: "tab", tab_id: "w1:t1" },
      "true",
      "false",
    ),
  ).toMatchObject({ state: "stored", observed: "false" });
  await agree([], ["tui-default:w2", "tui-profile:w2"]);

  // History: each accepted pin, with its outcome.
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
  }[];
  expect(history.map((change) => change.summary)).toEqual([
    "Pinned tab",
    "Pinned room",
    "Unpinned tab",
  ]);
});

test("places: an upgrade copies host and room colours and spots onto World's places, and no view changes", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const world = service(twoMachines, store.port);
  world.board.patch([
    { op: "card.color", key: "@host:box", color: "teal" },
    { op: "card.color", key: cardKey("tui", "w1"), color: "red" },
    { op: "card.color", key: cardKey("core", "w1"), color: "blue" },
    {
      op: "room.place",
      connection_id: "tui",
      spots: { [cardKey("tui", "w1")]: { x: 3, y: 1 } },
    },
  ]);
  const before = world.board.get();
  const first = await world.reply();
  await store.settled();
  // The copy writes nothing World publishes: the same object, the same
  // revision, the same Board values, and nothing sent to a runtime.
  const again = await world.reply();
  await store.settled();
  // observed_at is the read's time on the service clock, not a World value.
  expect({ ...again, observed_at: 0 }).toEqual({ ...first, observed_at: 0 });
  expect(world.board.get()).toEqual(before);
  expect(world.writes).toEqual([]);
  store.close();

  const db = new Database(database, { readonly: true });
  try {
    const copied = readPlaces(db)
      .map(({ kind, connection_id, native_id, facts, ended_at }) => [
        `${kind} ${connection_id}/${native_id}`,
        facts,
        ended_at,
      ])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    // Each value equals the Board row it was copied from; places without a
    // value wait, and each desk seats one agent, so its colour is the agent's.
    expect(copied).toEqual([
      ["host box/box", { colour: "teal" }, null],
      ["room core/w1", { colour: "blue", "town.spot": null }, null],
      ["room tui/w1", { colour: "red", "town.spot": { x: 3, y: 1 } }, null],
    ]);
  } finally {
    db.close();
  }
});

test("agent copies: an upgrade copies each agent's own Board values onto it, and no view changes", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const world = service(twoMachines, store.port);
  const tab = (id: string) => cardKey(id, "w1:t1");
  world.board.patch([
    // A desk seats one agent, so its tab's values are the agent's.
    { op: "card.color", key: tab("tui"), color: "red" },
    { op: "desk.pin", key: tab("core"), cell: null },
    {
      op: "appearance.set",
      target: {
        connection_id: "tui",
        kind: "tab",
        native_id: "w1:t1",
        witness: ["tui-w1"],
        color_key: tab("tui"),
      },
      fields: { status: "Reviewing" },
    },
    {
      op: "appearance.set",
      target: {
        connection_id: "box",
        kind: "pane",
        native_id: "w1:p1",
        witness: ["box-w1"],
      },
      fields: { avatar: "builder" },
    },
    { op: "interest.set", key: "core:terminal:core-w1", interest: "muted" },
    {
      op: "group.create",
      id: "crew",
      name: "Crew",
      kind: "team",
      members: [
        {
          ref: { connection_id: "tui", terminal_id: "tui-w1" },
          roles: [],
        },
      ],
    },
  ]);
  const before = world.board.get();
  const first = await world.reply();
  await store.settled();
  // The copy writes nothing World publishes: the same object, the same
  // Board values, and nothing sent to a runtime.
  const again = await world.reply();
  await store.settled();
  // observed_at is the read's time on the service clock, not a World value.
  expect({ ...again, observed_at: 0 }).toEqual({ ...first, observed_at: 0 });
  expect(world.board.get()).toEqual(before);
  expect(world.writes).toEqual([]);
  const seats = new Map(
    store.port
      .list()
      .map((agent) => [
        agent.id,
        `${agent.seat?.connection_id}/${agent.seat?.terminal_id}`,
      ]),
  );
  store.close();

  const db = new Database(database, { readonly: true });
  try {
    const rows = db
      .query(
        `SELECT entity_id,field,item,value FROM facts
         WHERE field IN ('colour','status_text','look','town.desk','board.card',
           'interest','group','profile','town.master') AND value<>'null'`,
      )
      .all() as {
      entity_id: string;
      field: string;
      item: string;
      value: string;
    }[];
    const copied = rows
      .map((row) => [
        seats.get(row.entity_id),
        row.item ? `${row.field}:${row.item}` : row.field,
        JSON.parse(row.value),
      ])
      .sort((a, b) => String(a).localeCompare(String(b)));
    // Each value equals the Board row it was copied from, on the agent it names.
    expect(copied).toEqual([
      ["box/box-w1", "look", "builder"],
      ["core/core-w1", "interest", "muted"],
      ["core/core-w1", "town.desk", { rank: null }],
      ["tui/tui-w1", "colour", "red"],
      ["tui/tui-w1", "group:crew", { roles: [] }],
      ["tui/tui-w1", "status_text", "Reviewing"],
    ]);
    // Usage rows gain their agent only where usage counts one (task 7.4);
    // these panes name no session, so usage holds no row and nothing links.
    expect(
      db.query("SELECT count(*) AS n FROM facts WHERE field='usage'").get(),
    ).toEqual({ n: 0 });
  } finally {
    db.close();
  }
});

// Fact 8. colours and looks (world-agent-identity 8.1, world-one-object
// 3.1): World resolves each tab's colour (own, else inherited, else its
// room's, else the default) and each agent's look once and publishes them
// as `appearance`; Town, Board and Spaces look them up, none derives them.
/**
 * Each tab's colour as World publishes it and as Town, Board and Spaces draw
 * it from one replica, which must hold the published object as it is.
 */
async function coloursInEveryView(
  world: ReturnType<typeof service>,
  replica: ReturnType<typeof browser>,
) {
  const reply = await world.reply();
  await replica.refresh();
  const state = replica.get();
  expect(state.appearance).toEqual(reply.appearance!);
  const colours = state.appearance!.colours;
  const worldObject = readWorldObject(state.connections);
  const office = projectWorldOffice(worldObject, 0);
  const shown = reply.appearance!.terminals;
  const published = Object.fromEntries(
    state.connections.map(({ connectionId: id }) => [
      `${id}/w1:t1`,
      shown[terminalKey({ connection_id: id, terminal_id: `${id}-w1` })]!
        .colour,
    ]),
  );
  const deskColours = townDeskColors(office, colours);
  const town = Object.fromEntries(
    office.rooms.flatMap((room) =>
      room.desks.map((desk) => [
        `${desk.tabRef.connectionId}/${desk.tabRef.nativeId}`,
        deskColours.get(desk.key),
      ]),
    ),
  );
  const board = Object.fromEntries(
    projectBoard(worldObject).tabs.map((tab) => [
      `${tab.panes[0]!.leaf.connectionId}/${tab.nativeId}`,
      resolveTerminalByKeys(colours, tab.key, tab.workspaceKey).color,
    ]),
  );
  const spaces = Object.fromEntries(
    state.connections.flatMap((connection) => {
      const snapshot = connection.snapshot!;
      const ids = new Set(
        snapshot.workspaces.map((room) => String(room.workspace_id)),
      );
      return snapshot.tabs.map((tab) => [
        `${connection.connectionId}/${String(tab.tab_id)}`,
        terminalColor(colours, {
          connectionId: connection.connectionId,
          workspaceId: String(tab.workspace_id),
          tabId: String(tab.tab_id),
          workspaceIds: ids,
        }),
      ]);
    }),
  );
  for (const [view, seen] of Object.entries({ town, board, spaces }))
    expect([view, seen] as unknown[]).toEqual([view, published]);
  return { state, office, published, reply };
}

test("colours and looks: one published appearance shows alike in Town, Board and Spaces", async () => {
  const world = service(twoMachines);
  const replica = browser(world.reply);
  world.board.patch([
    { op: "card.color", key: cardKey("tui", "w1:t1"), color: "red" },
    { op: "card.color", key: cardKey("core", "w1"), color: "blue" },
    {
      op: "appearance.set",
      target: {
        connection_id: "box",
        kind: "pane",
        native_id: "w1:p1",
        witness: ["box-w1"],
      },
      fields: { avatar: "builder" },
    },
  ]);
  world.boardChanged();
  const { state, office, published } = await coloursInEveryView(world, replica);
  expect(published).toMatchObject({ "tui/w1:t1": "red", "core/w1:t1": "blue" });

  // Town draws the look World published: the avatar on box, else the
  // default for the agent's key.
  const lookOf = createTownLookResolver(() => state.appearance!.terminals);
  const agents = [
    ...office.rooms.flatMap((room) => room.roomAgents),
    ...office.receptions.flatMap((reception) => reception.waitingAgents),
    ...office.barAgents,
  ];
  expect(agents).toHaveLength(3);
  const looks = Object.fromEntries(
    agents.map((agent) => [
      agent.currentTerminalRef.connectionId,
      lookOf(agent, agent.key),
    ]),
  );
  const builder = AVATAR_CHOICES.find((choice) => choice.id === "builder")!;
  expect(looks.box).toEqual(townLookOf(builder.look));
  const tui = agents.find(
    (agent) => agent.currentTerminalRef.connectionId === "tui",
  )!;
  expect(looks.tui).toEqual(townLookFor(tui.key));

  // A host's building: the look and colour browser Town gives it are the ones
  // `ls` names for the Herdr app's Town.
  world.board.patch([
    { op: "card.color", key: hostColorKey("tui"), color: "teal" },
  ]);
  world.boardChanged();
  await replica.refresh();
  const { hostGrouping, connections, appearance } = replica.get();
  const town = createTownBuildings()(
    projectWorldOffice(readWorldObject(connections), 0),
    hostGrouping!,
  );
  const roofs = townPlaceColors(town, appearance!.colours).hosts;
  const { town: listed } = JSON.parse(await world.cli(["ls", "--json"])).result;
  expect(
    listed.buildings.map((one: { colour: unknown }) => one.colour),
  ).toEqual(expect.arrayContaining(["teal", null]));
  for (const building of listed.buildings) {
    const host = town.hosts.find(
      (one) => one.connectionId === building.connection_ids[0],
    )!;
    expect([building.theme, building.colour]).toEqual([
      host.deterministicSkin.themeIndex,
      roofs.get(host.key) ?? null,
    ]);
  }
  expect(world.writes).toEqual([]);
});

test("colour and status: one World command shows alike in every view, and the CLI writes and undoes through it", async () => {
  const world = service(twoMachines);
  const replica = browser(world.reply);
  const tab = {
    kind: "tab",
    connection_id: "tui",
    generation: 1,
    tab_id: "w1:t1",
  } as const;
  const set = (id: string, field: string, value: string) =>
    world.world.worldCommands.submit({
      id,
      entity: tab,
      field,
      expected: "",
      value,
    } as never);
  // Each tab shows its room's default colour until something is set.
  const before = (await coloursInEveryView(world, replica)).published;
  expect(before["tui/w1:t1"]).not.toBe("pink");
  expect(before["box/w1:t1"]).not.toBe("red");
  // Town's or Board's picker: World commits its own fact and settles it.
  expect(await set("k-1", "colour", "pink")).toMatchObject({
    state: "stored",
    observed: "pink",
  });
  expect(await set("k-2", "status_text", "Reviewing")).toMatchObject({
    state: "stored",
  });
  // `herdr-world colour` is the same command, on another machine's room.
  const cli = JSON.parse(
    await world.cli([
      "colour",
      "set",
      "workspace:w1",
      "red",
      "--connection",
      "box",
      "--json",
    ]),
  ) as { ok: boolean; result: { id: string } };
  expect(cli.ok).toBe(true);
  const { published, reply } = await coloursInEveryView(world, replica);
  expect(published).toEqual({
    ...before,
    "tui/w1:t1": "pink",
    "box/w1:t1": "red",
  });
  // Every view reads the tab's status from the same published terminals.
  expect(
    reply.appearance!.terminals[
      terminalKey({ connection_id: "tui", terminal_id: "tui-w1" })
    ]!.status_text,
  ).toBe("Reviewing");

  // History: each one World command; the CLI's under its caller.
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
    command: string;
    actor: { label: string };
  }[];
  expect(history.map((change) => [change.command, change.summary])).toEqual([
    ["tab colour", "Set tab colour to “pink”"],
    ["tab status", "Set tab status to “Reviewing”"],
    ["room colour", "Set room colour to “red”"],
  ]);
  expect(history[2]!.actor.label).not.toBe("World");

  // Undo is one more World command, back to the value it replaced.
  expect(
    JSON.parse(await world.cli(["undo", cli.result.id, "--json"])).ok,
  ).toBe(true);
  expect((await coloursInEveryView(world, replica)).published).toEqual({
    ...before,
    "tui/w1:t1": "pink",
  });
  expect(world.writes).toEqual([]);
});

test("colour, look and status: an agent keeps its own when Herdr moves its pane to new IDs", async () => {
  const store = agentStore(join(root, "world.sqlite"));
  const world = service(
    { ...twoMachines, rooms: { ...twoMachines.rooms, tui: ["Web", "Docs"] } },
    store.port,
  );
  await world.reply();
  await store.settled();
  const replica = browser(world.reply);
  const seated = (terminal: string) =>
    store.port.list().find((agent) => agent.seat?.terminal_id === terminal)!;
  const agent = seated("tui-w1");
  const submit = (
    entity: Record<string, string>,
    field: string,
    value: string,
    expected = "",
  ) =>
    world.world.worldCommands.submit({
      id: `m-${field}`,
      entity: { connection_id: "tui", generation: 1, ...entity },
      field,
      expected,
      value,
    } as never);
  const builder = AVATAR_CHOICES.find((choice) => choice.id === "builder")!;
  await submit({ kind: "tab", tab_id: "w1:t1" }, "colour", "pink");
  await submit({ kind: "tab", tab_id: "w1:t1" }, "status_text", "Reviewing");
  await submit({ kind: "agent", agent_id: agent.id }, "look", builder.id);
  // The agent owns them now: its record holds each value.
  expect(seated("tui-w1").appearance).toEqual({
    colour: "pink",
    look: builder.id,
    status_text: "Reviewing",
  });

  // Herdr moves the desk into the other room: the same terminal and agent
  // under a new tab and pane ID, and its old room closes.
  world.moveInHerdr("tui", "w1", "w2", 2);
  const reply = await world.reply();
  await store.settled();
  await replica.refresh();
  const state = replica.get();
  expect(state.appearance).toEqual(reply.appearance!);
  const key = terminalKey({ connection_id: "tui", terminal_id: "tui-w1" });
  expect(reply.appearance!.terminals[key]).toMatchObject({
    colour: "pink",
    avatar: builder.id,
    status_text: "Reviewing",
  });
  expect(seated("tui-w1").id).toBe(agent.id);
  // Town, Board and Spaces show it on the agent's new tab.
  const colours = state.appearance!.colours;
  const worldObject = readWorldObject(state.connections);
  const office = projectWorldOffice(worldObject, 0);
  const deskColours = townDeskColors(office, colours);
  const town = office.rooms
    .flatMap((room) => room.desks)
    .find((desk) => desk.tabRef.nativeId === "w2:t2")!;
  expect(deskColours.get(town.key)).toBe("pink");
  const board = projectBoard(worldObject).tabs.find(
    (tab) => tab.nativeId === "w2:t2",
  )!;
  expect(
    resolveTerminalByKeys(colours, board.key, board.workspaceKey).color,
  ).toBe("pink");
  const tui = state.connections.find((each) => each.connectionId === "tui")!;
  expect(
    terminalColor(colours, {
      connectionId: "tui",
      workspaceId: "w2",
      tabId: "w2:t2",
      workspaceIds: new Set(
        tui.snapshot!.workspaces.map((room) => String(room.workspace_id)),
      ),
    }),
  ).toBe("pink");
  const lookOf = createTownLookResolver(() => state.appearance!.terminals);
  const walker = [
    ...office.rooms.flatMap((room) => room.roomAgents),
    ...office.receptions.flatMap((reception) => reception.waitingAgents),
    ...office.barAgents,
  ].find((each) => each.agentId === agent.id)!;
  expect(lookOf(walker, walker.key)).toEqual(townLookOf(builder.look));
  // The next command compares with what the views show on the new tab.
  expect(
    await submit({ kind: "tab", tab_id: "w2:t2" }, "colour", "teal", "pink"),
  ).toMatchObject({ state: "stored" });
  expect(world.writes).toEqual([]);
  store.close();
});

// Fact 9. one agent record (world-agent-identity tasks 8.3, 8.4): Town's
// agents, Desk's leaves, Board's cards and `herdr-world ls` carry World's
// agent ID, and each shows the same name, status and place for it.
test("one agent: Town, Desk, Board and the CLI show the same record per agent ID", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const world = service(
    { ...twoMachines, harness: harnessSessionFixtures[0]! },
    store.port,
  );
  await world.reply();
  await store.settled();
  const reply = (await world.reply()) as {
    agents?: {
      agent_id: string;
      seat: { connection_id: string; terminal_id: string } | null;
    }[];
  };
  const replica = browser(world.reply);
  await replica.refresh();
  type Seen = Record<
    string,
    [connection: string, name: string, status: string]
  >;
  const worldObject = readWorldObject(replica.get().connections);
  const leaves = worldObject.hosts.flatMap((host) =>
    host.spaces.flatMap((space) => space.children),
  );
  const leafOf = (id: string) => leaves.find((leaf) => leaf.id === id)!;

  const office = projectWorldOffice(worldObject, 0);
  const town: Seen = {};
  for (const agent of [
    ...office.rooms.flatMap((room) => room.roomAgents),
    ...office.receptions.flatMap((reception) => reception.waitingAgents),
    ...office.barAgents,
  ])
    town[agent.agentId!] = [
      agent.currentTerminalRef.connectionId,
      leafOf(agent.nodeId).name,
      agent.semanticStatus,
    ];

  const desk: Seen = {};
  for (const leaf of leaves)
    if (leaf.pane.agent_id)
      desk[leaf.pane.agent_id] = [leaf.connectionId, leaf.name, leaf.status];

  const board: Seen = {};
  for (const tab of projectBoard(worldObject).tabs)
    for (const pane of tab.panes)
      if (pane.isAgent)
        board[pane.leaf.pane.agent_id!] = [
          pane.leaf.connectionId,
          pane.leaf.name,
          pane.status,
        ];

  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    groups: {
      runtimes: {
        connection_id: string;
        workspaces?: {
          tabs?: {
            panes: { agent_id?: string; name: string; status: string }[];
          }[];
        }[];
      }[];
    }[];
  };
  const cli: Seen = {};
  for (const group of listed.groups)
    for (const runtime of group.runtimes)
      for (const room of runtime.workspaces ?? [])
        for (const tab of room.tabs ?? [])
          for (const pane of tab.panes)
            if (pane.agent_id)
              cli[pane.agent_id] = [
                runtime.connection_id,
                pane.name,
                pane.status,
              ];

  // World's records: one per agent, each on its seat's connection.
  const published = Object.fromEntries(
    (reply.agents ?? []).map((agent) => [
      agent.agent_id,
      agent.seat!.connection_id,
    ]),
  );
  expect(Object.keys(published)).toHaveLength(3);
  for (const [view, seen] of Object.entries({ town, desk, board, cli })) {
    expect([
      view,
      Object.fromEntries(
        Object.entries(seen).map(([id, [connection]]) => [id, connection]),
      ),
    ]).toEqual([view, published]);
    expect([view, seen]).toEqual([view, desk]);
  }
  expect(world.writes).toEqual([]);
  store.close();
});

// Shared files (#1837): an agent's share is saved on its World agent and
// published once as `shares`; Chat in every browser (the Inspector in Town,
// Desk and Board) and the CLI's `share ls` read the same records.
test("shares: each agent's shares show alike in every browser's Chat and the CLI; a busy agent never pushes out a quiet one's", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const files = mkdtempSync(join(tmpdir(), "world-shares-"));
  const late: { api?: ReturnType<typeof sharesFeature.create>["api"] } = {};
  const world = service(
    { ...twoMachines, harness: harnessSessionFixtures[0]! },
    store.port,
    undefined,
    undefined,
    undefined,
    () => late.api?.published() ?? [],
  );
  await world.reply();
  await store.settled();
  const reply = (await world.reply()) as {
    agents?: {
      agent_id: string;
      seat: { connection_id: string; terminal_id: string } | null;
    }[];
  };
  // The agents on this computer's Herdr TUI and local herdr-core share.
  const agent = reply.agents!.find((one) => one.seat?.connection_id === "tui")!;
  const quiet = reply.agents!.find(
    (one) => one.seat?.connection_id === "core",
  )!;
  const lease = (runtime: object) => ({
    generation: 1,
    isCurrent: () => true,
    runtime,
  });
  const local = {
    has: (id: string) => id === "tui",
    readyRuntimeLease: () => lease({ sshHost: () => undefined }),
  };
  const core = {
    has: (id: string) => id === "core",
    readyRuntimeLease: () => lease({ local: true }),
  };
  let moment = 1_000;
  const sharesApi = (late.api = sharesFeature.create(
    testFeatureKernel({
      storage: { agents: store.port } as unknown as FeatureKernel["storage"],
      connections: () => local as never,
      core: () => core as never,
      config: { host: "127.0.0.1", port: 8787 } as FeatureKernel["config"],
      // Each read a millisecond later: every share has its own time.
      clock: { now: () => (moment += 1), monotonic: () => moment },
    }),
    (() => ({
      list: async () => ({ artefacts: [] }),
      onListed: () => () => {},
    })) as never,
  ).api);
  const actorOf = (seat: { connection_id: string; terminal_id: string }) => ({
    label: "claude",
    verified: true,
    connection_id: seat.connection_id,
    connection_generation: 1,
    terminal_id: seat.terminal_id,
  });
  const actor = actorOf(agent.seat!);
  const quietActor = actorOf(quiet.seat!);
  const shot = join(files, "shot.png");
  writeFileSync(shot, "png");
  // The quiet agent shares once, first; the busy one then fills its limit.
  const quietShare = (await sharesApi.share(quietActor, [shot], null))
    .shares[0]!;
  const { shares } = await sharesApi.share(actor, [shot], "Before vs after");
  const busy = Array.from({ length: AGENT_SHARE_LIMIT - 1 }, (_, i) => {
    const path = join(files, `busy-${i}.txt`);
    writeFileSync(path, String(i));
    return path;
  });
  for (let i = 0; i < busy.length; i += SHARE_FILES_LIMIT)
    await sharesApi.share(actor, busy.slice(i, i + SHARE_FILES_LIMIT), null);
  // At its limit of live records, the busy agent is refused, plainly.
  await expect(sharesApi.share(actor, [shot], null)).rejects.toThrow(
    `already has ${AGENT_SHARE_LIMIT} shared files`,
  );
  const replicas = [browser(world.reply), browser(world.reply)];
  for (const replica of replicas) await replica.refresh();
  // Each browser's Chat for each agent on the TUI: only the sharer's.
  const chats = replicas.map((replica) => {
    const state = replica.get();
    const panes =
      state.connections.find((one) => one.connectionId === "tui")?.snapshot
        ?.panes ?? [];
    return Object.fromEntries(
      panes
        .filter((pane) => pane.agent_id)
        .map((pane) => [
          pane.agent_id,
          agentShares(state.shares, agentAt(state, "tui", pane.pane_id)).map(
            (share) => `${share.name} ${share.kind} ${share.caption}`,
          ),
        ]),
    );
  });
  expect(chats[0]![agent.agent_id]).toHaveLength(AGENT_SHARE_LIMIT);
  expect(chats[0]![agent.agent_id]!.at(-1)).toBe(
    "shot.png image Before vs after",
  );
  expect(chats[1]).toEqual(chats[0]);
  // The quiet agent's one share is still in its Chat in every browser.
  const quietChat = replicas.map((replica) => {
    const state = replica.get();
    const pane = state.connections
      .find((one) => one.connectionId === "core")
      ?.snapshot?.panes.find((one) => one.agent_id === quiet.agent_id);
    return agentShares(state.shares, agentAt(state, "core", pane?.pane_id)).map(
      (share) => share.id,
    );
  });
  expect(quietChat).toEqual([[quietShare.id], [quietShare.id]]);
  // No published record carries a path.
  expect(JSON.stringify(replicas[0]!.get().shares)).not.toContain(files);
  // The CLI's share ls lists the same records for each agent as Chat.
  const ls = async (who: typeof actor) =>
    (
      (await sharesCli[0]!.handlers["share ls"]!({
        params: {},
        actor: who,
        get: (() => sharesApi) as never,
        recheck: () => {},
      })) as { shares: { id: string; agent_id: string; state: string }[] }
    ).shares;
  const chatIds = (id: string) =>
    agentShares(replicas[0]!.get().shares, id).map((share) => share.id);
  const busyListed = await ls(actor);
  expect(busyListed.map((one) => one.id)).toEqual(chatIds(agent.agent_id));
  expect(busyListed.at(-1)).toMatchObject({
    id: shares[0]!.id,
    agent_id: agent.agent_id,
    state: "shared",
  });
  expect((await ls(quietActor)).map((one) => [one.id, one.state])).toEqual([
    [quietShare.id, "shared"],
  ]);
  expect(world.writes).toEqual([]);
  store.close();
  rmSync(files, { recursive: true, force: true });
});

// Files your agents send (#1983): the owner's one choice is a World setting,
// stored once and published to every browser; with it on, an agent's own
// send World verifies lands as a share, and every browser's Chat (which
// hides the send's Share to Chat card) and the CLI's `share ls` agree.
test("shares: Show in Chat is one World setting every view shows, and the send it lands is one share in every browser's Chat and the CLI", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const files = mkdtempSync(join(tmpdir(), "world-sends-"));
  const late: { api?: ReturnType<typeof sharesFeature.create>["api"] } = {};
  const world = service(
    { ...twoMachines, harness: harnessSessionFixtures[0]! },
    store.port,
    undefined,
    undefined,
    undefined,
    () => late.api?.published() ?? [],
  );
  await world.reply();
  await store.settled();
  const replicas = [browser(world.reply), browser(world.reply)];
  const showsInChat = async () => {
    for (const replica of replicas) await replica.refresh();
    return replicas.map(
      (replica) => replica.get().uiSettings?.ui.chatNativeSends ?? null,
    );
  };
  // Nothing stored: every browser waits for Share to Chat.
  expect(await showsInChat()).toEqual([null, null]);
  expect(
    await world.world.settingCommands.submit({
      id: "sends-1",
      entity: { kind: "setting", key: "chatNativeSends" },
      field: "value",
      expected: null,
      value: "chat",
    }),
  ).toMatchObject({ state: "stored" });
  expect(await showsInChat()).toEqual(["chat", "chat"]);
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
  }[];
  expect(history.map((change) => change.summary)).toContain(
    "Files your agents send: show in Chat",
  );

  // The agent seated on this computer's Herdr TUI, as World publishes it.
  const snapshot = await world.snapshots.snapshot();
  const tui = snapshot.connections.find((one) => one.connection_id === "tui")!;
  const pane = tui.snapshot!.panes.find(
    (one) => (one as { agent_session?: unknown }).agent_session,
  ) as unknown as {
    pane_id: string;
    agent_id: string;
    agent_session: Parameters<typeof taskSummarySessionFingerprint>[0];
  };
  const lease = (runtime: object) => ({
    generation: tui.generation,
    isCurrent: () => true,
    runtime,
  });
  const listened = new Set<(shelf: ArtefactShelf) => unknown>();
  const warnings: string[] = [];
  let moment = Date.parse("2026-12-20T10:00:00Z");
  const sharesApi = (late.api = sharesFeature.create(
    testFeatureKernel({
      storage: { agents: store.port } as unknown as FeatureKernel["storage"],
      connections: () =>
        ({
          has: (id: string) => id === "tui",
          list: () => [],
          readyRuntimeLease: () => lease({ sshHost: () => undefined }),
        }) as never,
      core: () => undefined as never,
      config: { host: "127.0.0.1", port: 8787 } as FeatureKernel["config"],
      clock: { now: () => (moment += 1), monotonic: () => moment },
      logger: { warn: (line: string) => warnings.push(line) } as never,
      // World's own settings file and published snapshot, as in the service.
      settings: world.settings as unknown as FeatureKernel["settings"],
      observations: {
        worldSnapshots: world.snapshots,
      } as unknown as FeatureKernel["observations"],
    }),
    (() => ({
      list: async () => ({ artefacts: [] }),
      onListed: (listener: (shelf: ArtefactShelf) => unknown) => {
        listened.add(listener);
        return () => listened.delete(listener);
      },
    })) as never,
  ).api);
  const notes = join(files, "notes.md");
  writeFileSync(notes, "# Release notes\n");
  const sent = {
    id: "artefact-0123456789abcdef",
    title: "notes.md",
    kind: "report",
    where: { type: "file", path: notes },
    made_at: "2026-12-20T09:59:00.000Z",
    evidence: "native_send",
    caption: null,
    exists: true,
    made_by: {
      connection_id: "tui",
      pane_id: pane.pane_id,
      agent: "claude",
      workspace_id: null,
      session: taskSummarySessionFingerprint(pane.agent_session),
    },
    gone_maker: null,
    gone_room: null,
  } as const;
  // The Library read World makes for Chat, twice: the send lands once.
  const read = {
    connection_id: "tui",
    connection_generation: tui.generation,
    artefacts: [sent],
  } as unknown as ArtefactShelf;
  for (let i = 0; i < 2; i++)
    await Promise.all([...listened].map((listener) => listener(read)));
  for (const replica of replicas) await replica.refresh();
  const chats = replicas.map((replica) => {
    const state = replica.get();
    const shares = agentShares(state.shares, pane.agent_id);
    return {
      shares: shares.map((share) => `${share.name} ${share.kind} ${share.by}`),
      // The send's Share to Chat card gives way to this share.
      landed: shareOfSend(shares, { id: sent.id, made_at: sent.made_at })?.id,
    };
  });
  expect(warnings).toEqual([]);
  expect(chats[0]!.shares).toEqual(["notes.md markdown agent"]);
  expect(chats[0]!.landed).toEqual(expect.any(String));
  expect(chats[1]).toEqual(chats[0]);
  const listed = (
    (await sharesCli[0]!.handlers["share ls"]!({
      params: {},
      actor: {
        label: "claude",
        verified: true,
        connection_id: "tui",
        connection_generation: tui.generation,
        terminal_id: (
          tui.snapshot!.panes.find(
            (one) => one.pane_id === pane.pane_id,
          ) as unknown as { terminal_id: string }
        ).terminal_id,
      },
      get: (() => sharesApi) as never,
      recheck: () => {},
    })) as { shares: { id: string; name: string; kind: string }[] }
  ).shares;
  expect(listed.map((one) => one.id)).toEqual([chats[0]!.landed!]);
  expect(world.writes).toEqual([]);
  store.close();
  rmSync(files, { recursive: true, force: true });
});

// Conversations (world-agent-identity 2.1–2.3): neither runtime reports a
// conversation for its agent, so World reads the agent's own process (a TUI
// pane's foreground process, a herdr-core terminal's listed foreground
// leader) on the agent's own connection; the
// conversation it names, or World's reason for not knowing, is published once
// under the revision every browser and the CLI read. Reading writes nothing,
// and a terminal is read again only when it changed or 5 s passed.
test("conversations: World reads a TUI or herdr-core agent's own process, and every reply and `ls` show its conversation with its source or reason", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const session = "019a0000-0000-7000-8000-0000000000c1";
  const coreSession = "019a0000-0000-7000-8000-0000000000c2";
  const world = service(
    { ...twoMachines, processes: { tui: session, core: coreSession } },
    store.port,
  );
  type Reply = {
    agents?: {
      seat: { connection_id: string } | null;
      conversation: Record<string, unknown>;
    }[];
  };
  const conversations = async () =>
    Object.fromEntries(
      (((await world.reply()) as Reply).agents ?? []).map((agent) => [
        agent.seat!.connection_id,
        agent.conversation,
      ]),
    );
  // The first listing admits each agent and starts one read per TUI agent.
  await world.reply();
  await world.processesRead();
  await store.settled();
  const seen = await conversations();
  expect(seen).toEqual({
    tui: { state: "known", item: `claude/${session}`, source: "process" },
    box: { state: "unknown", item: null, reason: "no claude process in front" },
    // herdr-core reports no conversation: its terminal's foreground
    // Claude process names it.
    core: { state: "known", item: `claude/${coreSession}`, source: "process" },
  });
  // Another browser and a reload read the same published conversations.
  expect(await conversations()).toEqual(seen);
  // `herdr-world ls` shows the same conversation for each agent pane.
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    connections: {
      connection_id: string;
      workspaces: { tabs: { panes: { conversation?: unknown }[] }[] }[];
    }[];
  };
  expect(
    Object.fromEntries(
      listed.connections.map((connection) => [
        connection.connection_id,
        connection.workspaces[0]!.tabs[0]!.panes[0]!.conversation,
      ]),
    ),
  ).toEqual(seen);
  // Chat on either runtime reads the conversation `ls` names, or its reason.
  const reply = await world.reply();
  for (const id of ["tui", "box", "core"]) {
    const shown = seen[id] as { item: string | null; reason?: string };
    expect(await chatReads(world, reply, id)).toEqual(
      shown.item ? { item: shown.item } : { item: null, reason: shown.reason },
    );
  }
  expect([...world.processReads].sort()).toEqual(["box w1:p1", "tui w1:p1"]);
  // Unchanged within 5 s: no second read.
  await world.reply();
  expect(world.processReads).toHaveLength(2);
  // A status change reads that runtime's agent again.
  world.status("tui", "working");
  await world.reply();
  await world.processesRead();
  expect(world.processReads.slice(2)).toEqual(["tui w1:p1"]);
  // 5 s later the next listings read every agent again, unchanged or not.
  world.advance(5_000);
  world.status("tui", "working");
  world.status("box", "idle");
  await world.reply();
  await world.processesRead();
  expect([...world.processReads.slice(3)].sort()).toEqual([
    "box w1:p1",
    "tui w1:p1",
  ]);
  await store.settled();
  expect(await conversations()).toEqual(seen);
  // Reading a process never writes to a runtime.
  expect(world.writes).toEqual([]);
  store.close();
});

// A herdr-core Codex agent's conversation is the rollout its own process
// holds, read on the core's host; a core agent whose process holds no record
// stays unknown with the reason. Every reply and `ls` show the same.
test("conversations: a herdr-core Codex agent shows the thread its process holds, and one without a record stays unknown", async () => {
  const store = agentStore(join(root, "world.sqlite"));
  const thread = "019a0000-0000-7000-8000-0000000000c3";
  const rollout = `/home/example/.codex/sessions/2026/12/01/rollout-2026-12-01T09-00-00-${thread}.jsonl`;
  const codexThreads: NonNullable<Fixture["codexThreads"]> = {
    core: { kind: "path", value: rollout },
  };
  const world = service({ ...twoMachines, codexThreads }, store.port);
  type Reply = {
    agents?: {
      seat: { connection_id: string } | null;
      conversation: Record<string, unknown>;
    }[];
  };
  const views = async () => {
    const reply = (await world.reply()) as Reply;
    const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
      connections: {
        connection_id: string;
        workspaces: { tabs: { panes: { conversation?: unknown }[] }[] }[];
      }[];
    };
    const core = listed.connections.find(
      (connection) => connection.connection_id === "core",
    )!;
    return [
      reply.agents?.find((agent) => agent.seat?.connection_id === "core")
        ?.conversation,
      core.workspaces[0]!.tabs[0]!.panes[0]!.conversation,
    ];
  };
  await world.reply();
  await world.processesRead();
  await store.settled();
  expect(await views()).toEqual(
    Array(2).fill({
      state: "known",
      item: `codex/${thread}`,
      source: "process",
    }),
  );
  store.close();

  // A core Claude agent whose process holds no session record.
  const bare = agentStore(join(root, "bare.sqlite"));
  const none = service({ ...twoMachines, processes: { core: "" } }, bare.port);
  await none.reply();
  await none.processesRead();
  await bare.settled();
  const reply = (await none.reply()) as Reply;
  expect(
    reply.agents?.find((agent) => agent.seat?.connection_id === "core")
      ?.conversation,
  ).toEqual({
    state: "unknown",
    item: null,
    reason: "the process names no conversation",
  });
  expect([world.writes, none.writes]).toEqual([[], []]);
  bare.close();
});

// An agent's folder (world-agent-identity 2.6, #1643): a Pi agent its runtime
// reports no conversation for, with no record in front, gets the session its
// host saved for its folder, on a Herdr TUI and on herdr-core alike. World
// publishes it with the folder as its source; every reply, `ls` and Chat
// read that one, and reading writes nothing.
test("conversations: an agent's folder names its conversation on both runtimes, and every reply, `ls` and Chat read the same", async () => {
  const store = agentStore(join(root, "world.sqlite"));
  const tui = "019a0000-0000-7000-8000-0000000000d1";
  const coreSession = "019a0000-0000-7000-8000-0000000000d2";
  const world = service(
    { ...twoMachines, folders: { tui, core: coreSession } },
    store.port,
  );
  type Reply = {
    agents?: {
      seat: { connection_id: string } | null;
      conversation: Record<string, unknown>;
    }[];
  };
  await world.reply();
  await world.processesRead();
  await store.settled();
  const reply = await world.reply();
  const seen = Object.fromEntries(
    ((reply as Reply).agents ?? []).map((agent) => [
      agent.seat!.connection_id,
      agent.conversation,
    ]),
  );
  expect(seen).toEqual({
    tui: { state: "known", item: `pi/${tui}`, source: "directory" },
    box: { state: "unknown", item: null, reason: "no claude process in front" },
    core: { state: "known", item: `pi/${coreSession}`, source: "directory" },
  });
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    connections: {
      connection_id: string;
      workspaces: { tabs: { panes: { conversation?: unknown }[] }[] }[];
    }[];
  };
  expect(
    Object.fromEntries(
      listed.connections.map((connection) => [
        connection.connection_id,
        connection.workspaces[0]!.tabs[0]!.panes[0]!.conversation,
      ]),
    ),
  ).toEqual(seen);
  for (const id of ["tui", "core"])
    expect(await chatReads(world, reply, id)).toEqual({
      item: (seen[id] as { item: string }).item,
    });
  expect(world.writes).toEqual([]);
  store.close();
});

/**
 * What Chat, History and Details read for the agent on `connectionId` (its
 * runtime reports no conversation): Chat's own resolution
 * (agent/session-resolver.ts) of the agent row its handlers see on that
 * connection and generation (agent/published-conversation.ts), as the
 * conversation it names or World's reason. The pane's title names another
 * readable Codex thread, not World's: Chat never reads it.
 */
async function chatReads(
  world: { conversations: PublishedConversations },
  reply: unknown,
  connectionId: string,
) {
  const result = reply as {
    agents?: {
      harness: string;
      seat: {
        connection_id: string;
        terminal_id: string;
        pane_id?: string;
      } | null;
    }[];
    connections: { connection_id: string; generation: number }[];
  };
  const agent = result.agents?.find(
    (each) => each.seat?.connection_id === connectionId,
  );
  const generation = result.connections.find(
    (each) => each.connection_id === connectionId,
  )!.generation;
  const decoy = "019a0000-0000-7000-8000-0000000000ee";
  const row = {
    pane_id: agent!.seat!.pane_id ?? "w1:p1",
    terminal_id: agent!.seat!.terminal_id,
    agent: agent!.harness,
    agent_status: "working",
    cwd: "/work/decoy",
    terminal_title: `Codex ${decoy}`,
  };
  const call = readingPublishedConversations(
    async (method) =>
      method === "agent.list" ? { agents: [row] } : { agent: row },
    { connectionId, generation },
    world.conversations,
  );
  const decoyFile = {
    path: `/decoy/rollout-${decoy}.jsonl`,
    mtimeMs: 1,
    size: 1,
  };
  const files: AgentSessionFileAccess = {
    // Nothing is read from this machine's own harness folders.
    remote: true,
    statFile: async () => null,
    readText: async () => "",
    readPrefix: async () => new Uint8Array(),
    readDownloadBody: async () => "",
    // A Pi session World named is found by its ID on the agent's host.
    findPiSessionById: async (id) => ({
      path: `/work/pi/2026-12-01T09-00-00-000Z_${id}.jsonl`,
      mtimeMs: 1,
      size: 1,
    }),
    findCodexSessionById: async (id) => (id === decoy ? decoyFile : null),
    findCodexSessionByPrefix: async (prefix) =>
      decoy.startsWith(prefix) ? decoyFile : null,
  };
  const resolved = await resolveAgentSession(
    { pane_id: row.pane_id },
    call,
    files,
    createAgentSessionResolverContext(),
  );
  if (resolved.session)
    return {
      item: `${row.agent}/${reportedSessionId(row.agent, resolved.session)}`,
    };
  const read = (
    (await call("agent.get", { target: row.pane_id })) as {
      agent: Record<string, unknown>;
    }
  ).agent;
  const reason = read[PROCESS_UNKNOWN_FIELD];
  expect(resolved.status).toBe("missing_session");
  if (row.agent === "codex") expect(resolved.detail).toContain(String(reason));
  return { item: null, reason };
}

// Codex keeps every thread it took (world-agent-identity 2.4): after `/new`
// the process holds the old thread and the new one, and nothing it holds
// says which is current (a `/resume` changes no file). While it holds both,
// every reply and `ls` show the agent's conversation as unknown, with the
// reason, never the older thread. Apartments lists every conversation the
// agent's record holds that nothing runs now (7.5): its earlier one while it
// lives, and every one once it has ended.
test("conversations: a Codex agent holding two threads shows neither as current in any view; Apartments lists its recorded conversations", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const first = "019a0000-0000-7000-8000-0000000000d1";
  const second = "019a0000-0000-7000-8000-0000000000d2";
  const rollout = (id: string) =>
    `/home/example/.codex/sessions/2026/12/01/rollout-2026-12-01T09-00-00-${id}.jsonl`;
  const codexThreads: NonNullable<Fixture["codexThreads"]> = {
    tui: { kind: "path", value: rollout(first) },
  };
  const world = service({ ...twoMachines, codexThreads }, store.port);
  type Reply = {
    agents?: {
      seat: { connection_id: string } | null;
      conversation: Record<string, unknown>;
    }[];
  };
  const views = async () => {
    const replies = await Promise.all([world.reply(), world.reply()]);
    const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
      connections: {
        connection_id: string;
        workspaces: { tabs: { panes: { conversation?: unknown }[] }[] }[];
      }[];
    };
    const tui = listed.connections.find(
      (connection) => connection.connection_id === "tui",
    )!;
    const shown = tui.workspaces[0]!.tabs[0]!.panes[0]!.conversation as {
      item: string | null;
      reason?: string;
    };
    // Chat reads the same conversation `ls` names, or its reason.
    expect(await chatReads(world, replies[1], "tui")).toEqual(
      shown.item ? { item: shown.item } : { item: null, reason: shown.reason },
    );
    return [
      ...replies.map(
        (reply) =>
          ((reply as Reply).agents ?? []).find(
            (agent) => agent.seat?.connection_id === "tui",
          )!.conversation,
      ),
      shown,
    ];
  };
  // The turn changes the agent's status, and the listing reads it again.
  let turns = 0;
  const read = async () => {
    world.status("tui", ++turns % 2 ? "working" : "idle");
    await world.reply();
    await world.processesRead();
    await store.settled();
  };
  await world.reply();
  await world.processesRead();
  await store.settled();
  const known = (id: string) => ({
    state: "known",
    item: `codex/${id}`,
    source: "process",
  });
  expect(await views()).toEqual(Array(3).fill(known(first)));
  // `/new`: both threads held, none written since.
  codexThreads.tui = { kind: "unknown", reason: CODEX_SEVERAL_THREADS };
  await read();
  expect(await views()).toEqual(
    Array(3).fill({
      state: "unknown",
      item: null,
      reason: CODEX_SEVERAL_THREADS,
    }),
  );
  // Codex restarted with `codex resume <second>`: it holds that one thread.
  codexThreads.tui = { kind: "path", value: rollout(second) };
  await read();
  expect(await views()).toEqual(Array(3).fill(known(second)));
  // Apartments reads the agent's record: its earlier conversation is listed,
  // the one it runs now is not.
  const apartments = new WorldApartments({
    port: store.apartments,
    now: () => 1_000,
    host: () => ({ label: "Laptop", runtime: "herdr" }),
    publish: () => {},
    agents: () => store.port.list(),
  });
  const listed = () =>
    apartments
      .list()
      .residents.map((resident) => `${resident.harness}/${resident.session_id}`)
      .sort();
  apartments.agentsChanged();
  await apartments.settled();
  expect(listed()).toEqual([`codex/${first}`]);
  // The user ends the agent: every conversation it ran is listed.
  const [agent] = store.port
    .list()
    .filter((each) => each.seat?.connection_id === "tui");
  await store.port.end(agent!.id);
  apartments.agentsChanged();
  await apartments.settled();
  expect(listed()).toEqual([`codex/${first}`, `codex/${second}`].sort());
  expect(world.writes).toEqual([]);
  store.close();
});

// One store (world-agent-identity 7.5): a session the census finds in a
// harness history becomes an ended agent record holding that conversation,
// though World never started it. Apartments lists it from that record, and
// the service reading the database again lists the same resident.
test("apartments: a session the census finds is an ended agent record, listed from the one store", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const session = "019a0000-0000-7000-8000-0000000000e1";
  const apartments = new WorldApartments({
    port: store.apartments,
    now: () => 1_000,
    host: () => ({ label: "Laptop", runtime: "herdr" }),
    publish: () => {},
    agents: () => store.port.list(),
  });
  await store.apartments.found([
    {
      name: "found-agent",
      harness: "codex",
      cwd: "/work/synthetic",
      room: null,
      tab: null,
      connection_id: "tui",
      connection_label: "Laptop",
      runtime: "herdr",
      terminal_id: `session:${session}`,
      first_seen_at: 500,
      moved_out_at: 900,
      move_out: "found",
      summary: null,
      last_report: null,
      links: [],
      session_id: session,
      appearance: null,
    },
  ]);
  const [resident] = apartments.list().residents;
  expect(resident).toMatchObject({
    harness: "codex",
    session_id: session,
    move_out: "found",
  });
  const agent = resident!.id.slice(0, resident!.id.indexOf("/"));
  // An ended record: no live view counts it as an agent.
  expect(store.port.list().map((each) => each.id)).not.toContain(agent);
  const stored = store.apartments.list();
  store.close();
  const db = new Database(database, { readonly: true });
  expect(
    db
      .query("SELECT kind,ended_at FROM entities WHERE id=?")
      .get(agent) as Record<string, unknown>,
  ).toEqual({ kind: "agent", ended_at: 900 });
  expect(
    db
      .query(
        "SELECT name FROM sqlite_master WHERE name IN ('apartment_residents','apartment_evictions')",
      )
      .all(),
  ).toEqual([]);
  db.close();
  // The service reading the store again lists the same resident.
  const again = agentStore(database);
  expect(again.apartments.list()).toEqual(stored);
  expect(stored.map((each) => each.id)).toEqual([resident!.id]);
  again.close();
});

// Same agent (world-agent-identity 9.1): a conversation resumed in a
// terminal World did not start is a new agent, offered as the earlier one
// that ran it; only the user's command binds it. Every reply, the browser's
// rows and `ls` show the same offer; the confirmation and End go through
// World's commands, write nothing to a runtime and cannot be undone.
test("same agent: World offers the earlier agent once; one command confirms it everywhere, End is final", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const session = "019a0000-0000-7000-8000-0000000000c9";
  // The earlier agent ran this conversation in a terminal that has closed.
  const listing = (terminals: string[]) => ({
    connection_id: "gone",
    generation: 1,
    terminals,
    occupants: terminals.map((terminal_id) => ({
      terminal_id,
      harness: "claude",
      folder: "/work/synthetic",
      conversation: `claude/${session}`,
      source: "herdr:claude",
    })),
  });
  const [earlier] = await store.port.observe("herdr", listing(["t9"]));
  await store.port.observe("herdr", listing([]));
  await store.settled();
  const world = service(
    { ...twoMachines, processes: { tui: session } },
    store.port,
  );
  await world.reply();
  await world.processesRead();
  await store.settled();
  type Reply = {
    agents?: {
      agent_id: string;
      state: string;
      seat: { connection_id: string } | null;
      offer?: { agent_id: string; name: string | null };
    }[];
  };
  const reply = async () => ((await world.reply()) as Reply).agents ?? [];
  const tuiAgent = async () =>
    (await reply()).find((agent) => agent.seat?.connection_id === "tui")!;
  const offered = await tuiAgent();
  const newcomer = offered.agent_id;
  expect(newcomer).not.toBe(earlier!.id);
  const offer = { agent_id: earlier!.id, name: null };
  expect(offered.offer).toEqual(offer);
  // The other agents ran no conversation of the earlier one: no offer.
  expect(
    (await reply()).filter((agent) => agent.offer).map((a) => a.agent_id),
  ).toEqual([newcomer]);
  // The browser's rows and `ls` carry the same offer.
  const replica = browser(world.reply);
  await replica.refresh();
  const rowOf = () =>
    replica
      .get()
      .connections.find((each) => each.connectionId === "tui")!
      .snapshot!.panes.find((pane) => pane.agent)!;
  expect(rowOf()).toMatchObject({ agent_id: newcomer, agent_offer: offer });
  type Listed = {
    connections: {
      connection_id: string;
      workspaces: {
        tabs: { panes: { agent_id?: string; offer?: unknown }[] }[];
      }[];
    }[];
  };
  const listedPane = async () =>
    (
      JSON.parse(await world.cli(["ls", "--json"])).result as Listed
    ).connections.find((each) => each.connection_id === "tui")!.workspaces[0]!
      .tabs[0]!.panes[0]!;
  expect(await listedPane()).toMatchObject({
    agent_id: newcomer,
    offer,
  });

  const entity = (agent_id: string) => ({
    kind: "agent" as const,
    connection_id: "tui",
    generation: 1,
    agent_id,
  });
  // A view that saw no offer, or another agent, is refused.
  await expect(
    world.world.worldCommands.submit({
      id: "same-0",
      entity: entity(newcomer),
      field: "same_as",
      expected: newcomer,
      value: newcomer,
    }),
  ).rejects.toThrow("changed since you looked");
  const answer = await world.world.worldCommands.submit({
    id: "same-1",
    entity: entity(newcomer),
    field: "same_as",
    expected: earlier!.id,
    value: earlier!.id,
  });
  expect(answer).toMatchObject({ state: "stored", observed: earlier!.id });
  // The next listing seats the earlier agent in that terminal, everywhere.
  world.snapshots.invalidate("tui");
  await world.reply();
  await store.settled();
  const confirmed = await tuiAgent();
  expect(confirmed).toMatchObject({ agent_id: earlier!.id, state: "live" });
  expect(confirmed.offer).toBeUndefined();
  expect((await reply()).map((agent) => agent.agent_id)).not.toContain(
    newcomer,
  );
  await replica.refresh();
  expect(rowOf().agent_id).toBe(earlier!.id);
  expect(rowOf().agent_offer).toBeUndefined();
  expect((await listedPane()).agent_id).toBe(earlier!.id);

  // End: final. The record stays in the store and leaves every view.
  const ended = await world.world.worldCommands.submit({
    id: "end-1",
    entity: entity(earlier!.id),
    field: "ended",
    expected: "false",
    value: "true",
  });
  expect(ended).toMatchObject({ state: "stored" });
  world.snapshots.invalidate("tui");
  await world.reply();
  await store.settled();
  expect((await reply()).map((agent) => agent.agent_id)).not.toContain(
    earlier!.id,
  );
  await replica.refresh();
  expect(rowOf().agent_id).not.toBe(earlier!.id);

  // History records both choices; neither can be undone.
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    id: string;
    summary: string;
  }[];
  expect(history.map((change) => change.summary)).toEqual([
    `Confirmed agent ${newcomer} as agent ${earlier!.id}`,
    `Ended agent ${earlier!.id}`,
  ]);
  for (const change of history)
    expect(
      JSON.parse(await world.cli(["undo", change.id, "--json"])),
    ).toMatchObject({ ok: false, error: expect.stringContaining("final") });
  // Nothing went to a runtime.
  expect(world.writes).toEqual([]);
  store.close();
});

test("resume agents: after a runtime restart World's resume brings back the same agent; Apartments, every view and the CLI agree", async () => {
  const database = join(root, "world.sqlite");
  const store = agentStore(database);
  const session = "019a0000-0000-7000-8000-0000000000d2";
  // Before the restart the agent ran this conversation on the laptop.
  const listing = (terminals: string[]) => ({
    connection_id: "tui",
    generation: 1,
    terminals,
    occupants: terminals.map((terminal_id) => ({
      terminal_id,
      harness: "claude",
      folder: "/work/synthetic",
      conversation: `claude/${session}`,
      source: "herdr:claude",
    })),
  });
  const [agent] = await store.port.observe("herdr", listing(["tui-before"]));
  // The runtime restarts: its terminal is gone, the agent is away.
  await store.port.observe("herdr", listing([]));
  await store.settled();
  // A runtime restart is no ending Apartments sees: the away agent moves in
  // from World's record of it, naming itself.
  const apartments = new WorldApartments({
    port: store.apartments,
    now: () => 1_000,
    host: () => ({ label: "Laptop", runtime: "herdr" }),
    publish: () => {},
    agents: () => store.port.list(),
  });
  apartments.agentsChanged();
  await apartments.settled();
  expect(apartments.list().residents).toMatchObject([
    {
      harness: "claude",
      session_id: session,
      connection_id: "tui",
      away_agent_id: agent!.id,
    },
  ]);
  const resident: ApartmentResident = apartments.list().residents[0]!;

  // Apartments' counts in World's snapshot (town-apartments-blocks D8,
  // D10): Town's away line and every browser read the same count. Before
  // Resume the restarted runtime runs nothing.
  const counts = () => apartmentCounts(apartments.list().residents, 1_000);
  type Counted = { apartments?: WorldApartmentCounts };
  const restarted = service(
    { ...twoMachines, rooms: { ...twoMachines.rooms, tui: [] } },
    store.port,
    counts,
  );
  const away = browser(restarted.reply);
  await away.refresh();
  const before = ((await restarted.reply()) as Counted).apartments;
  expect(before).toMatchObject({
    total: 1,
    away: 1,
    harnesses: [{ harness: "claude", total: 1 }],
  });
  expect(away.get().apartments).toEqual(before);
  // While World's first census still reads the hosts' histories, the
  // snapshot says so and every browser reads it, not a climbing count.
  const reading = service(
    { ...twoMachines, rooms: { ...twoMachines.rooms, tui: [] } },
    store.port,
    () => ({ ...counts(), reading: true }),
  );
  const stillReading = browser(reading.reply);
  await stillReading.refresh();
  expect(((await reading.reply()) as Counted).apartments).toMatchObject({
    reading: true,
  });
  expect(stillReading.get().apartments).toMatchObject({
    total: 1,
    reading: true,
  });
  expect(away.get().apartments).not.toHaveProperty("reading");

  // Resume agents: World launched the resume and its reply named the
  // terminal; World's result binds the same agent there (world.launch).
  const world = service(
    { ...twoMachines, processes: { tui: session } },
    store.port,
    counts,
  );
  expect(
    await bindResumedAgent(store.port, resident, {
      adapter: "herdr",
      connection_id: "tui",
      terminal_id: "tui-w1",
      launched_at: 1_000,
    }),
  ).toBe(agent!.id);
  // Seated again, it runs that conversation: Apartments no longer lists it.
  apartments.agentsChanged();
  expect(apartments.list().residents).toEqual([]);

  // The next listing shows its harness there: the same agent, live, with
  // its conversation and no "Same agent?" offer, in every view.
  await world.reply();
  await world.processesRead();
  await store.settled();
  type Reply = {
    agents?: {
      agent_id: string;
      state: string;
      seat: { connection_id: string; terminal_id: string } | null;
      conversation: { item: string | null };
      offer?: unknown;
    }[];
  };
  const reply = (await world.reply()) as Reply;
  const laptop = reply.agents!.find(
    (each) => each.seat?.connection_id === "tui",
  )!;
  expect(laptop).toMatchObject({
    agent_id: agent!.id,
    state: "live",
    seat: { terminal_id: "tui-w1" },
    conversation: { item: `claude/${session}` },
  });
  expect(laptop.offer).toBeUndefined();
  expect(
    store.port.list().filter((each) => each.ended_at === null),
  ).toHaveLength(reply.agents!.length);
  const replica = browser(world.reply);
  await replica.refresh();
  expect(
    replica
      .get()
      .connections.find((each) => each.connectionId === "tui")!
      .snapshot!.panes.find((pane) => pane.agent)!.agent_id,
  ).toBe(agent!.id);
  // World publishes the changed Apartments: no one is away or listed.
  expect(replica.get().apartments).toMatchObject({ total: 0, away: 0 });
  type Listed = {
    connections: {
      connection_id: string;
      workspaces: { tabs: { panes: { agent_id?: string }[] }[] }[];
    }[];
  };
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as Listed;
  expect(
    listed.connections.find((each) => each.connection_id === "tui")!
      .workspaces[0]!.tabs[0]!.panes[0]!.agent_id,
  ).toBe(agent!.id);
  // Resume launches through World; nothing else went to a runtime.
  expect(world.writes).toEqual([]);
  store.close();
});

test("relations and interest: World publishes them once; Town, Board, chimes and notices read the same values", async () => {
  const world = service({
    ...twoMachines,
    rooms: { ...twoMachines.rooms, tui: ["Web", "Docs"] },
  });
  const replica = browser(world.reply);
  // A Team is on one connection: the laptop's two rooms.
  const seat = (room: string) => ({
    connection_id: "tui",
    terminal_id: `tui-${room}`,
  });
  world.board.patch([
    {
      op: "group.join",
      id: "team-1",
      members: [seat("w2")],
      target: [seat("w1")],
    },
    {
      op: "interest.set",
      key: interestKey("tui", "tui-w1"),
      interest: "focused",
    },
    {
      op: "interest.set",
      key: interestKey("box", "box-w1"),
      interest: "muted",
    },
  ]);
  world.boardChanged();
  const reply = (await world.reply()) as {
    relations?: unknown;
    interest?: { any_focused: boolean; terminals: Record<string, unknown> };
  };
  await replica.refresh();
  const state = replica.get();
  // One published value: the replica holds it as World sent it.
  expect(state.relations).toEqual(reply.relations as never);
  expect(state.interest).toEqual(reply.interest as never);
  expect(state.relations).toHaveLength(1);
  expect(state.interest!.any_focused).toBe(true);

  // Town and Board look the same relation up in the same World object.
  const worldObject = readWorldObject(state.connections);
  const town = relationsView()(state.relations!, worldObject);
  const board = relationsView()(state.relations!, worldObject);
  expect(board).toEqual(town);
  expect(
    [...town.places.values()]
      .map((place) => [place.connectionId, place.tabId])
      .sort(),
  ).toEqual([
    ["tui", "w1:t1"],
    ["tui", "w2:t1"],
  ]);

  // The Inspector's control, chimes, toasts and system notifications read the
  // published interest: Focus quiets the others, a mute stays quiet.
  const interest = createAgentInterestReader(replica).get();
  expect(
    ["tui", "core", "box"].map((id) => interest.interestOf(id, `${id}-w1`)),
  ).toEqual(["focused", "watching", "muted"]);
  const stop = startAgentChimeInterest(replica);
  try {
    const center = createChimeCenter({
      now: () => 1_000,
      document: () => null,
      profiles: () => ({ town_master: null, agents: [] }),
      device: () => ({ on: true, volume: 0.5 }),
      ready: () => true,
      play: () => true,
      setTimer: () => 0,
    });
    const reached = ["tui", "core", "box"].map(
      (id) =>
        center.announce({
          kind: "completed",
          connectionId: id,
          terminalId: `${id}-w1`,
          agent: "claude",
          detail: null,
        }).interested,
    );
    expect(reached).toEqual([true, false, false]);
  } finally {
    stop();
  }
  expect(world.writes).toEqual([]);
});

test("interest: one World command mutes or focuses an agent; every view reads it, history records it and undo restores it", async () => {
  const store = agentStore(join(root, "world.sqlite"));
  const world = service(twoMachines, store.port);
  await world.reply();
  await store.settled();
  const replica = browser(world.reply);
  const agent = store.port
    .list()
    .find((each) => each.seat?.terminal_id === "tui-w1")!;
  const choose = (id: string, expected: string, value: string) =>
    world.world.worldCommands.submit({
      id,
      entity: {
        kind: "agent",
        connection_id: "tui",
        generation: 1,
        agent_id: agent.id,
      },
      field: "interest",
      expected,
      value,
    } as never);
  const shown = async () => {
    const reply = await world.reply();
    await replica.refresh();
    expect(replica.get().interest).toEqual(reply.interest!);
    const interest = createAgentInterestReader(replica).get();
    return [
      interest.interestOf("tui", "tui-w1"),
      interest.overrideOf("tui", "tui-w1"),
    ];
  };
  expect(await shown()).toEqual(["watching", null]);
  // The Inspector's Muted: World keeps it under the agent's seat.
  expect(await choose("i-1", "", "muted")).toMatchObject({
    state: "stored",
    observed: "muted",
  });
  expect(world.board.get().layout.interest).toEqual({
    [interestKey("tui", "tui-w1")]: "muted",
  });
  expect(await shown()).toEqual(["muted", "muted"]);
  // A view that still shows Default is refused; nothing changes.
  await expect(choose("i-2", "", "focused")).rejects.toThrow(
    "The agent's interest changed since you looked",
  );
  expect(await choose("i-3", "muted", "focused")).toMatchObject({
    state: "stored",
  });
  expect(await shown()).toEqual(["focused", "focused"]);
  expect(replica.get().interest!.any_focused).toBe(true);

  // History: one World command each; undo is one more, back to Muted.
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    id: string;
    command: string;
    summary: string;
  }[];
  expect(history.map((change) => [change.command, change.summary])).toEqual([
    ["agent interest", "Set agent interest to “muted”"],
    ["agent interest", "Set agent interest to “focused”"],
  ]);
  expect(
    JSON.parse(await world.cli(["undo", history[1]!.id, "--json"])).ok,
  ).toBe(true);
  expect(await shown()).toEqual(["muted", "muted"]);
  // Default clears the agent's own choice.
  expect(await choose("i-4", "muted", "")).toMatchObject({ state: "stored" });
  expect(await shown()).toEqual(["watching", null]);
  expect(world.writes).toEqual([]);
  store.close();
});

test("groups: World publishes the group views and teams once; the groups window, Town and the CLI agree", async () => {
  const world = service({
    ...twoMachines,
    rooms: { ...twoMachines.rooms, tui: ["Web", "Docs"] },
  });
  const replica = browser(world.reply);
  const seat = (room: string) => ({
    connection_id: "tui",
    terminal_id: `tui-${room}`,
  });
  world.board.patch([
    {
      op: "group.join",
      id: "team-1",
      members: [seat("w2")],
      target: [seat("w1")],
    },
  ]);
  world.boardChanged();
  const reply = (await world.reply()) as { groups?: unknown };
  await replica.refresh();
  const { groups, relations, connections } = replica.get();
  // One published value: the replica holds it as World sent it.
  expect(groups).toEqual(reply.groups as never);
  expect(groups!.teams).toHaveLength(1);
  expect(
    groups!.teams[0]!.terminals.map((end) => end.terminal_id).sort(),
  ).toEqual(["tui-w1", "tui-w2"]);

  // The groups window and Town Summary list World's views, joined with the
  // sources they show (none here); the CLI lists the same groups.
  const window = withGroupWork(groups!.views, { items: [], links: [] });
  const cli = JSON.parse(await world.cli(["group", "list", "--json"]))
    .result as { key: string; kind: string; terminals: unknown[] }[];
  expect(cli).toEqual(JSON.parse(JSON.stringify(window)));
  const team = window.find((view) => view.kind === "team")!;
  expect(team.terminals.map((end) => end.terminalId).sort()).toEqual([
    "tui-w1",
    "tui-w2",
  ]);

  // Town draws World's teams: the teams it receives are the published ones.
  const town = relationsView()(
    relations!,
    readWorldObject(connections),
    groups!.teams,
  );
  expect(town.teams).toBe(groups!.teams);
  expect(world.writes).toEqual([]);
});

test("profiles: World publishes each agent's profile and the Town master once; chimes, Sounds, the profile link, Town, Board and the CLI agree", async () => {
  const world = service({
    ...twoMachines,
    names: { tui: { paneAgentName: "lead" } },
  });
  const replica = browser(world.reply);
  world.setProfiles({
    profiles: [
      { id: "designer", name: "Designer", chime: "glass", town_master: true },
    ],
    assignments: [
      { connection_id: "tui", terminal_id: "tui-w1", profile_id: "designer" },
      {
        connection_id: "box",
        terminal_id: "box-w1",
        profile_id: "elsewhere",
        profile_name: "Remote Builder",
      },
      // A terminal World does not publish is not listed.
      { connection_id: "tui", terminal_id: "tui-gone", profile_id: "designer" },
    ],
    town_master: { connection_id: "core", terminal_id: "core-w1" },
  });
  const reply = (await world.reply()) as { profiles?: unknown };
  await replica.refresh();
  const { profiles } = replica.get();
  // One published value: the replica holds it as World sent it.
  expect(profiles).toEqual(reply.profiles as never);
  expect(profiles!.agents.map((agent) => agent.terminal_id).sort()).toEqual([
    "box-w1",
    "tui-w1",
  ]);

  // Chimes sound the profile's chime and the Town master's role; the
  // agent-settings link and Sounds' suggestions read the same entries.
  const change = (id: string) => ({
    connectionId: id,
    terminalId: `${id}-w1`,
    agent: "claude",
  });
  expect(senderOf(profiles!, change("tui"))).toEqual({
    townMaster: false,
    profileChime: "glass",
    name: "Designer",
  });
  expect(senderOf(profiles!, change("core"))).toMatchObject({
    townMaster: true,
    profileChime: null,
  });
  expect(profileLinkFor(profiles!, "tui", "tui-w1")).toEqual({
    profileId: "designer",
    label: "Edit profile · Designer",
    changed: "This profile may have changed since this agent started.",
  });
  expect(profileLinkFor(profiles!, "box", "box-w1")).toEqual({
    label: "Profile · Remote Builder",
    changed: "This profile may have changed since this agent started.",
  });
  expect(profileOf(profiles, "tui", "tui-w1")?.offers_town_master).toBe(true);
  // Town and Board show the published holder.
  expect(profiles!.town_master).toEqual({
    connection_id: "core",
    terminal_id: "core-w1",
  });
  expect(isTownMaster(profiles, "core", "core-w1")).toBe(true);

  // `herdr-world ls --json` shows the same profile and Town master.
  const listed = JSON.parse(await world.cli(["ls", "--json"])).result as {
    connections: {
      connection_id: string;
      workspaces: {
        tabs: {
          panes: { pane_id: string; profile?: string; town_master?: true }[];
        }[];
      }[];
    }[];
  };
  const cli = Object.fromEntries(
    listed.connections.flatMap((connection) =>
      connection.workspaces.flatMap((room) =>
        room.tabs.flatMap((tab) =>
          tab.panes
            .filter((pane) => pane.profile || pane.town_master)
            .map((pane) => [
              `${connection.connection_id}/${pane.pane_id}`,
              { profile: pane.profile, town_master: pane.town_master },
            ]),
        ),
      ),
    ),
  );
  expect(cli).toEqual({
    "box/w1:p1": { profile: "Remote Builder", town_master: undefined },
    "core/w1:p1": { profile: undefined, town_master: true },
    "tui/w1:p1": { profile: "Designer", town_master: undefined },
  });
  expect(world.writes).toEqual([]);
});

test("profiles: World, not the browser, matches a legacy Town master name and never replaces a holder", async () => {
  const world = service({
    ...twoMachines,
    names: { tui: { paneAgentName: "lead" } },
  });
  const assigned: unknown[] = [];
  let holder: { connection_id: string; terminal_id: string } | null = null;
  const settings = {
    settled: async () => ({ town_master: holder }),
    setMaster: async (params: unknown) => {
      assigned.push(params);
      return {};
    },
  } as never;
  expect(
    await claimLegacyTownMaster("nobody", settings, world.snapshots as never),
  ).toEqual({ legacy: "unmatched" });
  expect(
    await claimLegacyTownMaster("", settings, world.snapshots as never),
  ).toEqual({ legacy: "invalid" });
  expect(
    await claimLegacyTownMaster(" LEAD ", settings, world.snapshots as never),
  ).toEqual({ legacy: "assigned" });
  expect(assigned).toEqual([
    {
      terminal: {
        connection_id: "tui",
        connection_generation: 1,
        terminal_id: "tui-w1",
        pane_id: "w1:p1",
      },
      replace: false,
    },
  ]);
  holder = { connection_id: "box", terminal_id: "box-w1" };
  expect(
    await claimLegacyTownMaster("lead", settings, world.snapshots as never),
  ).toEqual({ legacy: "held" });
  expect(assigned).toHaveLength(1);
  // Matching reads only: no runtime write.
  expect(world.writes).toEqual([]);
});

test("reads never write: a spawn is recorded by World's observation and by the launch, and every view reads the one relation", async () => {
  const world = service({
    ...twoMachines,
    rooms: { ...twoMachines.rooms, tui: ["Web", "Docs"] },
    // The Docs desk was started by the Web desk (herdr-world stamp).
    spawnedBy: { tui: { w2: "w1" } },
  });
  const replica = browser(world.reply);
  // The first read is observed: World records the claim it witnessed.
  await world.reply();
  await world.board.settled();
  const recorded = world.board.get();
  expect(recorded.relations.spawns).toEqual([
    expect.objectContaining({
      child: { connection_id: "tui", terminal_id: "tui-w2" },
      parent: { connection_id: "tui", terminal_id: "tui-w1" },
    }),
  ]);
  world.boardChanged();
  await replica.refresh();
  // Every view reads the one published relation.
  expect(replica.get().relations).toHaveLength(1);
  // Reading again witnesses nothing new: the Board is not written.
  await world.reply();
  await world.board.settled();
  expect(world.board.get().revision).toBe(recorded.revision);

  // The launch command records its own claim at once; a later read of the
  // same stamp adds nothing.
  await recordLaunchSpawn(
    world.board,
    {
      child: { connection_id: "box", terminal_id: "box-w1" },
      parent: { connection_id: "box", terminal_id: "box-w2" },
      source: SPAWN_TOKEN_SOURCE,
      generation: 1,
      observed_at: 1,
    },
    () => world.boardChanged(),
  );
  await replica.refresh();
  expect(replica.get().relations).toHaveLength(2);
});

test("one usage read: the observatory's limit boards, This week and the CLI's usage say the same paces, harnesses, days and runs", async () => {
  const { usageFixture } = await import(
    "../../../web/src/world/usage/usageFixture"
  );
  const {
    townLimitsHall,
    townWeekDays,
    townWeekPlaque,
    townWeekRows,
    townWeekSeries,
  } = await import("../../../web/src/world/town/townObservatoryInsideModel");
  const { usageRunList } = await import("../../../shared/usageDerived");
  const usageHarnessName = harnessName;
  // The service's derived read, as the browser replica and the CLI get it.
  const now = Date.UTC(2026, 10, 18, 12);
  const data = usageFixture(now, "many", { group_by: "run", window: "7d" });
  const out: string[] = [];
  const context = {
    version: "0.0.0-test",
    runtime: { env: {} },
    log: (line: string) => out.push(line),
    error: (line: string) => out.push(line),
  } as unknown as CliContext;
  await runWorldCommand(
    "usage",
    ["--window", "7d", "--group-by", "run"],
    context,
    async () => ({ ok: true, result: data }),
    true,
  );
  const printed = out.join("\n");
  const lines = printed.split("\n");
  // Each limit board's windows carry the CLI's pace for that harness.
  const hall = townLimitsHall(data, new Map(), new Map(), now);
  const boards = [
    ...hall.full,
    ...(hall.other ?? []).filter((h) => h.kind === "limits"),
  ];
  expect(boards.length).toBeGreaterThan(1);
  for (const board of boards)
    for (const w of board.windows) {
      if (!w.pace) continue;
      const minutes = w.label === "5 h" ? 300 : 10080;
      expect(printed).toMatch(
        new RegExp(
          `Pace ${usageHarnessName(board.harness)} ${minutes} min on [^:]+: [^\\n]*, ${w.pace.verdict}: `,
        ),
      );
    }
  // Every harness shown in the hall without a limits reading is a harness
  // line of the CLI: tokens not read stay not read.
  for (const h of (hall.other ?? []).filter((h) => h.kind !== "limits")) {
    const line = lines.find((l) =>
      l.startsWith(`Harness ${usageHarnessName(h.harness)} this window: `),
    )!;
    expect(line).toBeDefined();
    if (h.kind === "time") expect(line).toContain("tokens not read");
  }
  expect(printed).toContain(
    `Not used this window: ${hall.unused.map(usageHarnessName).join(", ") || "none"}`,
  );
  // Every human line names a harness by its one display name, the name the
  // observatory shows, never by its raw id (#1690): run details, day splits,
  // runs at once, peaks and work splits alike.
  for (const h of data.runs!.week.harnesses) {
    if (usageHarnessName(h.harness) === h.harness) continue;
    const id = h.harness.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    expect(printed).not.toMatch(
      new RegExp(`(^|[\\s(,])${id}(?=[\\s:,)])`, "m"),
    );
  }
  // This week's split: each harness's tokens and share are the CLI's.
  const week = data.runs!.week;
  const { series } = townWeekSeries(week, "tokens");
  for (const s of series.filter((s) => s.key !== "other")) {
    const h = week.harnesses.find((h) => h.harness === s.key)!;
    expect(s.value).toBe(h.tokens.value!);
    expect(
      lines.some(
        (l) =>
          l.startsWith(
            `Harness ${usageHarnessName(s.key)} this window: tokens ${s.value}`,
          ) && l.includes(`share ${Math.round(s.share! * 100)}%`),
      ),
    ).toBe(true);
  }
  // Each day's bar is the CLI's day total, in tokens and in time at work.
  for (const measure of ["tokens", "time"] as const) {
    const days = townWeekDays(
      week,
      measure,
      townWeekSeries(week, measure).series,
      now,
    );
    const heading =
      measure === "tokens"
        ? "Tokens per day (UTC day, by the day each run began):"
        : "Time at work per day (UTC day, ms):";
    const at = lines.indexOf(heading);
    expect(at).toBeGreaterThan(-1);
    for (const [i, day] of days.entries())
      expect(lines[at + 1 + i]).toStartWith(
        `  ${day.day}: ${day.total.value ?? "unknown"}`,
      );
  }
  // What used the most by work: each row is the CLI's work line.
  const rows = townWeekRows(data, "work", "tokens", series, {
    agent: () => null,
    room: () => null,
  });
  for (const item of data.runs!.by_item) {
    const row = rows.find((r) => r.key === `work:${item.item.key}`)!;
    expect(row.runs).toBe(item.runs);
    expect(printed).toContain(
      `Work ${item.item.label}: ${item.runs} runs, tokens ${item.tokens ?? "unknown"}`,
    );
  }
  expect(new Set(rows.flatMap((r) => r.runKeys))).toEqual(
    new Set(usageRunList(data.rows).map((r) => r.key)),
  );
  // The plaque and the CLI print the same runs and tokens.
  expect(townWeekPlaque(data).line).toContain("harnesses used");
  expect(printed).toContain(
    `Runs this window: ${data.runs!.count}, tokens ${data.runs!.total_tokens.value ?? "unknown"}`,
  );
});

// One harness look (#1690): a harness has one display name and one colour,
// shared/harnessLabels.ts, and every view shows them: Apartments' block
// plate and its resident card, the Observatory closed (its sign) and open
// (its limit boards and This week), the Town and Board harness lens, and
// the CLI's usage. No view keeps a table of its own, and a harness keeps its
// colour whether or not This week groups the rest into Other.
test("one harness look: Apartments, the Observatory closed and open, the lens and the CLI name and colour each harness the same", async () => {
  const { usageFixture } = await import(
    "../../../web/src/world/usage/usageFixture"
  );
  const { townObservatoryFrom } = await import(
    "../../../web/src/world/town/townObservatoryModel"
  );
  const { townLimitsHall, townWeekSeries, TOWN_WEEK_TOP } = await import(
    "../../../web/src/world/town/townObservatoryInsideModel"
  );
  const { TOWN_HARNESS_SWATCHES } = await import(
    "../../../web/src/world/town/townLensHarness"
  );
  const { harnessLabel } = await import("../../../web/src/world/agentProfiles");
  const now = Date.UTC(2026, 10, 18, 12);
  const data = usageFixture(now, "many", { group_by: "run", window: "7d" });
  const out: string[] = [];
  await runWorldCommand(
    "usage",
    ["--window", "7d", "--group-by", "run"],
    {
      version: "0.0.0-test",
      runtime: { env: {} },
      log: (line: string) => out.push(line),
      error: (line: string) => out.push(line),
    } as unknown as CliContext,
    async () => ({ ok: true, result: data }),
    true,
  );
  const printed = out.join("\n");
  const working = new Map([
    ["claude", 1],
    ["codex", 1],
    ["pi", 1],
  ]);
  const sign = townObservatoryFrom(data, working, now);
  if (sign.status !== "ready") throw new Error("expected a reading");
  const hall = townLimitsHall(
    data,
    working,
    new Map([...working].map(([h]) => [h, [h]])),
    now,
  );
  const boards = [...hall.full, ...(hall.other ?? [])];
  const week = townWeekSeries(data.runs!.week, "tokens").series;
  for (const harness of ["claude", "codex", "pi"]) {
    const name = harnessName(harness);
    const colour = harnessColour(harness);
    const views = {
      plate: apartmentBlockName(harness),
      card: harnessLabel(harness),
      sign: sign.dials.find((d) => d.harness === harness),
      board: boards.find((b) => b.harness === harness),
      lens: TOWN_HARNESS_SWATCHES.find((s) => s.label === name),
    };
    expect(views.plate).toBe(name);
    expect(views.card).toBe(name);
    expect(views.sign).toMatchObject({ name, colour });
    expect(views.board).toMatchObject({ name, colour });
    expect(views.lens?.color).toBe(colour);
    expect(printed).toContain(`Harness ${name} this window: `);
  }
  expect(harnessName("claude")).toBe("Claude Code");
  // This week's Other groups the smaller harnesses; each one it shows by
  // itself keeps its own colour.
  expect(week.length).toBeGreaterThan(0);
  for (const s of week.filter((s) => s.key !== "other")) {
    expect(s.name).toBe(harnessName(s.key));
    expect(s.colour).toBe(harnessColour(s.key));
  }
  expect(week.filter((s) => s.key !== "other").length).toBeLessThanOrEqual(
    TOWN_WEEK_TOP,
  );
});

// Partly priced usage (#1918): one model missing from the price list leaves
// the priced dollars standing, marked "some models unpriced". Town's city
// and host boards and `herdr-world usage` read the one usage read and say
// the same dollars with the same note; none of them hides the dollars or
// prints them as the whole. The Board's host line is the host board's text
// (boardTotalText, asserted in web/src/world/town/townExpenses.test.ts).
test("partly priced usage: Town's boards and the CLI's usage say the same priced dollars and that some models are unpriced", async () => {
  const { usageFixture } = await import(
    "../../../web/src/world/testing/usageFixture"
  );
  const { townCityExpenses, townHostExpenses, townCostText, townUsd } =
    await import("../../../web/src/world/town/townExpenses");
  const { USAGE_UNPRICED_NOTE } = await import("../../../shared/usagePrices");
  const { WorldUsageAnalyticsService } = await import("../usage/analytics");
  const { UsageActivity } = await import("../usage/activity");
  const world = service(twoMachines);
  const reply = (await world.reply()) as WorldSnapshotResult;
  const usage = usageFixture({
    rows: [
      { connection: "tui", workspace: "alpha", input: 10_000 },
      {
        connection: "tui",
        workspace: "alpha",
        model: "example-unlisted",
        input: 10_000,
      },
    ],
    sources: [{ connection: "tui", state: "available" }],
  });
  const now = usage.observed_at;
  const priced = usage.entities.find(
    (entity) => entity.estimated_cost_usd !== null,
  )!.estimated_cost_usd!;
  expect(priced).toBeGreaterThan(0);
  const tokens = usage.total.total_tokens;
  // The whole read, and one whose detail rows the transport clipped: the
  // priced row is gone, the retained summary still counts it.
  const clipped = {
    ...usage,
    entities: usage.entities.filter((e) => e.estimated_cost_usd === null),
    details_truncated: true,
  };
  for (const read of [usage, clipped]) {
    const analytics = new WorldUsageAnalyticsService({
      usage: async () => read,
      topology: async () => reply,
      sources: async () => ({
        observedAt: now,
        refreshing: false,
        sources: [],
        links: [],
        actions: [],
        items: [],
      }),
      activity: new UsageActivity(),
      project: async () => null,
      current: () => true,
    });
    // `herdr-world usage`, for the city and for the host Town's board shows.
    for (const args of [
      [],
      [
        "--connection",
        "tui",
        "--generation",
        String(
          read.rollups.find((r) => r.level === "host")!.connection_generation,
        ),
      ],
    ]) {
      const out: string[] = [];
      await runWorldCommand(
        "usage",
        args,
        {
          version: "0.0.0-test",
          runtime: { env: {} },
          log: (line: string) => out.push(line),
          error: (line: string) => out.push(line),
        } as unknown as CliContext,
        async (_command, params) => ({
          ok: true,
          result: await analytics.get(params as Record<string, unknown>),
        }),
        true,
      );
      const total = out
        .join("\n")
        .split("\n")
        .find((line) => line.startsWith("Total: "));
      const cli = /tokens (\d+), estimated USD ([\d.]+) \(([^)]+)\)/.exec(
        total ?? "",
      );
      if (!cli)
        throw new Error(`no partly priced CLI total in ${out.join("\n")}`);
      expect(Number(cli[1])).toBe(tokens);
      expect(Number(cli[2])).toBeCloseTo(priced, 4);
      expect(cli[3]).toBe(USAGE_UNPRICED_NOTE);
      expect(townUsd(Number(cli[2]))).toBe(townUsd(priced));
    }

    const state = { status: "ready", snapshot: read, receivedAt: now } as const;
    const city = townCityExpenses(state);
    const host = townHostExpenses(state, "tui");
    if (city.status !== "ready" || host.status !== "ready")
      throw new Error("expected Town's figures");
    const want = `${townUsd(priced)} est., ${USAGE_UNPRICED_NOTE}`;
    expect(city.total.tokens).toBe(tokens);
    expect(host.total.tokens).toBe(tokens);
    expect(townCostText(city.total)).toBe(want);
    expect(townCostText(host.total)).toBe(want);
  }
});

// The Observatory's at-work count (#1691): World counts each harness's
// agents at work once, from the status it publishes (shared/agentStatus.ts
// `publishedAtWork`). The closed Observatory's lights, its open limit boards
// and `herdr-world usage` all say that number; Town stands the agents it
// shows, and a stale host's agents are at work nowhere.
test("at work: the Observatory's lights, its open boards and the CLI's usage say World's one count per harness", async () => {
  const { townObservatoryAtWork, townObservatoryFrom } = await import(
    "../../../web/src/world/town/townObservatoryModel"
  );
  const { townLimitsHall } = await import(
    "../../../web/src/world/town/townObservatoryInsideModel"
  );
  const { WorldUsageAnalyticsService } = await import("../usage/analytics");
  const { UsageActivity } = await import("../usage/activity");
  const { usageAtWork } = await import("../usage/service");
  const world = service({
    ...twoMachines,
    // Two Claude Code desks on the laptop, one on its herdr-core, and a
    // Codex agent on the SSH machine.
    rooms: { tui: ["Web", "Docs"], core: ["Lab"], box: ["Api"] },
    codexThreads: { box: { kind: "unknown", reason: "no thread read" } },
    statuses: { tui: "working", core: "working", box: "working" },
  });
  const replica = browser(world.reply);
  const now = 1_000;
  const views = async () => {
    await replica.refresh();
    const reply = (await world.reply()) as WorldSnapshotResult;
    // The usage read, over the same published topology.
    const analytics = new WorldUsageAnalyticsService({
      usage: async () =>
        ({
          version: 1,
          incarnation: "usage-cross-view",
          observed_at: now,
          window: { kind: "today", from: 0, until: now },
          retention_days: 7,
          truncated: false,
          entities: [],
          sources: [],
          limits: [],
          at_work: usageAtWork(reply),
        }) as unknown as WorldUsageSnapshot,
      topology: async () => reply,
      sources: async () => ({
        observedAt: now,
        refreshing: false,
        sources: [],
        links: [],
        actions: [],
        items: [],
      }),
      activity: new UsageActivity(),
      project: async () => null,
      current: () => true,
    });
    const data = await analytics.get({});
    const out: string[] = [];
    await runWorldCommand(
      "usage",
      [],
      {
        version: "0.0.0-test",
        runtime: { env: {} },
        log: (line: string) => out.push(line),
        error: (line: string) => out.push(line),
      } as unknown as CliContext,
      async () => ({ ok: true, result: data }),
      true,
    );
    const cli = out
      .join("\n")
      .split("\n")
      .find((line) => line.startsWith("At work now: "));

    const worldObject = readWorldObject(replica.get().connections);
    const published = townObservatoryAtWork(worldObject.coverage.atWork);
    // Closed: one lit window per agent at work, by harness.
    const sign = townObservatoryFrom(data, published, now);
    if (sign.status !== "ready") throw new Error("expected a reading");
    const lights = Object.fromEntries(
      sign.atWork.map((light) => [light.harness, light.count]),
    );
    // Open: each board's "N at work", and the agents Town stands at it.
    const office = projectWorldOffice(worldObject, 0);
    const standing = new Map<string, string[]>();
    for (const agent of [
      ...office.rooms.flatMap((room) => room.roomAgents),
      ...office.receptions.flatMap((reception) => reception.waitingAgents),
      ...office.barAgents,
    ])
      if (agent.semanticStatus === "working" && agent.harness)
        standing.set(agent.harness, [
          ...(standing.get(agent.harness) ?? []),
          agent.nodeId,
        ]);
    const hall = townLimitsHall(data, published, standing, now);
    const boards = [...hall.full, ...(hall.other ?? [])];
    const open = Object.fromEntries(
      boards.filter((b) => b.atWork > 0).map((b) => [b.harness, b.atWork]),
    );
    const figures = Object.fromEntries(
      boards
        .filter((b) => b.agents.length > 0)
        .map((b) => [b.harness, b.agents.length]),
    );
    return { lights, open, figures, cli, usage: data.at_work };
  };

  const agree = (
    seen: Awaited<ReturnType<typeof views>>,
    want: Record<string, number>,
    line: string,
  ) => {
    expect(seen.lights).toEqual(want);
    expect(seen.open).toEqual(want);
    expect(seen.figures).toEqual(want);
    expect(seen.usage).toEqual(want);
    expect(seen.cli).toBe(line);
  };
  agree(
    await views(),
    { claude: 3, codex: 1 },
    "At work now: Claude Code 3, Codex 1",
  );

  // The laptop's herdr-core stops answering: its agent is unknown, so at
  // work nowhere.
  world.offline("core");
  agree(
    await views(),
    { claude: 2, codex: 1 },
    "At work now: Claude Code 2, Codex 1",
  );

  // Codex finishes its turn: it lights nothing and stands at no board,
  // whatever the usage read last saw it answer.
  world.status("box", "idle");
  agree(await views(), { claude: 2 }, "At work now: Claude Code 2");
});

test("one usage read: a login that must sign in again reads needs a sign-in in Town, the observatory, Board and the CLI from the service's flag alone", async () => {
  const { usageFixture } = await import(
    "../../../web/src/world/usage/usageFixture"
  );
  const { townFuelGauge, townFuelGauges, townFuelNotes, townFuelNoteText } =
    await import("../../../web/src/world/town/townLimits");
  const { townObservatoryFrom } = await import(
    "../../../web/src/world/town/townObservatoryModel"
  );
  const { townLimitsHall } = await import(
    "../../../web/src/world/town/townObservatoryInsideModel"
  );
  const { usageLimitReason } = await import("../../../shared/usageLimitText");
  const now = Date.UTC(2026, 10, 18, 12);
  const cli = async (data: unknown) => {
    const out: string[] = [];
    const context = {
      version: "0.0.0-test",
      runtime: { env: {} },
      log: (line: string) => out.push(line),
      error: (line: string) => out.push(line),
    } as unknown as CliContext;
    await runWorldCommand(
      "usage",
      [],
      context,
      async () => ({ ok: true, result: data }),
      true,
    );
    return out.join("\n").split("\n");
  };
  // Every view and the CLI on one read: which harnesses each says needs a
  // sign-in, and in what words.
  const signIns = async (
    data: ReturnType<typeof usageFixture>,
  ): Promise<Record<string, string[]>> => {
    const gauges = townFuelGauges(data.limits, now);
    const notes = townFuelNotes(data.limits, gauges);
    const observatory = townObservatoryFrom(data, new Map(), now);
    if (observatory.status !== "ready") throw new Error("expected a reading");
    const hall = townLimitsHall(
      data,
      new Map([["claude", 1]]),
      new Map([["claude", [1]]]),
      now,
    );
    // Board's facts dock reads these same gauges and notes
    // (boardFuelText, boardFuelNoteText; worded in townLimits.test.ts).
    return {
      town: [
        ...gauges.filter((g) => g.signIn).map((g) => g.harness),
        ...notes.filter((n) => n.kind === "sign-in").map((n) => n.harness),
      ],
      observatory: observatory.dials
        .filter((d) => d.signIn)
        .map((d) => d.harness),
      hall: [...hall.full, ...(hall.other ?? [])]
        .filter((h) => h.signIn)
        .map((h) => h.harness),
      // The CLI prints the service's reason; it says "Needs a sign-in" by
      // putting those words before that reason.
      cli: await cli(data).then((lines) =>
        data.limits
          .filter((l) =>
            lines.some(
              (line) =>
                line.startsWith(
                  `Limits ${harnessName(l.harness)} on ${l.connection_id}: `,
                ) && line.includes(`Needs a sign-in: ${l.reason}`),
            ),
          )
          .map((l) => l.harness),
      ),
    };
  };
  // The service flags Claude's login on this host: every view and the CLI
  // say so, with the same words.
  const data = usageFixture(now, "signin", { group_by: "run", window: "7d" });
  const flagged = data.limits.filter((l) => l.needs_sign_in);
  expect(flagged.map((l) => l.harness)).toEqual(["claude"]);
  expect(flagged[0]!.reason).not.toContain("Needs a sign-in");
  const said = usageLimitReason(flagged[0]!)!;
  expect(said).toStartWith("Needs a sign-in: ");
  expect(await signIns(data)).toEqual({
    town: ["claude"],
    observatory: ["claude"],
    hall: ["claude"],
    cli: ["claude"],
  });
  const notes = townFuelNotes(data.limits, townFuelGauges(data.limits, now));
  expect(townFuelNoteText(notes.find((n) => n.harness === "claude")!)).toBe(
    `${harnessName("claude")} limits: ${said}`,
  );
  expect(await cli(data)).toContain(
    `Limits ${harnessName("claude")} on ${flagged[0]!.connection_id}: ${said}`,
  );
  // Older numbers turned stale by the sign-in say it beside their levels.
  const stale = {
    ...data.limits.find((l) => l.harness === "codex")!,
    state: "stale" as const,
    reason: flagged[0]!.reason,
    needs_sign_in: true,
  };
  expect(townFuelGauge(stale, now)!.signIn).toBe(usageLimitReason(stale));
  expect((await cli({ ...data, limits: [stale] })).join("\n")).toContain(
    `; ${usageLimitReason(stale)}`,
  );
  // Without the flag, a reason worded like a sign-in is no sign-in anywhere.
  const lookalike = {
    ...data,
    limits: data.limits.map((l) => ({
      ...l,
      reason: l.reason && `Needs a sign-in: ${l.reason}`,
      needs_sign_in: false,
    })),
  };
  expect(await signIns(lookalike)).toEqual({
    town: [],
    observatory: [],
    hall: [],
    cli: [],
  });
});

// The warehouse (town-warehouse-inside task 2.3): World sorts each open pull
// request into one bay and reads its author once; the warehouse's yard, its
// sign, its loading floor and the Shipyard's count read that bay in every
// browser, and a failed refresh moves every one alike.
test("bays: World publishes each pull request's bay and author once; the yard, sign, floor and Shipyard agree", async () => {
  const node = (number: number, fields: Record<string, unknown>) => ({
    number,
    title: `Synthetic change ${number}`,
    url: `https://github.com/example-org/widgets/pull/${number}`,
    isDraft: false,
    state: "OPEN",
    updatedAt: "2026-01-01T00:00:00Z",
    headRefName: `agent/change-${number}`,
    reviewDecision: "REVIEW_REQUIRED",
    mergeable: "MERGEABLE",
    repository: { nameWithOwner: "example-org/widgets" },
    headRepository: { nameWithOwner: "example-org/widgets" },
    author: { login: "synthetic-you" },
    commits: {
      nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }],
    },
    ...fields,
  });
  const data = {
    authored: {
      nodes: [
        node(1, {
          commits: {
            nodes: [{ commit: { statusCheckRollup: { state: "FAILURE" } } }],
          },
        }),
        // The newest open pull request: its project comes first (#1803).
        node(2, { isDraft: true, updatedAt: "2026-01-02T00:00:00Z" }),
      ],
    },
    reviewing: {
      nodes: [
        node(3, {
          author: { login: "synthetic-colleague" },
          repository: { nameWithOwner: "example-org/docs" },
          headRepository: { nameWithOwner: "example-org/docs" },
          url: "https://github.com/example-org/docs/pull/3",
        }),
      ],
    },
    assigned: { nodes: [] },
    merged: { nodes: [] },
    issues: { nodes: [] },
    // Someone else's, in a repository World follows: no role, its own bay.
    followed: {
      isArchived: false,
      pullRequests: {
        nodes: [node(4, { author: { login: "synthetic-crew" } })],
        pageInfo: { hasNextPage: false },
      },
    },
  };
  let now = 1_800_000_000_000;
  let fail = false;
  const run: RunProcess = async (argv) =>
    argv[0] !== "gh"
      ? { code: 1, stdout: "", stderr: "" }
      : argv[1] === "auth"
        ? { code: 0, stdout: "", stderr: "" }
        : fail
          ? { code: 1, stdout: "", stderr: "" }
          : { code: 0, stdout: JSON.stringify({ data }), stderr: "" };
  const sources = new SourcesService({
    settings: { jira: { enabled: false } },
    persistSettings: async () => {},
    secrets: { read: () => ({}), write: () => {} },
    run,
    topology: async () => [],
    resolver: new CheckoutResolver(run, () => ({ kind: "local" })),
    now: () => now,
  });
  // Two browsers read the same published answer.
  const browsers = async (force = false) => {
    const body = JSON.stringify(await sources.snapshot(force));
    return [
      parseWorldSources(JSON.parse(body)),
      parseWorldSources(JSON.parse(body)),
    ];
  };
  const views = (snapshot: ReturnType<typeof parseWorldSources>) => {
    const office = townWarehouse(snapshot);
    if (office.status !== "open") throw new Error(`warehouse ${office.status}`);
    const floor = townWarehouseFloor(office.parcels, TOWN_WAREHOUSE_NO_FILTER);
    return {
      published: snapshot.items.map((item) => [
        item.number,
        item.bay?.name,
        item.author ?? null,
      ]),
      yard: office.parcels.map((parcel) => [
        parcel.number,
        parcel.bay,
        parcel.author,
      ]),
      sign: office.counts,
      floor: Object.fromEntries(
        floor.bays.map((bay) => [bay.bay, bay.matching.map((p) => p.number)]),
      ),
      // World's published project order, as each browser decoded it.
      projects: snapshot.pullRequestProjects,
      // The warehouse's storeys: World's published order, newest first.
      storeys: townWarehouseStoreys(
        office.parcels,
        TOWN_WAREHOUSE_NO_FILTER,
        (snapshot.pullRequestProjects ?? []).map((project) => project.repo),
      ).map((storey) => storey.repo),
    };
  };
  const first = (await browsers()).map(views);
  expect(first[0]).toEqual(first[1]!);
  const [view] = first;
  expect(
    Object.fromEntries(view!.published.map(([n, bay, who]) => [n, [bay, who]])),
  ).toEqual({
    1: ["failing", "synthetic-you"],
    2: ["draft", "synthetic-you"],
    3: ["your_review", "synthetic-colleague"],
    4: ["waiting", "synthetic-crew"],
  });
  // The yard, the sign and the floor read the published bay, not their own.
  for (const [number, bay, author] of view!.yard)
    expect(view!.published).toContainEqual([number, bay, author]);
  expect(view!.floor).toMatchObject({
    failing: [1],
    draft: [2],
    your_review: [3],
    waiting: [4],
    ready: [],
  });
  expect(view!.sign).toMatchObject({ failing: 1, draft: 1, ready: 0 });
  // The service publishes the order once; no browser derives it.
  expect(
    JSON.parse(JSON.stringify(sources.current())).pullRequestProjects,
  ).toEqual(view!.projects);
  expect(view!.projects).toEqual([
    { repo: "example-org/widgets", open: 3 },
    { repo: "example-org/docs", open: 1 },
  ]);
  expect(view!.storeys).toEqual(["example-org/widgets", "example-org/docs"]);

  // A failed refresh: every pull request waits, unknown, in every view.
  fail = true;
  now += 5_000;
  const failed = (await browsers(true)).map(views);
  expect(failed[0]).toEqual(failed[1]!);
  expect(new Set(failed[0]!.published.map(([, bay]) => bay))).toEqual(
    new Set(["waiting"]),
  );
  expect(failed[0]!.floor.waiting).toHaveLength(4);
  expect(failed[0]!.sign).toMatchObject({ unknown: 4, failing: 0, ready: 0 });
});

// usage-price-list (#1890): World prices usage once. The price status it
// publishes (`usage_prices`) is what City hall's expenses board, Settings →
// Usage prices (both read the browser replica) and `herdr-world usage` say;
// your own rates and the daily download change through World's setting
// command, and a failed download reaches every view with the kept list.
test("usage prices: City hall, Settings and the CLI's usage say World's one price list", async () => {
  const { UsagePriceBook } = await import("../usage/price-book");
  const { WorldUsageAnalyticsService } = await import("../usage/analytics");
  const { UsageActivity } = await import("../usage/activity");
  const { townPriceCaveat } = await import(
    "../../../web/src/world/town/townExpenses"
  );
  const { usagePriceText } = await import("../../../shared/usagePrices");
  type Book = InstanceType<typeof UsagePriceBook>;
  // Filled in once the service exists (it reads its settings file).
  const made: { book?: Book } = {};
  const heard: (() => void)[] = [];
  const world = service(twoMachines, undefined, undefined, undefined, {
    usage: {
      lastLimits: () => null,
      onLimits: () => () => {},
      prices: {
        status: () =>
          made.book ? made.book.status() : Promise.reject(new Error("not yet")),
        onChange(listener) {
          heard.push(listener);
          return () => {};
        },
      },
    },
  });
  const tasks: (() => void)[] = [];
  const requests: string[] = [];
  const pricesDir = mkdtempSync(join(tmpdir(), "world-prices-"));
  const rates = (input: number) => ({
    input,
    output: input * 5,
    cache_read: input / 10,
    cache_write: input * 1.25,
  });
  const book = new UsagePriceBook({
    settings: world.settings,
    clock: { now: () => Date.UTC(2026, 11, 20), monotonic: () => 0 } as never,
    scheduler: {
      schedule(run: () => void) {
        tasks.push(run);
        return { cancel() {} };
      },
    } as never,
    path: join(pricesDir, "usage-prices.json"),
    // The download fails: no network in this World.
    fetch: async (url) => {
      requests.push(url);
      throw new Error("offline");
    },
    builtin: {
      version: "builtin-2026-12-01",
      date: "2026-12-01",
      models: { "claude-test-1": rates(3) },
    },
  });
  made.book = book;
  book.onChange(() => {
    for (const listener of heard) listener();
  });
  world.world.publishWorld();
  const replicas = [browser(world.reply), browser(world.reply)];
  const cliPrices = async () => {
    const status = (await book!.current()).status;
    const analytics = new WorldUsageAnalyticsService({
      usage: async () =>
        ({
          version: 1,
          incarnation: "usage-prices-cross-view",
          observed_at: 1,
          window: { kind: "today", from: 0, until: 1 },
          retention_days: 7,
          truncated: false,
          entities: [],
          sources: [],
          limits: [],
          prices: status,
        }) as unknown as WorldUsageSnapshot,
      topology: async () => (await world.reply()) as WorldSnapshotResult,
      sources: async () => ({
        observedAt: 1,
        refreshing: false,
        sources: [],
        links: [],
        actions: [],
        items: [],
      }),
      activity: new UsageActivity(),
      project: async () => null,
      current: () => true,
    });
    const data = await analytics.get({});
    const out: string[] = [];
    await runWorldCommand(
      "usage",
      [],
      {
        version: "0.0.0-test",
        runtime: { env: {} },
        log: (line: string) => out.push(line),
        error: (line: string) => out.push(line),
      } as unknown as CliContext,
      async () => ({ ok: true, result: data }),
      true,
    );
    return out
      .join("\n")
      .split("\n")
      .filter((line) => /^(Prices|Estimated USD): /.test(line));
  };
  /** What every view says: each browser's City hall and Settings, and the CLI. */
  const agree = async (want: string) => {
    for (const replica of replicas) await replica.refresh();
    const published = ((await world.reply()) as { usage_prices?: unknown })
      .usage_prices;
    for (const replica of replicas) {
      const status = replica.get().usagePrices!;
      expect(status).toEqual(published as typeof status);
      // Settings → Usage prices shows this line; City hall explains with it.
      expect(usagePriceText(status)).toBe(want);
      expect(townPriceCaveat(status).explain.startsWith(`${want}. `)).toBe(
        true,
      );
    }
    const cli = await cliPrices();
    expect(cli[0]).toBe(`Prices: ${want}`);
    expect(cli[1]).toContain("what this use would cost at API prices");
  };

  // A fresh World: the built-in list, no download asked for.
  await agree("Built-in price list from 2026-12-01");
  expect(requests).toEqual([]);

  // Your own rate, set once through World, shows in every view.
  const own = { models: { "claude-test-1": rates(9) } };
  expect(
    await world.world.settingCommands.submit({
      id: "price-1",
      entity: { kind: "setting", key: "usagePriceRates" },
      field: "value",
      expected: null,
      value: own,
    }),
  ).toMatchObject({ state: "stored" });
  await agree("Built-in price list from 2026-12-01 · 1 own rate");
  for (const replica of replicas)
    expect(replica.get().usagePrices?.own).toEqual({
      count: 1,
      from: "settings",
      models: own.models,
    });

  // The daily download switched on fails: every view keeps the list and
  // says why and when.
  await world.world.settingCommands.submit({
    id: "price-2",
    entity: { kind: "setting", key: "usagePriceRefresh" },
    field: "value",
    expected: null,
    value: "on",
  });
  await agree("Built-in price list from 2026-12-01 · 1 own rate");
  const downloaded = new Promise<void>((done) => book!.onChange(done));
  tasks.shift()!();
  await downloaded;
  await agree(
    "Built-in price list from 2026-12-01 · 1 own rate. Last download failed on 2026-12-20 (could not reach the price list); the list from 2026-12-01 is kept",
  );
  expect(requests).toEqual([
    "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json",
  ]);
  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
  }[];
  expect(history.map((change) => change.summary).sort()).toEqual([
    "Daily price download on",
    "Own prices (1 model)",
  ]);
  await book.close();
  rmSync(pricesDir, { recursive: true, force: true });
});

// usage-ping (#1936): World derives the usage ping's status once. Every
// browser's Settings card and Settings → Privacy read the published
// `usage_ping` from the replica, so they ask, hide and preview alike; the
// choice changes only through World's setting command, which the CLI's
// history lists, and the ping sends exactly the payload every view previews.
test("usage ping: every browser asks alike, a choice through World reaches all, and the ping sends the previewed payload", async () => {
  const { UsagePing } = await import("../service/usage-ping");
  const made: { ping?: InstanceType<typeof UsagePing> } = {};
  const world = service(
    twoMachines,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    () => made.ping ?? null,
  );
  const tasks: (() => void)[] = [];
  const bodies: string[] = [];
  let sent: () => void = () => {};
  const ping = new UsagePing({
    settings: world.settings,
    clock: { now: () => Date.UTC(2026, 11, 20), monotonic: () => 0 } as never,
    scheduler: {
      schedule(run: () => void) {
        tasks.push(run);
        return { cancel() {} };
      },
    } as never,
    version: "0.4.2",
    os: "linux",
    arch: "x64",
    channel: "npm",
    env: { HERDR_WORLD_USAGE_PING_URL: "https://collector.example.org/ping" },
    random: () => 0,
    fetch: async (_url, init) => {
      bodies.push(String(init?.body));
      sent();
      return new Response(null, { status: 204 });
    },
  });
  made.ping = ping;
  await ping.start();
  world.world.publishWorld();
  const replicas = [browser(world.reply), browser(world.reply)];
  /** What every browser's card and Privacy page read. */
  const agree = async () => {
    for (const replica of replicas) await replica.refresh();
    const published = ((await world.reply()) as { usage_ping?: unknown })
      .usage_ping;
    for (const replica of replicas)
      expect(replica.get().usagePing).toEqual(published as never);
    return replicas[0]!.get().usagePing!;
  };

  // A fresh World asks in every browser and sends nothing.
  expect(await agree()).toMatchObject({
    choice: null,
    ask: true,
    sending: false,
    endpoint: "https://collector.example.org/ping",
  });
  expect(tasks).toHaveLength(0);

  // Ask later, chosen in one browser, stops the card in every browser.
  expect(
    await world.world.settingCommands.submit({
      id: "ping-1",
      entity: { kind: "setting", key: "usagePing" },
      field: "value",
      expected: null,
      value: "later",
    }),
  ).toMatchObject({ state: "stored" });
  expect(await agree()).toMatchObject({ choice: "later", ask: false });
  expect(bodies).toEqual([]);

  // Yes: every browser shows it on, and the ping carries the payload they preview.
  await world.world.settingCommands.submit({
    id: "ping-2",
    entity: { kind: "setting", key: "usagePing" },
    field: "value",
    expected: "later",
    value: "on",
  });
  const on = await agree();
  expect(on).toMatchObject({ choice: "on", ask: false, sending: true });
  const delivered = new Promise<void>((done) => {
    sent = done;
  });
  tasks.shift()!();
  await delivered;
  expect(bodies).toEqual([JSON.stringify(on.payload)]);

  const history = JSON.parse(await world.cli(["history", "--json"])).result as {
    summary: string;
  }[];
  expect(history.map((change) => change.summary).sort()).toEqual([
    "Usage ping ask later",
    "Usage ping on",
  ]);
  await ping.close();
});

test("app publication: Desk columns survive the browser replica and match ls without private text", async () => {
  const source = service({
    ...sharedSocket,
    statuses: {
      "tui-default": "blocked",
      "tui-profile": "done",
      second: "working",
      remote: "idle",
    },
  });
  const replicas = [browser(source.reply), browser(source.reply)];
  await Promise.all(replicas.map((replica) => replica.refresh()));
  const snapshot = await source.snapshots.snapshot();
  const listed = JSON.parse(await source.cli(["ls", "--json"])).result;
  expect(listed.contract_version).toBe(1);
  const columns = snapshot.connections.flatMap((c) => c.desk_columns ?? []);
  expect(listed.desk_columns).toEqual(columns);
  expect(new Set(columns.map((entry) => entry.column))).toEqual(
    new Set(["needs", "review", "working", "quiet"]),
  );
  for (const replica of replicas) {
    const world = readWorldObject(replica.get().connections);
    const web = publishedDeskLeaves(world.leaves, world.deskColumns);
    for (const [column, leaves] of Object.entries(web))
      expect(leaves.map((leaf) => leaf.desk)).toEqual(
        columns.filter((row) => row.column === column),
      );
  }
  const privateText = "PRIVATE-TEXT-SENTINEL";
  for (const connection of snapshot.connections)
    for (const pane of connection.snapshot?.panes ?? [])
      Object.assign(pane, {
        request: privateText,
        report: privateText,
        question: privateText,
        lines: [privateText],
        desk_receipt: {
          ask: privateText,
          report: privateText,
          started_at: null,
          ended_at: null,
        },
      });
  expect(JSON.stringify(worldLs(snapshot))).not.toContain(privateText);
  const pane = listed.connections.flatMap(
    (c: { workspaces: { tabs: { panes: unknown[] }[] }[] }) =>
      c.workspaces.flatMap((w) => w.tabs.flatMap((t) => t.panes)),
  )[0];
  expect(pane.actions).toEqual([
    { id: "open-terminal", label: "Open terminal", why: null },
    { id: "move-desk", label: "Move desk", why: null },
  ]);
});

test("Board show reads the published complete document and zones without native effects", async () => {
  const source = service();
  await source.board.patch([
    {
      op: "note.put",
      note: {
        id: "note",
        text: "Synthetic note",
        color: "yellow",
        x: 10,
        y: 20,
      },
    },
    {
      op: "shape.put",
      shape: {
        id: "drawing",
        kind: "rect",
        color: "ink",
        x: 5,
        y: 6,
        w: 100,
        h: 50,
      },
    },
  ]);
  source.world.publishWorld();
  const result = JSON.parse(
    await source.cli(["board", "show", "--json"]),
  ).result;
  expect(result).toMatchObject({
    revision: source.board.get().revision,
    notes: [{ id: "note", text: "Synthetic note", x: 10, y: 20 }],
    shapes: [{ id: "drawing", kind: "rect" }],
  });
  expect(result.layout).toEqual(source.board.get().layout);
  expect(result.strings).toEqual(source.board.get().strings);
  expect(result.zones.hosts.length).toBeGreaterThan(0);
  expect(source.writes).toHaveLength(0);
});
