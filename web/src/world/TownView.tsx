import { lazyIndex } from "./town/lazyIndex";
import { TownContexts, useTownLenses } from "./town/TownWorkLens";
import { TownStepStore } from "./town/townStepStore";
import { useTownStepReads } from "./town/useTownStepReads";
import { townScaleSceneRequested } from "./scale/scaleScene";
import { askingKeysForWorld } from "./worldAskTargets";
import { useWorldNeedsYou } from "./useWorldNeedsYou";
import {
  inspectTownTerminal,
  openPeekTerminal,
  openTownDeskMate,
  townDeskMates,
  townDeskPress,
  townTargetActionable,
} from "./spatial/press";
import { questMark, useAgentDeskReads } from "./agentQuests";
import { useCurrentUsageStops } from "./spatial/outOfFuel";
import { useOutOfFuelTrial } from "./town/townOutOfFuelTrial";
import { useCreationProgress } from "../creationRequests";
import { isMobileLayout } from "../layoutPreferences";
import { useSystemBack } from "../systemBack";
import { usePresentedOffice } from "./spatial/presentedOffice";
import { QUIET_CHECK_MS } from "./spatial/quietWork";
import { DEVTOOLS, NO_TRACE } from "./devtools/flag";
import { openTrace, rememberTrace, TRACE_TOGGLE_EVENT } from "./devtools/trace";
import { TraceOverlay } from "./devtools/TraceOverlay";
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { worldLocalStorage } from "../browserStorage";
import { useLayer } from "../layerStack";
import { useStoreSelector } from "../store";
import { useTownSummary } from "./town/TownSummaryPanel";
import { offerTownSummary } from "./town/townSummaryRequest";
import { useTownOffice } from "./town/useTownOffice";
import { useTownToasts } from "./spatial/move/TownToasts";
import { townFoldedActivity } from "./town/townFoldedActivity";
import { TownCanvas } from "./town/TownCanvas";
import { putTownDropInBin } from "./town/townBinDrop";
import type { TownQuestMark } from "./town/townQuestPennant";
import { townPlaceConnectionOf } from "./spatial/placeKeys";
import { TOWN_HOST_THEMES } from "./town/townPaint";
import { usePlaceColorChoices, useTerminalColors } from "./useTerminalColors";
import { useRelations } from "./relations";
import { townLeaf, townPaneIdentity } from "./spatial/peek/townChat";
import { requestTerminalComposer } from "./terminalComposerRequest";
import { TownChooser } from "./spatial/move/TownChooser";
import { TownPeek, townStatusText } from "./spatial/peek/TownPeek";
import { useTownQuiet } from "./town/useTownQuiet";
import { useTownSummoned } from "./town/useTownSummoned";
import { nextTownCall, townLocation } from "./town/TownRail";
import { townCalls } from "./town/townSummary";
import { useNow } from "./handoffs";
import type {
  WorldCanvasAnchor,
  WorldCanvasHover,
  WorldConversationAnchors,
} from "./worldConnectorGeometry";
import { OfficeCanvasCallout } from "./OfficeCanvasCallout";
import type { OfficeAgent } from "./herdrOfficeProjection";
import { useTownObservability } from "./town/useTownObservability";
import { officeCalloutForKey, officePresentationKey } from "./officeSelection";
import {
  readOfficePreferences,
  WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
  type OfficePreferences,
} from "./officePreferences";
import { useTownCenter } from "./spatial/center/centerActions";
import { FeatureHosts } from "../features/FeatureHosts";
import { TownWorldObjectContext } from "./town/townWorldObject";
import { TownNoHosts } from "../features/setup/WorldStatus";
import {
  TownRoomDialogs,
  useTownRoomActions,
  type TownRoomDialog,
} from "./town/useTownRoomActions";
import {
  townMoveActions,
  type TownMoveConfirm,
} from "./spatial/move/townMoveActions";
import type { TownMoveFlow } from "./spatial/move/townMoveMenu";
import { townRoomPlaceActions } from "./town/townRoomPlaceActions";
import { sharedTownJoinSeats } from "./town/townJoinSeats";
import { useTownReception } from "./town/useTownReception";
import type { WorldObject } from "./worldObject";
import { WorldViewToolbar } from "./WorldViewToolbar";
import { useTownSearch } from "./town/useTownSearch";
import { townPlayPorts } from "./town/townPlayPorts";
import { spatialRef, spatialSelection } from "./spatial/play/selection";
import { officeRoomKeyForSelection } from "./officeRoomActions";
import { useReviewedWork } from "./useReviewedWork";
import { spatialNextOrder } from "./spatial/next";
import {
  peekDeskColor,
  sendPeekReply,
  useAgentPeek,
} from "./spatial/peek/useAgentPeek";
import { usePeekHover } from "./spatial/peek/usePeekHover";
import { townAgentOpens } from "./spatial/agentOpens";
import { needsYouLeafKey, offerNeedsYouOutbox, openNeedsYou } from "./needsYou";
import { preferredOfficeConnectorAnchor } from "./worldConnectorGeometry";
import { officeCreationInputsEqual } from "./officeCreationInputs";

/**
 * Town's peek on a phone is a bottom sheet above the dock, as the World
 * view's (world-view checkpoint 7). Town is the phone's default view, so
 * this is a Town phone change awaiting the owner's word at checkpoint 8;
 * false restores the peek beside the agent on phones.
 */
const TOWN_PHONE_PEEK_SHEET = true;

const SpatialPlay = lazy(() => import("./spatial/play/SpatialPlay"));

const TOWN_CHROME = { left: 0, right: 0 };

/**
 * World publishes only unreviewed finishes as done (#1694), so Town's
 * renderer has no finished agent to dim as already seen.
 */
const NO_SEEN: ReadonlySet<string> = new Set();

export default function TownView({
  world,
  aggregate = world,
  toolbarPortal = null,
  selectedId,
  onSelect,
  onOpenTerminal,
  onSelectedAnchorChange,
  floatingTerminals,
  onConversationNodeAnchorsChange,
  onOpenInspectorView,
}: {
  /**
   * Open World's Inspector on a view (files, changes, history = Chat) for a
   * node. `focus` false opens it without focusing the node's pane.
   */
  onOpenInspectorView?: (
    id: string,
    view: "files" | "changes" | "history",
    focus?: boolean,
  ) => void;
  world: WorldObject;
  /** Unfiltered connection observation for local setup admission. */
  aggregate?: WorldObject;
  toolbarPortal?: Element | null;
  selectedId: string | null;
  onSelect(id: string, signal?: AbortSignal): void | Promise<boolean>;
  onOpenTerminal(id: string, signal?: AbortSignal): Promise<void>;
  onSelectedAnchorChange?: (anchor: WorldCanvasAnchor | null) => void;
  floatingTerminals: readonly { nodeId: string }[];
  onConversationNodeAnchorsChange?(
    anchors: Record<string, WorldCanvasAnchor> | null,
  ): void;
}) {
  const {
    office: observedOffice,
    deskPins,
    roomPins,
    toggleRoomFold,
    foldRevision,
    roomFocus,
    focusRoom,
  } = useTownOffice(world, selectedId);
  // Terminal frames and unrelated store updates must not reconcile the scene.
  // These are exactly the inputs read by endpointCreationReason below.
  const creationProgress = useCreationProgress();
  const creationSnapshot = useStoreSelector(
    (snapshot) => snapshot,
    (previous, next) => officeCreationInputsEqual(previous, next, world.hosts),
  );
  const [preferences, setPreferences] = useState(() =>
    readOfficePreferences(worldLocalStorage),
  );
  const preferencesRef = useRef(preferences);
  const [roomDialog, setRoomDialog] = useState<TownRoomDialog | null>(null);
  const lenses = useTownLenses(world, onSelect); // Work.
  // The one reviewed record, Desk's stop mark. Town sees only reviewed
  // records, so the service's stop notices do not re-render a busy Town.
  const work = useReviewedWork(undefined, false);
  const [sceneHover, setSceneHover] = useState<WorldCanvasHover | null>(null);
  const observability = useTownObservability();
  preferencesRef.current = preferences;

  useEffect(() => {
    const refresh = (event: Event) => {
      const next =
        event instanceof CustomEvent && event.detail
          ? (event.detail as OfficePreferences)
          : readOfficePreferences(worldLocalStorage);
      preferencesRef.current = next;
      setPreferences(next);
    };
    window.addEventListener(WORLD_OFFICE_PREFERENCES_CHANGED_EVENT, refresh);
    return () =>
      window.removeEventListener(
        WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
        refresh,
      );
  }, []);

  const latestWorld = useRef(world);
  latestWorld.current = world;
  // Each agent's quest and usage-limit stop, read from its own session.
  const deskReads = useAgentDeskReads(world.leaves);
  const usageStops = useCurrentUsageStops(
    useOutOfFuelTrial(world.leaves, deskReads.stops),
  );
  // The office as every spatial view presents it (spatial/presentedOffice.ts):
  // World's reception order and finished agents, and who is out of fuel.
  const office = usePresentedOffice(aggregate, observedOffice, usageStops);
  const selectedKey = officePresentationKey(office, selectedId);
  const selectedRoomKey = officeRoomKeyForSelection(world, selectedId);
  const conversationTargets = useMemo(
    () =>
      floatingTerminals.flatMap(({ nodeId: id }) => {
        const targetKey = officePresentationKey(office, id);
        return targetKey ? [{ id, selectedKey: targetKey, targetKey }] : [];
      }),
    [floatingTerminals, office],
  );

  const {
    roomForKey,
    roomActions: townRoomActions,
    submitRenameRoom,
    closeRoom,
  } = useTownRoomActions({
    world,
    office,
    roomDialog,
    setRoomDialog,
    creationSnapshot,
    creationProgress,
    // A room's launcher opens over Town: close the peek first.
    beforeLaunch: () => setPeek(null),
  });
  const selectOfficeKey = (key: string) => {
    if (DEVTOOLS) trace.record("select", { key });
    const device = office.paneRoster.find(
      ({ device }) => device.key === key,
    )?.device;
    if (device) {
      openOfficeTerminal(device.key);
      return;
    }
    const agent = office.roster.find(({ agent }) => agent.key === key)?.agent;
    if (agent) {
      onSelect(agent.nodeId);
      return;
    }
    const desk = office.deskRoster.find(({ desk }) => desk.key === key)?.desk;
    if (desk) {
      const occupant = desk.occupantAgentKey
        ? office.roster.find(
            ({ agent: candidate }) => candidate.key === desk.occupantAgentKey,
          )?.agent
        : null;
      onSelect(
        occupant?.nodeId ?? desk.terminalSelectionKeys[0] ?? desk.roomKey,
      );
      return;
    }
    onSelect(key);
  };
  const markCompletionSeen = (agent: OfficeAgent) => {
    // The one reviewed record, shared by every view and browser; a new stop
    // (or the agent working or asking again) ends it.
    const leaf = townLeaf(world, agent.nodeId);
    if (leaf) void work.mark(leaf);
  };
  /**
   * Open the terminal for a pane, agent or desk. Opening a finished agent's
   * terminal marks its work reviewed, unless `markSeen` is false: a Town tap
   * opens without reviewing, whichever view Town opens.
   */
  const inspectOfficeTerminal = (key: string, markSeen = true) =>
    inspectTownTerminal(
      office,
      key,
      onOpenTerminal,
      markSeen ? markCompletionSeen : undefined,
    );
  const openOfficeTerminal = (key: string, markSeen = true) => {
    void inspectOfficeTerminal(key, markSeen).catch(() => undefined);
  };

  /* ---------- Town attention, peek, replies and toasts ---------- */
  // Also the cadence quiet work is judged on, in every view.
  const now = useNow(QUIET_CHECK_MS);
  // Built on first use: a dense town's roster is large, and these lookups are
  // only needed by taps, hovers and an open peek.
  const agentByKey = useMemo(
    () => lazyIndex(office.roster, (entry) => entry.agent.key),
    [office.roster],
  );
  // Agents the user opened, back at their desks until their status changes.
  const { summonedKeys, summon } = useTownSummoned(agentByKey);
  // Each agent's quest, marked over its desk by agent key.
  const agentQuests = deskReads.quests;
  // Working agents' current steps, read only for those Town shows at the
  // room or desk level; `?scene=town-scale` shows synthetic ones.
  const [townSteps] = useState(() => new TownStepStore());
  const [stepScene] = useState(() =>
    townScaleSceneRequested(window.location.search),
  );
  useTownStepReads(townSteps, world.leaves, stepScene);
  // A Town agent's key is its leaf ID, so the marks come straight from the
  // quests (a dense town's roster is large).
  const questMarks = useMemo(
    (): ReadonlyMap<string, TownQuestMark> =>
      new Map([...agentQuests].map(([key, quest]) => [key, questMark(quest)])),
    [agentQuests],
  );
  // The Idle time lens reads when each agent last worked, from its leaf.
  const activityAt = useMemo(
    () => (agent: { nodeId: string }) =>
      townLeaf(world, agent.nodeId)?.lastActivityAt,
    [world],
  );
  const calls = useMemo(() => townCalls(office.roster), [office.roster]);
  const townSummary = useTownSummary({
    world,
    office,
    calls,
    observability,
    now,
    openAgent: (key) => openChat(key),
    openTerminal: (id) => void onOpenTerminal(id).catch(() => undefined),
    showRoom: focusRoom,
  });
  // Needs you's Outbox row and Board's hub open Town's Summary from outside.
  const openOutbox = townSummary.openOutbox;
  useEffect(() => offerNeedsYouOutbox(openOutbox), [openOutbox]);
  const openSummary = townSummary.open;
  useEffect(() => offerTownSummary(openSummary), [openSummary]);
  const needsYou = useWorldNeedsYou();
  const askingKeys = useMemo(() => {
    return askingKeysForWorld(townSummary.summary.asks, world, needsYou);
  }, [townSummary.summary.asks, world, needsYou]);
  const foldedActivity = useMemo(
    () => townFoldedActivity(office, calls, townSummary.summary.asks),
    [office, calls, townSummary.summary.asks],
  );
  const whereOfAgent = (key: string) => townLocation(agentByKey.get(key));
  const terminalColors = useTerminalColors();
  const relations = useRelations(world);
  const placeChoices = usePlaceColorChoices();
  /** A room's or building's colour for the shared picker (see placeColor). */
  const placeColorOf = (kind: "room" | "host", key: string) => {
    if (kind === "room") {
      const room = office.rooms.find((entry) => entry.key === key);
      return room
        ? placeChoices({
            kind: "room",
            connectionId: townPlaceConnectionOf(room),
            roomId: room.workspaceRef.nativeId,
          })
        : null;
    }
    const host = office.hosts.find((entry) => entry.key === key);
    if (!host) return null;
    const theme =
      TOWN_HOST_THEMES[
        host.deterministicSkin.themeIndex % TOWN_HOST_THEMES.length
      ]!;
    return {
      ...placeChoices({
        kind: "host",
        connectionId: townPlaceConnectionOf(host),
      }),
      defaultHex: theme.roof,
    };
  };
  const deviceByKey = useMemo(
    () => lazyIndex(office.paneRoster, (entry) => entry.device.key),
    [office.paneRoster],
  );

  // The event trace exists only in development builds (devtools/flag.ts).
  const trace = useMemo(() => (DEVTOOLS ? openTrace("town") : NO_TRACE), []);
  const [tracing, setTracing] = useState(trace.enabled);
  const setTrace = (on: boolean) => {
    if (!DEVTOOLS) return;
    rememberTrace("town", trace, on);
    setTracing(on);
  };
  // Town's settings live in the common menu, which asks for the trace.
  useEffect(() => {
    if (!DEVTOOLS) return;
    const toggle = (event: Event) => {
      const detail = (event as CustomEvent<{ view: string; on: boolean }>)
        .detail;
      if (detail?.view !== "town") return;
      rememberTrace("town", trace, detail.on);
      setTracing(detail.on);
    };
    window.addEventListener(TRACE_TOGGLE_EVENT, toggle);
    return () => window.removeEventListener(TRACE_TOGGLE_EVENT, toggle);
  }, [trace]);
  const { toast, view: toastsView } = useTownToasts(trace);

  // A finished agent announces itself once; the rail keeps it until reviewed.
  const finishedAgents = useMemo(
    () =>
      calls.filter((call) => call.kind === "done").map((call) => call.agent),
    [calls],
  );
  const announced = useRef<Set<string> | null>(null);
  useEffect(() => {
    const done = new Set(finishedAgents.map((agent) => agent.key));
    const previous = announced.current;
    announced.current = done;
    if (!previous) return;
    const fresh = finishedAgents.filter((agent) => !previous.has(agent.key));
    for (const agent of fresh.slice(0, 2))
      toast(
        "ok",
        `${agent.displayLabel} finished · ${whereOfAgent(agent.key)}`,
      );
    if (fresh.length > 2)
      toast("ok", `${fresh.length - 2} more agents finished`);
    // whereOfAgent reads the same roster as the calls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishedAgents, toast]);

  /** The desk whose panes are listed, for a desk with more panes than seats. */
  const [chooser, setChooser] = useState<string | null>(null);
  /** A desk or agent move being chosen: what to move, then where. */
  const [moveFlow, setMoveFlow] = useState<TownMoveFlow | null>(null);
  /** The desk or agent being moved; further moves wait for it. */
  const [movingKey, setMovingKey] = useState<string | null>(null);
  const [moveConfirm, setMoveConfirm] = useState<TownMoveConfirm | null>(null);
  /** The hover card being previewed: an agent and the point it sits by. */
  const [peek, setPeek] = useState<{
    key: string;
    anchor: { x: number; y: number };
  } | null>(null);
  // When it opens and closes, shared with the World view (usePeekHover.ts).
  const peekHover = usePeekHover(peek !== null, setPeek);
  /** Find's card: held open on one agent until closed or stepped on. */
  const showFound = (key: string, anchor: { x: number; y: number }) => {
    peekHover.show({ key, anchor });
  };
  // Reception's filter keeps some agents at their desks; find shows them (#501).
  const reception = useTownReception(office, askingKeys, showFound);
  // Working agents whose sessions have not moved: marked, counted, found (#1130).
  const quiet = useTownQuiet(office, activityAt, now, preferences, showFound);
  const hoverAgent = (
    key: string | null,
    anchor?: { x: number; y: number },
  ) => {
    peekHover.hover(
      key && agentByKey.has(key) && anchor ? { key, anchor } : null,
    );
  };

  /**
   * Replying opens the pane in World's terminal window with its composer
   * open, the same composer (with uploads) used everywhere else.
   */
  const crowdedDesk = (key: string) => {
    const desk = office.deskRoster.find(({ desk }) => desk.key === key)?.desk;
    return desk && desk.observedPaneCount > desk.paneDevices.length
      ? desk
      : null;
  };
  const {
    runDeskMove,
    runDeskReorder,
    runAgentMove,
    teams,
    dialogs: moveDialogs,
  } = townMoveActions({
    moveFlow,
    setMoveFlow,
    movingKey,
    setMovingKey,
    moveConfirm,
    setMoveConfirm,
    world,
    office,
    deskPins,
    relations: relations.relations,
    terminalColors,
    agentByKey,
    roomForKey,
    toast,
    trace,
    seatJoin: (request) => sharedTownJoinSeats().request(request),
  });
  const roomMoves = townRoomPlaceActions({
    world,
    movingKey,
    setMovingKey,
    roomForKey,
    toast,
    trace,
  });
  const openReply = (tapped: string) => {
    // A desk opens its default pane (townDeskOpenKey); a crowded desk with
    // nothing to go by lists them all.
    const isDesk = office.deskRoster.some(({ desk }) => desk.key === tapped);
    const press = isDesk ? townDeskPress(office, tapped) : null;
    if (press?.kind === "choose") {
      peekHover.close();
      setChooser(tapped);
      return;
    }
    if (press?.kind === "none") {
      if (press.reason) toast("error", press.reason);
      return;
    }
    const key = press?.kind === "open" ? press.key : tapped;
    // A cached target only inspects as history; a live herdr-core one opens
    // as a Herdr one does (its view-only reason is for review controls).
    if (!townTargetActionable(office, key)) return;
    // An agent opens as every view opens it (openAgent).
    const mobile = isMobileLayout();
    const agentKey = agentByKey.has(key)
      ? key
      : deviceByKey.get(key)?.device.agentKey;
    if (agentKey && agentByKey.has(agentKey)) {
      openAgent(agentKey);
      return;
    }
    // Otherwise open the pane's terminal, with its composer on the phone layout.
    const nodeId =
      deviceByKey.get(key)?.device.nodeId ?? agentByKey.get(key)?.agent.nodeId;
    const leaf = townLeaf(world, nodeId);
    peekHover.close();
    // Desktop World has no visible composer; an open one would take the
    // terminal's keystrokes, so it is requested only on the phone layout.
    if (leaf && mobile)
      requestTerminalComposer({
        connectionId: leaf.connectionId,
        generation: leaf.generation,
        paneId: leaf.pane.pane_id,
      });
    openOfficeTerminal(key);
  };
  // Phone Back closes the composer, then the peek or chooser, then Town. The
  // peek is a step of Escape too, over the selection it was opened from.
  useLayer(peek !== null, () => peekHover.close(), {
    element: () => document.querySelector(".town-view-shell .town-peek"),
    stays: true,
    fromFields: false,
    phoneBackOnly: true,
  });
  useSystemBack(chooser !== null, () => setChooser(null), "popup");
  useSystemBack(moveFlow !== null, () => setMoveFlow(null), "popup");
  const peekEntry = peek ? agentByKey.get(peek.key) : undefined;
  useEffect(() => {
    if (peek && !peekEntry) setPeek(null);
  }, [peek, peekEntry]);
  const peekAgent = peekEntry?.agent;
  const chooserDesk = chooser ? crowdedDesk(chooser) : null;
  const chooserPanes = chooserDesk
    ? office.paneRoster
        .filter(({ device }) => device.deskKey === chooserDesk.key)
        .sort((a, b) => a.device.order - b.device.order)
    : [];
  // The peek's pane, message, report, question and answers (shared with
  // the World view, spatial/peek/useAgentPeek.ts).
  const {
    leaf: peekLeaf,
    report: peekReport,
    conversation: peekConversation,
    canReply: peekCanReply,
    choices: peekChoices,
    question: peekQuestion,
  } = useAgentPeek(world, peekAgent);
  const nextCall = (currentKey: string | null) =>
    nextTownCall(calls, currentKey);
  /**
   * Open an agent as every view does (worldNodeOpenView): its chat when Chat
   * can read it and the Agents open setting chooses Chat, else its terminal.
   * Either way the agent comes back to its desk and nothing is reviewed.
   */
  const openAgent = (agentKey: string) => {
    const agent = agentByKey.get(agentKey)?.agent;
    if (!agent) return;
    const opens = townAgentOpens(world, agent, preferences.townOpens);
    if (opens === "peek")
      return peekHover.show({
        key: agentKey,
        anchor: lastPointer.current ?? { x: 0, y: 0 },
      });
    if (opens === "chat") return openChat(agentKey);
    peekHover.close();
    summon(agentKey);
    openOfficeTerminal(agentKey, false);
  };
  /** Open Chat explicitly; focus false keeps focus outside the agent's pane. */
  const openChat = (agentKey: string, focus = true) => {
    const agent = agentByKey.get(agentKey)?.agent;
    if (!agent || !townTargetActionable(office, agentKey)) return;
    if (DEVTOOLS) trace.record("peek", { key: agentKey });
    peekHover.close();
    summon(agentKey);
    if (onOpenInspectorView)
      onOpenInspectorView(agent.nodeId, "history", focus);
    else void onSelect(agent.nodeId);
  };
  const center = { selectedRoomKey, townRoomActions, townSummary, openChat };
  const townCenter = useTownCenter(world, office, center, toast);
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  /** The agent or room selected on the map (spatial/play/selection.ts). */
  const [pickedRef] = useSyncExternalStore(
    spatialSelection.subscribe,
    spatialSelection.get,
    spatialSelection.get,
  );
  const picked = pickedRef?.kind === "agent" ? pickedRef.key : null;
  const selectSpot = (kind: "agent" | "room", key: string) => {
    const ref = spatialRef(office, kind, key);
    if (ref) spatialSelection.set([ref]);
  };
  /** The agent a press on a figure, desk or pane means, if any. */
  const agentAt = (key: string) => {
    if (agentByKey.has(key)) return key;
    const isDesk = office.deskRoster.some(({ desk }) => desk.key === key);
    const press = isDesk ? townDeskPress(office, key) : null;
    const pane = press?.kind === "open" ? press.key : isDesk ? null : key;
    if (!pane) return null;
    return agentByKey.has(pane)
      ? pane
      : (deviceByKey.get(pane)?.device.agentKey ?? null);
  };
  /**
   * Tapping an agent selects it; tapping it again opens it (openAgent), so
   * finding never opens a window. Tapping a desk opens its default
   * pane (openReply, townDeskOpenKey): its one or focused pane, else an
   * agent there that needs you even while it is away at reception or in the
   * lounge, else its latest active pane; a pane opens its agent if it has one.
   */
  const tapTown = (key: string | null) => {
    // Open ground clears the selection.
    if (key === null) return void spatialSelection.set([]);
    // The first press selects the agent, the second opens it.
    const agentKey = agentAt(key);
    const [held] = spatialSelection.get();
    if (agentKey && !(held?.kind === "agent" && held.key === agentKey))
      return selectSpot("agent", agentKey);
    if (agentByKey.has(key)) {
      openAgent(key);
      return;
    }
    if (
      deviceByKey.has(key) ||
      office.deskRoster.some(({ desk }) => desk.key === key)
    ) {
      openReply(key);
      return;
    }
    selectOfficeKey(key);
  };
  /**
   * Needs you's items in its order for Town's N, read when it is pressed so
   * the service's stop notices do not re-render Town.
   */
  const needsYouOrder = () =>
    spatialNextOrder(latestWorld.current, townSummary.summary.asks).map(
      (item) => ({
        itemKey: item.key,
        leafId: item.leaf?.id ?? null,
        mark: item.kind,
      }),
    );
  const search = useTownSearch(world, office, onSelect);
  const playPorts = townPlayPorts({
    world,
    office,
    windowsOpen: floatingTerminals.length,
    choosing: moveFlow !== null || moveConfirm !== null,
    rooms: townRoomActions,
    openChat,
    openTerminal: (nodeId) => {
      const at = office.roster.find(({ agent }) => agent.nodeId === nodeId);
      if (at) openOfficeTerminal(at.agent.key, false);
    },
    openCard: (key, anchor) => peekHover.show({ key, anchor }),
    move: (deskKey) => setMoveFlow({ step: "room", deskKey }),
    team: (deskKey) => setMoveFlow({ step: "group", deskKey }),
    toast,
  });

  if (!world.hosts.length) return <TownNoHosts />;

  const toolbar = <WorldViewToolbar viewLabel="Town" {...search.toolbar} />;

  return (
    <TownContexts outbox={townSummary.openOutbox} lenses={lenses}>
      {toolbarPortal ? createPortal(toolbar, toolbarPortal) : toolbar}
      {townSummary.window}
      <div
        className={`world-office-shell world-stage-shell town-view-shell`}
        onPointerDownCapture={(event) => {
          lastPointer.current = { x: event.clientX, y: event.clientY };
        }}
      >
        {DEVTOOLS && tracing ? (
          <TraceOverlay
            view="town"
            trace={trace}
            status={() => ({ mode: peek ? "peek" : "idle", pointers: 0 })}
            onClose={() => setTrace(false)}
          />
        ) : null}
        {moveDialogs}
        {chooserDesk ? (
          <TownChooser
            title={chooserDesk.displayLabel}
            detail={`${chooserDesk.observedPaneCount} panes`}
            onClose={() => setChooser(null)}
            entries={chooserPanes.map(({ device }) => {
              const agent = device.agentKey
                ? agentByKey.get(device.agentKey)?.agent
                : undefined;
              return {
                key: device.key,
                label: device.displayLabel,
                detail: agent ? townStatusText(agent) : "terminal",
                onChoose: () => {
                  setChooser(null);
                  if (agent) openAgent(agent.key);
                  else openReply(device.key);
                },
              };
            })}
          />
        ) : null}
        {peekAgent ? (
          <TownPeek
            phoneSheet={TOWN_PHONE_PEEK_SHEET}
            // One card per agent session: late upload or reply results of
            // another agent never land in this one.
            key={peekLeaf ? townPaneIdentity(peekLeaf) : peekAgent.key}
            agent={peekAgent}
            where={whereOfAgent(peekAgent.key)}
            conversation={peekConversation}
            question={peekQuestion}
            choices={peekChoices}
            canReply={peekCanReply}
            anchor={peek!.anchor}
            onAnswer={(key) =>
              void sendPeekReply(
                peekLeaf,
                peekAgent.displayLabel,
                key,
                false,
                toast,
              )
            }
            deskColor={peekDeskColor(office, terminalColors, peekAgent.key)}
            review={peekReport.review}
            onReviewed={() =>
              void peekReport.markShown(
                work.mark,
                peekAgent.displayLabel,
                toast,
              )
            }
            onChat={() => openChat(peekAgent.key)}
            onTerminal={() => {
              setPeek(null);
              void openPeekTerminal(
                office,
                peekAgent,
                onOpenTerminal,
                markCompletionSeen,
              ).catch(() => undefined);
            }}
            deskMates={townDeskMates(office, peekAgent)}
            onMateTerminal={(key) => {
              setPeek(null);
              void openTownDeskMate(
                office,
                key,
                onOpenTerminal,
                markCompletionSeen,
              ).catch(() => undefined);
            }}
            leaf={peekLeaf}
            artefacts={peekLeaf && deskReads.artefacts.get(peekLeaf.id)}
            onFiles={
              peekAgent.viewOnly &&
              onOpenInspectorView &&
              world.nodeById.get(peekAgent.nodeId)?.capabilities.files
                ? () => {
                    peekHover.close();
                    onOpenInspectorView(peekAgent.nodeId, "files", true);
                  }
                : null
            }
            onMove={(deskKey) => setMoveFlow({ step: "room", deskKey })}
            quiet={quiet.text(peekAgent.key)}
            onNext={
              reception.step(peekAgent.key, peek!.anchor) ??
              quiet.step(peekAgent.key, peek!.anchor) ??
              (nextCall(peekAgent.key)
                ? () => openAgent(nextCall(peekAgent.key)!.agent.key)
                : null)
            }
            onClose={() => {
              reception.clear();
              quiet.clear();
              peekHover.close();
            }}
            onHold={peekHover.hold}
          />
        ) : null}
        {toastsView}
        <Suspense fallback={null}>
          <SpatialPlay ports={playPorts} />
        </Suspense>
        <div className="town-stage">
          <TownWorldObjectContext.Provider value={world}>
            <FeatureHosts slot="stage" world={world} aggregate={aggregate} />
            <TownCanvas
              trace={trace}
              projection={office}
              foldedActivity={foldedActivity}
              relations={relations}
              terminalColors={terminalColors}
              deskPins={deskPins}
              roomPins={roomPins}
              foldRevision={foldRevision}
              selectedKey={peek?.key ?? picked ?? selectedKey}
              completionSeenKeys={NO_SEEN}
              summonedKeys={summonedKeys}
              askingKeys={askingKeys}
              receptionHeldKeys={reception.held}
              receptionTakes={reception.takes}
              onFindHeld={reception.find}
              quiet={quiet}
              // A letter at reception: its question in Needs you.
              onActivateAsk={(nodeId) => openNeedsYou(needsYouLeafKey(nodeId))}
              quests={questMarks}
              steps={townSteps}
              conversationTargets={conversationTargets}
              onSelect={tapTown}
              onActivateAgent={openReply}
              // A room press zooms and selects; it never opens an Inspector.
              onActivateRoom={(key) => selectSpot("room", key)}
              onHover={(hover) => {
                if (hover)
                  lastPointer.current = { x: hover.clientX, y: hover.clientY };
                if (hover && agentByKey.has(hover.key)) {
                  setSceneHover(null);
                  hoverAgent(hover.key, { x: hover.clientX, y: hover.clientY });
                } else {
                  setSceneHover(hover);
                  hoverAgent(null);
                }
              }}
              onSelectedAnchorChange={onSelectedAnchorChange}
              onAnchorChange={(anchors: WorldConversationAnchors | null) => {
                onConversationNodeAnchorsChange?.(
                  anchors
                    ? Object.fromEntries(
                        Object.entries(anchors).flatMap(([id, value]) => {
                          const anchor = preferredOfficeConnectorAnchor(value);
                          return anchor ? [[id, anchor]] : [];
                        }),
                      )
                    : null,
                );
              }}
              selectedRoomKey={selectedRoomKey}
              observability={observability}
              summary={townSummary.summary}
              onOpenSummary={townSummary.open}
              sinceYouLeft={townSummary.sinceYouLeft}
              roomFocus={roomFocus}
              calm={preferences.townCalm}
              chrome={TOWN_CHROME}
              centerActions={townCenter}
              needsYouOrder={needsYouOrder}
              activityAt={activityAt}
              roomActions={{
                onToggleFold: toggleRoomFold,
                onDropDesk: (deskKey, roomKey) => runDeskMove(deskKey, roomKey),
                onGroupDesk: teams.runGroupDesk,
                onUngroupDesk: (deskKey) => teams.runUngroupDesk(deskKey),
                onReorderDesk: runDeskReorder,
                onDropAgent: runAgentMove,
                ...roomMoves,
                onBinDrop: (kind, key, stop) =>
                  putTownDropInBin(office, world, kind, key, stop),
                onMoveDesk: (deskKey) => {
                  setPeek(null);
                  setMoveFlow({ step: "room", deskKey });
                },
                onMoveAgent: (agentKey) => {
                  setPeek(null);
                  setMoveFlow({ step: "desk", agentKey });
                },
                onChoosePanes: (deskKey) => {
                  setPeek(null);
                  setChooser(deskKey);
                },
                ...townRoomActions,
                placeColor: placeColorOf,
              }}
              search={search.canvas}
            />
          </TownWorldObjectContext.Provider>
        </div>
        {sceneHover && sceneHover.key !== selectedKey ? (
          <OfficeCanvasCallout
            callout={officeCalloutForKey(office, sceneHover.key)}
            left={sceneHover.clientX}
            top={sceneHover.clientY}
          />
        ) : null}
        <TownRoomDialogs
          dialog={roomDialog}
          setDialog={setRoomDialog}
          roomForKey={roomForKey}
          submitRenameRoom={submitRenameRoom}
          closeRoom={closeRoom}
        />
        {lenses.lens}
      </div>
    </TownContexts>
  );
}
