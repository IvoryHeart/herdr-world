/*
 * The website's synthetic stage, shared by herdr.world's screenshots
 * (SiteShots.browser.tsx) and the help pictures
 * (web/src/help/testing/HelpShots.browser.tsx): the service's reads answered
 * from the scene (scene.ts), Town's room actions as no-ops, and Board's saved
 * state empty. Nothing contacts World, Herdr or GitHub. Everything is built
 * when called, after the page has seeded Math.random.
 */
import { useState } from "react";
import {
  ClipboardList,
  Crown,
  DoorOpen,
  Headphones,
  Shirt,
  UserPlus,
} from "lucide-react";
import { bridge } from "../../../api";
import type { ConnectionClient } from "../../../connectionClient";
import { BoardDocumentStore } from "../../board/boardDocument";
import type { TownQuietMarks } from "../../town/TownBoard";
import { TownCanvas, type TownRoomActions } from "../../town/TownCanvas";
import type { TownCenterAction } from "../../spatial/center/CenterRing";
import { createTownBuildings } from "../../spatial/hostGroups";
import { deriveHostGrouping } from "../../../../../shared/hostGrouping";
import { TownStepStore } from "../../town/townStepStore";
import { useTownStepReads } from "../../town/useTownStepReads";
import { townCalls, townSummary } from "../../town/townSummary";
import {
  projectWorldOffice,
  TOWN_PRESENTATION_BOUNDS,
} from "../../herdrOfficeProjection";
import { EMPTY_OFFICE_OBSERVABILITY } from "../../officeObservability";
import { publishedWorldObject } from "../publishedNames";
import { siteConnections, siteConversation, siteUsage } from "./scene";
import { needsYouFor, publishedFinished } from "../needsYouFixture";
import { townWaiting, withTownWaiting } from "../../spatial/waiting";

export const noAction = () => {};
const unavailable = async () => "returned" as const;
const roomActions: TownRoomActions = {
  showCreateSeat: () => true,
  canCreateSeat: () => true,
  createSeatReason: () => null,
  onNewAgent: noAction,
  canCreateRoom: () => true,
  createRoomReason: () => null,
  onCreateRoom: noAction,
  addRoomState: () => ({ visible: true, enabled: true, reason: null }),
  onAddRoom: noAction,
  canRenameRoom: () => true,
  onRenameRoom: noAction,
  canCloseRoom: () => true,
  onCloseRoom: noAction,
  onChoosePanes: noAction,
  onMoveDesk: noAction,
  onMoveAgent: noAction,
  placeColor: () => null,
  onDropDesk: unavailable,
  onReorderDesk: unavailable,
  onDropAgent: unavailable,
  onGroupDesk: unavailable,
  onUngroupDesk: unavailable,
};

/**
 * The service's reads answer from the scene: usage for the economy and fuel
 * boards, and each agent's latest conversation for its thought bubble.
 * `call` answers anything else a page needs (Chat's history, say).
 */
export function installSiteBridge(
  call?: (
    method: string,
    params: Record<string, unknown>,
  ) => Promise<unknown> | undefined,
) {
  bridge.call = async (method) =>
    method === "world.usage.get" ? siteUsage(Date.now()) : {};
  const clients = new Map<string, ConnectionClient>();
  bridge.connection = (connectionId: string) => {
    let client = clients.get(connectionId);
    if (!client) {
      client = {
        connectionId,
        generation: 1,
        serverRuntimeGeneration: 1,
        isCurrent: () => true,
        acceptsServerGeneration: () => true,
        call: async (method, params = {}) =>
          (await call?.(method, params)) ??
          (method === "agent_conversation.latest"
            ? {
                conversations: (params.pane_ids as string[]).map((pane) =>
                  siteConversation(pane, Date.now()),
                ),
              }
            : {}),
      };
      clients.set(connectionId, client);
    }
    return client;
  };
}

/**
 * The scene's two hosts as one machine's two runtimes, as World publishes
 * them: studio's Herdr TUI and buildbox's rooms as herdr-core beside it, in
 * one building (spatial/hostGroups.ts).
 */
const SITE_GROUPING = deriveHostGrouping(
  [
    {
      id: "site-host-0",
      label: "studio",
      runtime: "herdr",
      machine: "local",
      endpoint: "site-host-0",
      writable: true,
    },
    {
      id: "site-host-1",
      label: "buildbox",
      runtime: "herdr-core",
      machine: "local",
      endpoint: "site-host-1",
      writable: true,
    },
  ],
  "machine",
  () => false,
);

/**
 * Town's projection and summary, as after a morning away. With `runtimes`,
 * both hosts' rooms stand in one machine's building, one runtime each, so
 * their plaques carry runtime icons (Help's picture of them).
 */
export function siteTownScene(now = Date.now(), { runtimes = false } = {}) {
  const connections = siteConnections();
  if (runtimes)
    connections[1] = { ...connections[1]!, runtime: "herdr-core" as const };
  const world = publishedWorldObject(connections, "site-host-0");
  const office = projectWorldOffice(world, now, null, TOWN_PRESENTATION_BOUNDS);
  const projection = runtimes
    ? createTownBuildings()(office, SITE_GROUPING)
    : office;
  // Finished agents are unreviewed, as after a morning away: World publishes
  // them finished, so they wait at reception and the town board counts them.
  const needsYou = needsYouFor(connections, []);
  const finished = publishedFinished(
    projection.roster.flatMap(({ agent }) => {
      const leaf = world.leaves.find((each) => each.id === agent.key);
      return agent.semanticStatus === "done" && leaf ? [leaf] : [];
    }),
  );
  const shown = withTownWaiting(
    projection,
    townWaiting({ ...needsYou, entries: [] }, finished, world),
  );
  const summary = townSummary(
    shown,
    townCalls(shown.roster),
    EMPTY_OFFICE_OBSERVABILITY,
    undefined,
    [],
    needsYou,
  );
  return { world, projection, summary };
}

/**
 * The town center ring's first-ring actions (useTownCenter.ts), inert: the
 * help picture of the ring (#1261). Town adds Lenses and Buildings.
 */
const centerActions: TownCenterAction[] = [
  {
    id: "launch",
    label: "New agent",
    icon: UserPlus,
    primary: true,
    run: noAction,
  },
  { id: "master", label: "Town master", icon: Crown, run: noAction },
  { id: "focus", label: "Focus", icon: Headphones, run: noAction },
  { id: "summary", label: "Summary", icon: ClipboardList, run: noAction },
  { id: "profiles", label: "Profiles", icon: Shirt, run: noAction },
  { id: "room", label: "New room", icon: DoorOpen, run: noAction },
];

export function SiteTown({
  scene,
  quiet,
}: {
  scene: ReturnType<typeof siteTownScene>;
  /** Quiet working agents' marks and the board's line (useTownQuiet.ts). */
  quiet?: TownQuietMarks;
}) {
  const [store] = useState(() => new TownStepStore());
  useTownStepReads(store, scene.world.leaves, false);
  return (
    <TownCanvas
      projection={scene.projection}
      summary={scene.summary}
      steps={store}
      selectedKey={null}
      completionSeenKeys={new Set()}
      conversationTargets={[]}
      onSelect={noAction}
      onActivateAgent={noAction}
      onActivateRoom={noAction}
      roomActions={roomActions}
      selectedRoomKey={null}
      observability={EMPTY_OFFICE_OBSERVABILITY}
      quiet={quiet}
      centerActions={centerActions}
    />
  );
}

/** Board's saved state: nothing arranged, no notes. */
export function siteBoardStore() {
  return new BoardDocumentStore({
    call: async () => ({
      version: 1,
      revision: 1,
      layout: { anchors: {}, offsets: {}, pinned: {}, folded: [] },
      notes: [],
      strings: [],
    }),
    onControl: () => noAction,
    onStatus: () => noAction,
  });
}

/** Code's projects: every room on both hosts, grouped by host. */
export function siteCodeWorld() {
  return publishedWorldObject(siteConnections());
}

/** Board shows one host, so its cards stay legible at a laptop's width. */
export function siteBoardWorld() {
  return publishedWorldObject(siteConnections().slice(0, 1), "site-host-0");
}
