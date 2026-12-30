import { actingHost } from "../../testing/actingHost";
import { withTestClock } from "../testing/testClock";
import { townCanvasPhase } from "./TownCanvas.cases";
import {
  clock,
  townCanvasRenderer,
} from "../testing/installTownCanvasRenderer";
import { injectTownRenderer } from "./townRendererPort";
import { installTownMasterFixture } from "../testing/townMasterFixture";
import { checkSlowTownFlight } from "./townSlowFlight.browser";
import { checkCoreDesks } from "./coreTownMoves.browser";
import { prepareTownEdgeDrop } from "./townEdgeScroll.browser";
import { checkTownEdgeArrows } from "./townEdgeArrows.browser";
import { selectThenOpen } from "./townSelectThenOpen.browser";
import { prepareTownRoomCard } from "./townRoomCard.browser";
import { checkTownBuildingSigns } from "./townBuildingSigns.browser";
import { checkTownContextLoss } from "./townContextLoss.browser";
import { checkTownReceptionFilter } from "./townReceptionFilter.browser";
import { checkTownReceptionMarquee } from "./townReceptionMarquee.browser";
window.__HERDR_WORLD_RENDERER_DEBUG__ = true;
import { TERMINAL_COMPOSER_REQUEST_EVENT } from "../terminalComposerRequest";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Pane, Tab, Workspace } from "../../types";
import {
  worldRuntimeStore,
  type WorldRuntimeConnection,
} from "../runtimeStore";
import { resolveWorldAppearance } from "../../../../shared/worldAppearance";
import {
  harnessSupports,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import {
  hostColorKey,
  type TerminalColorName,
  workspaceColorKey,
} from "../../../../shared/terminalColor";
import type { WorldObject } from "../worldObject";
import { publishedWorldObject } from "../testing/publishedNames";
import TownView from "../TownView";
import { AgentLauncherDialog } from "../AgentLauncherDialog";
import { WORLD_AGENT_LAUNCH_EVENT, type LaunchTarget } from "../agentProfiles";
import { sharedAsksStore, type WorldAsk } from "../worldAsks";
import { sharedDeskStore } from "../deskStateStore";
import { markReviewed } from "../useReviewedWork";
import type { AnswerNotice } from "../worldAnswerDeliveries";
import {
  checkOverviewRoomHover,
  checkTownRoomPlates,
} from "./townRoomPlates.browser";
import { checkApartmentsTry, checkTownCenter } from "./townCenter.browser";
import { checkTownPlaces } from "./townPlaces.browser";
import { checkTownInPlace } from "./townInPlace.browser";
import { FeatureHosts } from "../../features/FeatureHosts";
import { NeedsYouHost } from "../NeedsYouTab";
import { WorldViewPicker } from "../WorldViewPicker";
import { setApartmentsClient } from "../places/apartments/useApartments";
import { setMemoryFixtureForTests } from "../memory/memoryFixture";
import { fixtureApartmentsClient } from "../testing/apartmentsFixture";
import { checkTownBusTrip } from "./townBusTrip.browser";
import type { BinState } from "../../../../shared/bin";
import { checkTownRoomFold, tapTownControl } from "./townRoomFold.browser";
import type { BoardDocument, BoardOp } from "../board/boardDocument";
import {
  WorldPanelsContext,
  type WorldPanelEntry,
} from "../windows/WorldPanel";
import { TOWN_SHAPES, townShapeFor } from "./townLayout";
import { setTownDaylightMode, townDaylightMode } from "../spatial/daylight";
import "../../components/TerminalView.css";
import "../../components/MobileControls.css";
import { requestTrace } from "../devtools/trace";
import { initializeLayoutPreferences } from "../../layoutPreferences";
import {
  bridge,
  type BridgeControlMsg,
  type ConnectionClient,
} from "../../api";
import { NeedsYouCounter } from "../NeedsYouTab";
import { needsYouLeafKey, needsYouState } from "../needsYou";
import { worldSourcesStore } from "../worldSources";
import "../world.css";
import {
  joinGroup,
  leaveGroups,
  observedSpawnClaims,
  type RelationGroup,
  type SpawnClaim,
  type TerminalRef,
} from "../../../../shared/relations";
import {
  connectionObservations,
  publishedRelationsAndTeams,
} from "../testing/relationsFixture";
import { worldLocalStorage } from "../../browserStorage";
import {
  readOfficePreferences,
  WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
  writeOfficePreferences,
} from "../officePreferences";
import { waitForElement } from "../testing/waitForElement";
import { publishFixtureNeedsYou } from "../testing/needsYouFixture";
import { BIN_DROP_HOLD_MS } from "../bin/binDrop";
import { WorldBin } from "../bin/WorldBin";

/*
 * Synthetic Office town fixture. `?mode=test` runs checks and posts them to
 * /result; `?mode=preview` keeps running with changing statuses for review.
 * Every host, workspace and agent name here is invented.
 */

const params = new URL(location.href).searchParams;
const mode = params.get("mode") ?? "test";
const scaleToken = params.get("scale") ?? "typical";
const { scale, phase } = townCanvasPhase(scaleToken);
if (scale.startsWith("in-place")) {
  // The synthetic test place (TownInPlaceFixture.tsx) stands in Town.
  const url = new URL(location.href);
  url.searchParams.set("townInPlaceFixture", "");
  history.replaceState(history.state, "", url);
}
if (scale === "places") {
  // Synthetic residents and memory, so Apartments and the Library open.
  setApartmentsClient(fixtureApartmentsClient(Date.now()));
  setMemoryFixtureForTests(true);
  // A busy week's usage, so the observatory's sign is at its widest (#1351).
  const url = new URL(location.href);
  url.searchParams.set("usageFixture", "busy");
  history.replaceState(history.state, "", url);
}
const failures: string[] = [];
const check = (condition: boolean, message: string) => {
  if (!condition) failures.push(message);
};
// Each case measures at the exact CSS viewport it names, not a wider one (#643).
const exactViewport = params.get("viewport");
if (exactViewport)
  check(
    `${window.innerWidth}x${window.innerHeight}` === exactViewport,
    `the ${exactViewport} case ran in a ${window.innerWidth}x${window.innerHeight} CSS viewport`,
  );
const advance = () => clock.frame();
const progress: { at: number; waitingFor: string; frames: number }[] = [];
Object.assign(window, { __townCheckProgress: progress });
async function waitFor(
  condition: () => boolean,
  message: string | (() => string),
) {
  progress.push({
    at: Math.round(performance.now()),
    waitingFor: typeof message === "string" ? message : "rendered geometry",
    frames: window.__HERDR_TOWN_RENDERER__?.frames ?? 0,
  });
  await clock.until(
    condition,
    typeof message === "string" ? message : message(),
    20_000,
    // These checks observe the real scene/DOM, not pixels. Keep native layout
    // events, but request a raster only at an explicit frame or capture wait.
    { render: false },
  );
}

function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOSTS = [
  {
    id: "local",
    label: "atlas",
    rooms: [
      "orbit",
      "harbor",
      "meadow",
      "lantern",
      "summit",
      "delta",
      "quarry",
      "willow",
    ],
  },
  {
    id: "build",
    label: "nova",
    rooms: [
      "gateway",
      "ledger",
      "canvas",
      "pocket",
      "compass",
      "keystone",
      "relay",
      "almanac",
    ],
  },
  {
    id: "lab",
    label: "lab",
    rooms: [
      "prism",
      "sextant",
      "archive",
      "notebook",
      "forge",
      "bench",
      "manuscript",
      "sandbox",
    ],
  },
];
// Harnesses Chat reads, so every agent here opens on Chat; one Chat cannot
// read opens its terminal (WorldTerminalHandoff covers that).
const AGENTS = ["claude", "codex", "pi"];
const NAMES = [
  "Mira",
  "Juno",
  "Theo",
  "Ivy",
  "Sol",
  "Pip",
  "Rae",
  "Ezra",
  "Lux",
  "Nia",
  "Kai",
  "Bo",
  "Wren",
  "Odin",
  "Fay",
  "Ada",
  "Moe",
  "Lyn",
  "Tess",
  "Ari",
];
const STATUSES = [
  "working",
  "working",
  "working",
  "working",
  "working",
  "done",
  "idle",
  "working",
];

type Topology = { connections: WorldRuntimeConnection[]; agentPanes: Pane[] };

function topology(seed: number): Topology {
  const r = random(seed);
  const agentPanes: Pane[] = [];
  const connections = HOSTS.map((host): WorldRuntimeConnection => {
    const roomNames =
      scale === "fold"
        ? host === HOSTS[0]
          ? ["fold-room"]
          : [`${host.id}-room`]
        : scale === "fold-protected"
          ? host === HOSTS[0]
            ? ["all-protected-room"]
            : [`${host.id}-room`]
          : scale === "incremental"
            ? host === HOSTS[0]
              ? ["incremental-room"]
              : [`${host.id}-room`]
            : scale === "recovery" || scale === "context"
              ? host.rooms.slice(0, 1)
              : scale === "navigation"
                ? host === HOSTS[0]
                  ? Array.from(
                      { length: 128 },
                      (_, index) => `focus-room-${index}`,
                    )
                  : [`${host.id}-destination`]
                : scale === "max" || scale === "plates"
                  ? host.rooms
                  : host.rooms.slice(0, 5 + Math.floor(r() * 4));
    const workspaces: Workspace[] = [];
    const tabs: Tab[] = [];
    const panes: Pane[] = [];
    roomNames.forEach((roomName, roomIndex) => {
      const workspaceId = `${host.id}-${roomName}`;
      // Extended rooms: agents spawning agents fill the first rooms far past
      // the owner's 2026-10-17 estimate of 11-15 desks.
      const extended =
        (scale === "extended" || scale === "protected") && host === HOSTS[0]
          ? [scale === "protected" ? 160 : 100, 50, 24][roomIndex]
          : 0;
      const deskCount =
        scale === "incremental" && host === HOSTS[0] && roomIndex === 0
          ? 100
          : (scale === "fold" || scale === "fold-protected") &&
              host === HOSTS[0] &&
              roomIndex === 0
            ? 26
            : scale === "recovery" || scale === "context"
              ? 4
              : scale === "navigation" || scale === "plates"
                ? 1
                : extended
                  ? extended
                  : scale === "max"
                    ? 11 + Math.floor(r() * 5)
                    : 3 + Math.floor(r() * r() * 13);
      let paneTotal = 0;
      const foldStatuses =
        scale === "fold" && host === HOSTS[0] && roomIndex === 0
          ? Array.from({ length: deskCount }, (_, index) =>
              index === 0 || index === 24
                ? "blocked"
                : index === 25
                  ? "done"
                  : index < 3
                    ? "working"
                    : "idle",
            )
          : scale === "fold-protected" && host === HOSTS[0]
            ? Array.from({ length: deskCount }, () => "working")
            : null;
      const plateStatuses =
        scale === "plates"
          ? [
              [
                "working",
                "working",
                "blocked",
                "idle",
                "idle",
                "done",
                "done",
                "unknown",
              ],
              ["idle", "idle"],
              ["working", "blocked"],
              [],
              ["done", "unknown"],
              ["working"],
              ["blocked"],
              ["working", "working"],
            ][roomIndex]!
          : null;
      for (let d = 0; d < deskCount; d += 1) {
        const tabId = `${workspaceId}-tab-${d}`;
        // One crowded desk has more panes than drawn seats, and none focused:
        // a tap has nothing to go by, so it lists them.
        const crowded =
          !foldStatuses &&
          !plateStatuses &&
          host === HOSTS[0] &&
          roomIndex === 0 &&
          d === 0;
        const paneCount = foldStatuses
          ? 1
          : plateStatuses
            ? plateStatuses.length + 2
            : crowded
              ? 6
              : scale === "max"
                ? 3 + Math.floor(r() * 2)
                : 2 + Math.floor(r() * 3);
        const agents = foldStatuses
          ? 1
          : plateStatuses
            ? plateStatuses.length
            : Math.min(paneCount, 1 + (r() < 0.55 ? 1 : 0));
        tabs.push({
          tab_id: tabId,
          workspace_id: workspaceId,
          number: d + 1,
          label: `task ${d + 1}`,
          focused: d === 0,
          pane_count: paneCount,
          agent_status: "working",
        });
        for (let p = 0; p < paneCount; p += 1) {
          const isAgent = p < agents;
          const name = NAMES[Math.floor(r() * NAMES.length)]!;
          const pane: Pane = {
            pane_id: `${tabId}-pane-${p}`,
            terminal_id: `${tabId}-terminal-${p}`,
            workspace_id: workspaceId,
            tab_id: tabId,
            focused: p === 0 && !crowded,
            agent: isAgent ? AGENTS[Math.floor(r() * AGENTS.length)]! : "",
            agent_status: isAgent
              ? foldStatuses
                ? foldStatuses[d]!
                : plateStatuses
                  ? plateStatuses[p]!
                  : scale === "incremental"
                    ? d === 0
                      ? "done"
                      : "idle"
                    : STATUSES[Math.floor(r() * STATUSES.length)]!
              : "",
            task_summary: isAgent ? `${name} on ${roomName}` : undefined,
            revision: 1,
          };
          panes.push(pane);
          if (isAgent) agentPanes.push(pane);
        }
        paneTotal += paneCount;
      }
      workspaces.push({
        workspace_id: workspaceId,
        number: roomIndex + 1,
        label:
          scale === "plates"
            ? `${roomName} release planning, validation and follow-up for the next delivery across neighbouring rooms and working teams`
            : roomName,
        focused: roomIndex === 0,
        pane_count: paneTotal,
        tab_count: deskCount,
        active_tab_id: `${workspaceId}-tab-0`,
        agent_status: "working",
      });
    });
    // An agent in the first room spawned the one at the next desk.
    const [first] = workspaces;
    const child = panes.find(
      (pane) => pane.pane_id === `${first?.workspace_id}-tab-1-pane-0`,
    );
    if (child)
      (child as Pane & { tokens?: Record<string, string> }).tokens = {
        spawned_by: `${first!.workspace_id}-tab-2-pane-0`,
      };
    return {
      connectionId: host.id,
      label: host.label,
      source: "saved-profile",
      isDefault: host.id === "local",
      state: "ready",
      generation: 3,
      snapshotGeneration: 3,
      stale: false,
      actionable: true,
      snapshot: {
        workspaces,
        tabs,
        panes,
        // Screenshots only (?names=demo): Herdr names for every agent.
        agents:
          typeof location !== "undefined" &&
          new URLSearchParams(location.search).get("names") === "demo"
            ? panes
                .filter((pane) => pane.agent)
                .map((pane) => ({
                  pane_id: pane.pane_id,
                  terminal_id: pane.terminal_id,
                  agent: pane.agent,
                  agent_status: pane.agent_status,
                  name: pane.task_summary?.split(" ")[0]?.toLowerCase(),
                }))
            : [],
      },
    };
  });
  if (scale === "recovery") {
    connections.splice(2);
    Object.assign(connections[0]!, {
      state: "error",
      stale: true,
      actionable: false,
      // What World publishes for a saved host in error (#1869).
      authority: {
        state: "offline-stale",
        reason: "Synthetic tunnel failure",
        reconnect: true,
      },
    });
  }
  return { connections, agentPanes };
}

/*
 * A fake owner for every synthetic host: pane.read returns an invented screen
 * (a menu question for blocked agents) and pane.send_input is recorded.
 */
const sent: { paneId: string; text: string; keys: string[] }[] = [];
const moves: { method: string; params: Record<string, unknown> }[] = [];
/** Each host's tabs in Herdr's order, for tab.list. */
let herdrTabs: (connectionId: string) => unknown[] = () => [];
let herdrWorkspaces: (connectionId: string) => unknown[] = () => [];
let statusOf: (paneId: string) => string = () => "working";
const SCREENS = {
  blocked: [
    "● Updated the reception queue so the oldest agent waits first.",
    "",
    "  src/reception.ts  +18 -6",
    "",
    "Do you want to make this edit to src/reception.ts?",
    "❯ 1. Yes",
    "  2. Yes, and don't ask again this session",
    "  3. No, and tell the agent what to do differently (esc)",
  ],
  working: [
    "● Reading src/rooms.ts",
    "● Running the layout tests",
    "  ✓ 13 passed",
    "● Writing src/townLayout.ts",
    "✻ Thinking…",
  ],
};

// The service's conversation pushes, delivered as the bridge delivers them.
const controls = new Set<(control: BridgeControlMsg) => void>();
bridge.onControl = (handler) => {
  controls.add(handler);
  return () => controls.delete(handler);
};
const pushConversation = (connectionId: string, paneId: string) =>
  [...controls].forEach((handler) =>
    handler({
      type: "agent_conversation_changed",
      connection_id: connectionId,
      pane_id: paneId,
    }),
  );
const conversationCalls: { method: string; paneId: string }[] = [];
let latestText =
  "I'll sort the reception queue by when agents started waiting.\n\n| Queue | Order |\n|---|---|\n| reception | oldest first |";
(bridge as unknown as { connection: unknown }).connection = (
  connectionId: string,
  generation: number,
): ConnectionClient => ({
  connectionId,
  generation,
  serverRuntimeGeneration: generation,
  isCurrent: () => true,
  acceptsServerGeneration: () => true,
  call: actingHost(async (method: string, params?: Record<string, unknown>) => {
    const paneId = String(params?.pane_id ?? "");
    if (method === "pane.read") {
      const status = statusOf(paneId);
      return {
        text: (status === "blocked" ? SCREENS.blocked : SCREENS.working).join(
          "\n",
        ),
      };
    }
    if (method.startsWith("agent_conversation."))
      conversationCalls.push({ method, paneId });
    if (
      method === "agent_conversation.watch" ||
      method === "agent_conversation.unwatch"
    )
      return { ok: true };
    if (method === "agent_quest.list")
      return {
        // A quest belongs to its pane, whatever order the panes are asked in.
        quests: ((params?.pane_ids as string[] | undefined) ?? []).map(
          (pane_id) => {
            const index = [...pane_id].reduce(
              (sum, char) => sum + char.charCodeAt(0),
              0,
            );
            return {
              pane_id,
              agent: "claude",
              session_binding: "reported",
              quest:
                index % 2
                  ? null
                  : {
                      quest_version: 1,
                      // A loop has no steps: its pennant has no bar.
                      ...(index % 4
                        ? { source: "todo", tool: "TodoWrite" }
                        : {
                            source: "loop",
                            tool: "ScheduleWakeup",
                            iterations: 3,
                          }),
                      title: "Synthetic quest",
                      status: "active",
                      steps: [],
                      progress: { done: index % 3, total: index % 4 ? 3 : 0 },
                      started_at: "2026-01-01T00:00:00Z",
                      updated_at: "2026-01-01T00:00:01Z",
                      set_by: null,
                      helpers: 0,
                    },
            };
          },
        ),
      };
    if (method === "agent_conversation.latest")
      return conversationUnavailable
        ? {
            conversation_version: 1,
            pane_id: paneId,
            agent: "claude",
            agent_status: statusOf(paneId),
            session_binding: null,
            session_fingerprint: null,
            status: "unavailable",
            unavailable: {
              reason: "no_session",
              detail: "No saved session for this agent yet.",
            },
            latest: null,
          }
        : {
            conversation_version: 1,
            pane_id: paneId,
            agent: "claude",
            agent_status: statusOf(paneId),
            session_binding: "reported",
            session_fingerprint: "synthetic",
            status: "ok",
            unavailable: null,
            latest: {
              id: "a1",
              role: "assistant",
              kind: "message",
              text: latestText,
              sent_at: "2026-01-01T00:00:01Z",
            },
          };
    if (method === "tab.list") return { tabs: herdrTabs(connectionId) };
    if (method === "workspace.list")
      return { workspaces: herdrWorkspaces(connectionId) };
    if (method === "workspace.move") {
      moves.push({ method, params: { ...params, connectionId } });
      return { type: "ok" };
    }
    if (method === "tab.move") {
      moves.push({ method, params: { ...params, connectionId } });
      return { type: "tab_list", tabs: [] };
    }
    if (method === "pane.send_input") {
      sent.push({
        paneId,
        text: String(params?.text ?? ""),
        keys: (params?.keys as string[]) ?? [],
      });
      return {};
    }
    throw new Error(`unsupported ${method}`);
  }),
});

/*
 * World's Board store, as the service keeps it: terminal, workspace and host
 * colours (card.color), groups joined with the shared rules, and every patch
 * recorded.
 */
const boardPatches: { op: string; [key: string]: unknown }[] = [];
let boardDocument: BoardDocument = {
  version: 1,
  revision: 1,
  layout: { anchors: {}, offsets: {}, pinned: {}, folded: [], colors: {} },
  notes: [],
  strings: [],
  relations: { spawns: [] as SpawnClaim[], groups: [] as RelationGroup[] },
};
// `?colors=demo` (for screenshots) starts with chosen room and host colours.
if (params.get("colors") === "demo")
  boardDocument.layout.colors = {
    "local:local-orbit": "teal",
    "local:local-harbor": "pink",
    "@host:local": "purple",
    "@host:build": "orange",
  };
const boardListeners = new Set<
  (control: { type: string; revision?: number }) => void
>();
const worldBridge = bridge as unknown as {
  call(method: string, params?: Record<string, unknown>): Promise<unknown>;
  onControl(listener: (control: { type: string }) => void): () => void;
};
const bridgeCall = worldBridge.call.bind(bridge);
/** One open question from an agent (`herdr-world ask`), as the service keeps it. */
const askAnswers: { id: string; answer: string }[] = [];
const ledger = {
  version: 1,
  revision: 1,
  changes: [],
  results: [],
  asks: [
    {
      id: "q-synthetic-1",
      at: Date.now() - 90_000,
      actor: { label: "claude in w1:p2", verified: true },
      question: "Ship the reception fix now, or wait for review?",
      options: ["Ship", "Wait"],
      owner_only: true,
    } as WorldAsk,
  ],
};
const answerDeliveries = {
  revision: 0,
  incarnation: "town-summary-fixture",
  deliveries: [] as AnswerNotice[],
};
const publishAnswerDeliveries = () => {
  answerDeliveries.revision++;
  for (const handler of controls)
    handler({
      type: "world_ask_delivery_changed",
      revision: answerDeliveries.revision,
      incarnation: answerDeliveries.incarnation,
    });
};
const askDismissals: string[] = [];
/**
 * The service's Desk review record: one record per agent identity, a mark
 * naming the stop it reviewed. Undo clears only the exact mark it names.
 */
const deskReviews: Record<string, unknown>[] = [];
const desk = {
  revision: 0,
  records: [] as (Record<string, unknown> & { reviewed_stop: string | null })[],
};
const deskKeyOf = (identity: Record<string, unknown>) =>
  JSON.stringify([
    identity.connection_id,
    identity.connection_generation,
    identity.terminal_id,
    identity.agent_session_fingerprint ?? null,
  ]);
/** Agents put in the (fake) service's bin, which holds nobody. */
const binAdds: Record<string, unknown>[] = [];
/** A bin a check sets in place of the empty one (townBusTrip.browser.ts). */
let binShown: BinState | null = null;
const binState = () =>
  binShown ?? {
    epoch: "town-fixture",
    revision: binAdds.length,
    entries: [],
    closing: [],
    outcomes: [],
    bus: {
      speed_kmh: 36,
      route_m: 0,
      trip_ms: 0,
      elapsed_ms: null,
      stopped: false,
      trip: null,
      next_ms: 60_000,
      next_route_m: 500,
      next_trip_ms: 120_000,
      next_measured: false,
    },
  };
/**
 * World's colours for the shown hosts and the saved Board, as the service
 * publishes them in `world.snapshot`. This fixture has no service: it answers
 * that read with the colours alone and republishes after each Board change.
 */
let appearanceRevision = 1;
/** The shown hosts as `world.snapshot` lists them. */
const publishedConnections = () =>
  shownConnections.map((connection) => ({
    connection_id: connection.connectionId,
    label: connection.label,
    source: connection.source,
    is_default: connection.isDefault,
    state: connection.state,
    generation: connection.generation,
    snapshot_generation: connection.snapshotGeneration,
    stale: connection.stale,
    actionable: connection.actionable,
    ...(connection.authority ? { authority: connection.authority } : {}),
    snapshot: connection.snapshot && {
      workspaces: connection.snapshot.workspaces.map((row) => ({ ...row })),
      tabs: connection.snapshot.tabs.map((row) => ({ ...row })),
      panes: connection.snapshot.panes.map((row) => ({ ...row })),
      agents: [],
      coverage: {
        workspaces: connection.snapshot.workspaces.length,
        tabs: connection.snapshot.tabs.length,
        panes: connection.snapshot.panes.length,
        agent_panes: 0,
        status: { working: 0, idle: 0, blocked: 0, done: 0, unknown: 0 },
        by_workspace: [],
      },
    },
  }));
/**
 * Each shown host's harnesses as World publishes them (one list,
 * shared/harnessRegistry.ts), in World's order: registry harnesses first,
 * then one only the runtime reports. Claude, Codex, Pi and the made-up
 * Zephyr are installed; Oh My Pi and Kimi Code are not.
 */
const publishedHarnesses = (): WorldHostHarnesses[] =>
  shownConnections.map((connection) => ({
    connection_id: connection.connectionId,
    generation: connection.generation,
    read_at: 1,
    harnesses: (
      [
        ["claude", "ready"],
        ["codex", "ready"],
        ["pi", "ready"],
        ["omp", "not-installed"],
        ["kimi", "not-installed"],
        ["zephyr", "ready"],
      ] as const
    ).map(([harness, state]) => ({
      harness,
      readiness: null,
      state,
      supports: harnessSupports(harness),
      skills: [],
      servers: [],
    })),
  }));
const publishedAppearance = () =>
  resolveWorldAppearance(
    { board: boardDocument, profileOf: () => null },
    publishedConnections(),
  );
const publishAppearance = () => {
  appearanceRevision++;
  return withTestClock(clock, worldRuntimeStore.refresh());
};
worldBridge.call = async (method, params) => {
  if (method === "world.snapshot")
    return {
      revision: appearanceRevision,
      observed_at: 1,
      connections: publishedConnections(),
      appearance: publishedAppearance(),
      harnesses: publishedHarnesses(),
      ...publishedRelationsAndTeams(
        boardDocument.relations,
        connectionObservations(shownConnections),
      ),
    };
  if (method === "world.command" && params?.field === "colour") {
    // A room's or building's colour through World (world-agent-identity
    // 8.2): World's own store commits it, and the commit is its observation.
    const entity = params.entity as Record<string, string>;
    if (entity.kind !== "room" && entity.kind !== "host")
      return { ...params, state: "refused", detail: "Not in this fixture." };
    const key =
      entity.kind === "host"
        ? hostColorKey(entity.connection_id!)
        : workspaceColorKey(entity.connection_id!, entity.room_id!);
    const colors = (boardDocument.layout.colors ??= {});
    if (params.value) colors[key] = params.value as TerminalColorName;
    else delete colors[key];
    boardDocument = { ...boardDocument, revision: boardDocument.revision + 1 };
    void publishAppearance();
    return { ...params, state: "stored", observed: params.value, at: 1 };
  }
  if (method === "world.command" && params?.field === "placement") {
    // A desk's or agent's move through World (world-one-object 9.1), recorded
    // as the request it stands for. This fixture has no service, so World
    // answers with the move already seen where it went.
    const entity = params.entity as Record<string, unknown>;
    const desk = entity.kind === "tab";
    moves.push({
      method: desk ? "world.command:desk" : "world.command:agent",
      params: {
        connectionId: entity.connection_id,
        ...(desk
          ? { tab_id: entity.tab_id, workspace_id: params.value }
          : { pane_id: entity.pane_id, tab_id: params.value }),
        expected: params.expected,
        ...(params.options as Record<string, unknown>),
      },
    });
    return {
      ...params,
      state: "observed",
      observed: params.value,
      at: 1,
      result: { status: "moved", tab_id: "moved-tab", workspace_id: "moved" },
    };
  }
  if (method === "world.command" && params?.field === "order") {
    // A room's desk order or a host's room order through World
    // (world-one-object 9.2), recorded as the request it stands for. This
    // fixture has no service, so World answers with the order already seen.
    const entity = params.entity as Record<string, unknown>;
    moves.push({
      method: "world.command:order",
      params: {
        connectionId: entity.connection_id,
        entity,
        expected: params.expected,
        value: params.value,
        ...(params.options as Record<string, unknown>),
      },
    });
    return { ...params, state: "observed", observed: params.value, at: 1 };
  }
  if (method === "world.core.move") {
    moves.push({ method, params: { ...params } });
    return {
      status: "moved",
      tab_id: "moved-core-tab",
      workspace_id: "moved-core-room",
    };
  }
  if (method.startsWith("world.bin.")) {
    if (method === "world.bin.add") binAdds.push(params ?? {});
    return binState();
  }
  if (method === "world.desk.get") return structuredClone(desk);
  if (method === "world.desk.review") {
    const mark = params as Record<string, unknown>;
    deskReviews.push(mark);
    let record = desk.records.find(
      (entry) => deskKeyOf(entry) === deskKeyOf(mark),
    );
    if (mark.reviewed === false && record?.reviewed_stop !== mark.stop_id)
      return structuredClone(desk);
    if (!record) {
      record = {
        connection_id: mark.connection_id,
        connection_generation: mark.connection_generation,
        terminal_id: mark.terminal_id,
        agent_session_fingerprint: mark.agent_session_fingerprint ?? null,
        reviewed_stop: null,
        stopped_at: null,
        observed_stop_id: null,
        opened_at: null,
      };
      desk.records.push(record);
    }
    record.reviewed_stop = mark.reviewed ? String(mark.stop_id) : null;
    desk.revision++;
    for (const handler of controls) handler({ type: "world_desk_changed" });
    return structuredClone(desk);
  }
  if (method === "world.ask.deliveries.get")
    return structuredClone({
      ...answerDeliveries,
      counts: {
        checks: answerDeliveries.deliveries.length,
        waiting: 0,
        connections: {},
      },
      next: null,
    });
  if (method === "world.asks.get") {
    publishAsked();
    return structuredClone(ledger);
  }
  if (method === "world.ask.dismiss") {
    const id = String(params?.id);
    askDismissals.push(id);
    ledger.asks = ledger.asks.filter((ask) => ask.id !== id);
    ledger.revision += 1;
    publishAsked();
    return structuredClone({ revision: ledger.revision, asks: ledger.asks });
  }
  if (method === "world.ask.answer") {
    const id = String(params?.id);
    askAnswers.push({ id, answer: String(params?.answer) });
    ledger.asks = ledger.asks.filter((ask) => ask.id !== id);
    ledger.revision += 1;
    publishAsked();
    return structuredClone({ revision: ledger.revision, asks: ledger.asks });
  }
  if (method === "world.board.get") return structuredClone(boardDocument);
  if (method === "world.board.patch") {
    for (const op of (params?.ops ?? []) as {
      op: string;
      id: string;
      members: TerminalRef[];
      target: TerminalRef[];
      key: string;
      color: Extract<BoardOp, { op: "card.color" }>["color"];
    }[]) {
      boardPatches.push(op);
      if (op.op === "room.place") {
        const place = op as unknown as Extract<BoardOp, { op: "room.place" }>;
        const pins = (boardDocument.layout.room_pins ??= {});
        for (const key of Object.keys(pins))
          if (key.startsWith(`${place.connection_id}:`)) delete pins[key];
        Object.assign(pins, place.spots);
      }
      if (op.op === "card.color") {
        const colors = (boardDocument.layout.colors ??= {});
        if (op.color) colors[op.key] = op.color;
        else delete colors[op.key];
      }
      const relations = (boardDocument.relations ??= {
        spawns: [],
        groups: [],
      });
      const groups = relations.groups;
      relations.groups =
        op.op === "group.join" && "target" in op
          ? joinGroup(groups, op.members, op.target, op.id, Date.now())
          : op.op === "group.leave" && "members" in op
            ? leaveGroups(groups, op.members)
            : groups;
    }
    boardDocument = { ...boardDocument, revision: boardDocument.revision + 1 };
    void publishAppearance();
    for (const listener of boardListeners)
      listener({
        type: "world_board_changed",
        revision: boardDocument.revision,
      });
    return { document: structuredClone(boardDocument) };
  }
  return bridgeCall(method, params);
};
const fixtureTownMaster = installTownMasterFixture();
const bridgeOnControl = worldBridge.onControl.bind(bridge);
worldBridge.onControl = (listener) => {
  boardListeners.add(listener);
  const off = bridgeOnControl(listener);
  return () => {
    boardListeners.delete(listener);
    off();
  };
};

/** Set to make every conversation read unavailable. */
let conversationUnavailable = false;

/** Show an agent's hover card, as a pointer over its reception entry does. */
function hoverEntry(entry: Element) {
  entry.dispatchEvent(
    new MouseEvent("mouseover", { bubbles: true, relatedTarget: null }),
  );
}

/**
 * Teams: the fixture's spawn token draws a connector; dragging one desk onto
 * another in its room groups them (a mouse on wide screens, a held touch on
 * phones) and walls them in. No other desk moves, and Herdr's tab order is
 * left as it was.
 */
async function groupTwoDesks(
  host: HTMLElement,
  canvasHost: HTMLElement,
  room: string,
) {
  await waitFor(
    () => host.querySelector('.town-team-link[data-kind="spawned"]') !== null,
    "a spawned agent's desk has no connector to its parent's",
  );
  // The spawned desk ("task 2") wears its parent's ("task 3") colour.
  const deskColor = (name: string) =>
    host
      .querySelector<HTMLElement>(
        `.world-semantic-target[data-kind="desk"][aria-label^="Desk ${name}, ${room},"]`,
      )
      ?.getAttribute("data-color");
  await waitFor(
    () =>
      Boolean(deskColor("task 3")) &&
      deskColor("task 2") === deskColor("task 3"),
    `the spawned desk does not inherit its parent's colour (${deskColor("task 2")} vs ${deskColor("task 3")})`,
  );
  // Start from the town at rest: near desk level the camera settles on a
  // crisp zoom a moment after it stops, and desk places are read on screen.
  await withTestClock(
    clock,
    window.__HERDR_WORLD_CAPTURE__!.wait({
      view: "town",
      width: innerWidth,
      height: innerHeight,
      timeoutMs: 20_000,
    }),
  );
  // Keep the pointer clear of the canvas viewport's auto-pan edges, including
  // its reserved gutters. Window coordinates miss the canvas's top offset and
  // can pan the town underneath a same-room drag.
  const viewport = canvasHost.getBoundingClientRect();
  const clear = 64;
  const left = viewport.left + (phone ? 12 : 252) + clear;
  const right = viewport.right - (phone ? 12 : 72) - clear;
  const top = viewport.top + (phone ? 12 : 16) + clear;
  const bottom = viewport.bottom - (phone ? 12 : 16) - clear;
  const onScreen = (target: HTMLElement) => {
    const box = target.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return (
      box.width > 0 &&
      box.left > viewport.left + 8 &&
      box.top > viewport.top + 8 &&
      box.right < viewport.right - 8 &&
      box.bottom < viewport.bottom - 8 &&
      x > left &&
      x < right &&
      y > top &&
      y < bottom
    );
  };
  const desks = [
    ...host.querySelectorAll<HTMLElement>(
      '.world-semantic-target[data-kind="desk"]',
    ),
  ].filter(onScreen);
  const roomOf = (target: HTMLElement) =>
    target.getAttribute("aria-label")?.split(", ")[1];
  // A desk not yet in a team, and another in its room.
  const teamless = (target: HTMLElement) =>
    !target.getAttribute("aria-label")?.includes(", in a team with ");
  const from = desks.find(
    (target) =>
      teamless(target) &&
      desks.some(
        (other) => other !== target && roomOf(other) === roomOf(target),
      ),
  );
  // Exercise the rightmost teammate that still clears the auto-pan zone.
  const to =
    from &&
    desks
      .filter((target) => target !== from && roomOf(target) === roomOf(from))
      .sort(
        (a, b) =>
          b.getBoundingClientRect().right - a.getBoundingClientRect().right,
      )[0];
  check(Boolean(from && to), "no two desks of one room on screen to group");
  if (!from || !to) return;
  const walled = () =>
    [...host.querySelectorAll<SVGElement>(".town-team-wall")].reduce(
      (sum, wall) => sum + Number(wall.dataset.desks ?? 0),
      0,
    );
  const walls = walled();
  const kind = phone ? "touch" : "mouse";
  const point = (type: string, x: number, y: number) =>
    canvasHost.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerId: 31,
        pointerType: kind,
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        clientX: x,
        clientY: y,
      }),
    );
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const start = { x: a.left + a.width / 2, y: a.top + a.height / 2 };
  const end = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  const picked = [from.dataset.targetKey, to.dataset.targetKey];
  // Where the room's other desks are drawn, relative to the teammate.
  const deskBox = (key: string | undefined) =>
    host
      .querySelector<HTMLElement>(
        `.world-semantic-target[data-target-key="${CSS.escape(key ?? "")}"]`,
      )
      ?.getBoundingClientRect();
  const offsets = () => {
    const anchor = deskBox(to.dataset.targetKey);
    return desks
      .filter(
        (target) =>
          target !== from && target !== to && roomOf(target) === roomOf(from),
      )
      .map((target) => {
        const box = deskBox(target.dataset.targetKey);
        return box && anchor
          ? `${Math.round(box.left - anchor.left)},${Math.round(box.top - anchor.top)}`
          : "gone";
      })
      .join(" ");
  };
  const stayed = offsets();
  point("pointerdown", start.x, start.y);
  if (phone)
    await waitFor(
      () => host.querySelector(".town-drag-ghost") !== null,
      "holding a desk did not lift it to group",
    );
  for (let step = 1; step <= 8; step += 1) {
    point(
      "pointermove",
      start.x + ((end.x - start.x) * step) / 8,
      start.y + ((end.y - start.y) * step) / 8,
    );
    await advance();
  }
  // Resting on the other desk snaps to it: the plaque offers to group.
  await waitFor(
    () =>
      host
        .querySelector(".town-drag-ghost")
        ?.textContent?.startsWith("Group with") === true,
    () =>
      `a desk resting on another does not offer to group (ghost: ${host.querySelector(".town-drag-ghost")?.textContent ?? "none"}; from ${from.getAttribute("aria-label")} to ${to.getAttribute("aria-label")})`,
  );
  point("pointerup", end.x, end.y);
  await waitFor(
    () => boardPatches.some((op) => op.op === "group.join"),
    "dropping a desk on another did not group them",
  );
  const join = boardPatches.find((op) => op.op === "group.join") as unknown as {
    members: TerminalRef[];
    target: TerminalRef[];
  };
  const tabOf = (ref: TerminalRef) => ref.terminal_id.split("-terminal-")[0];
  check(
    join.members.length === 1 &&
      join.target.length === 1 &&
      tabOf(join.members[0]!) !== tabOf(join.target[0]!),
    `group.join sent one terminal per desk (${JSON.stringify(join)})`,
  );
  const deskKey = (ref: TerminalRef) =>
    JSON.stringify([ref.connection_id, "tab", tabOf(ref)]);
  const grouped = [deskKey(join.members[0]!), deskKey(join.target[0]!)];
  check(
    grouped.every((key, index) => key === picked[index]),
    `group.join changed the picked desks (${JSON.stringify({ picked, grouped, start, end })})`,
  );
  await waitFor(() => walled() > walls, "the grouped desks have no team wall");
  // A join that grows the room reflows once input pauses; later steps (and
  // the check below) start from that settled layout, as a capture would.
  await withTestClock(
    clock,
    window.__HERDR_WORLD_CAPTURE__!.wait({
      view: "town",
      width: innerWidth,
      height: innerHeight,
      timeoutMs: 20_000,
    }),
  );
  // Joining moves no other desk, and leaves Herdr's tab order alone.
  check(
    !moves.some((move) => move.method === "world.command:order"),
    "grouping reordered tabs in Herdr",
  );
  check(
    offsets() === stayed,
    `grouping moved other desks (${stayed} -> ${offsets()})`,
  );
  // Walls are drawn only; the desk's name says who its team is.
  const fromKey = from.dataset.targetKey;
  await waitFor(
    () =>
      host
        .querySelector<HTMLElement>(
          `.world-semantic-target[data-target-key="${CSS.escape(fromKey ?? "")}"]`,
        )
        ?.getAttribute("aria-label")
        ?.includes(", in a team with ") === true,
    "a grouped desk's label does not name its team",
  );
  // Without a drag: M on the desk offers to group it or take it out.
  host
    .querySelector<HTMLElement>(
      `.world-semantic-target[data-target-key="${CSS.escape(fromKey ?? "")}"]`,
    )
    ?.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true }));
  const choices = () =>
    [...host.querySelectorAll(".town-chooser-list button > span")].map(
      (entry) => entry.textContent,
    );
  await waitFor(
    () =>
      choices().includes("Group with…") && choices().includes("Leave the team"),
    `a grouped desk's move menu has no team actions (${choices().join(", ")})`,
  );
  host.querySelector<HTMLElement>(".town-chooser .town-peek-close")?.click();
  await waitFor(
    () => host.querySelector(".town-chooser") === null,
    "the desk's move menu did not close",
  );
}

/** The core scale's one herdr-core host, at local core addresses. */
function coreTopology(): WorldRuntimeConnection {
  const workspace_id = "core-room";
  const desks = [
    ["core-shell", [["t1", ""]]],
    ["core-agent", [["t2", "claude"]]],
    [
      "core-pair",
      [
        ["t3", ""],
        ["t4", ""],
      ],
    ],
  ] as const;
  const tabs: Tab[] = desks.map(([tab_id, panes], index) => ({
    tab_id,
    workspace_id: index === 2 ? "core-other-room" : workspace_id,
    number: index + 1,
    label: ["shell", "agent", "pair"][index]!,
    focused: index === 0,
    pane_count: panes.length,
    agent_status: "unknown",
  }));
  const panes: Pane[] = desks.flatMap(([tab_id, desk]) =>
    desk.map(
      ([address, agent]): Pane => ({
        pane_id: address,
        terminal_id: address,
        workspace_id: tab_id === "core-pair" ? "core-other-room" : workspace_id,
        tab_id,
        // Of the pair, the second pane holds focus: a tap opens it.
        focused: address === "t4",
        agent,
        agent_status: agent ? "working" : "",
        task_summary: agent ? "Juno on core" : undefined,
        runtime: "herdr-core",
        revision: 1,
      }),
    ),
  );
  return {
    connectionId: "core",
    label: "Core host",
    source: "saved-profile",
    runtime: "herdr-core",
    isDefault: false,
    state: "ready",
    generation: 5,
    snapshotGeneration: 5,
    stale: false,
    actionable: true,
    snapshot: {
      workspaces: [
        {
          workspace_id,
          number: 1,
          label: "Core room",
          focused: true,
          pane_count: 2,
          tab_count: 2,
          active_tab_id: "core-shell",
          agent_status: "working",
        } as Workspace,
        {
          workspace_id: "core-other-room",
          number: 2,
          label: "Core second room",
          focused: false,
          pane_count: 2,
          tab_count: 1,
          active_tab_id: "core-pair",
          agent_status: "unknown",
        } as Workspace,
      ],
      tabs,
      panes,
      agents: [],
    },
  };
}

function worldFor(connections: WorldRuntimeConnection[]) {
  // Rows are named as World publishes them; the browser names none itself.
  const world = publishedWorldObject(connections, "local");
  // The merged service names every stopped agent, including its first read.
  for (const leaf of world.leaves) {
    if (
      leaf.kind !== "agent" ||
      !["done", "idle", "blocked"].includes(leaf.status)
    )
      continue;
    const identity = {
      connection_id: leaf.connectionId,
      connection_generation: leaf.generation,
      terminal_id: leaf.terminalId,
      agent_session_fingerprint: leaf.agentSessionFingerprint ?? null,
    };
    if (
      !desk.records.some((record) => deskKeyOf(record) === deskKeyOf(identity))
    ) {
      desk.records.push({
        ...identity,
        reviewed_stop: null,
        stopped_at: null,
        observed_stop_id: `fixture-stop-${leaf.terminalId}`,
        opened_at: null,
      });
      desk.revision++;
    }
  }
  shownConnections = connections;
  publishAsked();
  // World republishes the new topology with its colours (`?colors=demo`, or
  // picked earlier) and saved relations, so a command finds what it shows.
  void publishAppearance();
  return world;
}

/**
 * World's needs-you set for the connections shown and the open questions,
 * as the service would publish it (shared/needsYou.ts); this fixture has no
 * service, so it states that publication whenever either changes.
 */
let shownConnections: WorldRuntimeConnection[] = [];
function publishAsked() {
  publishFixtureNeedsYou(shownConnections, ledger.asks as never);
}

const phone = window.innerWidth < 640;

async function run() {
  // World resolves its phone layout from the viewport, as the app does.
  initializeLayoutPreferences();
  document.body.style.margin = "0";
  document.body.style.background = "#14181f";
  const layoutShell = document.createElement("div");
  layoutShell.className = "world-view-layout";
  layoutShell.style.cssText =
    "position:relative;width:100vw;height:100vh;display:flex";
  const host = document.createElement("div");
  host.className = "world-view-stage";
  host.style.cssText =
    "position:relative;flex:1;min-width:0;display:flex;flex-direction:column";
  layoutShell.append(host);
  document.body.append(layoutShell);
  const base = topology(7);
  // A herdr-core host alone: a shell desk, an agent desk and a two-pane desk
  // whose second pane is focused (#1006).
  if (scale === "core") base.connections = [coreTopology()];
  // The service saves a claim for each spawn stamp it sees.
  boardDocument.relations = {
    groups: boardDocument.relations?.groups ?? [],
    spawns: [],
  };
  boardDocument.relations.spawns = observedSpawnClaims(
    connectionObservations(base.connections),
    1,
  );
  herdrTabs = (connectionId) =>
    base.connections.find((c) => c.connectionId === connectionId)?.snapshot
      ?.tabs ?? [];
  herdrWorkspaces = (connectionId) =>
    base.connections.find((c) => c.connectionId === connectionId)?.snapshot
      ?.workspaces ?? [];
  const blocked = base.agentPanes.filter((pane, index) =>
    scale === "plates" ? pane.agent_status === "blocked" : index % 23 === 4,
  );
  for (const pane of blocked) pane.agent_status = "blocked";
  if (scale === "protected")
    for (const pane of base.agentPanes) {
      const index = Number(pane.tab_id?.replace("local-orbit-tab-", ""));
      if (pane.workspace_id === "local-orbit" && index < 130)
        pane.agent_status = "blocked";
    }

  const asker = base.agentPanes.find(
    (pane) =>
      pane.agent_status === "idle" && pane.workspace_id === "local-orbit",
  );
  if (asker)
    Object.assign(ledger.asks[0]!.actor, {
      connection_id: "local",
      connection_generation: 3,
      workspace_id: asker.workspace_id,
      pane_id: asker.pane_id,
      terminal_id: asker.terminal_id,
    });

  statusOf = (paneId) =>
    base.agentPanes.find((pane) => pane.pane_id === paneId)?.agent_status ?? "";
  let setWorld: (world: WorldObject) => void = () => {};
  const opened: string[] = [];
  const selected: string[] = [];
  const inspected: [string, string][] = [];
  /** Windows opened without focusing their pane (the docked Town master). */
  const unfocusedOpens: string[] = [];
  const opens = () => opened.length + inspected.length;
  const pressTwice = (press: () => void) =>
    selectThenOpen({ press, host, opens, check, waitFor });
  /**
   * While set, opened windows stay open as World's open windows, as the
   * shell keeps them, until `setWindows` closes them (night lights, #1521).
   */
  let keepWindows = false;
  let setWindows: (windows: { nodeId: string }[]) => void = () => {};
  function Harness() {
    const [launch, setLaunch] = useState<LaunchTarget | null>(null);
    useEffect(() => {
      if (scale !== "plates") return;
      const open = (event: Event) =>
        setLaunch((event as CustomEvent<LaunchTarget>).detail);
      window.addEventListener(WORLD_AGENT_LAUNCH_EVENT, open);
      return () => window.removeEventListener(WORLD_AGENT_LAUNCH_EVENT, open);
    }, []);

    const [world, set] = useState(() => worldFor(base.connections));
    const [selectedId, setSelectedId] = useState<string | null>(() =>
      scale === "navigation"
        ? worldFor(base.connections).leaves.find(
            (leaf) => leaf.connectionId === "local",
          )!.id
        : null,
    );
    const [windows, setOpenWindows] = useState<{ nodeId: string }[]>([]);
    useEffect(() => {
      setWorld = set;
      setWindows = setOpenWindows;
    }, []);
    const keep = (nodeId: string) => {
      if (keepWindows)
        setOpenWindows((open) =>
          open.some((entry) => entry.nodeId === nodeId)
            ? open
            : [...open, { nodeId }],
        );
    };
    return (
      <>
        {/* The shared Needs you counter, as the top bar shows it; kept out
            of Town's layout. */}
        <div hidden>
          <NeedsYouCounter />
        </div>
        <TownView
          world={world}
          selectedId={selectedId}
          onSelect={(id) => {
            selected.push(id);
            setSelectedId(id);
          }}
          onOpenTerminal={async (id) => {
            opened.push(id);
            keep(id);
          }}
          floatingTerminals={windows}
          onOpenInspectorView={(id, view, focus = true) => {
            inspected.push([id, view]);
            keep(id);
            if (!focus) unfocusedOpens.push(id);
          }}
        />
        {scale === "places" ? (
          <>
            {/* As World's shell mounts them, so each place's window opens. */}
            <FeatureHosts slot="dialogs" world={world} onOpen={() => {}} />
            <NeedsYouHost
              world={world}
              onChat={() => {}}
              onOpenTerminal={() => {}}
            />
            {/* World's floating views, as the shell mounts them, so an
                open building's Close is shown clear of them (#1791). */}
            {phone ? (
              <WorldViewPicker
                view="town"
                mobile
                onSelect={() => {}}
                onExitZen={() => {}}
              />
            ) : (
              <div className="zen-dock">
                <WorldViewPicker
                  view="town"
                  mobile={false}
                  onSelect={() => {}}
                  onExitZen={() => {}}
                />
              </div>
            )}
          </>
        ) : null}
        {launch && scale === "plates" ? (
          <AgentLauncherDialog
            world={world}
            initial={launch}
            onOpen={() => {}}
            onEditProfiles={() => {}}
            onClose={() => setLaunch(null)}
          />
        ) : null}
      </>
    );
  }
  // Every agent works on one synthetic pull request of yours, read in detail,
  // so desks show badges that open its card.
  const agents = worldFor(base.connections).leaves.filter(
    (leaf) => leaf.kind === "agent",
  );
  const detailReadAt = Date.now();
  worldSourcesStore.useFetch(async () =>
    Response.json({
      observedAt: 1,
      // The places case's warehouse opens Work once GitHub has answered.
      sources:
        scale === "places"
          ? [
              {
                id: "github",
                label: "GitHub",
                enabled: true,
                state: "connected",
                detail: "Synthetic GitHub",
                checkedAt: detailReadAt,
                lastSuccessAt: detailReadAt,
                itemCount: 1,
                config: { kind: "github", mergedDays: 7, repos: [] },
              },
            ]
          : [],
      items: [
        {
          key: "github:pr:example-org/atlas#7",
          source: "github",
          kind: "pull_request",
          ref: "example-org/atlas#7",
          title: "Synthetic change",
          url: "https://github.com/example-org/atlas/pull/7",
          lane: "green",
          status: "open",
          roles: ["author"],
          updatedAt: 1,
          number: 7,
          repo: "example-org/atlas",
          base: "main",
          headSha: "7".repeat(40),
          prObservation: {
            source: "github",
            state: "fresh",
            headSha: "7".repeat(40),
            readAt: detailReadAt,
            expiresAt: detailReadAt + 600000,
          },
          draft: false,
          checks: "pass",
          review: "review_required",
          mergeable: "mergeable",
          pr: {
            baseRef: "main",
            behindBy: 0,
            checks: [{ name: "Unit tests", state: "pass", required: true }],
            checksTruncated: false,
            reviewers: [],
            uiChange: false,
            images: 0,
          },
        },
      ],
      links: agents.map((leaf) => ({
        connectionId: leaf.connectionId,
        generation: leaf.generation,
        paneId: leaf.nativeId,
        sessionFingerprint: leaf.agentSessionFingerprint ?? null,
        itemKey: "github:pr:example-org/atlas#7",
        via: "branch",
      })),
    }),
  );
  // A stand-in for WorldControlPlane's panel windows: Town's summary window
  // renders its body into this element while open.
  const panelBody = document.createElement("div");
  panelBody.className = "fixture-panel-body";
  // A plain frame so screenshots show the window; the real frame is design's.
  Object.assign(panelBody.style, {
    display: "none",
    position: "fixed",
    zIndex: "50",
    overflow: "auto",
    background: "#16181d",
    color: "#e8e6e1",
    fontFamily: "system-ui, sans-serif",
    border: "1px solid #333",
    borderRadius: "10px",
    ...(window.innerWidth <= 640
      ? { inset: "0", borderRadius: "0" }
      : { top: "56px", right: "16px", width: "380px", maxHeight: "80vh" }),
  });
  // This case never opens Summary; its empty phone stand-in must not mask Town.
  if (scale === "recovery" || scale === "context") panelBody.hidden = true;
  document.body.append(panelBody);
  const panelEntries: WorldPanelEntry[] = [];
  const panels = {
    panels: panelEntries,
    panelBodyRef: () => () => {},
    register: (entry: WorldPanelEntry) => {
      panelEntries.push(entry);
      panelBody.style.display = "";
      return () => {
        const at = panelEntries.indexOf(entry);
        if (at >= 0) panelEntries.splice(at, 1);
        if (!panelEntries.length) panelBody.style.display = "none";
      };
    },
    bodies: { "panel:town-summary": panelBody },
  };
  let releaseRenderer: (() => void) | null = null;
  if (scale === "navigation") {
    const held = Promise.withResolvers<void>();
    // Delay the same renderer port used in production; this lifecycle proof
    // needs no GPU context while Summary and its navigation remain usable.
    const restore = injectTownRenderer(async (...args) => {
      await held.promise;
      return townCanvasRenderer(...args);
    });
    releaseRenderer = () => {
      restore();
      held.resolve();
    };
  }
  const root = createRoot(host);
  root.render(
    <StrictMode>
      <WorldPanelsContext.Provider value={panels}>
        <Harness />
      </WorldPanelsContext.Provider>
    </StrictMode>,
  );
  if (scale === "recovery") {
    try {
      await checkTownBuildingSigns(host, waitFor, check);
    } finally {
      root.unmount();
      await waitFor(
        () => window.__HERDR_TOWN_RENDERER__?.activeApplications === 0,
        "recovery sign proof unmount left a live renderer",
      );
    }
    return;
  }
  if (scale === "context") {
    try {
      await checkTownContextLoss(host, clock, check);
    } finally {
      root.unmount();
      await waitFor(
        () => window.__HERDR_TOWN_RENDERER__?.activeApplications === 0,
        "context loss proof unmount left a live renderer",
      );
    }
    return;
  }
  if (scale === "reception") {
    try {
      await checkTownReceptionMarquee(host, check, waitFor);
      await checkTownReceptionFilter(host, check, waitFor);
    } finally {
      root.unmount();
      await waitFor(
        () => window.__HERDR_TOWN_RENDERER__?.activeApplications === 0,
        "reception filter proof unmount left a live renderer",
      );
    }
    return;
  }
  if (scale === "navigation") {
    // The status chip opens the board; its Summary button the window.
    const summaryButton = () =>
      host.querySelector<HTMLButtonElement>(".town-board-open");
    await waitFor(
      () =>
        summaryButton() !== null &&
        host.querySelector(".town-board-chip") !== null,
      "Summary launcher is missing before renderer setup",
    );
    host.querySelector<HTMLButtonElement>(".town-board-chip")!.click();
    await waitFor(
      () =>
        host.querySelector(".town-board")?.getAttribute("data-open") === "true",
      "the status chip did not open the Town board",
    );
    summaryButton()!.click();
    await waitFor(
      () => panelBody.querySelectorAll(".town-summary-room").length === 130,
      "Summary omitted rooms past presentation admission",
    );
    const destination =
      base.connections[base.connections.length - 1]!.snapshot!.workspaces[0]!;
    const roomButton = () =>
      panelBody.querySelector<HTMLButtonElement>(
        `button[aria-label="Show room ${destination.label} in Town"]`,
      );
    const desk = (nativeId: string) =>
      [
        ...host.querySelectorAll<HTMLElement>(
          '.world-semantic-target[data-kind="desk"]',
        ),
      ].find((target) => JSON.parse(target.dataset.targetKey!)[2] === nativeId);
    const targetId = `${destination.workspace_id}-tab-0`;
    const selectedDeskId = `${base.connections[0]!.snapshot!.workspaces[0]!.workspace_id}-tab-0`;
    check(
      window.__HERDR_TOWN_RENDERER__?.ready !== true,
      "the delayed-setup probe already has a renderer",
    );
    roomButton()!.click();
    if (window.innerWidth <= 640)
      await waitFor(
        () => panelBody.querySelector(".town-summary") === null,
        "phone navigation did not close Summary before setup",
      );
    releaseRenderer!();
    await waitFor(
      () => window.__HERDR_TOWN_RENDERER__?.ready === true,
      "delayed renderer never initialized",
    );
    const diagnostics = window.__HERDR_TOWN_RENDERER__!;
    const focused = () => {
      const rect = desk(targetId)?.getBoundingClientRect();
      return Boolean(
        !diagnostics.flying &&
          diagnostics.zoom > 1.2 &&
          rect &&
          rect.left >= 0 &&
          rect.right <= window.innerWidth &&
          rect.top >= 0 &&
          rect.bottom <= window.innerHeight,
      );
    };
    await waitFor(
      focused,
      "the room request was lost before renderer/layout readiness",
    );
    check(
      desk(selectedDeskId) !== undefined,
      "preferred room admission displaced the selected desk",
    );
    await checkTownEdgeArrows({ host, check, waitFor });
    // A repeated request moving again, and no replay once its room leaves
    // and returns, are scene rules (scene/townSceneCamera.test.ts).
    setWorld(worldFor(base.connections.slice(0, -1)));
    await waitFor(
      () => desk(targetId) === undefined,
      "removed room remained admitted",
    );
    await advance();
    const restored = {
      ...base.connections[base.connections.length - 1]!,
      generation: 4,
      snapshotGeneration: 4,
    };
    const beforeFrames = diagnostics.frames;
    setWorld(worldFor([...base.connections.slice(0, -1), restored]));
    await waitFor(
      () => diagnostics.frames > beforeFrames,
      "restored topology never rendered",
    );
    check(
      desk(selectedDeskId) !== undefined,
      "room removal displaced the selected desk",
    );
    check(
      diagnostics.lastError === null,
      `room navigation renderer error: ${diagnostics.lastError}`,
    );
    root.unmount();
    await advance();
    check(
      diagnostics.activeApplications === 0,
      "room navigation unmount leaked a renderer",
    );
    return;
  }
  await waitFor(
    () => window.__HERDR_TOWN_RENDERER__?.ready === true,
    "town renderer did not become ready",
  );
  await waitFor(
    () =>
      host.querySelector(
        '.world-semantic-targets-overlay[aria-busy="false"]',
      ) !== null,
    "town targets did not finish progressive admission",
  );

  const flightFrameDelay = Number(params.get("flightFrameDelay") ?? 0);
  if (flightFrameDelay > 0 && mode === "test") {
    const diagnostics = window.__HERDR_TOWN_RENDERER__!;
    // The zero-delay case covers the full interaction journey at this exact
    // viewport. Delaying its camera regression must not repeat all the peeks,
    // topology mutations and colour bakes before it reaches that regression.
    try {
      await checkSlowTownFlight(
        host,
        diagnostics,
        check,
        waitFor,
        flightFrameDelay,
      );
    } finally {
      root.unmount();
    }
    await advance();
    check(
      diagnostics.activeApplications === 0,
      "slow-flight unmount leaked a renderer",
    );
    check(
      document.querySelectorAll("canvas[data-office-canvas]").length === 0,
      "slow-flight unmount left a town canvas",
    );
    return;
  }
  if (scale === "core" && mode === "test") {
    await checkCoreDesks(host, worldFor(base.connections), opened, inspected, {
      phone,
      check,
      waitFor,
      requestCount: () => moves.length,
      lastRequest: () => moves[moves.length - 1],
    });
    root.unmount();
    await advance();
    return;
  }
  if (
    scale === "typical" &&
    mode === "test" &&
    (phase === "all" || phase === "summary")
  ) {
    await checkTownCenter(host, check, waitFor);
  }
  if (scale.startsWith("in-place") && mode === "test") {
    await checkTownInPlace(
      host,
      check,
      waitFor,
      phone,
      scale.endsWith("-reduced"),
    );
    root.unmount();
    await advance();
    return;
  }
  if (scale === "places" && mode === "test") {
    await checkTownPlaces(host, check, waitFor, phone, async () =>
      // GitHub signed out: the warehouse offers Integrations instead of Work.
      worldSourcesStore.publishSettled({
        observedAt: 2,
        refreshing: false,
        sources: [
          {
            id: "github",
            label: "GitHub",
            enabled: true,
            state: "not_connected",
            detail: "Synthetic sign-in needed",
            checkedAt: Date.now(),
            lastSuccessAt: null,
            itemCount: 0,
            config: { kind: "github", mergedDays: 7, repos: [] },
          },
        ],
        items: [],
        links: [],
        actions: [],
      }),
    );
    root.unmount();
    await advance();
    return;
  }
  // Same seeded topology as typical, in its own case: the complete trip
  // samples every second, independently of Town's other interactions and
  // camera changes. Only the rider's walk out of its building is paced by
  // drawn frames (#1183).
  if (scale === "bus" && mode === "test") {
    const [connection] = base.connections;
    // A blocked agent queues at reception, a few steps from its building's
    // front door: its walk out is short whatever the frame rate
    // (townBusTrip.browser.ts).
    const queued = new Set(
      base.agentPanes
        .filter((item) => item.agent_status === "blocked")
        .map((item) => item.pane_id),
    );
    const panes = connection!.snapshot!.panes.filter((item) => item.agent);
    const pane = panes.find((item) => queued.has(item.pane_id)) ?? panes[0]!;
    await checkTownBusTrip(
      host,
      check,
      waitFor,
      (bin) => {
        binShown = bin;
      },
      {
        connection_id: connection!.connectionId,
        connection_generation: connection!.generation,
        workspace_id: pane.workspace_id,
        tab_id: pane.tab_id,
        pane_id: pane.pane_id,
        terminal_id: pane.terminal_id,
      },
    );
    root.unmount();
    await advance();
    check(
      window.__HERDR_TOWN_RENDERER__?.activeApplications === 0,
      "bus trip unmount left a live renderer",
    );
    check(
      document.querySelectorAll("canvas[data-office-canvas]").length === 0,
      "bus trip unmount left a town canvas",
    );
    return;
  }
  if (scale === "plates" && mode === "test") {
    // A room dragged by its wall goes where it is dropped in its building:
    // World saves every room's spot for that host, Herdr's order follows on
    // that host only, and the room lands.
    {
      const visibleRooms = [
        ...host.querySelectorAll<HTMLElement>(
          '.world-semantic-target[data-kind="room"]',
        ),
      ].filter((target) => {
        const box = target.getBoundingClientRect();
        return (
          box.width > 40 &&
          box.left > 0 &&
          box.top > 0 &&
          box.right < window.innerWidth &&
          box.top + box.height * 4 < window.innerHeight
        );
      });
      const owner = (target: HTMLElement) =>
        JSON.parse(target.dataset.targetKey!) as [string, unknown, string];
      const pair = visibleRooms.flatMap((from) => {
        const onto = visibleRooms.find(
          (other) => other !== from && owner(other)[0] === owner(from)[0],
        );
        return onto ? [[from, onto] as const] : [];
      })[0];
      if (pair) {
        const [from, onto] = pair;
        const roomPress = (type: string, x: number, y: number) =>
          host
            .querySelector(".town-canvas-host canvas")!
            .parentElement!.dispatchEvent(
              new PointerEvent(type, {
                bubbles: true,
                pointerId: 41,
                pointerType: "mouse",
                button: 0,
                buttons: type === "pointerup" ? 0 : 1,
                clientX: x,
                clientY: y,
              }),
            );
        const wall = from.getBoundingClientRect();
        const ghost = () => host.querySelector<HTMLElement>(".town-drag-ghost");
        const before = moves.length;
        const patchesBefore = boardPatches.length;
        const drags = () => window.__HERDR_TOWN_RENDERER__!.drags;
        const drawn = { ...drags() };
        // Its left wall, under the name strip.
        const below = wall.top + wall.height * 3;
        // Escape puts a lifted room back without moving it.
        roomPress("pointerdown", wall.left + 3, below);
        roomPress("pointermove", wall.left + 30, below + 10);
        await waitFor(() => ghost() !== null, "a room's wall did not lift it");
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
        await waitFor(() => ghost() === null, "Escape left the room carried");
        roomPress("pointerup", wall.left + 30, below + 10);
        await advance();
        check(moves.length === before, "a room put back by Escape moved");
        roomPress("pointerdown", wall.left + 3, below);
        roomPress("pointermove", wall.left + 30, below + 10);
        await waitFor(
          () => ghost()?.textContent?.startsWith("Move ") ?? false,
          "dragging a room's wall did not lift the room",
        );
        const box = onto.getBoundingClientRect();
        const floor = [
          box.left + box.width / 2,
          box.top + box.height * 3,
        ] as const;
        roomPress("pointermove", ...floor);
        for (let frame = 0; frame < 10; frame += 1) {
          await advance();
          if (ghost()?.dataset.valid === "true") break;
        }
        check(
          ghost()?.dataset.valid === "true" &&
            ghost()!.textContent!.endsWith(" here"),
          `a room carried over its building was not a drop target: ${JSON.stringify(ghost()?.textContent)}`,
        );
        roomPress("pointerup", ...floor);
        const [connectionId, , workspaceId] = owner(from);
        await waitFor(
          () =>
            boardPatches
              .slice(patchesBefore)
              .some((op) => op.op === "room.place"),
          "dropping a room did not save where the rooms stand",
        );
        const placed = boardPatches
          .slice(patchesBefore)
          .find((op) => op.op === "room.place") as unknown as Extract<
          BoardOp,
          { op: "room.place" }
        >;
        check(
          placed.connection_id === connectionId &&
            Boolean(placed.spots[`${connectionId}:${workspaceId}`]),
          `a room drop saved ${JSON.stringify(placed)}`,
        );
        // Herdr's order follows on the room's own host, never another.
        check(
          moves
            .slice(before)
            .every(
              (move) =>
                move.method === "world.command:order" &&
                move.params.connectionId === connectionId &&
                (move.params.entity as { kind: string }).kind === "host" &&
                typeof move.params.value === "string",
            ),
          `a room drop sent ${JSON.stringify(moves.slice(before))}`,
        );
        await waitFor(
          () => drags().landings > drawn.landings,
          "a moved room did not land",
        );
        await waitFor(() => ghost() === null, "a moved room's label stayed up");
        // Another device clears the saved spots: the rooms stack again in
        // Herdr's order, as the rest of this case expects them.
        const home = { left: wall.left, top: wall.top };
        boardDocument = {
          ...boardDocument,
          revision: boardDocument.revision + 1,
          layout: { ...boardDocument.layout, room_pins: {} },
        };
        for (const listener of boardListeners)
          listener({
            type: "world_board_changed",
            revision: boardDocument.revision,
          });
        await waitFor(() => {
          const box = from.isConnected
            ? from.getBoundingClientRect()
            : undefined;
          return (
            box !== undefined &&
            Math.abs(box.left - home.left) < 2 &&
            Math.abs(box.top - home.top) < 2
          );
        }, "rooms did not stack again once their saved spots were cleared");
      } else if (!phone)
        check(
          false,
          `no two visible rooms share a building (${visibleRooms.length} visible)`,
        );
    }

    await prepareTownRoomCard(host, window.__HERDR_TOWN_RENDERER__!, waitFor);
    await checkOverviewRoomHover(host, check, waitFor, true);
    await checkTownRoomPlates(
      host,
      check,
      waitFor,
      {
        connectionId: base.connections[0]!.connectionId,
        generation: base.connections[0]!.generation,
        workspaceId: base.connections[0]!.snapshot!.workspaces[0]!.workspace_id,
      },
      () => opened.length + inspected.length + selected.length,
      clock,
    );
    root.unmount();
    await advance();
    return;
  }

  if (scale === "fold" && mode === "test") {
    const foldRoomAgents = base.agentPanes.filter((pane) =>
      pane.workspace_id.includes("fold-room"),
    );
    await checkTownRoomFold(
      host,
      check,
      waitFor,
      foldRoomAgents.filter(
        (pane) =>
          pane.agent_status === "working" || pane.agent_status === "blocked",
      ).length,
      foldRoomAgents.length,
    );
    root.unmount();
    await advance();
    return;
  }

  if (scale === "fold-protected" && mode === "test") {
    const rendered = window.__HERDR_TOWN_RENDERER__!;
    const protectedRoomCard = () =>
      [...host.querySelectorAll<HTMLButtonElement>(".town-room-card")].find(
        (candidate) => candidate.textContent?.includes("all-protected-room"),
      );
    // Renderer readiness and completed target admission can precede this DOM
    // commit (cards show only after the first frame's setVisible commits), so
    // wait on the commit itself.
    const card = await waitForElement(
      host,
      protectedRoomCard,
      "the all-protected room overview card never mounted",
    );
    check(card !== undefined, "all-protected room has no overview card");
    if (card) {
      const room = card.closest<HTMLElement>(".town-room");
      check(
        room?.querySelector(".town-fold-tile") !== null,
        "a 26-tab working room must still offer its two hidden tabs",
      );
      const beforeFrames = rendered.frames;
      card.click();
      await waitFor(
        () =>
          rendered.frames > beforeFrames &&
          !rendered.flying &&
          rendered.level !== "overview",
        "all-protected room focus never settled",
      );
      await waitFor(
        () =>
          [
            ...host.querySelectorAll<HTMLElement>(
              '.world-semantic-target[data-kind="desk"]',
            ),
          ].filter((target) =>
            target.dataset.targetKey?.includes("all-protected-room"),
          ).length === 24,
        "a working room must still fold to the first 24 tabs",
      );
    }
    root.unmount();
    await advance();
    return;
  }

  if (scale === "protected" && mode === "test") {
    const rendered = window.__HERDR_TOWN_RENDERER__!;
    const orbitCard = () =>
      [...host.querySelectorAll<HTMLButtonElement>(".town-room-card")].find(
        (card) => card.textContent?.includes("orbit"),
      );
    await waitFor(
      () => orbitCard() !== undefined,
      "protected room has no overview card",
    );
    const beforeFrames = rendered.frames;
    orbitCard()!.click();
    await waitFor(
      () => rendered.frames > beforeFrames && !rendered.flying,
      "protected room focus never settled",
    );
    await waitFor(
      () =>
        host.querySelectorAll('.world-semantic-target[data-kind="desk"]')
          .length === rendered.desks &&
        host.querySelector(
          '.world-semantic-targets-overlay[aria-busy="false"]',
        ) !== null,
      "protected targets never finished admission after focus",
    );
    const visible = new Set(
      [
        ...host.querySelectorAll<HTMLElement>(
          '.world-semantic-target[data-kind="desk"]',
        ),
      ].map((target) => JSON.parse(target.dataset.targetKey!)[2] as string),
    );
    check(
      Array.from(
        { length: 24 },
        (_, index) => `local-orbit-tab-${index}`,
      ).every((key) => visible.has(key)),
      "the folded prefix lost one of its first 24 tab targets",
    );
    const orbit = [...visible].filter((key) =>
      key.startsWith("local-orbit-tab-"),
    ).length;
    const expand = host.querySelector<HTMLButtonElement>(
      '.town-fold-tile[aria-label^="Show "]',
    );
    check(
      expand?.querySelector("span")?.textContent === `+${160 - orbit}`,
      `protected room plaque ${expand?.textContent?.trim()} disagrees with ${orbit} visible desks of 160`,
    );
    check(
      orbit === 24,
      "attention must not promote later tabs into the native-order prefix",
    );
    check(
      !!expand?.querySelector(".town-fold-needs"),
      "hidden attention needs the red fold indicator",
    );
    const remainingDesks = 160 - orbit;
    const expectedReveal =
      remainingDesks > 20
        ? "Show up to 20 more hidden desks in orbit"
        : `Show the remaining ${remainingDesks} hidden ${remainingDesks === 1 ? "desk" : "desks"} in orbit`;
    const expectedTitle =
      remainingDesks > 20
        ? "Show up to 20 more hidden desks"
        : `Show the remaining ${remainingDesks} hidden ${remainingDesks === 1 ? "desk" : "desks"}`;
    check(
      expand?.getAttribute("aria-label")?.startsWith(expectedReveal) === true &&
        expand.title.startsWith(expectedTitle),
      "fold tile needs an accurate hidden-desk accessibility label",
    );
    check(
      rendered.lastError === null,
      `protected-room renderer error: ${rendered.lastError}`,
    );
    check(
      rendered.activeApplications === 1 &&
        document.querySelectorAll("canvas[data-office-canvas]").length === 1,
      "protected-room StrictMode duplicated the renderer",
    );
    root.unmount();
    await advance();
    check(
      rendered.activeApplications === 0 &&
        document.querySelectorAll("canvas[data-office-canvas]").length === 0,
      "protected-room unmount left a renderer",
    );
    return;
  }

  if (mode === "preview") {
    // `&zoom=room`: into the first room, where an agent spawned another.
    if (params.get("zoom") === "room") {
      const label = base.connections[0]?.snapshot?.workspaces[0]?.label;
      const card = () =>
        [...host.querySelectorAll<HTMLElement>(".town-room-card")].find(
          (entry) =>
            entry.getAttribute("aria-label")?.startsWith(`${String(label)}:`),
        );
      const canvas = host.querySelector<HTMLElement>(".town-canvas-host");
      // Double-tap the room's floor twice: each one zooms in 2x there.
      for (let zoom = 0; canvas && zoom < 2; zoom += 1) {
        const box = card()?.getBoundingClientRect();
        if (!box) break;
        const point = {
          clientX: box.left + box.width / 2,
          clientY: box.bottom + 30,
        };
        for (const type of [
          "pointerdown",
          "pointerup",
          "pointerdown",
          "pointerup",
        ])
          canvas.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              pointerId: 41,
              pointerType: "mouse",
              button: 0,
              buttons: type === "pointerdown" ? 1 : 0,
              ...point,
            }),
          );
        await clock.advance(900);
      }
      // Then pan with the arrow keys until the room's top is in view.
      for (let step = 0; canvas && step < 12; step += 1) {
        const top =
          [
            ...host.querySelectorAll<HTMLElement>(
              '.world-semantic-target[data-kind="room"]',
            ),
          ]
            .find((target) =>
              target
                .getAttribute("aria-label")
                ?.toLowerCase()
                .includes(String(label).toLowerCase()),
            )
            ?.getBoundingClientRect().top ?? 100;
        if (top >= 70) break;
        canvas.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }),
        );
        await clock.advance(150);
      }
    }
    // Keep the town alive: flip a few statuses every couple of seconds.
    const r = random(99);
    window.setInterval(() => {
      for (let i = 0; i < 3; i += 1) {
        const pane = base.agentPanes[Math.floor(r() * base.agentPanes.length)]!;
        const roll = r();
        pane.agent_status =
          pane.agent_status === "blocked"
            ? "working"
            : roll < 0.12
              ? "blocked"
              : roll < 0.3
                ? "done"
                : roll < 0.45
                  ? "idle"
                  : "working";
      }
      const next = base.connections.map((connection) => ({
        ...connection,
        snapshot: connection.snapshot && {
          ...connection.snapshot,
          panes: connection.snapshot.panes.map((pane) => ({ ...pane })),
        },
      }));
      setWorld(worldFor(next));
    }, 2500);
    return;
  }

  // An agent's question reaches Needs you (counted there) and Summary,
  // where its options are answered below.
  const counterNeeds = () =>
    Number(document.querySelector(".needs-you-counter b")?.textContent ?? "0");
  await waitFor(
    () => sharedAsksStore().get().length > 0 && counterNeeds() > 0,
    "an agent's question did not reach Needs you",
  );

  const diagnostics = window.__HERDR_TOWN_RENDERER__!;
  check(
    diagnostics.level === "overview",
    `default level is ${diagnostics.level}, expected overview`,
  );
  // Opening Town places the hosts it has: none rises out of its lot.
  check(
    diagnostics.hostArrivals === 0 && diagnostics.hostDepartures === 0,
    `opening Town replayed ${diagnostics.hostArrivals} arrivals and ${diagnostics.hostDepartures} departures`,
  );
  // Observing the same town again reconciles no agent and builds no
  // navigation; one agent's new status reconciles only its host's agents.
  {
    // Agents walking draw frames of their own, so a frame alone does not
    // show the new observation arrived: a change waits for its own effect.
    const observe = async (
      arrived: () => boolean = () => true,
      failure = "Town drew no frame after a new observation",
    ) => {
      const frames = diagnostics.frames;
      setWorld(
        worldFor(
          base.connections.map((connection) => ({
            ...connection,
            snapshot: connection.snapshot && {
              ...connection.snapshot,
              panes: connection.snapshot.panes.map((pane) => ({ ...pane })),
            },
          })),
        ),
      );
      await waitFor(() => diagnostics.frames > frames && arrived(), failure);
    };
    const reconciled = diagnostics.actorsReconciled;
    const built = diagnostics.navigationsBuilt;
    await observe();
    check(
      diagnostics.actorsReconciled === reconciled &&
        diagnostics.navigationsBuilt === built,
      `an unchanged observation reconciled ${diagnostics.actorsReconciled - reconciled} agents and built ${diagnostics.navigationsBuilt - built} navigation grids`,
    );
    const syncs = { ...diagnostics.hostSyncs };
    // Any agent, to a status it does not have now.
    const pane = base.agentPanes[0]!;
    const status = pane.agent_status;
    pane.agent_status = status === "working" ? "idle" : "working";
    const synced = () =>
      Object.keys(diagnostics.hostSyncs).some(
        (hostKey) => diagnostics.hostSyncs[hostKey] !== (syncs[hostKey] ?? 0),
      );
    await observe(synced, "one agent's new status reconciled no host");
    const hosts = Object.keys(diagnostics.hostSyncs).filter(
      (hostKey) => diagnostics.hostSyncs[hostKey] !== (syncs[hostKey] ?? 0),
    );
    check(
      hosts.length === 1 && diagnostics.actorsReconciled > reconciled,
      `one agent's status reconciled ${hosts.length} hosts' agents (${hosts.join(", ")})`,
    );
    check(
      diagnostics.navigationsBuilt === built,
      "a status change built navigation grids",
    );
    pane.agent_status = status;
    await observe();
  }
  check(
    [...host.querySelectorAll(".town-quest")].every(
      (pennant) => getComputedStyle(pennant).display === "none",
    ),
    "quest pennants must not float over the overview's room cards",
  );
  check(
    (diagnostics.layout?.buildings ?? 0) === 3,
    "town did not lay out three buildings",
  );
  const narrowTown = diagnostics.layout?.formFactor === "narrow";
  const totalRooms = base.connections.reduce(
    (sum, c) => sum + (c.snapshot?.workspaces.length ?? 0),
    0,
  );
  // Wide screens show every building at home. A phone stacks buildings and
  // their rooms in one column, so it draws the buildings in view. Under load
  // the room overlays can follow the renderer by a frame or more: wait.
  await waitFor(
    () =>
      narrowTown
        ? host.querySelectorAll(".town-room").length > 0
        : host.querySelectorAll(".town-room").length === totalRooms,
    "the town's rooms were never drawn",
  );
  // Every width shows one compact status chip; tapping it opens the Town
  // board, whose Summary button opens the Town summary window. Its
  // needs-you count is the sign's, the chip's and the rail's (#1006).
  const perRoom = new Map<string, number>();
  for (const entry of base.connections.flatMap((c) => c.snapshot?.tabs ?? []))
    perRoom.set(entry.workspace_id, (perRoom.get(entry.workspace_id) ?? 0) + 1);
  const drawn = (expanded: string | null) =>
    [...perRoom].reduce(
      (sum, [id, count]) =>
        sum + (id === expanded ? count : Math.min(count, 24)),
      0,
    );
  async function prepareExpandedFixture(): Promise<boolean> {
    check(
      diagnostics.desks === drawn(null),
      `a folded town drew ${diagnostics.desks} of ${drawn(null)} desks`,
    );
    if (scale === "extended" || scale === "incremental") {
      const roomId =
        scale === "extended" ? "local-orbit" : "local-incremental-room";
      const roomLabel = scale === "extended" ? "orbit" : "incremental-room";
      const roomElement = [
        ...host.querySelectorAll<HTMLElement>(".town-room"),
      ].find(
        (candidate) =>
          candidate.querySelector(".town-room-plaque-name")?.textContent ===
          roomLabel,
      );
      const expand = () =>
        roomElement?.querySelector<HTMLButtonElement>(
          '.town-fold-tile[aria-label^="Show "]',
        );
      const orbitDeskCount = () =>
        [
          ...host.querySelectorAll<HTMLElement>(
            '.world-semantic-target[data-kind="desk"]',
          ),
        ].filter((target) =>
          target.dataset.targetKey?.includes(`${roomId}-tab-`),
        ).length;
      const orbitDeskTotal = perRoom.get(roomId) ?? 0;
      check(expand() !== null, `the ${roomId} room offers no Expand`);
      if (scale === "incremental") {
        const initialExpand = expand();
        if (initialExpand) tapTownControl(initialExpand);
        await waitFor(
          () =>
            orbitDeskCount() === 44 &&
            host.querySelector(
              '.world-semantic-targets-overlay[aria-busy="false"]',
            ) !== null,
          "the first expansion did not reveal 20 additional desks",
        );
        const reset =
          roomElement?.querySelector<HTMLButtonElement>(".town-fold-reset");
        check(!!reset, "a partly expanded room must offer Fold immediately");
        const controls = [
          roomElement?.querySelector<HTMLElement>(
            ".world-new-seat-canvas-action",
          ),
          expand(),
          reset,
        ].filter((control): control is HTMLElement => !!control);
        const boxes = controls.map((control) =>
          control.getBoundingClientRect(),
        );
        check(
          boxes.length === 3 &&
            boxes.every((box) => box.width >= 40 && box.height >= 40),
          "partial expansion keeps three 40px action targets",
        );
        check(
          boxes.every(
            (box, index) => index === 0 || box.left >= boxes[index - 1]!.right,
          ),
          "partial expansion action targets overlap",
        );
        const shownExpand = expand();
        check(
          !!shownExpand && shownExpand.scrollWidth <= shownExpand.clientWidth,
          "the partial expansion Expand label overflows its tile",
        );
        if (reset) tapTownControl(reset);
        await waitFor(
          () =>
            orbitDeskCount() === 24 &&
            host.querySelector(
              '.world-semantic-targets-overlay[aria-busy="false"]',
            ) !== null,
          "one Fold click after the first expansion did not restore 24 desks",
        );
      }
      let expansionSteps = 0;
      while (orbitDeskCount() < orbitDeskTotal) {
        const before = orbitDeskCount();
        const button = expand();
        check(
          button !== null,
          `a partially expanded ${roomId} room lost its Expand tile`,
        );
        if (!button) break;
        tapTownControl(button);
        await waitFor(
          () =>
            orbitDeskCount() > before &&
            host.querySelector(
              '.world-semantic-targets-overlay[aria-busy="false"]',
            ) !== null,
          () => {
            const current = expand();
            return `the next Expand click left ${roomId} at ${orbitDeskCount()} of ${orbitDeskTotal} desks (tile=${current?.textContent?.trim() ?? "missing"}; label=${current?.getAttribute("aria-label") ?? "missing"})`;
          },
        );
        expansionSteps += 1;
        check(
          orbitDeskCount() - before <= 20,
          `${roomId} revealed more than 20 desks in one click`,
        );
        if (expansionSteps === 1 && orbitDeskCount() < orbitDeskTotal)
          check(
            expand()
              ?.getAttribute("aria-label")
              ?.includes("up to 20 more hidden") === true,
            "the incremental Expand label promises more desks than one click reveals",
          );
      }
      check(
        scale === "extended" || expansionSteps > 1,
        "a 100-desk idle room expanded in only one click",
      );
      check(
        orbitDeskCount() === orbitDeskTotal,
        `expanding ${roomId} drew ${orbitDeskCount()} of ${orbitDeskTotal} desks`,
      );
      if (scale === "incremental") {
        const fold = roomElement?.querySelector<HTMLButtonElement>(
          `.town-fold-tile[aria-label="Fold ${roomLabel} back to 24 desks"]`,
        );
        check(fold !== null, "an expanded room offers Fold");
        if (fold) tapTownControl(fold);
        await waitFor(
          () =>
            orbitDeskCount() === 24 &&
            host.querySelector(
              '.world-semantic-targets-overlay[aria-busy="false"]',
            ) !== null,
          "one Fold click did not restore the 24-desk target",
        );
        // The reflow hold and its explicit Fold/Expand bypass are scene rules,
        // checked headless in scene/townScene.test.ts.
        root.unmount();
        await clock.frame();
        return true;
      }
    }
    return false;
  }
  if (
    ["peeks", "activation", "lighting", "moves", "reflow"].includes(phase) &&
    (await prepareExpandedFixture())
  )
    return;
  const controls = phase === "all" || phase === "controls";
  if (controls || phase === "summary") {
    {
      const chip = host.querySelector<HTMLButtonElement>(".town-board-chip")!;
      const board = host.querySelector<HTMLElement>(".town-board")!;
      const shown = (element: HTMLElement) =>
        getComputedStyle(element).display !== "none";
      check(
        shown(chip) && !shown(board),
        "the Town shows its status chip with the board closed",
      );
      chip.click();
      await waitFor(
        () => shown(board),
        "the status chip did not open the board",
      );
      const signNeeds = Number(
        board.querySelectorAll("dd")[1]?.textContent ?? "NaN",
      );
      const chipNeeds = Number(
        chip.querySelector('[data-status="blocked"]')?.textContent?.slice(1) ??
          "0",
      );
      board.querySelector<HTMLButtonElement>(".town-board-open")!.click();
      await waitFor(
        () =>
          panelEntries.some((entry) => entry.id === "panel:town-summary") &&
          panelBody.querySelector(".town-summary") !== null,
        "the Town summary window did not open",
      );
      const windowNeeds = Number(
        panelBody.querySelector("#town-summary-needs span")?.textContent,
      );
      const counted = counterNeeds();
      check(
        windowNeeds === signNeeds &&
          windowNeeds === chipNeeds &&
          windowNeeds === counted,
        `needs-you counts differ: summary ${windowNeeds}, sign ${signNeeds}, chip ${chipNeeds}, Needs you ${counted}`,
      );
      check(
        ledger.asks.length > 0 &&
          panelBody.querySelectorAll(".town-ask").length === ledger.asks.length,
        "the summary must show every open question",
      );
      const summaryAsk = panelBody.querySelector<HTMLElement>(".town-ask")!;
      check(
        [...summaryAsk.querySelectorAll(".town-ask-options button")].some(
          (button) => button.textContent === "Ship",
        ) &&
          getComputedStyle(summaryAsk).backgroundColor !== "rgba(0, 0, 0, 0)",
        "the Summary portal lost the question card's options or colors",
      );
      const checkSummarySections = (state: string) => {
        const sections = [...panelBody.querySelectorAll("h3")].map((heading) =>
          heading.textContent?.replace(/\s*\d+$/, ""),
        );
        check(
          sections.join("|") ===
            "Needs you|Outbox|Done, not reviewed|Hosts and rooms|Pods|Spend",
          `summary sections out of order (${state} Outbox): ${sections.join(", ")}`,
        );
      };
      await waitFor(
        () =>
          panelBody
            .querySelector('[aria-label="Outbox"]')
            ?.textContent?.includes("No answers waiting here.") === true,
        "the Summary's empty Outbox did not advance",
      );
      checkSummarySections("empty");
      answerDeliveries.deliveries = [
        {
          ask: {
            ...structuredClone(ledger.asks[0]!),
            id: "q-saved-answer",
            question: "A saved question waiting for delivery",
            answer: {
              text: "The saved answer",
              by: "owner",
              at: Date.now(),
              occurrence: "a-saved-answer",
            },
          },
          delivery: { state: "uncertain", attempt: 1 },
          can_resend: true,
        },
      ];
      publishAnswerDeliveries();
      await waitFor(
        () =>
          panelBody
            .querySelector(".answer-delivery")
            ?.textContent?.includes("The saved answer") === true,
        "a populated Outbox did not reach the existing Summary",
      );
      checkSummarySections("populated");
      check(
        Number(
          panelBody.querySelector("#town-summary-needs span")?.textContent,
        ) === windowNeeds &&
          panelBody.querySelectorAll(".town-ask").length === ledger.asks.length,
        "answered Outbox work changed the Summary's open-question count",
      );
      answerDeliveries.deliveries = [];
      publishAnswerDeliveries();
      await waitFor(
        () =>
          panelBody.querySelector(".answer-delivery") === null &&
          panelBody
            .querySelector('[aria-label="Outbox"]')
            ?.textContent?.includes("No answers waiting here.") === true,
        "the Summary did not restore its empty Outbox",
      );
      check(
        panelBody.textContent?.includes("No cost data") === true,
        "a summary without metrics says there is no cost data",
      );
      if (asker)
        check(
          Boolean(host.querySelector(".town-reception-question")),
          "an open ask marks its host's reception with ?",
        );
      const questionId = ledger.asks[0]!.id;
      panelBody
        .querySelector<HTMLButtonElement>(".town-ask-options button")!
        .click();
      await waitFor(() => {
        const counts = [
          panelBody.querySelector("#town-summary-needs span")?.textContent,
          board.querySelectorAll("dd")[1]?.textContent,
          chip.querySelector('[data-status="blocked"]')?.textContent?.slice(1),
          String(counterNeeds()),
        ];
        return counts.every((value) => Number(value) === windowNeeds - 1);
      }, "answering an ask did not update every needs-you count together");
      check(
        !host.querySelector(".town-reception-question"),
        "answering removes the question marker from reception",
      );
      check(
        askAnswers.some(
          (answer) => answer.id === questionId && answer.answer === "Ship",
        ),
        "the summary answer did not use the question's existing owner action",
      );
      const watcherPane = base.connections
        .find((connection) => connection.connectionId === "local")
        ?.snapshot?.panes.find((pane) => !pane.agent);
      if (watcherPane) {
        const finishedScene = base.connections.map((connection) => ({
          ...connection,
          snapshot: connection.snapshot && {
            ...connection.snapshot,
            panes: connection.snapshot.panes.map((pane) =>
              connection.connectionId === "local" && pane.agent
                ? { ...pane, agent_status: "done" }
                : pane,
            ),
          },
        }));
        const localFinished = finishedScene[0]!.snapshot!.panes.filter(
          (pane) => pane.agent,
        );
        check(
          localFinished.length >= 6,
          "the watcher reception fixture needs at least six finished agents",
        );
        setWorld(worldFor(finishedScene));
        ledger.asks.push({
          id: "q-watcher-terminal",
          at: Date.now(),
          question: "READY #7: ship it?",
          options: ["Wait"],
          owner_only: true,
          actor: {
            label: "Example watcher",
            verified: true,
            connection_id: "local",
            connection_generation: 3,
            pane_id: watcherPane.pane_id,
            workspace_id: watcherPane.workspace_id,
            terminal_id: watcherPane.terminal_id,
          },
        });
        ledger.revision++;
        await sharedAsksStore().refresh();
        await waitFor(
          () => Boolean(host.querySelector(".town-reception-question")),
          "a watcher terminal ask must reach reception even without an agent harness",
        );
        const watcherId = worldFor(finishedScene).leaves.find(
          (leaf) =>
            leaf.connectionId === "local" &&
            leaf.pane.pane_id === watcherPane.pane_id,
        )!.id;
        const watcherEntry = () =>
          [
            ...host.querySelectorAll<HTMLButtonElement>(
              "[data-owner-question-terminal]",
            ),
          ].find((entry) => entry.dataset.ownerQuestionTerminal === watcherId);
        await waitFor(
          () => Boolean(watcherEntry()),
          "a watcher question must take a reception entry ahead of six finishes",
        );
        // A letter at reception opens Needs you at its own question.
        const openedBefore = opened.length;
        const requestBefore = needsYouState().request.sequence;
        watcherEntry()!.click();
        check(
          needsYouState().open &&
            needsYouState().request.sequence === requestBefore + 1 &&
            needsYouState().request.itemKey === needsYouLeafKey(watcherId) &&
            opened.length === openedBefore,
          "the watcher's reception letter opens Needs you at its question",
        );
        await sharedAsksStore().answer("q-watcher-terminal", "Wait");
        await waitFor(
          () => !host.querySelector(".town-reception-question"),
          "answering a watcher terminal ask must clear reception",
        );
        // An unverified caller's ask that the service placed on this pane
        // reaches reception too; Summary marks it, and Dismiss closes it.
        ledger.asks.push({
          id: "q-watcher-unverified",
          at: Date.now(),
          question: "Which brief next?",
          options: [],
          owner_only: true,
          actor: {
            label: `unverified ${watcherPane.pane_id}`,
            verified: false,
            connection_id: "local",
            connection_generation: 3,
            pane_id: watcherPane.pane_id,
            workspace_id: watcherPane.workspace_id,
            terminal_id: watcherPane.terminal_id,
          },
        });
        ledger.revision++;
        await sharedAsksStore().refresh();
        await waitFor(
          () => Boolean(watcherEntry()),
          "an unverified ask placed on its pane must reach reception",
        );
        const unverifiedAsk = [
          ...panelBody.querySelectorAll<HTMLElement>(".town-ask"),
        ].find((entry) => entry.textContent?.includes("Which brief next?"));
        check(
          Boolean(
            unverifiedAsk?.textContent?.includes(
              "(unverified) asks: Which brief next?",
            ),
          ) && !unverifiedAsk?.textContent?.includes("unverified unverified"),
          "Summary must mark an unverified ask once, naming its asker",
        );
        // Open agent on a shell asker opens its own terminal, as reception does.
        const openedBeforeAsk = opened.length;
        unverifiedAsk!
          .querySelector<HTMLButtonElement>('button[aria-label^="Open "]')!
          .click();
        check(
          opened.length === openedBeforeAsk + 1 &&
            opened[openedBeforeAsk] === watcherId,
          "Open agent on a shell question must open its original terminal",
        );
        opened.splice(openedBeforeAsk);
        unverifiedAsk!
          .querySelector<HTMLButtonElement>('button[aria-label^="Dismiss"]')!
          .click();
        await waitFor(
          () => !host.querySelector(".town-reception-question"),
          "dismissing an ask must clear reception",
        );
        check(
          askDismissals.includes("q-watcher-unverified") &&
            !askAnswers.some((answer) => answer.id === "q-watcher-unverified"),
          "Dismiss must close the ask without sending an answer",
        );
        setWorld(worldFor(base.connections));
        await waitFor(
          () =>
            host.querySelector(
              '.world-semantic-targets-overlay[aria-busy="false"]',
            ) !== null,
          "the original town must be admitted after the watcher fixture",
        );
      }
      panelEntries
        .find((entry) => entry.id === "panel:town-summary")!
        .onClose();
      await waitFor(
        () => panelBody.querySelector(".town-summary") === null,
        "closing the Town summary window left its body",
      );
    }
    const roomCards = host.querySelectorAll(".town-room-card");
    const drawnRooms = host.querySelectorAll(".town-room").length;
    check(
      narrowTown ? drawnRooms > 0 : drawnRooms === totalRooms,
      `expected ${totalRooms} rooms drawn, found ${drawnRooms}`,
    );
    check(
      roomCards.length === drawnRooms,
      `expected ${drawnRooms} room cards, found ${roomCards.length}`,
    );
    const receptions = host.querySelectorAll(".town-reception");
    check(
      narrowTown ? receptions.length > 0 : receptions.length === 3,
      "every host in view needs one reception board",
    );
    const waitingEntries = host.querySelectorAll(
      ".town-reception-entry",
    ).length;
    check(waitingEntries > 0, "blocked agents did not appear at reception");
    // Folding shows a contiguous prefix in the same native order as Spaces.

    if (await prepareExpandedFixture()) return;
    const deskTargets = host.querySelectorAll(
      '.world-semantic-target[data-kind="desk"]',
    ).length;
    const totalTabs = drawn(scale === "extended" ? "local-orbit" : null);
    check(
      deskTargets === totalTabs,
      `expected ${totalTabs} desk targets, found ${deskTargets}`,
    );
    // Counted now: expanding a room can move other rooms out of the drawn area.
    const roomsNow = host.querySelectorAll(".town-room").length;
    const renames = host.querySelectorAll('[aria-label^="Rename room"]').length;
    check(
      renames === roomsNow,
      `every room needs a rename action (${renames} of ${roomsNow})`,
    );
    // Room actions hidden at the overview must not take a tap.
    const hiddenActions = [
      ...host.querySelectorAll<HTMLElement>(
        '[aria-label^="Rename room"], [aria-label^="Close room"], [aria-label^="New agent or terminal in"]',
      ),
    ];
    const tappable = hiddenActions.filter((action) => {
      const box = action.getBoundingClientRect();
      if (!box.width || box.right < 0 || box.bottom < 0) return false;
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      return hit !== null && action.contains(hit);
    });
    check(
      tappable.length === 0,
      `${tappable.length} hidden room actions take taps at the overview`,
    );
    check(
      host.querySelectorAll('[aria-label^="New agent or terminal in"]').length >
        0,
      "rooms with free spots need a new seat action",
    );
    // Every live building has one + Add room doorway by its bar, which takes a tap from
    // the overview in; the floating New room button is gone.
    const liveBuildings = [
      ...host.querySelectorAll(".town-building-layer:not([data-stale])"),
    ];
    check(
      liveBuildings.length > 0 &&
        liveBuildings.every(
          (building) =>
            building.querySelectorAll(
              '.town-add-room[aria-label^="Add room to "]',
            ).length === 1,
        ),
      "every live building needs one Add room doorway",
    );
    check(
      getComputedStyle(host.querySelector(".town-add-room")!).visibility ===
        "visible",
      "the Add room doorway shows at the overview",
    );
    check(
      !host.querySelector('[aria-label="New room"]'),
      "Town still shows the floating New room button",
    );

    // Needs you counts every agent that needs you and every open question.
    const blockedCount = base.agentPanes.filter(
      (p) => p.agent_status === "blocked",
    ).length;
    check(
      Number(document.querySelector(".needs-you-counter b")?.textContent) ===
        blockedCount + sharedAsksStore().get().length,
      `Needs you should count ${blockedCount} waiting agents and the open questions`,
    );
  }
  if (controls || phase === "peeks") {
    // Tapping an agent selects it, and tapping it again opens its one
    // window, World's Inspector, on Chat; no peek card opens. The peek is
    // only a preview on hover.
    const entry = host.querySelector<HTMLButtonElement>(
      ".town-reception-entry",
    )!;
    await pressTwice(() => entry.click());
    await waitFor(
      () => inspected.length === 1,
      "tapping an agent did not open its window",
    );
    check(
      inspected[0]![1] === "history" &&
        host.querySelector(".town-peek") === null,
      `a tap should open the agent's window on Chat, not a card (${JSON.stringify(inspected)})`,
    );
    inspected.length = 0;

    // Hovering an agent shows its card with the live question.
    if (!phone) {
      hoverEntry(entry);
      await waitFor(
        () =>
          host
            .querySelector(".town-peek-screen")
            ?.textContent?.includes("Do you want") === true,
        "peek did not show the agent's question",
      );
      check(
        selected.length === 0,
        "a peek must not select or open an Inspector",
      );
      const answers = host.querySelectorAll<HTMLButtonElement>(
        '.town-peek [aria-label="Answers"] button',
      );
      check(
        answers.length === 3,
        `expected 3 answers, found ${answers.length}`,
      );
      answers[0]!.click();
      await waitFor(() => sent.length === 1, "answer was not sent");
      check(
        sent[0]!.text === "1" && sent[0]!.keys.length === 0,
        `answer sent ${JSON.stringify(sent[0])}`,
      );
      const peekPane = sent[0]!.paneId;
      check(
        base.agentPanes.some(
          (p) => p.pane_id === peekPane && p.agent_status === "blocked",
        ),
        "answer went to a pane that is not waiting",
      );

      const peekConnection = base.connections.find((connection) =>
        connection.snapshot?.panes.some((pane) => pane.pane_id === peekPane),
      )?.connectionId;
      // The message is the agent's latest from Chat's conversation read model.
      await waitFor(
        () =>
          host
            .querySelector(".town-peek-screen")
            ?.textContent?.includes("I'll sort the reception queue") === true,
        "peek did not show the agent's latest message",
      );
      // The message is rendered as Chat renders it, never as terminal text.
      check(
        host.querySelector(".town-peek-screen table") !== null &&
          !(
            host.querySelector(".town-peek-screen")?.textContent ?? ""
          ).includes("|---"),
        "the peek should render the message's markdown table",
      );
      // The peek watches the pane as Chat does and rereads only on a push.
      check(
        conversationCalls.some(
          (call) =>
            call.method === "agent_conversation.watch" &&
            call.paneId === peekPane,
        ),
        "the peek did not ask the service to watch its pane",
      );
      const readsBefore = conversationCalls.filter(
        (call) => call.method === "agent_conversation.latest",
      ).length;
      await clock.advance(4_500);
      check(
        conversationCalls.filter(
          (call) => call.method === "agent_conversation.latest",
        ).length === readsBefore,
        "the peek reread its conversation without a push",
      );
      const cardBefore = host
        .querySelector(".town-peek")!
        .getBoundingClientRect();
      latestText = "The queue now keeps the oldest agent first.";
      pushConversation(peekConnection!, peekPane);
      await waitFor(
        () =>
          host
            .querySelector(".town-peek-screen")
            ?.textContent?.includes("keeps the oldest agent first") === true,
        "a pushed change did not refresh the peek",
      );
      // The reply box keeps its four lines, so a new reply never moves the
      // card (#1847).
      const cardAfter = host
        .querySelector(".town-peek")!
        .getBoundingClientRect();
      check(
        Math.abs(cardAfter.top - cardBefore.top) < 1 &&
          Math.abs(cardAfter.height - cardBefore.height) < 1,
        `the card moved when its reply changed: ${cardBefore.top}/${cardBefore.height} → ${cardAfter.top}/${cardAfter.height}`,
      );
      // The question sits in its own box above the answers.
      check(
        (
          host.querySelector(".town-peek .town-question")?.textContent ?? ""
        ).startsWith("Do you want"),
        "the peek should box the agent's question",
      );
      // The card is a preview: no reply line and no attachments of its own.
      // Open chat, first on the card, opens the agent's one window on Chat,
      // where replies go.
      check(
        host.querySelector(".town-peek input, .town-peek textarea") === null &&
          host.querySelector('.town-peek input[type="file"]') === null,
        "the hover card should have no reply line or attachments",
      );
      inspected.length = 0;
      host
        .querySelector<HTMLButtonElement>(".town-peek-actions .town-peek-chat")!
        .click();
      await waitFor(
        () =>
          inspected.length === 1 &&
          inspected[0]![1] === "history" &&
          host.querySelector(".town-peek") === null,
        "Open chat did not open the agent's window on Chat",
      );
      check(opened.length === 0, "Open chat must not open the full terminal");
      // Next on the card opens the next waiting agent's window.
      hoverEntry(entry);
      await waitFor(
        () => host.querySelector(".town-peek") !== null,
        "the card did not show for Next",
      );
      inspected.length = 0;
      // Next sits on the card's top row (#1847).
      host
        .querySelector<HTMLButtonElement>(".town-peek-head .town-peek-next")!
        .click();
      await waitFor(
        () =>
          inspected.length === 1 &&
          inspected[0]![1] === "history" &&
          host.querySelector(".town-peek") === null,
        "Next did not open the next agent's window",
      );
      inspected.length = 0;
    }

    // A desk with more panes than seats lists every pane.
    const crowded = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '.world-semantic-target[data-kind="desk"]',
      ),
    ].find((target) =>
      target.getAttribute("aria-label")?.endsWith(", 6 panes"),
    );
    check(crowded !== undefined, "the six-pane desk has no target");
    // From the keyboard: Shift+Enter opens it with focus on the first pane,
    // and Escape closes it with focus back on the desk.
    crowded!.focus();
    crowded!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        shiftKey: true,
        bubbles: true,
      }),
    );
    await waitFor(
      () => host.querySelectorAll(".town-chooser-list button").length === 6,
      "the six-pane desk did not list all six panes",
    );
    await advance();
    check(
      document.activeElement ===
        host.querySelector(".town-chooser-list button"),
      "the chooser did not take focus",
    );
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await waitFor(
      () => host.querySelector(".town-chooser") === null,
      "Escape did not close the chooser",
    );
    await advance();
    check(
      document.activeElement === crowded,
      "focus did not return to the desk",
    );
    opened.length = 0;

    if (!phone) {
      const card = () =>
        host.querySelector<HTMLButtonElement>(".town-reception-entry")!;
      // Open chat and Open terminal cover the window; the card has no
      // separate Inspector button.
      hoverEntry(card());
      await waitFor(
        () => host.querySelector(".town-peek") !== null,
        "the card did not show again",
      );
      check(
        ![
          ...host.querySelectorAll<HTMLButtonElement>(".town-peek button"),
        ].some((button) => button.textContent === "Inspector"),
        "the card must not offer a separate Inspector button",
      );

      // Open terminal, under the card's ⋯, opens the agent's terminal.
      hoverEntry(card());
      await waitFor(
        () => host.querySelector(".town-peek-more-toggle") !== null,
        "the card has no ⋯",
      );
      check(
        host.querySelector<HTMLElement>(".town-peek-more")?.hidden === true,
        "⋯ starts closed",
      );
      host.querySelector<HTMLButtonElement>(".town-peek-more-toggle")!.click();
      await waitFor(
        () =>
          host.querySelector<HTMLElement>(".town-peek-more")?.hidden ===
            false &&
          host.querySelector(".town-peek-more .town-peek-terminal") !== null,
        "the card's ⋯ has no Open terminal",
      );
      // The name keeps its room: only Next and close share its row, and
      // nothing in the top row overlaps.
      const items = [
        ...host.querySelectorAll<HTMLElement>(".town-peek-head > *"),
      ].map((item) => ({
        name: item.className || item.tagName,
        box: item.getBoundingClientRect(),
      }));
      const name = host.querySelector<HTMLElement>(".town-peek-head > div")!;
      check(
        name.getBoundingClientRect().width >= 96,
        `the card's name is squeezed to ${name.getBoundingClientRect().width}px`,
      );
      for (const [n, a] of items.entries())
        for (const b of items.slice(n + 1))
          check(
            a.box.right <= b.box.left ||
              b.box.right <= a.box.left ||
              a.box.bottom <= b.box.top ||
              b.box.bottom <= a.box.top,
            `the card's header overlaps: ${a.name} and ${b.name}`,
          );
      opened.length = 0;
      host
        .querySelector<HTMLButtonElement>(
          ".town-peek-more .town-peek-terminal",
        )!
        .click();
      await waitFor(() => opened.length === 1, "Open terminal did not open it");
      check(
        host.querySelector(".town-peek") === null,
        "Open terminal should close the card",
      );
      opened.length = 0;

      // An unreadable conversation shows Chat's reason, not the screen.
      conversationUnavailable = true;
      hoverEntry(card());
      await waitFor(
        () =>
          host
            .querySelector(".town-peek-screen")
            ?.textContent?.includes("No saved session for this agent yet.") ===
          true,
        "the card did not show why the conversation is unavailable",
      );
      conversationUnavailable = false;
      host.querySelector<HTMLButtonElement>(".town-peek-close")!.click();
      await advance();
    }
  }
  // Open/close lighting is independent of how far the agent walks to its desk.
  // The controls journey also retains the original lounge-to-desk route.
  async function checkNightLighting(agentKey?: string) {
    const daylight = townDaylightMode();
    setTownDaylightMode("night");
    const roomLight = (key: string) =>
      window.__HERDR_TOWN_RENDERER__!.roomLights[key] ?? 0;
    await waitFor(
      () =>
        Object.values(window.__HERDR_TOWN_RENDERER__!.roomLights).some(
          (light) => light > 0.3,
        ),
      "night did not light the rooms with work",
    );
    const rooms = [
      ...host.querySelectorAll<HTMLElement>(
        '.world-semantic-target[data-kind="room"]',
      ),
    ];
    const desks = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '.world-semantic-target[data-kind="desk"]',
      ),
    ];
    const agents = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '.world-semantic-target[data-kind="agent"]',
      ),
    ];
    const idle = agents
      .flatMap((target) => {
        const label = target.getAttribute("aria-label") ?? "";
        const key = target.dataset.targetKey ?? "";
        if (
          !label.includes(", idle, desk ") ||
          window.__HERDR_TOWN_RENDERER__!.summoned.includes(key)
        )
          return [];
        const [, , deskName, roomName, hostName] = label.split(", ");
        const roomKey = rooms.find(
          (room) =>
            room.getAttribute("aria-label") === `Room ${roomName}, ${hostName}`,
        )?.dataset.targetKey;
        const desk = desks.find((target) =>
          target
            .getAttribute("aria-label")
            ?.toLowerCase()
            .includes(`${deskName}, ${roomName}, ${hostName},`.toLowerCase()),
        );
        return roomKey && desk ? [{ key, roomKey }] : [];
      })
      .find((candidate) => !agentKey || candidate.key === agentKey);
    check(idle !== undefined, "no idle agent sits at a desk at night");
    if (idle) {
      // Quiet the room first: every agent in it goes idle, so only the
      // opened agent can light it.
      const [connectionId, , terminalId] = JSON.parse(idle.key) as string[];
      const workspace = base.connections
        .find((connection) => connection.connectionId === connectionId)
        ?.snapshot?.panes.find(
          (pane) => pane.terminal_id === terminalId,
        )?.workspace_id;
      const quietScene = base.connections.map((connection) => ({
        ...connection,
        snapshot: connection.snapshot && {
          ...connection.snapshot,
          panes: connection.snapshot.panes.map((pane) =>
            connection.connectionId === connectionId &&
            pane.workspace_id === workspace &&
            pane.agent
              ? { ...pane, agent_status: "idle" }
              : pane,
          ),
        },
      }));
      const quietSyncs = { ...window.__HERDR_TOWN_RENDERER__!.hostSyncs };
      setWorld(worldFor(quietScene));
      await waitFor(
        () =>
          roomLight(idle.roomKey) === 0 &&
          Object.entries(window.__HERDR_TOWN_RENDERER__!.hostSyncs).some(
            ([key, count]) => count > (quietSyncs[key] ?? 0),
          ),
        "a room of idle agents stayed lit at night",
      );
      const target = host.querySelector<HTMLButtonElement>(
        `.world-semantic-target[data-kind="agent"][data-target-key="${CSS.escape(idle.key)}"]`,
      );
      check(target !== null, "the idle agent's target went away");
      keepWindows = true;
      opened.length = 0;
      await pressTwice(() => target?.click());
      await waitFor(
        () => opened.length === 1,
        "tapping an idle agent did not open its terminal",
      );
      check(
        opened[0] === idle.key,
        `tapping idle agent ${idle.key} opened ${opened[0]}`,
      );
      const town = () => window.__HERDR_TOWN_RENDERER__!;
      await waitFor(
        () => roomLight(idle.roomKey) > 0,
        "the opened idle agent's room stayed dark at night",
      );
      // Lit as the window opens, not when the agent reaches its desk.
      check(
        town().reducedMotion || !town().seated.includes(idle.key),
        "the opened agent's room lit only once it sat down",
      );
      await waitFor(
        () => window.__HERDR_TOWN_RENDERER__!.summoned.includes(idle.key),
        () =>
          `the opened idle agent did not walk to its desk (expected ${idle.key}; opened ${JSON.stringify(opened)}; summoned ${JSON.stringify(window.__HERDR_TOWN_RENDERER__!.summoned)})`,
      );
      await waitFor(
        () => window.__HERDR_TOWN_RENDERER__!.seated.includes(idle.key),
        "the opened idle agent did not sit at its desk",
      );
      check(
        roomLight(idle.roomKey) > 0,
        "the opened idle agent's room went dark as it sat down",
      );
      // Closed, the idle agent sits on in the dark.
      setWindows([]);
      await waitFor(
        () => roomLight(idle.roomKey) === 0,
        "the room stayed lit after its idle agent's window closed",
      );
      // Opened by another route (the command bar, Board, Desk or the
      // Inspector), without a click in Town: lit too, and dark once closed.
      setWindows([{ nodeId: idle.key }]);
      await waitFor(
        () => roomLight(idle.roomKey) > 0,
        "a window opened outside Town left its agent's room dark",
      );
      setWindows([]);
      await waitFor(
        () => roomLight(idle.roomKey) === 0,
        "the room stayed lit after that window closed",
      );
      setWorld(worldFor(base.connections));
      await waitFor(
        () =>
          Boolean(
            host.querySelector(
              '.world-semantic-targets-overlay[aria-busy="false"]',
            ),
          ),
        "Town did not settle after restoring the scene",
      );
    }
    keepWindows = false;
    setWindows([]);
    setTownDaylightMode(daylight);
    opened.length = 0;
    await advance();
  }
  if (phase === "activation" || phase === "lighting") {
    // The preceding Summary journey consumed this ask before activation.
    // Recreate that fixture state through its existing action, so an idle
    // agent's summon is not invalidated by its outstanding question.
    await sharedAsksStore().answer("q-synthetic-1", "Ship");
    await waitFor(
      () =>
        sharedAsksStore().get().length === 0 &&
        !host.querySelector(".town-reception-question"),
      "activation fixture did not settle its preceding Summary answer",
    );
  }
  if (phase === "lighting") {
    writeOfficePreferences(worldLocalStorage, {
      ...readOfficePreferences(worldLocalStorage),
      townOpens: "terminal",
    });
    window.dispatchEvent(new Event(WORLD_OFFICE_PREFERENCES_CHANGED_EVENT));
    await advance();
    // Begin with a seated worker, then observe it go idle and leave its desk.
    // This seals the lighting case without a preceding peek or a long walk
    // from the lounge. Free its host's lounge places before the worker stops,
    // so it can leave its seat.
    // The same before-seating and open/close assertions run.
    const pane = base.agentPanes.find(
      (pane) => pane.agent_status === "working" && pane.focused,
    )!;
    const target = [
      ...host.querySelectorAll<HTMLElement>(
        '.world-semantic-target[data-kind="agent"]',
      ),
    ].find(
      (target) => JSON.parse(target.dataset.targetKey!)[2] === pane.terminal_id,
    )!;
    const key = target.dataset.targetKey!;
    const [connectionId] = JSON.parse(key);
    await waitFor(
      () => window.__HERDR_TOWN_RENDERER__!.seated.includes(key),
      "the lighting fixture worker did not sit at its desk",
    );
    for (const connection of base.connections) {
      if (connection.connectionId !== connectionId) continue;
      for (const candidate of connection.snapshot?.panes ?? [])
        if (candidate.agent_status === "idle")
          candidate.agent_status = "working";
    }
    const publishLightingFixture = () =>
      setWorld(
        worldFor(
          base.connections.map((connection) => ({
            ...connection,
            snapshot: connection.snapshot && {
              ...connection.snapshot,
              panes: connection.snapshot.panes.map((candidate) => ({
                ...candidate,
              })),
            },
          })),
        ),
      );
    const syncs = { ...window.__HERDR_TOWN_RENDERER__!.hostSyncs };
    publishLightingFixture();
    await waitFor(
      () =>
        Object.entries(window.__HERDR_TOWN_RENDERER__!.hostSyncs).some(
          ([hostKey, count]) => count > (syncs[hostKey] ?? 0),
        ),
      "the lighting fixture did not free its occupied lounge places",
    );
    pane.agent_status = "idle";
    publishLightingFixture();
    // A worker's stop is Done until reviewed. Recreate an idle agent through
    // the same service action used by Town, Board and Desk.
    await markReviewed(
      sharedDeskStore(),
      worldFor([...base.connections]).leaves.find((leaf) => leaf.id === key)!,
    );
    await waitFor(
      () =>
        !window.__HERDR_TOWN_RENDERER__!.seated.includes(key) &&
        host
          .querySelector(
            `.world-semantic-target[data-kind="agent"][data-target-key="${CSS.escape(key)}"]`,
          )
          ?.getAttribute("aria-label")
          ?.includes(", idle, desk ") === true,
      "the lighting fixture worker did not go idle and leave its desk",
    );
    await checkNightLighting(key);
  }
  if (controls || phase === "activation") {
    // These independent cases start without the earlier peek's summons.
    // A desk opens its runtime-focused pane; choose a waiting agent there,
    // rather than relying on a secondary pane already summoned by a peek.
    const focusedAgent = (target: HTMLElement) => {
      const terminalId = JSON.parse(target.dataset.targetKey!)[2];
      return base.agentPanes.some(
        (pane) => pane.terminal_id === terminalId && pane.focused,
      );
    };
    // Tapping the desk of an agent waiting at reception opens its chat.
    const waitingAgent = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '.world-semantic-target[data-kind="agent"]',
      ),
    ].find(
      (target) =>
        target.getAttribute("aria-label")?.includes(", needs you, desk ") &&
        focusedAgent(target),
    );
    check(waitingAgent !== undefined, "no waiting agent has a target");
    const [, , deskName, roomName, hostName] = waitingAgent!
      .getAttribute("aria-label")!
      .split(", ");
    const waitingDesk = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '.world-semantic-target[data-kind="desk"]',
      ),
    ].find((target) =>
      target
        .getAttribute("aria-label")
        ?.toLowerCase()
        .includes(`${deskName}, ${roomName}, ${hostName},`.toLowerCase()),
    );
    check(waitingDesk !== undefined, "the waiting agent's desk has no target");
    inspected.length = 0;
    await pressTwice(() => waitingDesk?.click());
    await waitFor(
      () => inspected.length === 1 && inspected[0]![1] === "history",
      "tapping a desk did not open its waiting agent's window on Chat",
    );
    check(opened.length === 0, "tapping a desk in Chat mode opened a terminal");
    check(
      host.querySelector(".town-peek") === null,
      "tapping a desk should open the window, not a card",
    );
    const waitingKey = waitingAgent?.dataset.targetKey ?? "";
    check(
      inspected[0]?.[0] === waitingKey,
      "the desk opened a different agent than its focused waiting pane",
    );
    inspected.length = 0;

    await waitFor(
      () => window.__HERDR_TOWN_RENDERER__!.summoned.includes(waitingKey),
      () =>
        `the tapped agent did not walk to its desk (expected ${waitingKey}; opened ${JSON.stringify(inspected)}; summoned ${JSON.stringify(window.__HERDR_TOWN_RENDERER__!.summoned)})`,
    );

    // With Town opens set to Terminal, tapping a finished agent's table opens
    // its terminal, brings it to its desk too, and marks nothing reviewed.
    writeOfficePreferences(worldLocalStorage, {
      ...readOfficePreferences(worldLocalStorage),
      townOpens: "terminal",
    });
    window.dispatchEvent(new Event(WORLD_OFFICE_PREFERENCES_CHANGED_EVENT));
    await advance();
    const finishedAgent = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '.world-semantic-target[data-kind="agent"]',
      ),
    ].find(
      (target) =>
        target.getAttribute("aria-label")?.includes(", done, desk ") &&
        focusedAgent(target) &&
        !window.__HERDR_TOWN_RENDERER__!.summoned.includes(
          target.dataset.targetKey ?? "",
        ),
    );
    check(finishedAgent !== undefined, "no finished agent has a target");
    const [, , finishedDesk, finishedRoom, finishedHost] = finishedAgent!
      .getAttribute("aria-label")!
      .split(", ");
    const reviewsBefore = deskReviews.length;
    const finishedTable = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '.world-semantic-target[data-kind="desk"]',
      ),
    ].find((target) =>
      target
        .getAttribute("aria-label")
        ?.toLowerCase()
        .includes(
          `${finishedDesk}, ${finishedRoom}, ${finishedHost},`.toLowerCase(),
        ),
    );
    await pressTwice(() => finishedTable?.click());
    await waitFor(
      () => opened.length === 1,
      "Terminal mode did not open the terminal",
    );
    check(
      host.querySelector(".town-peek") === null,
      "Terminal mode opened a peek",
    );
    await waitFor(
      () =>
        window.__HERDR_TOWN_RENDERER__!.summoned.includes(
          finishedAgent?.dataset.targetKey ?? "",
        ),
      "Terminal mode did not bring the agent to its desk",
    );
    check(
      deskReviews.length === reviewsBefore,
      "Terminal mode marked the finished agent reviewed",
    );

    if (controls) await checkNightLighting();
    writeOfficePreferences(worldLocalStorage, {
      ...readOfficePreferences(worldLocalStorage),
      townOpens: "chat",
    });
    window.dispatchEvent(new Event(WORLD_OFFICE_PREFERENCES_CHANGED_EVENT));
    await advance();
    opened.length = 0;

    // The Town master's chat (FirstMate's) is docked from the start on wide
    // screens: once per visit, on Chat, without moving the pane's focus.
    inspected.length = 0;
    await fixtureTownMaster(
      (() => {
        const agent = worldFor(base.connections).leaves.find(
          (leaf) =>
            leaf.agentName?.toLowerCase() === "codex" ||
            leaf.label.toLowerCase() === "codex",
        )!;
        return {
          connection_id: agent.connectionId,
          terminal_id: agent.terminalId,
        };
      })(),
    );
    if (!phone) {
      await waitFor(
        () => inspected.length === 1 && unfocusedOpens.length === 1,
        "the Town master's chat was not docked",
      );
      check(
        inspected[0]![1] === "history",
        "the Town master's chat should open on Chat",
      );
    } else {
      await advance();
      await advance();
      check(
        inspected.length === 0,
        "a phone must not open the Town master's chat by itself",
      );
    }
    // Changing views and back does not reopen it in the same visit.
    await fixtureTownMaster(null);
    await advance();
    await fixtureTownMaster(
      (() => {
        const agent = worldFor(base.connections).leaves.find(
          (leaf) =>
            leaf.agentName?.toLowerCase() === "codex" ||
            leaf.label.toLowerCase() === "codex",
        )!;
        return {
          connection_id: agent.connectionId,
          terminal_id: agent.terminalId,
        };
      })(),
    );
    await advance();
    await advance();
    check(
      inspected.length === (phone ? 0 : 1),
      "the Town master's chat opened again in the same visit",
    );
    await fixtureTownMaster(null);
    inspected.length = 0;

    // Activating an agent's desk opens its window on Chat, not its terminal,
    // and on desktop requests no hidden composer.
    if (!phone) {
      let composerRequests = 0;
      const countRequest = () => (composerRequests += 1);
      window.addEventListener(TERMINAL_COMPOSER_REQUEST_EVENT, countRequest);
      inspected.length = 0;
      waitingDesk!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      await waitFor(
        () => inspected.length >= 1 && inspected[0]![1] === "history",
        "activating a desk did not open its agent's window on Chat",
      );
      window.removeEventListener(TERMINAL_COMPOSER_REQUEST_EVENT, countRequest);
      check(opened.length === 0, "activating a desk opened a terminal");
      check(
        composerRequests === 0,
        "desktop activation must not open World's composer",
      );
      inspected.length = 0;
      opened.length = 0;
    }
  }
  if (phase === "all" || phase === "moves") {
    // The zoom steps (on a phone, − to the whole town and + back home) are
    // scene rules, checked headless in scene/townSceneCamera.test.ts.

    await prepareTownRoomCard(host, diagnostics, waitFor);
    await checkOverviewRoomHover(host, check, waitFor);
    // Room card activation still has to zoom into the room from that overview.
    const zoomBefore = diagnostics.zoom;
    host.querySelector<HTMLButtonElement>(".town-room-card")!.click();
    // Without a Town rail the overview already uses the full width, so the
    // step into the room is smaller on narrow screens; it still leaves the
    // overview and zooms in. The flight must land first: a looser zoom check
    // alone passes mid-flight, and the seats then rebuild under later taps.
    await waitFor(
      () =>
        window.__HERDR_TOWN_RENDERER__!.zoom > zoomBefore * 1.1 &&
        window.__HERDR_TOWN_RENDERER__!.level !== "overview" &&
        !window.__HERDR_TOWN_RENDERER__!.flying,
      "room card did not zoom in",
    );
    await waitFor(
      () => window.__HERDR_TOWN_RENDERER__!.level !== "overview",
      "zoomed room stayed at overview",
    );
    check(selected.length === 0, "a room tap must not open an Inspector");
    // Seated agents with a quest show a pennant at their seats; a tap names
    // it as a quest, so it never reads as a pinned desk.
    const shownPennant = () =>
      [...host.querySelectorAll<HTMLButtonElement>(".town-quest")].find(
        (pennant) => getComputedStyle(pennant).display !== "none",
      );
    await waitFor(
      () => shownPennant() !== undefined,
      "no quest pennant at any seat in the zoomed room",
    );
    const pennant = shownPennant()!;
    check(
      pennant
        .getAttribute("aria-label")
        ?.startsWith("Quest: Synthetic quest") === true,
      `a pennant names its quest (${pennant.getAttribute("aria-label")})`,
    );
    const pennantLabel =
      pennant.querySelector<HTMLElement>(".town-quest-label")!;
    check(
      getComputedStyle(pennantLabel).display === "none",
      "a pennant's label waits for hover or a tap",
    );
    pennant.click();
    await waitFor(
      () => getComputedStyle(pennantLabel).display !== "none",
      "tapping a pennant did not show its label",
    );
    check(
      /^Quest\s+Synthetic quest/.test(pennantLabel.textContent ?? "") &&
        selected.length === 0,
      `a pennant tap shows the quest and selects nothing (${pennantLabel.textContent})`,
    );
    // A press elsewhere closes it, even where a tap gives the button no focus.
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true }),
    );
    await waitFor(
      () => getComputedStyle(pennantLabel).display === "none",
      "a press elsewhere did not close a pennant's label",
    );
    await waitFor(
      () => host.querySelector(".town-desk-badge") !== null,
      "desks of agents with a pull request show its badge",
    );
    const badge = host.querySelector<HTMLButtonElement>(".town-desk-badge")!;
    check(
      badge.textContent === "#7 ✓" &&
        badge.dataset.tone === "pass" &&
        badge.tagName === "BUTTON",
      `a desk badge of your pull request is a button (${badge.textContent})`,
    );
    badge.click();
    await waitFor(
      () => document.querySelector(".town-badge-popover .pr-card") !== null,
      "the badge opens the pull request card",
    );
    const popover = document.querySelector<HTMLElement>(".town-badge-popover")!;
    check(
      popover.querySelector(".pr-card-command code")?.textContent ===
        "gh pr merge 7 --repo example-org/atlas --merge" &&
        popover
          .querySelector<HTMLAnchorElement>(".pr-card-command a")
          ?.href.endsWith("/pull/7") === true &&
        selected.length === 0,
      "the card offers Open on GitHub and the merge command, not an Inspector",
    );
    check(
      popover.contains(document.activeElement),
      "focus moves into the card, so a keyboard reaches its actions",
    );
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await waitFor(
      () => document.querySelector(".town-badge-popover") === null,
      "Escape closes the pull request card",
    );

    // From the keyboard, M on a desk lists the host's other rooms; choosing one
    // asks the service to move that desk there.
    const deskTarget = [
      ...host.querySelectorAll<HTMLButtonElement>(
        '.world-semantic-target[data-kind="desk"]',
      ),
    ].find(
      (target) => !target.getAttribute("aria-label")?.endsWith(", 6 panes"),
    )!;
    deskTarget.focus();
    deskTarget.dispatchEvent(
      new KeyboardEvent("keydown", { key: "m", bubbles: true }),
    );
    await waitFor(
      () => host.querySelectorAll(".town-chooser-list button").length > 0,
      "M on a desk did not list rooms to move it to",
    );
    // The desk's own room comes first: other desks' places, then Last.
    const choices = [
      ...host.querySelectorAll<HTMLButtonElement>(".town-chooser-list button"),
    ];
    check(
      choices[0]?.textContent?.includes("’s place") === true,
      `M on a desk lists places in its room first (${choices[0]?.textContent})`,
    );
    choices.find((button) => button.textContent?.includes(" desks"))!.click();
    await waitFor(
      () => moves.length === 1,
      "choosing a room did not move the desk",
    );
    const deskMove = moves[0]!;
    check(
      deskMove.method === "world.command:desk" &&
        typeof deskMove.params.tab_id === "string" &&
        typeof deskMove.params.workspace_id === "string" &&
        !String(deskMove.params.tab_id).startsWith(
          `${deskMove.params.workspace_id}-tab-`,
        ),
      `desk move sent ${JSON.stringify(deskMove)}`,
    );
    // A touch hold lifts a desk; a second finger turns it into a pinch and
    // drops the drag cleanly.
    const canvasHost = host.querySelector(".town-canvas-host canvas")!
      .parentElement!;
    const heldDesk = [
      ...host.querySelectorAll<HTMLElement>(
        '.world-semantic-target[data-kind="desk"]',
      ),
    ].find((target) => {
      const box = target.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.left > 0 &&
        box.top > 0 &&
        box.right < window.innerWidth &&
        box.bottom < window.innerHeight
      );
    });
    if (heldDesk) {
      // Record it in Town's event trace, as the settings menu would turn it on.
      requestTrace("town", true);
      await waitFor(
        () => host.querySelector('[aria-label="Town event trace"]') !== null,
        "the Town event trace did not open",
      );
      const box = heldDesk.getBoundingClientRect();
      const touch = (type: string, id: number, x: number, y: number) =>
        canvasHost.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: id,
            pointerType: "touch",
            button: 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: x,
            clientY: y,
          }),
        );
      touch(
        "pointerdown",
        21,
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      await waitFor(
        () => host.querySelector(".town-drag-ghost") !== null,
        "holding a desk did not lift it",
      );
      touch("pointerdown", 22, box.left + 4, box.top + 4);
      await waitFor(
        () => host.querySelector(".town-drag-ghost") === null,
        "a second finger did not drop the drag",
      );
      touch("pointerup", 22, box.left + 4, box.top + 4);
      touch(
        "pointerup",
        21,
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      check(moves.length === 1, "a cancelled drag must not move anything");
      await groupTwoDesks(
        host,
        canvasHost,
        String(base.connections[0]?.snapshot?.workspaces[0]?.label),
      );
      // The exported trace holds the gesture (input, transitions, effects) and
      // the frames it asked for, with their reasons, once they are drawn.
      const drawn = window.__HERDR_TOWN_RENDERER__?.frames ?? 0;
      await waitFor(
        () => (window.__HERDR_TOWN_RENDERER__?.frames ?? 0) >= drawn + 2,
        "Town drew no frame after the gesture",
      );
      let exported = "";
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            exported = text;
          },
        },
      });
      [
        ...host.querySelectorAll<HTMLButtonElement>(
          '[aria-label="Town event trace"] button',
        ),
      ]
        .find((button) => button.textContent === "Copy trace")!
        .click();
      await waitFor(() => exported !== "", "the Town trace did not export");
      check(
        ["pressing → card", "liftCard", "settleCard", "pinchStart"].every(
          (text) => exported.includes(text),
        ),
        `Town's trace export holds the hold, lift and pinch (${exported.slice(0, 300)})`,
      );
      const frames = (
        JSON.parse(exported) as {
          entries: { kind: string; detail?: { reasons?: string[] } }[];
        }
      ).entries.filter((entry) => entry.kind === "frame");
      check(
        frames.some((entry) => entry.detail?.reasons?.includes("drag")),
        `Town's trace export holds a frame and its reason (${JSON.stringify(frames.slice(-6))})`,
      );
      requestTrace("town", false);
    }

    // Holding a desk and dropping it on another desk of its room reorders the
    // room's tabs with Herdr's tab.move on that host, as Spaces does.
    const [fromDesk, ontoDesk] = (() => {
      const visible = [
        ...host.querySelectorAll<HTMLElement>(
          '.world-semantic-target[data-kind="desk"]',
        ),
      ].filter((target) => {
        const box = target.getBoundingClientRect();
        return (
          box.width > 0 &&
          box.left > 0 &&
          box.top > 0 &&
          box.right < window.innerWidth &&
          box.bottom < window.innerHeight
        );
      });
      const room = (target: HTMLElement) => {
        const [connectionId, , tabId] = JSON.parse(target.dataset.targetKey!);
        return `${connectionId} ${String(tabId).replace(/-tab-\d+$/, "")}`;
      };
      for (const from of visible) {
        const onto = visible.find(
          (other) => other !== from && room(other) === room(from),
        );
        if (onto) return [from, onto];
      }
      return [];
    })();
    // Every move that lands is drawn landing, with dust unless motion is
    // reduced: a same-room reorder and a move to another room alike.
    const drags = () => window.__HERDR_TOWN_RENDERER__!.drags;
    const landed = async (
      since: { landings: number; dust: number },
      why: string,
    ) => {
      await waitFor(
        () => drags().landings > since.landings,
        `${why} did not land`,
      );
      check(
        window.__HERDR_TOWN_RENDERER__!.reducedMotion ||
          drags().dust > since.dust,
        `${why} landed without dust`,
      );
    };
    if (fromDesk && ontoDesk) {
      const before = moves.length;
      const drawn = { ...drags() };
      const at = (target: HTMLElement) => {
        const box = target.getBoundingClientRect();
        return [box.left + box.width / 2, box.top + box.height / 2] as const;
      };
      const press = (type: string, [x, y]: readonly [number, number]) =>
        canvasHost.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 31,
            pointerType: "touch",
            button: 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: x,
            clientY: y,
          }),
        );
      // A carry aiming at what is drawn under it after a pan is a scene rule,
      // checked headless in scene/townInteraction.test.ts.
      press("pointerdown", at(fromDesk));
      await waitFor(
        () => host.querySelector(".town-drag-ghost") !== null,
        "holding a desk did not lift it for a reorder",
      );
      press("pointermove", at(ontoDesk));
      await waitFor(
        () =>
          host.querySelector<HTMLElement>(".town-drag-ghost")?.dataset.valid ===
          "true",
        "a desk in its own room was not a drop target",
      );
      check(
        host
          .querySelector(".town-drag-ghost")!
          .textContent!.includes("’s place"),
        "the drag names the reorder",
      );
      press("pointerup", at(ontoDesk));
      await waitFor(
        () => moves.length === before + 1,
        "dropping a desk on another in its room did not reorder",
      );
      const [connectionId, , tabId] = JSON.parse(fromDesk.dataset.targetKey!);
      const reorder = moves[before]!;
      // One room order command on the desk's own host: its room's desks,
      // the dragged one in a new place.
      check(
        reorder.method === "world.command:order" &&
          reorder.params.connectionId === connectionId &&
          (reorder.params.entity as { kind: string }).kind === "room" &&
          (JSON.parse(String(reorder.params.value)) as string[]).includes(
            tabId,
          ) &&
          reorder.params.value !== reorder.params.expected,
        `desk reorder sent ${JSON.stringify(reorder)}`,
      );
      await landed(drawn, "a reordered desk");

      // The bin floats at the bottom of Town, over the canvas: a desk held and
      // dropped on it puts its agents in the bin, wherever the stops are.
      const binHost = document.createElement("div");
      document.body.append(binHost);
      const binRoot = createRoot(binHost);
      binRoot.render(<WorldBin always bus />);
      const chip = await waitForElement(
        document.body,
        () => document.querySelector<HTMLElement>(".world-bin-chip"),
        "Town shows no floating bin",
      );
      const chipBox = chip.getBoundingClientRect();
      const onChip = [
        chipBox.left + chipBox.width / 2,
        chipBox.top + chipBox.height / 2,
      ] as const;
      const binnedBefore = binAdds.length;
      press("pointerdown", at(fromDesk));
      await waitFor(
        () => host.querySelector(".town-drag-ghost") !== null,
        "holding a desk did not lift it for the bin",
      );
      press("pointermove", onChip);
      await waitFor(
        () => chip.hasAttribute("data-bin-over"),
        "a desk carried over the floating bin did not mark it",
      );
      // It must rest there before a drop counts (owner try 6, item 15).
      check(
        host.querySelector(".town-drag-ghost")?.textContent ===
          "Hold to put in the bin" &&
          document.documentElement.hasAttribute("data-bin-carry"),
        "a carry just over the floating bin asks to be held there",
      );
      await clock.advance(BIN_DROP_HOLD_MS);
      await waitFor(
        () => chip.hasAttribute("data-bin-armed"),
        "a carry rested on the floating bin did not arm it",
      );
      check(
        host.querySelector(".town-drag-ghost")?.textContent ===
          "Put in the bin",
        "a carry rested on the floating bin offers to put it in the bin",
      );
      press("pointerup", onChip);
      await waitFor(
        () => binAdds.length > binnedBefore,
        "dropping a desk on the floating bin did not put its agents in",
      );
      check(
        binAdds.slice(binnedBefore).every((add) => add.view === "town"),
        `a Town bin drop names Town (${JSON.stringify(binAdds.slice(binnedBefore))})`,
      );
      check(
        !chip.hasAttribute("data-bin-over") &&
          !document.documentElement.hasAttribute("data-bin-carry"),
        "the floating bin's marks clear on drop",
      );
      binRoot.unmount();
      binHost.remove();

      // Carried to another room's floor, the desk moves there through World
      // and lands the same way.
      const rooms = [
        ...host.querySelectorAll<HTMLElement>(
          '.world-semantic-target[data-kind="room"]',
        ),
      ].filter((target) => {
        const box = target.getBoundingClientRect();
        return (
          box.width > 0 &&
          box.left > 0 &&
          box.top > 0 &&
          box.right < window.innerWidth &&
          box.bottom + 40 < window.innerHeight
        );
      });
      const floor = (target: HTMLElement) => {
        const box = target.getBoundingClientRect();
        return [box.left + box.width / 2, box.bottom + 24] as const;
      };
      let moved = false;
      const tried: string[] = [];
      // Town's gesture trace for a lift failure below: collected passively, with
      // no overlay, keeping only the last 20 non-frame events of each press.
      const townTrace = window.__HERDR_TOWN_RENDERER__?.trace;
      const traced = townTrace && {
        enabled: townTrace.enabled,
        record: townTrace.record,
      };
      const gestures: { kind: string; detail?: unknown }[] = [];
      if (townTrace) {
        townTrace.enabled = true;
        townTrace.record = (kind, detail) => {
          if (kind === "frame") return;
          gestures.push({ kind, detail });
          if (gestures.length > 20) gestures.shift();
        };
      }
      for (const room of phone && scale === "extended" ? [] : rooms) {
        const ghost = () => host.querySelector<HTMLElement>(".town-drag-ghost");
        // On failure, say why: where the press landed against where the desk is
        // now, and the camera at the press and after the wait. Diagnostic only:
        // the wait is unchanged.
        const camera = () => {
          const renderer = window.__HERDR_TOWN_RENDERER__;
          return {
            level: renderer?.level,
            zoom: Number(renderer?.zoom.toFixed(3)),
            flying: renderer?.flying,
            frames: renderer?.frames,
          };
        };
        const pressedAt = at(fromDesk);
        const cameraAtPress = camera();
        gestures.length = 0;
        const pressedTime = performance.now();
        press("pointerdown", pressedAt);
        await waitFor(
          () => ghost() !== null,
          () =>
            `holding a desk did not lift it ${JSON.stringify({
              room: room.dataset.id ?? room.getAttribute("aria-label"),
              tried,
              pressedAt,
              deskNow: fromDesk.isConnected
                ? (() => {
                    const box = fromDesk.getBoundingClientRect();
                    return {
                      left: box.left,
                      top: box.top,
                      right: box.right,
                      bottom: box.bottom,
                      width: box.width,
                      height: box.height,
                      containsPress:
                        pressedAt[0] >= box.left &&
                        pressedAt[0] <= box.right &&
                        pressedAt[1] >= box.top &&
                        pressedAt[1] <= box.bottom,
                    };
                  })()
                : "detached",
              heldMs: Math.round(performance.now() - pressedTime),
              cameraAtPress,
              cameraNow: camera(),
              gestures: JSON.stringify(gestures).slice(0, 4000),
            })}`,
        );
        press("pointermove", floor(room));
        // The ghost judges the drop target on a later frame, whose timing
        // depends on the renderer (SwiftShader or the GPU); give it a few.
        for (let frame = 0; frame < 10; frame += 1) {
          await advance();
          if (ghost()?.dataset.valid === "true") break;
        }
        const label = ghost()?.textContent ?? "";
        tried.push(
          `${room.dataset.id ?? room.getAttribute("aria-label") ?? "room"}: ${ghost()?.dataset.valid ?? "no ghost"} ${JSON.stringify(label)}`,
        );
        if (
          ghost()?.dataset.valid !== "true" ||
          label.includes("’s place") ||
          label.includes("last of") ||
          label === "Leave the team"
        ) {
          // Not another room here (its own floor, where a grouped desk would
          // leave its team): carry it back home and let it go.
          press("pointermove", at(fromDesk));
          press("pointerup", [-10, -10]);
          await waitFor(() => ghost() === null, "a cancelled carry stayed up");
          continue;
        }
        const before = moves.length;
        const drawn = { ...drags() };
        press("pointerup", floor(room));
        await waitFor(
          () => moves.length === before + 1,
          "dropping a desk in another room did not move it",
        );
        check(
          moves[before]!.method === "world.command:desk",
          `a cross-room drop sent ${JSON.stringify(moves[before])}`,
        );
        await landed(drawn, "a desk moved to another room");
        moved = true;
        break;
      }
      if (townTrace && traced) {
        townTrace.enabled = traced.enabled;
        townTrace.record = traced.record;
      }
      if (!moved) {
        const target = await prepareTownEdgeDrop({
          host,
          canvasHost,
          fromDesk,
          press,
          waitFor,
          frameDelay: Number(params.get("edgeFrameDelay") ?? 0),
          workspaceIdForName: (connectionId, name) =>
            base.connections
              .find((connection) => connection.connectionId === connectionId)
              ?.snapshot?.workspaces.find(
                (workspace) => workspace.label === name,
              )?.workspace_id,
        });
        const before = moves.length;
        const drawn = { ...drags() };
        press("pointerup", target.point);
        await waitFor(
          () => moves.length === before + 1,
          "dropping a desk in a room scrolled into view did not move it",
        );
        check(
          moves[before]!.method === "world.command:desk" &&
            moves[before]!.params.connectionId === target.connection &&
            moves[before]!.params.workspace_id === target.workspace &&
            moves[before]!.params.tab_id === target.tab,
          `an edge-scrolled drop sent ${JSON.stringify(moves[before])}`,
        );
        await landed(drawn, "a desk moved to a room scrolled into view");
        moved = true;
      }
      check(
        moved,
        `no room took a carried desk (${rooms.length} visible; ${tried.join("; ")})`,
      );

      // A press landing on what Town last drew after an undrawn pan (#553) is
      // a scene rule, checked headless in scene/townInteraction.test.ts.
    } else check(false, "no two visible desks share a room");

    // Town shows no move icons; moving is by drag, hold or the keyboard.
    check(
      !host.querySelector(".town-desk-move") &&
        ![...host.querySelectorAll("button")].some(
          (button) => button.textContent?.trim() === "Move…",
        ),
      "Town shows a visible move control",
    );

    // A blocked agent walks to reception when its status changes.
    const pane = base.agentPanes.find((p) => p.agent_status === "working")!;
    pane.agent_status = "blocked";
    setWorld(
      worldFor(
        base.connections.map((connection) => ({
          ...connection,
          snapshot: connection.snapshot && {
            ...connection.snapshot,
            panes: connection.snapshot.panes.map((p) => ({ ...p })),
          },
        })),
      ),
    );
    await waitFor(
      () =>
        window.__HERDR_TOWN_RENDERER__!.walking > 0 ||
        window.__HERDR_TOWN_RENDERER__!.reducedMotion,
      "blocked agent did not walk",
    );
    check(
      diagnostics.lastError === null,
      `renderer error: ${diagnostics.lastError}`,
    );
  }
  if (phase === "all" || phase === "reflow") {
    if (scale === "extended") {
      // Rooms fold past 24 desks until expanded; an expanded room extends to
      // every tab, the newest included, and zooming in opens at its first desks.
      check(
        diagnostics.desks === drawn("local-orbit"),
        `an expanded room drew ${diagnostics.desks} of ${drawn("local-orbit")} desks`,
      );
      // Earlier checks leave the camera at a desk; step out until the 100-desk
      // room's card shows (on a phone, Zoom out returns to the first building).
      const orbitCard = () =>
        [...host.querySelectorAll<HTMLButtonElement>(".town-room-card")].find(
          (card) => card.textContent?.includes("orbit"),
        );
      const zoomSteps: { frames: number; zoom: number; flying: boolean }[] = [];
      for (let step = 0; step < 6 && !orbitCard(); step += 1) {
        const beforeFrames = diagnostics.frames;
        host
          .querySelector<HTMLButtonElement>('[aria-label="Zoom out"]')!
          .click();
        await waitFor(
          () => diagnostics.frames > beforeFrames && !diagnostics.flying,
          "zoom-out camera flight did not finish",
        );
        zoomSteps.push({
          frames: diagnostics.frames - beforeFrames,
          zoom: diagnostics.zoom,
          flying: diagnostics.flying,
        });
      }
      const roomCard = orbitCard();
      check(
        roomCard !== undefined,
        `the 100-desk room has no card (level ${diagnostics.level}, zoom ${diagnostics.zoom.toFixed(2)}, ${host.querySelectorAll(".town-room-card").length} cards; steps ${JSON.stringify(zoomSteps)})`,
      );
      roomCard?.click();
      const first = () =>
        [
          ...host.querySelectorAll<HTMLElement>(
            '.world-semantic-target[data-kind="desk"]',
          ),
        ].find(
          (target) =>
            JSON.parse(target.dataset.targetKey!)[2] === "local-orbit-tab-0",
        );
      await waitFor(() => {
        const box = first()?.getBoundingClientRect();
        return (
          !!box &&
          box.width > 0 &&
          box.top >= 0 &&
          box.left >= 0 &&
          box.bottom <= window.innerHeight &&
          box.right <= window.innerWidth
        );
      }, "zooming into the 100-desk room did not show its first desk");
      const newest = [
        ...host.querySelectorAll<HTMLElement>(
          '.world-semantic-target[data-kind="desk"]',
        ),
      ].some(
        (target) =>
          JSON.parse(target.dataset.targetKey!)[2] === "local-orbit-tab-99",
      );
      check(newest, "the 100-desk room's newest desk has no target");
      check(
        diagnostics.lastError === null,
        `renderer error at scale: ${diagnostics.lastError}`,
      );
      // Seen marks and questions can change during the checks above: fold must
      // use the current attention set, not the initial protected-desk count.
      const expandedDesks = diagnostics.desks;
      const expandedGeometry = diagnostics.layout!.geometry;
      host
        .querySelector<HTMLButtonElement>(
          '.town-fold-tile[aria-label^="Fold "]',
        )
        ?.click();
      const foldedPlaque = () =>
        host.querySelector<HTMLButtonElement>(
          '.town-fold-tile[aria-label^="Show "]',
        );
      await waitFor(
        () =>
          diagnostics.desks < expandedDesks &&
          diagnostics.layout!.geometry !== expandedGeometry &&
          foldedPlaque() !== null,
        "fold did not restore the room's current attention desks",
      );
      await waitFor(
        () =>
          host.querySelectorAll('.world-semantic-target[data-kind="desk"]')
            .length === diagnostics.desks &&
          host.querySelector(
            '.world-semantic-targets-overlay[aria-busy="false"]',
          ) !== null,
        "folded desk targets did not finish progressive admission",
      );
      const orbitDesks = [
        ...host.querySelectorAll<HTMLElement>(
          '.world-semantic-target[data-kind="desk"]',
        ),
      ].filter((target) =>
        JSON.parse(target.dataset.targetKey!)[2].startsWith("local-orbit-tab-"),
      ).length;
      check(
        foldedPlaque()!.querySelector("span")?.textContent ===
          `+${100 - orbitDesks}`,
        `fold plaque ${foldedPlaque()!.textContent?.trim()} disagrees with ${orbitDesks} visible desks of 100`,
      );

      // The town takes its shape from its container: phones and portrait
      // screens stack buildings and rooms grow downward; wide screens use
      // columns of rooms on one street.
      const stage = host.querySelector(".town-canvas-host canvas")!
        .parentElement!;
      const expected = townShapeFor(stage.clientWidth, stage.clientHeight);
      const shown = diagnostics.layout!;
      check(
        shown.formFactor === expected.formFactor &&
          shown.roomColumns === expected.roomColumns &&
          shown.deskColumns === expected.deskColumns,
        `the town's shape ${JSON.stringify(shown)} does not fit a ${stage.clientWidth}x${stage.clientHeight} container`,
      );
      // Half-width windows sit in between: portrait or medium. Outside phones,
      // Rooms per row on Auto (#1188) keeps the base shape and only sets its
      // rooms per row from the width, as the most a building takes, so the
      // shape is the base shape with exactly that count, not the base itself.
      const fits =
        window.innerWidth < 640
          ? [TOWN_SHAPES.phone]
          : window.innerHeight > window.innerWidth * 1.3
            ? [TOWN_SHAPES.portrait]
            : window.innerWidth >= 1200
              ? [TOWN_SHAPES.wide]
              : [TOWN_SHAPES.portrait, TOWN_SHAPES.medium];
      const autoColumns = Math.min(
        5,
        Math.max(2, Math.floor(stage.clientWidth / 240)),
      );
      check(
        fits.some((shape) =>
          shape === TOWN_SHAPES.phone
            ? shape === expected
            : JSON.stringify(expected) ===
              JSON.stringify({
                ...shape,
                roomColumns: autoColumns,
                autoRooms: true,
              }),
        ),
        `a ${window.innerWidth}x${window.innerHeight} window got ${JSON.stringify(expected)}`,
      );

      // A room that grows while the user holds the town waits to reflow until
      // they let go and pause; then every new desk is drawn.
      const before = diagnostics.layout!.geometry;
      const press = (type: string) =>
        stage.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 51,
            pointerType: "mouse",
            button: 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: 20,
            clientY: stage.clientHeight - 20,
          }),
        );
      press("pointerdown");
      const snapshot = base.connections[0]!.snapshot!;
      // A room under the 24-desk fold grows to it (a folded room would not).
      const grown = "local-lantern";
      const had = perRoom.get(grown) ?? 0;
      for (let index = had; index < 24; index += 1) {
        const tabId = `${grown}-tab-${index}`;
        snapshot.tabs.push({
          tab_id: tabId,
          workspace_id: grown,
          number: index + 1,
          label: `task ${index + 1}`,
          focused: false,
          pane_count: 1,
          agent_status: "unknown",
        });
        snapshot.panes.push({
          pane_id: `${tabId}-pane-0`,
          terminal_id: `${tabId}-terminal-0`,
          workspace_id: grown,
          tab_id: tabId,
          focused: false,
          agent: "",
          agent_status: "",
          revision: 1,
        });
      }
      setWorld(
        worldFor(
          base.connections.map((connection) => ({
            ...connection,
            snapshot: connection.snapshot && {
              ...connection.snapshot,
              tabs: [...connection.snapshot.tabs],
              panes: [...connection.snapshot.panes],
            },
          })),
        ),
      );
      await clock.advance(600);
      check(
        diagnostics.layout!.geometry === before,
        "the town reflowed while the user held it",
      );
      press("pointerup");
      const grownDeskCount = () =>
        [
          ...host.querySelectorAll<HTMLElement>(
            '.world-semantic-target[data-kind="desk"]',
          ),
        ].filter((target) =>
          JSON.parse(target.dataset.targetKey!)[2].startsWith(`${grown}-tab-`),
        ).length;
      await waitFor(
        () =>
          diagnostics.layout!.geometry !== before && grownDeskCount() === 24,
        () =>
          `the grown room never reflowed after the user let go (geometry changed: ${diagnostics.layout!.geometry !== before}, grown desks: ${grownDeskCount()})`,
      );
      check(
        diagnostics.lastError === null,
        `renderer error after a reflow: ${diagnostics.lastError}`,
      );
    }

    // Last, as picking moves focus and the camera: a room takes its workspace's colour, chosen beside its name; a building
    // takes its host's, chosen on its reception board. Both are saved with the
    // terminal colours, and a room's carpet shows its colour.
    {
      const pick = async (trigger: HTMLButtonElement, color: string) => {
        trigger.click();
        await waitFor(
          () =>
            document.querySelector(
              `.color-swatch-popover [aria-label="Colour ${color}"]`,
            ) !== null,
          `${trigger.getAttribute("aria-label")} did not open the palette`,
        );
        document
          .querySelector<HTMLButtonElement>(
            `.color-swatch-popover [aria-label="Colour ${color}"]`,
          )!
          .click();
      };
      // A colour re-bakes only its own building, never the whole scene.
      const scenes = diagnostics.sceneRenders;
      const bakedOne = async (before: number, what: string) => {
        await waitFor(
          () => diagnostics.buildingBakes > before,
          `${what} did not bake its building again`,
        );
        check(
          diagnostics.sceneRenders === scenes,
          `${what} rebuilt the whole scene (${diagnostics.sceneRenders - scenes} times)`,
        );
      };
      const roomSwatch = host.querySelector<HTMLButtonElement>(
        'button[aria-label^="Colour of room "]',
      );
      check(roomSwatch !== null, "a room offers its colour beside its name");
      if (roomSwatch) {
        const bakes = diagnostics.buildingBakes;
        await pick(roomSwatch, "teal");
        await waitFor(
          () =>
            Object.values(boardDocument.layout.colors ?? {}).includes("teal"),
          "choosing a room colour did not save it",
        );
        const [key] = Object.entries(boardDocument.layout.colors ?? {}).find(
          ([, color]) => color === "teal",
        )!;
        check(
          /^[^@:][^:]*:[^:]+$/.test(key) && !key.includes(":tab:"),
          `a room colour is saved under its workspace's card key (${key})`,
        );
        const card = roomSwatch
          .closest(".town-room")!
          .querySelector<HTMLElement>(".town-room-card");
        await waitFor(
          () =>
            host
              .querySelector<HTMLButtonElement>(
                'button[aria-label^="Colour of room "]',
              )
              ?.getAttribute("aria-label")
              ?.endsWith(": teal") === true,
          "the room's swatch does not show its new colour",
        );
        check(
          !card || card.style.getPropertyValue("--carpet") !== "",
          "the room card has a carpet colour",
        );
        await bakedOne(bakes, "a room colour");
      }
      const buildingSwatch = host.querySelector<HTMLButtonElement>(
        'button[aria-label$="\'s building"], button[aria-label*="\'s building:"]',
      );
      check(
        buildingSwatch !== null,
        "a building offers its colour on reception",
      );
      if (buildingSwatch) {
        const bakes = diagnostics.buildingBakes;
        await pick(buildingSwatch, "pink");
        await waitFor(
          () =>
            Object.entries(boardDocument.layout.colors ?? {}).some(
              ([key, color]) => key.startsWith("@host:") && color === "pink",
            ),
          "choosing a building colour did not save it under its host",
        );
        await bakedOne(bakes, "a building colour");
      }
    }

    // Turning a host off and on changes the town without a blank or
    // half-drawn frame: the gone building sinks into its lot, the others glide
    // to their new places with their plaques, and it rises back out of it.
    {
      host
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Show the whole town"]',
        )!
        .click();
      await clock.advance(100);
      await waitFor(
        () => !diagnostics.flying,
        "Town did not finish showing the whole town",
      );
      // Glides and fades advance per drawn frame, and a slow software renderer
      // draws buildings a frame at a time after the ground: wait for the
      // scene, not a clock. Only a drawn building can fade.
      const settled = async (what: string) => {
        const frames = diagnostics.frames;
        await waitFor(
          () =>
            diagnostics.frames > frames &&
            !diagnostics.transitioning &&
            !diagnostics.flying &&
            diagnostics.buildingsDrawn === diagnostics.layout!.buildings,
          `Town did not advance after ${what}`,
        );
      };
      await settled("showing the whole town");
      const gaps = diagnostics.topologyGaps;
      const transitions = diagnostics.transitions;
      const crossfades = diagnostics.crossfades;
      const reused = diagnostics.groundReused;
      const departures = diagnostics.hostDepartures;
      const arrivals = diagnostics.hostArrivals;
      const buildings = diagnostics.layout!.buildings;
      let followed = false;
      const watch = new MutationObserver(() => {
        if (
          [...host.querySelectorAll<HTMLElement>(".town-building-layer")].some(
            (layer) => layer.style.transform !== "",
          )
        )
          followed = true;
      });
      watch.observe(host, {
        subtree: true,
        attributes: true,
        attributeFilter: ["style"],
      });
      // Hosts stand in label order (atlas, lab, nova): nova moves into lab's lot.
      const without = base.connections.filter(
        (connection) => connection.connectionId !== "lab",
      );
      check(
        without.length === base.connections.length - 1,
        "the fixture has no lab host to turn off",
      );
      setWorld(worldFor(without));
      await waitFor(
        () => diagnostics.layout!.buildings === buildings - 1,
        "turning a host off did not remove its building",
      );
      await settled("turning a host off");
      setWorld(worldFor(base.connections));
      await waitFor(
        () => diagnostics.layout!.buildings === buildings,
        "turning a host back on did not bring its building back",
      );
      await settled("turning a host back on");
      watch.disconnect();
      check(
        diagnostics.topologyGaps === gaps,
        `a host turned off and on drew ${diagnostics.topologyGaps - gaps} incomplete frames (${diagnostics.lastTopologyGap})`,
      );
      check(
        diagnostics.transitions >= transitions + 4,
        `buildings did not fade when a host turned off and on (${diagnostics.transitions - transitions} transitions)`,
      );
      check(
        diagnostics.hostDepartures === departures + 1 &&
          diagnostics.hostArrivals === arrivals + 1,
        `a host turned off and on did not sink once and rise once (${diagnostics.hostDepartures - departures} sank, ${diagnostics.hostArrivals - arrivals} rose)`,
      );
      // A building that moves is baked again: its interior and desks fade in
      // over its old drawing as both glide.
      check(
        diagnostics.crossfades > crossfades,
        "no moved building crossfaded when a host turned off and on",
      );
      check(
        followed,
        "no building's plaques glided with it when a host turned off and on",
      );
      // Ground chunks away from the change keep their painting (their plan,
      // the land generated there included, is unchanged).
      check(
        diagnostics.groundReused > reused,
        "no unchanged ground chunk was kept when a host turned off and on",
      );
      check(
        [...host.querySelectorAll<HTMLElement>(".town-building-layer")].every(
          (layer) => layer.style.transform === "" && layer.style.opacity === "",
        ),
        "a building's plaques stayed moved or faded after its building settled",
      );
    }
  }
  // No topology change in the whole run drew an incomplete frame.
  check(
    diagnostics.topologyGaps === 0,
    `${diagnostics.topologyGaps} frames after topology changes were missing ${diagnostics.lastTopologyGap}`,
  );

  // Help's Try moves the camera, so it is the last look at this town.
  if (scale === "typical" && mode === "test")
    await checkApartmentsTry(host, check, waitFor);

  // StrictMode mounts twice; exactly one renderer and canvas must survive.
  check(
    diagnostics.activeApplications === 1,
    `expected one live renderer, found ${diagnostics.activeApplications}`,
  );
  check(
    document.querySelectorAll("canvas[data-office-canvas]").length === 1,
    "duplicate town canvases",
  );
  root.unmount();
  await advance();
  check(
    window.__HERDR_TOWN_RENDERER__!.activeApplications === 0,
    "unmount left a live renderer",
  );
  check(
    document.querySelectorAll("canvas[data-office-canvas]").length === 0,
    "unmount left a town canvas",
  );
}

run()
  .catch((error: unknown) => {
    failures.push(
      error instanceof Error ? (error.stack ?? error.message) : String(error),
    );
  })
  .finally(() => {
    if (mode === "test")
      void fetch("/result", { method: "POST", body: JSON.stringify(failures) });
  });
