import { binAgentKeys } from "../bin/binAgents";
import { islesScreenFaces } from "./islesScreens";
import { islesWorkOf } from "./islesTargets";
import { useWorldBin } from "../bin/useWorldBin";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { OfficeAgent } from "../officeProjectionTypes";
import { worldLocalStorage } from "../../browserStorage";
import { clock } from "../../clock";
import { useLayoutPreferences } from "../../layoutPreferences";
import { useAgentDeskReads } from "../agentQuests";
import { createOfficeProjector } from "../herdrOfficeProjection";
import {
  readOfficePreferences,
  WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
} from "../officePreferences";
import { worldRuntimeStore } from "../runtimeStore";
import { createTownBuildings } from "../spatial/hostGroups";
import {
  type ArchipelagoLayout,
  archipelagoKey,
  ISLES_PRESENTATION_BOUNDS,
  islandInputs,
  islandsShown,
  type IslesTownRows,
  layoutIslands,
} from "../spatial/islands";
import { createTownLookResolver, usePublishedLooks } from "../spatial/look";
import { useCurrentUsageStops } from "../spatial/outOfFuel";
import { townDeskPins } from "../spatial/pinOrder";
import { useIslesArrivals } from "./useIslesArrivals";
import {
  TOWN_DESK_COLUMNS,
  townRoomRows,
  townScreenOf,
} from "../spatial/roomDesks";
import { usePresentedOffice } from "../spatial/presentedOffice";
import { type SpatialWheel, useSpatialWheel } from "../spatial/wheel";
import {
  readPublishedHosts,
  usePublishedHostRecords,
} from "../spatial/publishedHosts";
import { QUIET_CHECK_MS, townQuietAgents } from "../spatial/quietWork";
import {
  townReceptionHeld,
  townReceptionTakesFor,
} from "../spatial/receptionFilter";
import { useTownReceptionFilter } from "../spatial/receptionSetting";
import { useDeskPins } from "../useDeskPins";
import { useHostGrouping } from "../useHostGroups";
import { useReviewedWork } from "../useReviewedWork";
import { useTerminalColors } from "../useTerminalColors";
import { useWorldNeedsYou } from "../useWorldNeedsYou";
import { useApartmentCounts } from "../places/apartments/useApartmentBlocks";
import { askingKeysForWorld } from "../worldAskTargets";
import { useWorldAsks } from "../worldAsks";
import type { WorldObject } from "../worldObject";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { useCreationProgress } from "../../creationRequests";
import { useStoreSelector } from "../../store";
import { officeCreationInputsEqual } from "../officeCreationInputs";
import { launchInRoom, useRoomSeats } from "../spatial/roomSeats";
import { IslesLayer } from "./IslesLayer";
import { islesPreviewPose, islesPreviewView } from "./islesPreviewView";
import { type IslesStageHandle, islesStage } from "./islesStage";
import type { IslesViewProps } from "./IslesGate";
import {
  type IslesScene,
  islesPublishedCounts,
  islesScene,
  islesSceneKey,
} from "./islesModel";
import "./isles.css";
import "./islesPlaceChrome.css";
import "./islesGlass.css";

type Props = IslesViewProps & {
  /** The context was lost and did not come back; `early`: before a frame. */
  onLost(early: boolean): void;
};

/** A clock read that moves on every `ms`, through the injected clock. */
function useTick(ms: number) {
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    let timer = clock.setTimeout(function tick() {
      setNow(clock.now());
      timer = clock.setTimeout(tick, ms);
    }, ms);
    return () => clock.clearTimeout(timer);
  }, [ms]);
  return now;
}

function useQuietMinutes() {
  const [minutes, setMinutes] = useState(
    () => readOfficePreferences(worldLocalStorage).townQuietMinutes,
  );
  useEffect(() => {
    const refresh = () =>
      setMinutes(readOfficePreferences(worldLocalStorage).townQuietMinutes);
    window.addEventListener(WORLD_OFFICE_PREFERENCES_CHANGED_EVENT, refresh);
    return () =>
      window.removeEventListener(
        WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
        refresh,
      );
  }, []);
  return minutes;
}

/** The leaf an office agent stands for, for its last activity. */
const leafOf = (world: WorldObject, nodeId: string) => {
  const node = world.nodeById.get(nodeId);
  return node && (node.kind === "agent" || node.kind === "terminal")
    ? (node as { lastActivityAt?: number })
    : null;
};

/**
 * The preview scene's framing (`&view=`, islesPreviewView.ts), put once its
 * layout has drawn, so a parity screen is taken from the prototype's camera.
 * A house's view stands for pressing that house: its room is the one the
 * camera was brought to, which it returns.
 */
function usePreviewFraming(
  stage: IslesStageHandle | null,
  layout: ArchipelagoLayout,
  office: HerdrOfficeProjection,
) {
  const done = useRef(false);
  const [room, setRoom] = useState<string | null>(null);
  useEffect(() => {
    if (done.current || !stage || !layout.islands.length) return;
    const view = islesPreviewView(location.search);
    if (!view) {
      done.current = true;
      return;
    }
    const { width, height } = stage.size;
    const keyOf = (name: string) =>
      office.rooms.find((one) => one.displayLabel === name)?.key;
    const pose = islesPreviewPose(
      view,
      layout,
      width / Math.max(1, height),
      keyOf,
      height,
    );
    if (!pose) return;
    done.current = true;
    stage.frame(pose);
    if (view.kind === "house") setRoom(keyOf(view.room) ?? null);
  }, [stage, layout, office]);
  return room;
}

/**
 * The World view's scene (world-view design D1–D5): the archipelago laid
 * out from the aggregate's published groups, with the Hosts filter's
 * islands shown, and on it the bridges, houses and agents as the shared
 * rules place them, on the page's one stage. This module and everything it
 * imports load in the view's lazy chunk with three.js.
 */
export default function IslesView({
  world,
  aggregate,
  onLost,
  ...spatial
}: Props) {
  // The World view reads Town's office projection: keep it prepared.
  useEffect(() => worldRuntimeStore.retainView("town"), []);
  const grouping = useHostGrouping();
  const { mobile } = useLayoutPreferences();
  const project = useMemo(
    // Every tab and every terminal drawn, never folded (owner try 4).
    () => createOfficeProjector(ISLES_PRESENTATION_BOUNDS),
    [],
  );
  const buildings = useMemo(() => createTownBuildings(), []);
  const source = aggregate ?? world;
  // Pinned desks come first in their rooms, as in Town (spatial/pinOrder.ts).
  const deskPins = useDeskPins();
  const pinnedKeys = Object.keys(deskPins).sort().join("\n");
  const pinnedTabs = useMemo(
    () => new Set(pinnedKeys ? pinnedKeys.split("\n") : []),
    [pinnedKeys],
  );
  const observed = useMemo(
    () => buildings(project(source, clock.now(), null, pinnedTabs), grouping),
    [buildings, project, source, grouping, pinnedTabs],
  );
  const work = useReviewedWork(undefined, false);
  const deskReads = useAgentDeskReads(source.leaves);
  const stops = useCurrentUsageStops(deskReads.stops);
  const office = usePresentedOffice(source, observed, stops);
  const hostRecords = usePublishedHostRecords();
  const hosts = useMemo(() => readPublishedHosts(hostRecords), [hostRecords]);
  // A tower's floors are Town's rows of its room (owner try 5), as Town
  // lays them out on a screen this size.
  const layout = useMemo(() => {
    const deskColumns =
      TOWN_DESK_COLUMNS[townScreenOf(window.innerWidth, window.innerHeight)];
    const pinned = new Map(
      [...townDeskPins(office, deskPins)].map(([key, pin]) => [key, pin.rank]),
    );
    const rows: IslesTownRows = (room) =>
      townRoomRows(
        room.desks.map((desk) => desk.key),
        deskColumns,
        pinned,
      );
    return layoutIslands(islandInputs(office, grouping, hosts, rows));
  }, [office, grouping, hosts, deskPins]);
  const shownConnections = useMemo(
    () => new Set(world.hosts.map((host) => host.connection.connectionId)),
    [world.hosts],
  );
  const visible = useMemo(
    () => islandsShown(office, shownConnections, hosts),
    [office, shownConnections, hosts],
  );
  const roomActions = useIslesRoomActions(world, office);
  const asks = useWorldAsks();
  const needsYou = useWorldNeedsYou();
  // The Apartments' blocks: World's published harnesses with residents.
  const apartmentCounts = useApartmentCounts();
  const harnessKey = JSON.stringify(
    (apartmentCounts?.harnesses ?? []).map((block) => block.harness ?? ""),
  );
  const asking = useMemo(
    () => askingKeysForWorld(asks, source, needsYou),
    [asks, source, needsYou],
  );
  const filter = useTownReceptionFilter();
  const held = useMemo(
    () =>
      townReceptionHeld(
        office.roster.map(({ agent }) => agent),
        asking,
        townReceptionTakesFor(office.hosts, filter),
      ),
    [office, asking, filter],
  );
  // Quiet work is judged on the shared cadence (spatial/quietWork.ts).
  const now = useTick(QUIET_CHECK_MS);
  const minutes = useQuietMinutes();
  const quietSince = useMemo(
    () =>
      townQuietAgents(
        office.roster.map(({ agent }) => agent),
        (agent) => leafOf(source, agent.nodeId)?.lastActivityAt,
        now,
        minutes,
      ),
    [office, source, now, minutes],
  );
  const quiet = useMemo(() => new Set(quietSince.keys()), [quietSince]);
  const colors = useTerminalColors();
  const looks = usePublishedLooks();
  // New published looks need a new resolver: its cache keeps the old ones.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const look = useMemo(() => createTownLookResolver(), [looks]);
  const lookOf = useCallback(
    (agent: OfficeAgent) => look(agent, agent.key),
    [look],
  );
  // Agents in the bin wait at their island's stop or ride the bus
  // (IslesBus.ts), not at their desks; so do those being closed.
  const bin = useWorldBin();
  const binned = useMemo(
    () =>
      new Set(
        binAgentKeys(
          [...bin.entries, ...bin.closing],
          office.roster.map(({ agent }) => agent),
        ).values(),
      ),
    [bin.entries, bin.closing, office],
  );
  const binnedKey = [...binned].sort().join("\n");
  const scene = useMemo(() => {
    const away = new Set(binnedKey ? binnedKey.split("\n") : []);
    return islesScene({
      office,
      layout,
      grouping,
      hosts,
      colors,
      asking,
      held,
      pinnedDesks: townDeskPins(office, deskPins),
      quiet,
      published: islesPublishedCounts(source.hosts, needsYou),
      harnesses: JSON.parse(harnessKey) as string[],
      look: lookOf,
      // The pinned-only watch filter, as Town honours it: only agents the
      // presented World has stand on the islands.
      ...(world === source && !away.size
        ? {}
        : {
            shown: (nodeId: string) =>
              !away.has(nodeId) &&
              (world === source || world.nodeById.has(nodeId)),
          }),
    });
  }, [
    world,
    source,
    office,
    layout,
    grouping,
    hosts,
    colors,
    asking,
    held,
    deskPins,
    quiet,
    needsYou,
    harnessKey,
    lookOf,
    binnedKey,
  ]);
  // Each desk's screen close up: its agent's World status and its task,
  // as its bubble reads it (islesScreens.ts).
  const workOf = useMemo(
    () => islesWorkOf(office, source, deskReads.quests),
    [office, source, deskReads.quests],
  );
  // A new agent walks from the University to its office (owner try 5).
  const walks = useIslesArrivals(office, layout, scene.bridges);
  const screened = useMemo(
    () => ({
      ...scene,
      screens: islesScreenFaces(scene.agents, (key) => workOf(key).work),
      walks,
    }),
    [scene, workOf, walks],
  );
  const [stage, setStage] = useState<IslesStageHandle | null>(null);
  const previewRoom = usePreviewFraming(stage, layout, office);
  return (
    <IslesStageView
      layout={layout}
      visible={visible}
      scene={screened}
      phone={mobile}
      onLost={onLost}
      onStage={setStage}
    >
      <IslesLayer
        {...spatial}
        stage={stage}
        world={world}
        source={source}
        office={office}
        roomActions={roomActions}
        previewRoom={previewRoom}
        layout={layout}
        visible={visible}
        scene={scene}
        colors={colors}
        work={work}
        deskReads={deskReads}
        asks={asks}
        quiet={quietSince}
        now={now}
        look={lookOf}
        deskPins={deskPins}
      />
    </IslesStageView>
  );
}

/**
 * @internal Exported for the scale lane's page.
 * The stage on screen: attached while shown, detached (and kept) when
 * another view is in front. Test pages render it with their own layout.
 */
export function IslesStageView({
  layout,
  visible,
  scene,
  phone,
  onLost,
  onStage,
  children,
}: {
  layout: ArchipelagoLayout;
  visible: ReadonlySet<string>;
  scene: IslesScene;
  phone: boolean;
  /** No stage, or its context lost for good; `early`: before its first frame. */
  onLost(early: boolean): void;
  /** The stage once attached, and null when it goes. */
  onStage?: (stage: IslesStageHandle | null) => void;
  /** The view's DOM over the stage: labels, list tree and controls. */
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Every wheel over the view, its labels, cards and bars too, moves the
  // camera and never zooms the page (spatial/wheel.ts, owner try 5).
  const [view, setView] = useState<HTMLElement | null>(null);
  useSpatialWheel(view, wheelToStage);
  const lost = useRef(onLost);
  lost.current = onLost;
  const staged = useRef(onStage);
  staged.current = onStage;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const stage = islesStage();
    // No context after all: the gate's fallback, not the view's error.
    if (!stage) return lost.current(true);
    stage.attach(element, {
      phone,
      onLost: () => lost.current(stage.stats.frames === 0),
    });
    staged.current?.(stage);
    setView(element.closest<HTMLElement>(".isles-view") ?? element);
    return () => {
      staged.current?.(null);
      stage.detach();
    };
  }, [phone]);
  // Only a change on screen reaches the stage, not every World revision:
  // the same layout keeps its key, the same scene its content key.
  const key = archipelagoKey(layout, visible);
  const content = islesSceneKey(scene);
  // The first scene with this content: the same one until it changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable = useMemo(() => scene, [content]);
  const shown = useRef({ layout, visible });
  shown.current = { layout, visible };
  useEffect(() => {
    islesStage()?.show(shown.current.layout, shown.current.visible, stable);
  }, [key, stable]);
  return (
    <>
      <div
        ref={ref}
        className="isles-stage"
        role="img"
        aria-label={`World: ${layout.islands.length} ${layout.islands.length === 1 ? "island" : "islands"}`}
      />
      {children}
    </>
  );
}

const wheelToStage = (wheel: SpatialWheel, client: { x: number; y: number }) =>
  islesStage()?.wheel(wheel, client);

/**
 * Each room's + (spatial/roomSeats.ts, as Town's): whether it shows, can
 * start a seat there and why not, and the room's launcher it opens.
 */
function useIslesRoomActions(
  world: WorldObject,
  office: HerdrOfficeProjection,
) {
  const creationProgress = useCreationProgress();
  const creationSnapshot = useStoreSelector(
    (snapshot) => snapshot,
    (previous, next) => officeCreationInputsEqual(previous, next, world.hosts),
  );
  const seats = useRoomSeats({
    world,
    office,
    creationSnapshot,
    creationProgress,
  });
  return {
    ...seats,
    onNewAgent(roomKey: string) {
      const room = office.rooms.find((one) => one.key === roomKey);
      if (room && seats.canCreateSeat(roomKey)) launchInRoom(room);
    },
  };
}
