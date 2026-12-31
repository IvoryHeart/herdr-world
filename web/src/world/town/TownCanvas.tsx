import { createTownRenderer } from "./townRendererPort";
import { nextTownTask } from "./townBrowserClock";
import { useDrawReadiness } from "../useDrawReadiness";
import "../worldAsks.css";
import { TownBoard, type TownQuietMarks } from "./TownBoard";
import {
  TownTeamsLayer,
  TownWorldLayer,
  townHoveredRoomKey,
  type TownRoomCardPress,
} from "./TownWorldLayer";
import { TownBuildingSigns } from "./townBuildingSigns";
import { TownPlaces } from "./townPlaces";
import { TownBuildingLayers } from "./townBuildingLayers";
import { TownBoardPlacement } from "./townBoardPlacement";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { RoomPins } from "./townModel";
import { useTownStepWants, type TownStepStore } from "./useTownStepWants";
import { useTownRoomMoves } from "./townRoomPins";
import { TOWN_GESTURES } from "./townGesture";
import { DEVTOOLS, NO_TRACE, type ViewTrace } from "../devtools/flag";
import { traceGesture } from "../devtools/trace";
import { TownZoomControls } from "./TownZoomControls";
import { townDeskCardOpens } from "../spatial/press";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type {
  WorldCanvasAnchor,
  WorldCanvasAnchors,
  WorldCanvasHover,
  WorldConversationAnchors,
  WorldConversationAnchorTarget,
} from "../worldConnectorGeometry";
import type { OfficeObservability } from "../officeObservability";
import { TownCamera, type TownLevel } from "./townCamera";
import { useTownShape } from "./useTownShape";
import { useTownCenterRing } from "./useTownCenterRing";
import {
  TownCenterMenu,
  type TownCenterAction,
} from "../spatial/center/CenterRing";
import { TownCenterSign } from "./TownCenterSign";
import { withBuildingsAction } from "../spatial/center/centerBuildings";
import { TownScene } from "./scene/townScene";
import { useRedrawOnPublishedLooks } from "../spatial/look";
import { holdTownReflowOnInput } from "./townSceneInput";
import { sharedTownJoinSeats, type TownJoinSeats } from "./townJoinSeats";
import { TownSceneDiff } from "./scene/townSceneDiff";
import { TownHud, townScreenAnchor, townWorldAnchor } from "./scene/townHud";
import { TownHudContext, useTownHud } from "./useTownHud";
import { TownSceneCamera, townViewport } from "./scene/townSceneCamera";
import { TownInteraction } from "./scene/townInteraction";
import { townBrowserClock, townBrowserFrames } from "./townBrowserClock";
import { TownHostRect } from "./townHostRect";
import { TownWorldTransform } from "./townWorldTransform";
import { townCalls, townSummary, type TownSummary } from "./townSummary";
import { townRendererFailed, type TownRendererHandle } from "./townRenderer";
import {
  advancePixiSystemTicker,
  holdPixiSystemTicker,
} from "./pixiSystemTicker";
import type { TownTarget } from "./townTargets";
import type { TerminalColors } from "../terminalColor";
import type { Relation } from "../../../../shared/relations";
import type { TerminalPlace } from "../relations";
import type { WorldTeam } from "../../../../shared/worldGroups";
import type { DeskPins } from "../deskPins";
import { useWorldSources } from "../worldSources";
import { useWorldNeedsYou } from "../useWorldNeedsYou";
import {
  NO_FOLDED_ACTIVITY,
  type TownFoldedActivity,
} from "./townFoldedActivity";
import { townPlaqueCard } from "./townPlaqueCard";
import "./town.css";
import { markAway, type TownQuestMark } from "./townQuestPennant";
import { TownBus, useTownBin } from "./townBinRiders";
import { useSpatialWheelRoot } from "../spatial/wheel";
import { TownArrivalLayer, useTownArrivals } from "./TownArrivalLayer";
import * as InPlace from "./TownInPlaceLayer";
import { townBinDropPorts } from "./townBinDrop";
import {
  townReceptionTakesAll,
  type TownReceptionTakes,
} from "../spatial/receptionFilter";
import "./townBoard.css";
import "./townOverlay.css";
import { useTownCanvasSearch } from "./useTownCanvasSearch";
import "./townTeams.css";
import { TownEdgeOverlay, TownPulseRing } from "./TownEdgeLayer";
import { useTownEdgeNav, type TownNeedsYouOrder } from "./useTownEdgeNav";
import { TownLensBoard, TownLensLayer, useTownLenses } from "./TownLenses";
import { useTownRealWeather } from "../spatial/weather";
import type { OfficeAgent } from "../officeProjectionTypes";

export type { PlaceColorChoice, TownRoomActions } from "./townRoomActions";
import type { TownRoomActions } from "./townRoomActions";
/** Camera kept across Office visits within one page session. */
const savedCameras = new Map<string, { x: number; y: number; z: number }>();
const NO_COLORS: TerminalColors = {};
const NO_RELATIONS = { relations: [], places: new Map(), teams: [] };
const NO_PINS: DeskPins = {};
const NO_ROOM_PINS: RoomPins = {};
const NO_KEYS: ReadonlySet<string> = new Set();
const NO_QUESTS: ReadonlyMap<string, TownQuestMark> = new Map();

export function TownCanvas({
  projection,
  foldedActivity = NO_FOLDED_ACTIVITY,
  foldRevision = 0,
  selectedKey,
  completionSeenKeys,
  summonedKeys = NO_KEYS,
  askingKeys = NO_KEYS,
  receptionHeldKeys = NO_KEYS,
  receptionTakes = townReceptionTakesAll,
  onFindHeld,
  quiet = { keys: NO_KEYS },
  onActivateAsk,
  quests = NO_QUESTS,
  steps,
  conversationTargets,
  onSelect,
  onActivateAgent,
  onActivateRoom,
  onHover,
  onAnchorChange,
  onSelectedAnchorChange,
  roomActions,
  selectedRoomKey,
  observability,
  summary: givenSummary,
  onOpenSummary,
  sinceYouLeft,
  roomFocus = null,
  calm = false,
  terminalColors = NO_COLORS,
  relations = NO_RELATIONS,
  deskPins = NO_PINS,
  joinSeats = sharedTownJoinSeats(),
  roomPins = NO_ROOM_PINS,
  chrome = NO_CHROME,
  trace = NO_TRACE,
  centerActions,
  search,
  needsYouOrder,
  activityAt,
}: {
  search?: Parameters<typeof useTownCanvasSearch>[0];
  /** Needs you's items in order for N: item key and agent leaf ID, if any. */
  needsYouOrder?: TownNeedsYouOrder;
  /** When an agent last worked (its leaf's activity), for the Idle time lens. */
  activityAt?: (agent: OfficeAgent) => number | undefined;
  /** The town center's radial menu; without it the center only shows. */
  centerActions?: readonly TownCenterAction[];
  /** Which terminals know each other (world/relations.ts). */
  relations?: {
    relations: readonly Relation[];
    places: ReadonlyMap<string, TerminalPlace>;
    /** World's published teams (shared/worldGroups.ts). */
    teams: readonly WorldTeam[];
  };
  observability: OfficeObservability;
  /**
   * The Town summary (townSummary.ts) the board, room and table cards count
   * from, with the call rail's items. Without one, Town summarises the
   * projection and World's needs-you set itself.
   */
  summary?: TownSummary;
  /** Open the Town summary window from the board sign or the phone chip. */
  onOpenSummary?: () => void;
  /** "Since you left" for the board sign and the phone chip, after a return. */
  sinceYouLeft?: { board: ReactNode; chip: ReactNode };
  /** A room to move the camera to (a new `seq` asks again), as from the summary. */
  roomFocus?: { roomKey: string; seq: number } | null;
  /** Town's event trace (development builds only; see world/devtools). */
  trace?: ViewTrace;
  calm?: boolean;
  /** Screen pixels covered by panels on wide screens (rail, chat dock). */
  chrome?: { left: number; right: number };
  projection: HerdrOfficeProjection;
  /** Hidden call/Ask state from the same complete attention source as the rail. */
  foldedActivity?: ReadonlyMap<string, TownFoldedActivity>;
  /** Explicit Fold/Expand admission revision, committed with its projection. */
  foldRevision?: number;
  selectedKey: string | null;
  completionSeenKeys: ReadonlySet<string>;
  /** Agents the user opened, who walk back to their desks. */
  summonedKeys?: ReadonlySet<string>;
  askingKeys?: ReadonlySet<string>;
  /** Agents their reception's filter keeps at their desks. */
  receptionHeldKeys?: ReadonlySet<string>;
  /** The marks each building's reception takes, by host key. */
  receptionTakes?: TownReceptionTakes;
  /** Reception's find: the agents its filter keeps at their desks. */
  onFindHeld?: (
    keys: readonly string[],
    anchor: { x: number; y: number },
  ) => void;
  quiet?: TownQuietMarks;
  onActivateAsk?: (nodeId: string) => void;
  /** Quest progress by agent key, marked over each agent's desk. */
  quests?: ReadonlyMap<string, TownQuestMark>;
  /** Working agents' steps, as thought bubbles (useTownStepWants). */
  steps?: TownStepStore;
  conversationTargets: readonly WorldConversationAnchorTarget[];
  onSelect: (key: string | null) => void;
  onActivateAgent: (key: string) => void;
  onActivateRoom: (key: string) => void;
  onHover?: (hover: WorldCanvasHover | null) => void;
  onAnchorChange?: (anchors: WorldConversationAnchors | null) => void;
  onSelectedAnchorChange?: (anchor: WorldCanvasAnchor | null) => void;
  roomActions: TownRoomActions;
  selectedRoomKey: string | null;
  /** Saved terminal colours (useTerminalColors); desks use their tab's. */
  terminalColors?: TerminalColors;
  /** Saved desk pins (useDeskPins); a pinned desk keeps its cell. */
  deskPins?: DeskPins;
  /** Desks seated by joining a team (townTeamActions.ts); others stay put. */
  joinSeats?: TownJoinSeats;
  /** Where the user put rooms (useRoomPins); other rooms stack. */
  roomPins?: RoomPins;
}) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const wheel = useSpatialWheelRoot(); // every wheel over Town (spatial/wheel.ts)
  const traceRef = useRef(trace);
  traceRef.current = trace;
  if (DEVTOOLS && window.__HERDR_TOWN_RENDERER__)
    window.__HERDR_TOWN_RENDERER__.trace = trace;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<TownRendererHandle | null>(null);
  const inPlace = InPlace.useTownInPlaceController(rendererRef);
  const pennants = useRef(new Set<HTMLElement>());
  const busFramed = useRef<(() => void) | null>(null);
  const [failure, setFailure] = useState(false);
  const [ready, setReady] = useState(false);
  const [contextGeneration, setContextGeneration] = useState(0); // #1815
  const capture = useDrawReadiness("town", shellRef, () =>
    rendererRef.current?.invalidate("capture"),
  );
  const captureHolding = useRef(false);
  const sources = useWorldSources();
  useTownRealWeather(sources.weather);
  // The town's shape follows its container's size and the Rooms per row.
  const [shape, fitShape] = useTownShape();
  // The scene model derives what the town is; a held reflow wakes it again.
  const [, wakeReflow] = useState(0);
  // What the renderer has applied, and so what it must apply next.
  const [diff] = useState(() => new TownSceneDiff());
  const [scene] = useState(
    () => new TownScene(townBrowserClock, () => wakeReflow((n) => n + 1)),
  );
  useEffect(() => () => scene.dispose(), [scene]);
  useRedrawOnPublishedLooks(() => rendererRef.current?.invalidate("look"));
  // A join request derives the scene again, to seat the desk.
  useSyncExternalStore(
    joinSeats.subscribe,
    joinSeats.getVersion,
    joinSeats.getVersion,
  );
  // Where the camera goes; the renderer steps its motion each frame.
  const [view] = useState(
    () =>
      new TownSceneCamera(savedCameras, (reason) =>
        rendererRef.current?.invalidate(reason),
      ),
  );
  const semantics = scene.derive({
    projection,
    terminalColors,
    deskPins,
    roomPins,
    relations,
    sources,
    shape,
    foldRevision,
    joinSeats,
  });
  useLayoutEffect(() => {
    captureHolding.current = semantics.holding;
  });
  const { model, layout, teams, targets, deskBadges } = semantics;
  const townBin = useTownBin(model, layout);
  const awayKeys = townBin.away;
  const arrivals = useTownArrivals(model, layout, townBin.route);
  const arrivingKeys = arrivals.arriving;
  // A new agent goes to its desk for its welcome, as a summoned one does.
  const welcoming = arrivals.welcoming;
  const deskKeys = useMemo(
    () =>
      welcoming.size ? new Set([...summonedKeys, ...welcoming]) : summonedKeys,
    [summonedKeys, welcoming],
  );
  // World's open windows by node ID: a seated agent you have open lights its
  // desk and room (townLighting.ts); the same windows never relight.
  const openWindows = conversationTargets
    .map(({ id }) => id)
    .sort()
    .join("\n");
  const openKeys = useMemo(
    () => (openWindows ? new Set(openWindows.split("\n")) : NO_KEYS),
    [openWindows],
  );
  const needsYou = useWorldNeedsYou();
  const fallbackSummary = useMemo(() => {
    if (givenSummary) return null;
    return townSummary(
      projection,
      // Without Town's own summary, only the blocked agents call.
      townCalls(projection.roster).filter((call) => call.kind === "blocked"),
      observability,
      undefined,
      [],
      needsYou,
    );
  }, [givenSummary, projection, observability, needsYou]);
  const summary = givenSummary ?? fallbackSummary!;
  const [hover, setHover] = useState<string | null>(null);
  const ring = useTownCenterRing(
    rendererRef,
    hostRef,
    () => latest.current.layout.center,
    !!centerActions?.length,
  );
  // Lenses (TownLenses.tsx): Town opens in Attention, Town as usual.
  const lens = useTownLenses(model, {
    projection,
    sources,
    quests,
    activityAt,
    targets,
    centerActions,
    shell: shellRef,
    escapeTaken: ring.open || !!inPlace.state.open || !!search?.search,
  });
  /** A table whose card a touch tap opened; touch has no hover to open it. */
  const [tappedDesk, setTappedDesk] = useState<string | null>(null);
  /** The board a lobby tap brought back at desk level (townInteraction). */
  const [openReception, setOpenReception] = useState<string | null>(null);
  const searchScene = { model, layout, view, ready, failure, calm, lens };
  const searching = useTownCanvasSearch(search, rendererRef, searchScene);
  const stepWants = useTownStepWants(steps, () => latest.current, rendererRef);
  const current = {
    chrome,
    calm,
    model,
    layout,
    busRoute: townBin.route,
    teams,
    selectedKey,
    hover,
    tappedDesk,
    projection,
    completionSeenKeys,
    summonedKeys: deskKeys,
    askingKeys,
    openKeys,
    quietKeys: quiet.keys,
    awayKeys,
    arrivingKeys,
    receptionHeldKeys,
    quests,
    steps,
    needsYouOrder,
    conversationTargets,
    onSelect,
    onActivateAgent,
    onActivateRoom,
    onHover,
    onAnchorChange,
    onSelectedAnchorChange,
    roomActions,
  };
  const latest = useRef(current);
  latest.current = current;
  const placedRoomActions = useTownRoomMoves(
    roomActions,
    model,
    layout,
    rendererRef,
  );
  const anchorFrame = useRef<(() => void) | null>(null);
  const hostRect = useRef<TownHostRect | null>(null);
  const world = useRef<TownWorldTransform | null>(null);
  const reportAnchors = () => {
    const { onAnchorChange: report, onSelectedAnchorChange: reportSelected } =
      latest.current;
    const renderer = rendererRef.current;
    const host = hostRef.current;
    if ((!report && !reportSelected) || !renderer || !host) return;
    const rect = (hostRect.current ??= new TownHostRect(host)).get();
    const { model: m, layout: l } = latest.current;
    const worldAnchor = (key: string | null): WorldCanvasAnchors => {
      const at = townWorldAnchor(key, m, l, (agentKey) =>
        renderer.actorPosition(agentKey),
      );
      return {
        agent: townScreenAnchor(at.agent, renderer.camera, rect),
        workbench: townScreenAnchor(at.workbench, renderer.camera, rect),
      };
    };
    if (report) {
      const anchors: WorldConversationAnchors = {};
      for (const target of latest.current.conversationTargets)
        anchors[target.id] = worldAnchor(target.targetKey);
      report(anchors);
    }
    if (reportSelected) {
      const selected = worldAnchor(latest.current.selectedKey);
      reportSelected(selected.agent ?? selected.workbench);
    }
  };
  const reportRef = useRef(reportAnchors);
  reportRef.current = reportAnchors;
  const scheduleAnchors = () => {
    if (anchorFrame.current !== null) return;
    anchorFrame.current = townBrowserFrames.next(() => {
      anchorFrame.current = null;
      reportRef.current();
    });
  };
  const levelRef = useRef<TownLevel>("overview");
  const [layers] = useState(() => new TownBuildingLayers());
  const signFrame = () => rendererRef.current?.invalidate("building-sign");
  const [signs] = useState(() => new TownBuildingSigns(signFrame));
  const [places] = useState(() => new TownPlaces()); // #1170 buildings
  const [boards] = useState(() => new TownBoardPlacement(rendererRef, view));
  const hoverEntry = useCallback(
    (key: string | null, rect?: DOMRect) =>
      latest.current.onHover?.(
        key && rect
          ? {
              key,
              clientX: rect.right,
              clientY: rect.top + rect.height / 2,
            }
          : null,
      ),
    [],
  );
  // What the HUD shows; drawn frames reach React only when it changes.
  const [hud] = useState(() => new TownHud(townBrowserClock));
  // Only on-screen buildings keep DOM cards, plaques and receptions.
  const visible = useTownHud(hud, "visible");
  /** Aims a carried desk or agent again at the frame just drawn. */
  const reaimCarry = useRef<(() => void) | null>(null);
  /**
   * Passes a room card's or name's press to the town beneath it
   * (TownWorldLayer): a press on a name can carry the room.
   */
  const roomCardPress = useRef<TownRoomCardPress | null>(null);
  // Arrows to what needs you off screen, and N for the next one.
  const edge = useTownEdgeNav(current, view, rendererRef, hostRef, places);
  const onFrame = (camera: TownRendererHandle["camera"], level: TownLevel) => {
    // Presses hit-test the camera drawn until the next frame (view.drawn).
    const { moved, posed } = view.drew(camera, level, latest.current.layout);
    // A camera that moved under a still carry (an edge pan, an arrow key)
    // puts something else under it: the target follows what is now drawn.
    if (moved) reaimCarry.current?.();
    searching.drew(moved);
    const layer = worldRef.current;
    hud.drew(camera, level, latest.current.layout);
    stepWants.want(camera, level);
    if (layer) {
      const tx = camera.viewport.width / 2 - camera.x * camera.z;
      const ty = camera.viewport.height / 2 - camera.y * camera.z;
      world.current ??= new TownWorldTransform(layer, townBrowserClock);
      world.current.place(tx, ty, camera.z);
      boards.place(camera.z, latest.current.layout);
      if (levelRef.current !== level) {
        levelRef.current = level;
        layer.dataset.level = level;
        setOpenReception(null);
      }
      const renderer = rendererRef.current;
      if (renderer) {
        signs.update((hostKey) => renderer.roofAlpha(hostKey));
        layers.update((hostKey) => renderer.buildingMotion(hostKey));
        if (level !== "overview")
          for (const pennant of pennants.current) markAway(pennant, renderer);
        busFramed.current?.();
      }
    }
    hud.framed();
    inPlace.drew(camera);
    ring.place();
    edge.frameArrows(camera, level);
    // Inspected agents walk under a still camera, so their lines follow every
    // drawn frame; World keeps unchanged anchors: idle frames commit nothing.
    if (posed || latest.current.conversationTargets.length > 0) reportAnchors();
  };
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;
  const viewport = () => {
    const host = (hostRect.current ??= new TownHostRect(hostRef.current!));
    const { width, height, cover } = host.clientSize(); // until it resizes
    return townViewport(width || 1, height || 1, latest.current.chrome, cover);
  };

  // Panels opening or closing re-frame the town only if it is still at home.
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || !hostRef.current) return;
    hostRect.current?.invalidate();
    view.reframe(latest.current.layout, viewport(), (next) =>
      renderer.setViewport(next),
    );
    // viewport() reads the latest chrome.
  }, [view, chrome.left, chrome.right]);

  const sceneState = () => ({
    selectedKey: latest.current.selectedKey,
    hoverKey: latest.current.hover,
    completionSeenKeys: latest.current.completionSeenKeys,
    summonedKeys: latest.current.summonedKeys,
    askingKeys: latest.current.askingKeys,
    openKeys: latest.current.openKeys,
    quietKeys: latest.current.quietKeys,
    awayKeys: latest.current.awayKeys,
    arrivingKeys: latest.current.arrivingKeys,
    heldKeys: latest.current.receptionHeldKeys,
    stepGlyph: latest.current.steps?.hasGlyph,
    openHostKey: null,
    calm: latest.current.calm,
    search: searching.lit.current,
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    const abort = new AbortController();
    const camera = new TownCamera();
    void createTownRenderer(
      host,
      (camera, level) => {
        advancePixiSystemTicker();
        onFrameRef.current(camera, level);
      },
      abort.signal,
      DEVTOOLS
        ? (error) =>
            traceRef.current.record("error", {
              where: "frame",
              message: String(error),
            })
        : undefined,
      DEVTOOLS ? (frame) => traceRef.current.record("frame", frame) : undefined,
      camera,
      (pending) =>
        capture.current?.drawn(
          pending || captureHolding.current ? "materialize/reflow" : undefined,
        ),
      (reason) => capture.current?.invalidate(reason),
      () => !disposed && setContextGeneration((n) => n + 1),
    )
      .then(async (renderer) => {
        holdPixiSystemTicker();
        // Building the scene is its own task, after the renderer's setup.
        if (!disposed) await nextTownTask();
        if (disposed) {
          renderer.destroy();
          return;
        }
        rendererRef.current = renderer;
        renderer.setViewport(viewport());
        const { model: m, layout: l } = latest.current;
        // A new renderer has applied nothing: its first frame places all.
        diff.reset();
        renderer.apply(diff.next(m, l, sceneState()));
        view.attach(camera, l, viewport());
        renderer.invalidate("ready");
        setReady(true);
      })
      .catch((error: unknown) => {
        if (disposed) return;
        townRendererFailed(error, traceRef.current);
        setFailure(true);
      });
    const observer = new ResizeObserver(() => {
      const renderer = rendererRef.current;
      if (!renderer || !hostRef.current) return;
      hostRect.current?.invalidate();
      const next = viewport();
      fitShape(next.width, next.height);
      renderer.setViewport(next);
    });
    observer.observe(host);
    return () => {
      disposed = true;
      abort.abort();
      observer.disconnect();
      anchorFrame.current?.();
      anchorFrame.current = null;
      hostRect.current?.dispose();
      hostRect.current = null;
      world.current?.dispose();
      world.current = null;
      latest.current.onAnchorChange?.(null);
      latest.current.onSelectedAnchorChange?.(null);
      view.detach();
      rendererRef.current?.destroy();
      rendererRef.current = null;
    };
  }, [view, diff, capture, fitShape, contextGeneration]);

  // Before the new layout's DOM paints, each building's layer starts where
  // the renderer still draws its building (townBuildingLayers.ts).
  useLayoutEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.apply(diff.next(model, layout, sceneState()));
    view.follow(layout, viewport());
    layers.update((hostKey) => renderer.buildingMotion(hostKey));
    scheduleAnchors();
  }, [view, diff, layers, model, layout]);
  // Presses, scrolls and zooms on the town hold back a reflow (see above).
  useEffect(() => {
    const host = hostRef.current;
    return host ? holdTownReflowOnInput(scene, host) : undefined;
  }, [scene]);
  useEffect(() => {
    const { model: m, layout: l } = latest.current;
    rendererRef.current?.apply(diff.next(m, l, sceneState()));
    scheduleAnchors();
  }, [
    diff,
    selectedKey,
    hover,
    completionSeenKeys,
    deskKeys,
    askingKeys,
    openKeys,
    quiet.keys,
    awayKeys,
    arrivingKeys,
    receptionHeldKeys,
    steps,
    calm,
    searching.light,
  ]);

  // Re-report after any render, so anchors World cleared come back. World
  // keeps unchanged anchors, so a report alone never renders again.
  useEffect(() => {
    scheduleAnchors();
  });

  /* ---------- pointer input ---------- */
  // The scene's interaction decides what presses, drags and wheels do; this
  // adapter reads DOM events, captures pointers and draws the drag ghost.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const ghost = document.createElement("div");
    ghost.className = "town-drag-ghost";
    ghost.setAttribute("aria-hidden", "true");
    const place = (at: { x: number; y: number }) => {
      ghost.style.transform = `translate(${at.x}px, ${at.y}px)`;
    };
    const interaction = new TownInteraction({
      clock: townBrowserClock,
      frames: townBrowserFrames,
      view,
      stage: () => rendererRef.current,
      world: () => latest.current,
      canMoveRoom: (k) => latest.current.roomActions.canMoveRoom?.(k) ?? true,
      hovered: () => latest.current.hover,
      setHovered: setHover,
      hover: (hover) => latest.current.onHover?.(hover),
      cursor: (kind) => {
        host.style.cursor = kind ?? "";
      },
      select: (key) => latest.current.onSelect(key),
      tapCard: (deskKey) => {
        const { tappedDesk: open, model: m, projection: p } = latest.current;
        const roomKey = deskKey ? m.desks.get(deskKey)?.roomKey : undefined;
        const shown = hud.visible.tagRooms;
        const opens = townDeskCardOpens(p, deskKey, open, roomKey, shown);
        setTappedDesk(opens ? deskKey : null);
        return opens;
      },
      activateAgent: (key) => latest.current.onActivateAgent(key),
      activateRoom: (key) => latest.current.onActivateRoom(key),
      openReception: setOpenReception,
      tapRoomName: townPlaqueCard.toggle,
      openCenter: ring.openRing,
      ...places.ports(document),
      move: (command) => {
        const actions = latest.current.roomActions;
        switch (command.kind) {
          case "agent":
            return actions.onDropAgent(command.agentKey, command.deskKey);
          case "group":
            return actions.onGroupDesk(command.deskKey, command.targetDeskKey);
          case "ungroup":
            return actions.onUngroupDesk(command.deskKey);
          case "reorder":
            return actions.onReorderDesk(command.deskKey, command.ontoDeskKey);
          case "desk":
            return actions.onDropDesk(command.deskKey, command.roomKey);
          case "room":
            return (
              actions.onPlaceRooms?.(command.roomKey, command.placement) ??
              Promise.resolve("returned")
            );
        }
      },
      ghost: {
        lift(label, at) {
          ghost.textContent = label;
          ghost.dataset.valid = "false";
          place(at);
          host.append(ghost);
        },
        aim(label, valid, action, at) {
          ghost.textContent = label;
          ghost.dataset.valid = String(valid);
          ghost.dataset.action = action;
          place(at);
        },
        remove: () => ghost.remove(),
      },
      held: () => navigator.vibrate?.(12),
      // The bin chip and the bus stops lie over the canvas: a carry over
      // one is dropped in the bin (at that stop).
      ...townBinDropPorts(host, () => latest.current),
      // Town's targets are live hits and drags: trace a summary of each.
      trace: DEVTOOLS
        ? (before, after, event, effects) =>
            traceGesture(
              traceRef.current,
              before,
              after,
              event,
              effects,
              (target) => ({
                hit: target.hit?.kind ?? null,
                key: TOWN_GESTURES.key(target),
                drag: Boolean(target.drag),
              }),
            )
        : undefined,
    });
    reaimCarry.current = () => interaction.reaim();
    const local = (event: { clientX: number; clientY: number }) => {
      const rect = host.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const down = (event: PointerEvent) => {
      if (!rendererRef.current) return;
      try {
        host.setPointerCapture(event.pointerId);
      } catch {
        // A pointer the browser no longer tracks cannot be captured.
      }
      interaction.down({
        id: event.pointerId,
        at: local(event),
        primary: event.isPrimary,
        pointerType: event.pointerType,
      });
    };
    const move = (event: PointerEvent) =>
      interaction.move({
        id: event.pointerId,
        at: local(event),
        pointerType: event.pointerType,
        client: { x: event.clientX, y: event.clientY },
      });
    const up = (event: PointerEvent) =>
      interaction.up({
        id: event.pointerId,
        at: local(event),
        cancel: event.type === "pointercancel",
      });
    const leave = () => interaction.leave();
    wheel.setRoot(host.parentElement);
    wheel.handler.current = (what, client) =>
      interaction.wheel(local({ clientX: client.x, clientY: client.y }), what);
    // A room card's presses join the town's gesture with its room as the tap
    // target; the host captures the pointer so the gesture stays on the canvas.
    roomCardPress.current = (event, roomKey, press) => {
      if (
        !rendererRef.current ||
        (event.pointerType === "mouse" && event.button !== 0)
      )
        return false;
      scene.pointerDown();
      try {
        host.setPointerCapture(event.pointerId);
      } catch {
        return false;
      }
      interaction.down({
        id: event.pointerId,
        at: local(event),
        primary: event.isPrimary,
        pointerType: event.pointerType,
        ...(press === "card" || press === "card-name" ? { card: roomKey } : {}),
        ...(press === "card" ? {} : { roomName: roomKey }),
        ...(press === "plaque-move" ? { handle: true } : {}),
      });
      return true;
    };
    // Escape first puts back a carried desk, agent or room (before panels).
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && interaction.cancelCarry()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", escape, true);
    host.addEventListener("pointerdown", down);
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerup", up);
    host.addEventListener("pointercancel", up);
    host.addEventListener("pointerleave", leave);
    return () => {
      reaimCarry.current = null;
      roomCardPress.current = null;
      interaction.dispose();
      window.removeEventListener("keydown", escape, true);
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerup", up);
      host.removeEventListener("pointercancel", up);
      host.removeEventListener("pointerleave", leave);
      wheel.handler.current = null;
    };
  }, [view, scene, hud, ring.openRing]);

  const keyboard = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!rendererRef.current || event.target !== event.currentTarget) return;
    if (view.key(event.key)) event.preventDefault();
  };

  const stepZoom = (direction: 1 | -1) => {
    if (rendererRef.current)
      view.stepZoom(direction, latest.current.layout, viewport());
  };
  const focusTarget = (target: TownTarget) => {
    lens.focus(target.key);
    view.focusTarget(target);
  };
  const zoomToRoomKey = (roomKey: string) =>
    view.zoomToRoom(latest.current.layout, roomKey);
  // A request waits for renderer setup and its admitted layout, then runs once.
  useEffect(() => {
    if (ready) view.roomFocus(roomFocus, layout);
  }, [view, roomFocus, ready, layout]);

  return (
    <div className="town-shell" ref={shellRef} data-calm={calm}>
      {failure ? (
        <div className="world-renderer-fallback" role="status">
          <strong>Visual scene unavailable</strong>
          <span>The complete roster and inspector remain available.</span>
        </div>
      ) : null}
      <div
        ref={hostRef}
        className="town-canvas-host"
        data-renderer={failure ? "unavailable" : "pixi"}
        hidden={failure}
        tabIndex={0}
        role="application"
        aria-label="Office town. Arrow keys pan, plus and minus zoom."
        onKeyDown={keyboard}
      />
      <div
        className="town-world place-world"
        ref={worldRef}
        data-level="overview"
        data-lens={lens.view?.lens}
        aria-hidden={!ready}
      >
        {lens.view ? (
          <TownLensLayer
            view={lens.view}
            model={model}
            layout={layout}
            shownRooms={visible.tagRooms}
            search={searching}
          />
        ) : null}
        <TownCenterSign
          center={layout.center}
          open={ring.open}
          onOpen={centerActions?.length ? ring.openRing : undefined}
          onFocus={ring.focus}
        />
        <TownTeamsLayer teams={teams} />
        <TownBus
          bin={townBin.bin}
          route={townBin.route}
          riders={townBin.riders}
          returning={townBin.returning}
          lookOf={townBin.lookOf}
          framed={busFramed}
          renderer={rendererRef}
          demo={townBin.demo}
        />
        <TownArrivalLayer
          arrivals={arrivals.arrivals}
          model={model}
          layout={layout}
          route={townBin.route}
          lookOf={townBin.lookOf}
          renderer={rendererRef}
        />
        <TownHudContext.Provider value={hud}>
          <TownWorldLayer
            hud={hud}
            foldedActivity={foldedActivity}
            askingKeys={askingKeys}
            quiet={quiet.since}
            receptionHeldKeys={receptionHeldKeys}
            receptionTakes={receptionTakes}
            onFindHeld={onFindHeld}
            onActivateAsk={onActivateAsk}
            model={model}
            layout={layout}
            visible={visible}
            signs={signs}
            layers={layers}
            boards={boards}
            places={places}
            inPlace={inPlace}
            onHoverEntry={hoverEntry}
            selectedKey={selectedKey}
            roomActions={placedRoomActions}
            selectedRoomKey={selectedRoomKey}
            onSelect={onSelect}
            onActivate={onActivateAgent}
            summary={summary}
            openDeskKey={
              // A mouse over a table, or a touch tap on one, opens its card.
              tappedDesk ??
              (hover !== null && model.desks.has(hover) ? hover : null)
            }
            openReceptionKey={openReception}
            openRoomKey={townHoveredRoomKey(model, hover)}
            onActivateRoom={(key) => {
              onActivateRoom(key);
              zoomToRoomKey(key);
            }}
            onRoomCardPress={(event, roomKey, press) =>
              roomCardPress.current?.(event, roomKey, press) ?? false
            }
            onFocusTarget={focusTarget}
            targets={lens.targets}
            deskBadges={deskBadges}
            quests={quests}
            steps={steps}
            renderer={rendererRef}
            pennants={pennants.current}
          />
        </TownHudContext.Provider>
        <TownPulseRing pulse={edge.pulse} />
        <InPlace.TownInPlaceStage controller={inPlace} layout={layout} />
      </div>
      <InPlace.TownInPlaceChrome controller={inPlace} />
      <TownEdgeOverlay edge={edge} />
      <TownLensBoard lens={lens} hover={hover} selected={selectedKey}>
        <TownBoard
          counts={summary.counts}
          quiet={quiet.board}
          harnesses={summary.harnesses}
          onOpenSummary={onOpenSummary}
          sinceYouLeft={sinceYouLeft}
        />
      </TownLensBoard>
      <TownZoomControls
        inPlace={inPlace}
        onStep={stepZoom}
        onAll={() => view.fitAll(latest.current.layout)}
      />
      {ring.open && lens.ringActions ? (
        <TownCenterMenu
          actions={withBuildingsAction(lens.ringActions, places)}
          viewportWidth={hostRef.current?.clientWidth ?? 0}
          place={ring.place}
          onClose={ring.close}
        />
      ) : null}
    </div>
  );
}

const NO_CHROME = { left: 0, right: 0 };
