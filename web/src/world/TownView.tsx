import { lazyIndex } from "./town/lazyIndex";
import { TownContexts, useTownLenses } from "./town/TownWorkLens";
import { TownStepStore } from "./town/townStepStore";
import { useTownStepReads } from "./town/useTownStepReads";
import { townScaleSceneRequested } from "./scale/scaleScene";
import { askingKeysForWorld } from "./worldAskTargets";
import { publishedNeedsYou, useWorldNeedsYou } from "./useWorldNeedsYou";
import {
  inspectTownTerminal,
  townDeskEmptyReason,
  townDeskOpenKey,
  townTargetActionable,
} from "./spatial/press";
import { questMark, useAgentDeskReads } from "./agentQuests";
import { useCurrentUsageStops, withTownOutOfFuel } from "./spatial/outOfFuel";
import { useOutOfFuelTrial } from "./town/townOutOfFuelTrial";
import { useCreationProgress } from "../creationRequests";
import { isMobileLayout } from "../layoutPreferences";
import { useSystemBack } from "../systemBack";
import { useTownFinished, withTownFinished } from "./town/townFinished";
import { DEVTOOLS, NO_TRACE } from "./devtools/flag";
import { openTrace, rememberTrace, TRACE_TOGGLE_EVENT } from "./devtools/trace";
import { TraceOverlay } from "./devtools/TraceOverlay";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { worldLocalStorage } from "../browserStorage";
import { useStoreSelector } from "../store";
import { WORLD_OBSERVABILITY_UPDATED_EVENT } from "../workspaceResource";
import { useTownSummary } from "./town/TownSummaryPanel";
import { offerTownSummary } from "./town/townSummaryRequest";
import { useTownOffice } from "./town/useTownOffice";
import { useTownToasts } from "./town/TownToasts";
import { townFoldedActivity } from "./town/townFoldedActivity";
import { TownCanvas } from "./town/TownCanvas";
import { putTownDropInBin } from "./town/townBinDrop";
import type { TownQuestMark } from "./town/townQuestPennant";
import {
  townDeskColorTarget,
  townPlaceConnectionOf,
} from "./spatial/placeKeys";
import { TOWN_HOST_THEMES } from "./town/townPaint";
import { resolveTerminal, type TerminalColor } from "./terminalColor";
import {
  setTerminalColor,
  usePlaceColorChoices,
  useTerminalColors,
} from "./useTerminalColors";
import { useRelations } from "./relations";
import {
  sendTownReply,
  townChoices,
  townLeaf,
  townPaneIdentity,
  townQuestion,
  townScreenLines,
  useTownScreen,
} from "./town/townChat";
import { requestTerminalComposer } from "./terminalComposerRequest";
import { TownChooser } from "./town/TownChooser";
import { TownPeek, townStatusText } from "./town/TownPeek";
import { useTownQuiet } from "./town/useTownQuiet";
import { useTownSummoned } from "./town/useTownSummoned";
import {
  nextTownCall,
  townCalls,
  townLocation,
  unseenTownCompletions,
} from "./town/TownRail";
import { useNow } from "./handoffs";
import type {
  WorldCanvasAnchor,
  WorldCanvasHover,
  WorldConversationAnchors,
} from "./worldConnectorGeometry";
import { OfficeCanvasCallout } from "./OfficeCanvasCallout";
import type { OfficeAgent } from "./herdrOfficeProjection";
import {
  EMPTY_OFFICE_OBSERVABILITY,
  fetchOfficeObservability,
  type OfficeObservability,
} from "./officeObservability";
import { officeCalloutForKey, officePresentationKey } from "./officeSelection";
import {
  readOfficePreferences,
  WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
  type OfficePreferences,
} from "./officePreferences";
import { worldNodeOpenView } from "./worldInspectorSelection";
import { useTownCenter } from "./town/useTownCenter";
import { FeatureHosts } from "../features/FeatureHosts";
import { TownWorldObjectContext } from "./town/townWorldObject";
import { TownNoHosts } from "../features/setup/WorldStatus";
import {
  TownRoomDialogs,
  useTownRoomActions,
  type TownRoomDialog,
} from "./town/useTownRoomActions";
import { townMoveActions, type TownMoveConfirm } from "./town/townMoveActions";
import type { TownMoveFlow } from "./town/townMoveMenu";
import { useTownReception } from "./town/useTownReception";
import type { WorldObject } from "./worldObject";
import { WorldViewToolbar } from "./WorldViewToolbar";
import { useTownSearch } from "./town/useTownSearch";
import { officeRoomKeyForSelection } from "./officeRoomActions";
import {
  awaitsReviewNow,
  reviewedAgentKeys,
  useReviewedWork,
} from "./useReviewedWork";
import { useShownReport } from "./shownReport";
import {
  needsYouItems,
  needsYouLeafKey,
  offerNeedsYouOutbox,
  openNeedsYou,
} from "./needsYou";
import { preferredOfficeConnectorAnchor } from "./worldConnectorGeometry";
import { officeCreationInputsEqual } from "./officeCreationInputs";

const TOWN_CHROME = { left: 0, right: 0 };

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
  const townFinished = useTownFinished(observedOffice);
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
  const lenses = useTownLenses(world, onSelect); // Work and Usage.
  // The one reviewed record, Desk's stop mark. Town sees only reviewed
  // records, so the service's stop notices do not re-render a busy Town.
  const work = useReviewedWork(undefined, false);
  const [sceneHover, setSceneHover] = useState<WorldCanvasHover | null>(null);
  const [observability, setObservability] = useState<OfficeObservability>(
    EMPTY_OFFICE_OBSERVABILITY,
  );
  const [observabilityRevision, setObservabilityRevision] = useState(0);
  preferencesRef.current = preferences;

  useEffect(() => {
    let disposed = false;
    const refresh = async () => {
      const next = await fetchOfficeObservability().catch(() => ({
        ...EMPTY_OFFICE_OBSERVABILITY,
        health: "degraded" as const,
        observedAt: Date.now(),
      }));
      if (!disposed) setObservability(next);
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [observabilityRevision]);

  useEffect(() => {
    const refresh = () => setObservabilityRevision((value) => value + 1);
    window.addEventListener(WORLD_OBSERVABILITY_UPDATED_EVENT, refresh);
    return () =>
      window.removeEventListener(WORLD_OBSERVABILITY_UPDATED_EVENT, refresh);
  }, []);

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

  // Town's reviewed agents: recomputed only when the roster, Town's finishes
  // or the reviewed record change, and the same set while its keys are.
  const latestWorld = useRef(world);
  latestWorld.current = world;
  const checkedKeys = useRef<ReadonlySet<string>>(new Set());
  const reviewedLeaf = work.reviewed;
  const completionSeenKeys = useMemo(
    () =>
      (checkedKeys.current = reviewedAgentKeys(
        observedOffice.roster,
        townFinished.finished,
        (nodeId) => townLeaf(latestWorld.current, nodeId),
        reviewedLeaf,
        checkedKeys.current,
      )),
    [observedOffice, townFinished.finished, reviewedLeaf],
  );
  // Each agent's quest and usage-limit stop, read from its own session.
  const deskReads = useAgentDeskReads(world.leaves);
  const usageStops = useCurrentUsageStops(
    useOutOfFuelTrial(world.leaves, deskReads.stops),
  );
  const office = useMemo(
    () =>
      withTownOutOfFuel(
        withTownFinished(
          observedOffice,
          townFinished.finished,
          completionSeenKeys,
        ),
        usageStops,
      ),
    [observedOffice, townFinished.finished, completionSeenKeys, usageStops],
  );
  const selectedKey = officePresentationKey(office, selectedId);
  const unseenCompletions = useMemo(
    () => unseenTownCompletions(office.roster, completionSeenKeys),
    [completionSeenKeys, office.roster],
  );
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
  const now = useNow(5_000);
  const blockedSince = useRef(new Map<string, number>());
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
  const calls = useMemo(
    () =>
      townCalls(office.roster, blockedSince.current, unseenCompletions, (key) =>
        agentByKey.get(key),
      ),
    [office.roster, unseenCompletions, agentByKey],
  );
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

  // A finished agent announces itself once; the rail keeps it until inspected.
  const announced = useRef<Set<string> | null>(null);
  useEffect(() => {
    const done = new Set(unseenCompletions.map((agent) => agent.key));
    const previous = announced.current;
    announced.current = done;
    if (!previous) return;
    const fresh = unseenCompletions.filter((agent) => !previous.has(agent.key));
    for (const agent of fresh.slice(0, 2))
      toast(
        "ok",
        `${agent.displayLabel} finished · ${whereOfAgent(agent.key)}`,
      );
    if (fresh.length > 2)
      toast("ok", `${fresh.length - 2} more agents finished`);
    // whereOfAgent reads the same roster as unseenCompletions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unseenCompletions, toast]);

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
  const holdPeek = useRef(false);
  const peekTimer = useRef<number | undefined>(undefined);
  const schedulePeek = (next: typeof peek, delay: number) => {
    window.clearTimeout(peekTimer.current);
    peekTimer.current = window.setTimeout(() => setPeek(next), delay);
  };
  useEffect(() => () => window.clearTimeout(peekTimer.current), []);
  /** Find's card: held open on one agent until closed or stepped on. */
  const showFound = (key: string, anchor: { x: number; y: number }) => {
    window.clearTimeout(peekTimer.current);
    holdPeek.current = true;
    setPeek({ key, anchor });
  };
  // Reception's filter keeps some agents at their desks; find shows them (#501).
  const reception = useTownReception(office, askingKeys, showFound);
  // Working agents whose sessions have not moved: marked, counted, found (#1130).
  const quiet = useTownQuiet(office, activityAt, now, preferences, showFound);
  const hoverAgent = (
    key: string | null,
    anchor?: { x: number; y: number },
  ) => {
    if (key && agentByKey.has(key) && anchor)
      schedulePeek({ key, anchor }, peek ? 60 : 280);
    else if (!holdPeek.current) schedulePeek(null, 320);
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
    deskForKey,
    runDeskMove,
    runDeskReorder,
    runAgentMove,
    roomMoves,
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
  });
  const openReply = (tapped: string) => {
    // A desk opens its default pane (townDeskOpenKey); a crowded desk with
    // nothing to go by lists them all.
    const isDesk = office.deskRoster.some(({ desk }) => desk.key === tapped);
    const key = isDesk ? townDeskOpenKey(office, tapped) : tapped;
    if (key === null) {
      if (crowdedDesk(tapped) && townTargetActionable(office, tapped)) {
        window.clearTimeout(peekTimer.current);
        setPeek(null);
        setChooser(tapped);
        return;
      }
      const empty = isDesk ? townDeskEmptyReason(office, tapped) : null;
      if (empty) toast("error", empty);
      return;
    }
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
    window.clearTimeout(peekTimer.current);
    setPeek(null);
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
  // Phone Back closes the composer, then the peek or chooser, then Town.
  useSystemBack(
    peek !== null,
    () => {
      holdPeek.current = false;
      setPeek(null);
    },
    "panel",
  );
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
  const peekLeaf = townLeaf(world, peekAgent?.nodeId);
  // The screen is read only for a waiting agent's question and answers; the
  // peek's message comes from Chat's conversation read model.
  const peekBlocked = peekAgent?.semanticStatus === "blocked";
  const peekScreen = useTownScreen(
    peekLeaf,
    Boolean(peekAgent) && peekBlocked,
    2_000,
  );
  // The peek's report and its stop: Mark reviewed names only that stop.
  const peekReport = useShownReport(
    peekLeaf,
    Boolean(peekAgent),
    peekAgent?.semanticStatus === "done",
  );
  const peekConversation = peekReport.conversation;
  const peekCanReply =
    Boolean(peekLeaf) && !!peekAgent?.canOpenInSpaces && !peekAgent.stale;
  // Answers come only from the question at the bottom of a waiting screen.
  const peekChoices = peekBlocked
    ? townChoices(townScreenLines(peekScreen, 12))
    : [];
  const peekQuestion = peekBlocked
    ? townQuestion(
        townScreenLines(peekScreen),
        peekChoices.length > 0 && peekCanReply,
      ).question
    : [];
  const reply = async (
    leaf: ReturnType<typeof townLeaf>,
    label: string,
    text: string,
    submit: boolean,
  ) => {
    if (!leaf) return false;
    try {
      await sendTownReply(leaf, text, submit);
      toast("ok", text ? `Sent to ${label}` : `Pressed Enter for ${label}`);
      return true;
    } catch (cause) {
      toast(
        "error",
        `Not sent to ${label}: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
      return false;
    }
  };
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
    // World only watches it: its peek says why (a live core agent opens).
    if (agent.viewOnly && !agent.coreChat) {
      window.clearTimeout(peekTimer.current);
      holdPeek.current = true;
      setPeek({ key: agentKey, anchor: lastPointer.current ?? { x: 0, y: 0 } });
      return;
    }
    const node = world.nodeById.get(agent.nodeId);
    const opens = node
      ? worldNodeOpenView(node, preferences.townOpens)
      : preferences.townOpens === "chat"
        ? "history"
        : "terminal";
    if (opens === "history") return openChat(agentKey);
    window.clearTimeout(peekTimer.current);
    setPeek(null);
    summon(agentKey);
    openOfficeTerminal(agentKey, false);
  };
  /** Open Chat explicitly; focus false keeps focus outside the agent's pane. */
  const openChat = (agentKey: string, focus = true) => {
    const agent = agentByKey.get(agentKey)?.agent;
    if (!agent || !townTargetActionable(office, agentKey)) return;
    if (DEVTOOLS) trace.record("peek", { key: agentKey });
    window.clearTimeout(peekTimer.current);
    holdPeek.current = false;
    setPeek(null);
    summon(agentKey);
    if (onOpenInspectorView)
      onOpenInspectorView(agent.nodeId, "history", focus);
    else void onSelect(agent.nodeId);
  };
  const center = { selectedRoomKey, townRoomActions, townSummary, openChat };
  const townCenter = useTownCenter(world, office, center, toast);
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  /**
   * Tapping an agent opens it (openAgent). Tapping a desk opens its default
   * pane (openReply, townDeskOpenKey): its one or focused pane, else an
   * agent there that needs you even while it is away at reception or in the
   * lounge, else its latest active pane; a pane opens its agent if it has one.
   */
  const tapTown = (key: string) => {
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
    needsYouItems(
      latestWorld.current,
      townSummary.summary.asks,
      awaitsReviewNow(),
      publishedNeedsYou(),
    ).map((item) => ({
      itemKey: item.key,
      leafId: item.leaf?.id ?? null,
      mark: item.kind,
    }));
  /** The peeked agent's desk colour: its terminal's, shared across World. */
  const peekDeskColor = (agentKey: string) => {
    const deskKey = office.paneRoster.find(
      ({ device }) => device.agentKey === agentKey,
    )?.device.deskKey;
    const desk = deskKey ? deskForKey(deskKey) : null;
    const target = desk ? townDeskColorTarget(office, desk) : null;
    if (!target) return null;
    const { color, own } = resolveTerminal(terminalColors, target);
    return {
      current: color,
      // Only the tab's own colour can be reset; a workspace's is not its.
      custom: own,
      onColor: (color: TerminalColor | null) =>
        void setTerminalColor(target, color),
    };
  };

  const search = useTownSearch(world, office, onSelect);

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
              void reply(peekLeaf, peekAgent.displayLabel, key, false)
            }
            deskColor={peekDeskColor(peekAgent.key)}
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
              if (!peekAgent.viewOnly?.watch) openOfficeTerminal(peekAgent.key);
              else void onOpenTerminal(peekAgent.nodeId).catch(() => undefined);
            }}
            leaf={peekLeaf}
            artefacts={peekLeaf && deskReads.artefacts.get(peekLeaf.id)}
            onFiles={
              peekAgent.viewOnly &&
              onOpenInspectorView &&
              world.nodeById.get(peekAgent.nodeId)?.capabilities.files
                ? () => {
                    holdPeek.current = false;
                    setPeek(null);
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
              holdPeek.current = false;
              reception.clear();
              quiet.clear();
              setPeek(null);
            }}
            onHold={(hold) => {
              holdPeek.current = hold;
              if (hold) window.clearTimeout(peekTimer.current);
              else schedulePeek(null, 320);
            }}
          />
        ) : null}
        {toastsView}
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
              selectedKey={peek?.key ?? selectedKey}
              completionSeenKeys={completionSeenKeys}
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
              onActivateRoom={() => {
                // In the town a room tap only zooms; it never opens an Inspector.
              }}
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
