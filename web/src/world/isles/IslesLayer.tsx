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
import type { AgentDeskReads } from "../agentQuests";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { ArchipelagoLayout } from "../spatial/islands";
import { IslesInPlaceChrome, IslesInPlaceStage } from "./IslesInPlace";
import { townLeaf } from "../spatial/peek/townChat";
import { useAgentPeek } from "../spatial/peek/useAgentPeek";
import {
  inspectTownTerminal,
  townDeskPress,
  townTargetActionable,
} from "../spatial/press";
import { playSearch } from "../spatial/play/playSearch";
import { spatialRef, spatialSelection } from "../spatial/play/selection";
import type { RoomSeats } from "../spatial/roomSeats";
import { officeRoomKeyForSelection } from "../officeRoomActions";
import type { SpatialViewProps } from "../spatial/spatialView";
import { IslesMinimap } from "./IslesMinimap";
import { islesMinimap } from "./islesMinimapDrawing";
import { IslesPhoneSummary } from "./IslesPhoneSummary";
import "../town/town.css";
import "../town/townLens.css";
import type { TerminalColors } from "../terminalColor";
import type { useReviewedWork } from "../useReviewedWork";
import type { WorldAsk } from "../worldAsks";
import type { WorldObject } from "../worldObject";
import type { IslesScene } from "./islesModel";
import { type IslesAnchor, IslesOverlay } from "./IslesOverlay";
import { islesBeaches } from "./islesPlaces";
import { islesPlanView } from "./islesPlanView";
import { islesPlayPorts, islesRefOf, islesTargetKey } from "./islesPlayPorts";
import type { IslesStageHandle } from "./islesStage";
import type { IslesLensId } from "./islesLens";
import {
  ISLES_BUS_DEPOT_KEY,
  type IslesShape,
  type IslesTarget,
  islesSeatsAt,
} from "./islesTargets";
import { useIslesLens } from "./useIslesLens";
import { useIslesDelivery } from "./useIslesDelivery";
import type { IslesCarryState } from "./useIslesCarry";
import { useIslesBus } from "./useIslesBus";
import { IslesBusTag } from "./IslesBusTag";
import { useIslesMoves } from "./useIslesMoves";
import { useIslesPeek } from "./useIslesPeek";
import { useIslesCenter } from "./IslesCenter";
import type { DeskPins } from "../deskPins";
import type { OfficeAgent } from "../officeProjectionTypes";
import type { TownLook } from "../spatial/look";
import { IntegrationsWindow } from "../places/IntegrationsWindow";
import { openWorldBin } from "../bin/worldBinEvents";
import { islesFlyTo, useIslesFollow } from "./useIslesFollow";
import { EdgeArrows } from "../spatial/EdgeArrowLayer";
import { spatialNextOrder, townNeedsYouAgentKey } from "../spatial/next";
import { useAsksForWorld } from "../worldAskTargets";
import { IslesRoomQuestions } from "./IslesRoomQuestions";
import { islesRoomOnGround } from "./islesRoomAnswers";
import { islesOrderTarget } from "./islesOrderTarget";
import { useIslesCommand, useIslesSelected } from "./useIslesCommand";
import { useIslesKeepOut } from "./islesKeepOut";
import { useIslesEdge } from "./useIslesEdge";
import { useIslesSigns } from "./useIslesSigns";
import { useIslesLevels } from "./useIslesLevels";
import { useLayoutPreferences } from "../../layoutPreferences";
import { IslesLegends } from "./IslesLegend";
import { IslesPeekPanel } from "./IslesPeekPanel";
import { useIslesDeliveryCard } from "./useIslesDeliveryCard";
import { isRobotTarget, useIslesRobotCard } from "./useIslesRobotCard";
import { useIslesFind } from "./useIslesFind";
import { useIslesHands } from "./useIslesHands";
import { useIslesNotice } from "./useIslesNotice";
import { useIslesOpenPlace } from "./useIslesOpenPlace";
import { useIslesTargets } from "./useIslesTargets";

const SpatialPlay = lazy(() => import("../spatial/play/SpatialPlay"));

type Props = Omit<Partial<SpatialViewProps>, "stage"> & {
  stage: IslesStageHandle | null;
  /** The World as presented (the Hosts and watch filters applied). */
  world: WorldObject;
  /** The unfiltered World the scene is drawn from. */
  source: WorldObject;
  office: HerdrOfficeProjection;
  layout: ArchipelagoLayout;
  visible: ReadonlySet<string>;
  scene: IslesScene;
  colors: TerminalColors;
  work: ReturnType<typeof useReviewedWork>;
  deskReads: AgentDeskReads;
  asks: readonly WorldAsk[];
  /** Quiet working agents, by key: since when (spatial/quietWork.ts). */
  quiet: ReadonlyMap<string, number>;
  now: number;
  /** An agent's look, as the islands draw it: the bin's riders wear it. */
  look: (agent: OfficeAgent) => TownLook;
  /** World's desk pins: a move among pinned desks keeps their order. */
  deskPins: DeskPins;
  /** Each room's +, as Town's (spatial/roomSeats.ts): it opens the launcher. */
  roomActions?: RoomSeats & { onNewAgent(roomKey: string): void };
  /** The room the preview's `view=house:` link brought the camera to. */
  previewRoom?: string | null;
};

/**
 * The World view's interaction (world-view design D11, task 4.3): the
 * targets its labels, list tree and keys reach; a press on an agent selects
 * it and a second opens it, as in Town, with the same card and keys
 * (spatial/play/SpatialPlay.tsx); One search's chosen result flies the
 * camera to it.
 */
export function IslesLayer(props: Props) {
  const { stage, office, scene, layout, visible } = props;
  const rooms = props.roomActions;
  const beaches = useMemo(
    () => islesBeaches(layout, scene.bridges),
    [layout, scene.bridges],
  );
  const delivery = useIslesDelivery(stage, layout, scene);
  const floors = useMemo(() => {
    const names = new Map(
      office.rooms.map((room) => [room.key, room.displayLabel]),
    );
    return {
      looks: scene.plots,
      grey: scene.greyIslands,
      name: (room: string) => names.get(room) ?? room,
    };
  }, [office.rooms, scene]);
  const place = useIslesOpenPlace(
    stage,
    layout,
    props.world,
    delivery,
    props.now,
    floors,
  );
  const { places, leave: leavePlace } = place;
  const openKey = places.controller.state.open?.place.key ?? null;
  // The map is drawn from where things stand: again once they are back.
  const settled = places.controller.state.shown === null;
  const bus = useIslesBus(
    stage,
    layout,
    scene.bridges,
    beaches,
    office,
    props.look,
    visible,
    openKey === "apartments",
  );
  // A plate pressed or carried (useIslesCarry.ts).
  const [carry, setCarry] = useState<IslesCarryState>(null);
  const carrying = carry === "carried";
  const { targets, byKey } = useIslesTargets({
    ...props,
    beaches,
    delivery,
    bus,
    carrying,
    placeOpen: openKey,
  });
  const minimap = useMemo(
    () =>
      islesMinimap({
        layout,
        bridges: scene.bridges,
        shown: (island) => visible.has(island.key),
        targets,
        trucks: delivery.yard.trucks,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, scene.bridges, visible, targets, delivery.yard.trucks, settled],
  );
  const [focused, setFocused] = useState<string | null>(null);
  const { mobile } = useLayoutPreferences();
  // The rooms the camera was brought to: selected, or the keyboard's.
  const selectedRoom = officeRoomKeyForSelection(
    props.world,
    props.selectedId ?? null,
  );
  /* ---------- What is selected ---------- */
  const { selected, agents: chosen } = useIslesSelected(office);
  const selectedTarget = selected
    ? byKey.get(islesTargetKey(selected))
    : undefined;
  const selectedKey = selectedTarget?.key ?? null;
  // Whoever is selected, however found, is the target in focus: its label
  // shows and what stands before it is cut away.
  useEffect(() => {
    if (selectedKey) setFocused(selectedKey);
  }, [selectedKey]);
  // The ring its figure stands in; a room and a building have their label's.
  const ringed =
    selectedTarget?.kind === "agent" && selectedTarget.shape
      ? JSON.stringify(selectedTarget.shape)
      : "";
  useEffect(() => {
    if (!stage) return;
    stage.setSelectMark(ringed ? (JSON.parse(ringed) as IslesShape) : null);
    return () => stage.setSelectMark(null);
  }, [stage, ringed]);
  const focusedRoom = focused ? (byKey.get(focused)?.plot ?? null) : null;

  /* ---------- As a plan: roofs off, from above ---------- */
  const plan = useSyncExternalStore(islesPlanView.subscribe, islesPlanView.get);
  useEffect(() => {
    stage?.setRoofless(plan.roofless);
    stage?.lookDown(plan.down);
  }, [stage, plan]);

  /* ---------- Lens ---------- */
  const [lens, setLens] = useState<IslesLensId>("attention");
  const overlay = () => document.querySelector(".isles-overlay");
  const lensMarks = useIslesLens(lens, stage, {
    office,
    layout,
    visible,
    element: overlay,
    quay: delivery.closed ? null : delivery.harbour,
  });
  // Under Spend a room's label says its spend, in words for screen readers.
  // In an open room every desk's screen says what its agent does, so its
  // bubble gives way to its neighbours' names; the peek has the step.
  const named = useMemo(
    () =>
      openKey === null
        ? targets
        : targets.map((target) =>
            target.plot === openKey && target.work
              ? { ...target, work: undefined }
              : target,
          ),
    [targets, openKey],
  );
  const labelled = useMemo(
    () =>
      islesSeatsAt(
        lensMarks
          ? named.map((target) => {
              const mark =
                target.kind === "house" && target.plot
                  ? lensMarks.rooms.get(target.plot)
                  : undefined;
              return mark
                ? {
                    ...target,
                    // The lens's reading outranks the island's name.
                    priority: 0.5,
                    name: `${target.name}, ${mark.words}`,
                    text: mark.short
                      ? `${target.text} · ${mark.short}`
                      : target.text,
                  }
                : target;
            })
          : named,
        new Set(
          [selectedRoom, focusedRoom, props.previewRoom ?? null].filter(
            (room) => room !== null,
          ),
        ),
      ),
    [named, lensMarks, selectedRoom, focusedRoom, props.previewRoom],
  );
  const { notice, show } = useIslesNotice();
  const toast = (_kind: "ok" | "error", text: string) => show(text);
  const moves = useIslesMoves({
    world: props.world,
    office,
    deskPins: props.deskPins,
    colors: props.colors,
    toast,
  });

  /* ---------- Peek ---------- */
  const [peek, setPeek] = useState<{ key: string; anchor: IslesAnchor } | null>(
    null,
  );
  const agentByKey = useMemo(
    () => new Map(office.roster.map(({ agent }) => [agent.key, agent])),
    [office.roster],
  );
  const peekAgent = peek ? agentByKey.get(peek.key) : undefined;
  useEffect(() => {
    if (peek && !peekAgent) setPeek(null);
  }, [peek, peekAgent]);
  const data = useAgentPeek(props.source, peekAgent);
  const openChat = (key: string) => {
    const agent = agentByKey.get(key);
    if (!agent || !townTargetActionable(office, key)) return;
    setPeek(null);
    if (props.onOpenInspectorView)
      props.onOpenInspectorView(agent.nodeId, "history", true);
    else void props.onSelect?.(agent.nodeId);
    levels.inspect(agent.nodeId);
  };
  // A window a press opens is a level, as a building's is (port-66).
  const openTerminal = props.onOpenTerminal
    ? (nodeId: string) => {
        levels.inspect(nodeId);
        return props.onOpenTerminal!(nodeId);
      }
    : undefined;

  /* ---------- The town centre's ring ---------- */
  const centre = useIslesCenter({
    stage,
    layout,
    world: props.world,
    office,
    places,
    openChat,
    // The camera goes to the Town master at its desk, its house open, and
    // the peek stands beside it, right of the stage's centre.
    openPeek: (key) => {
      const figure = labelled.find((target) => target.key === `agent:${key}`);
      const house = labelled.find(
        (target) => target.kind === "house" && target.plot === figure?.plot,
      );
      levels.enter();
      if (house) {
        setFocused(house.key);
        stage?.focusHouse(house.x, house.z, house.tower ?? 0);
      } else if (figure) stage?.focus(figure.x, figure.z, figure.radius * 4);
      const box = overlay()?.getBoundingClientRect();
      if (!box) return;
      closeCard();
      setPeek({
        key,
        anchor: {
          x: box.left + box.width * 0.67,
          y: box.top + box.height / 2,
        },
      });
    },
    toast,
  });

  const cards = useIslesDeliveryCard(delivery, bus, show);
  const robotCards = useIslesRobotCard(delivery, office);
  const card = cards.card ?? robotCards.card;
  const closeCard = () => {
    cards.setCard(null);
    robotCards.setCard(null);
  };
  // Escape goes back one level: the panel, then the camera's (owner try 5).
  const panel = peek || card ? () => (setPeek(null), closeCard()) : null;
  const camera = { stage, focused, setFocused };
  const levels = useIslesLevels({ ...props, ...camera, panel });
  // After a close the camera keeps to its building (owner try 5).
  // An open building frames itself.
  useIslesFollow({ ...camera, focused: openKey ? null : focused, byKey });
  /* ---------- Pressing a target ---------- */
  const activate = (target: IslesTarget, anchor: IslesAnchor) => {
    if (command.take(target)) return;
    // The first press on an agent selects it, the second opens it.
    const agentKey = peeks.agentOf(target);
    const ref = agentKey
      ? spatialRef(office, "agent", agentKey)
      : islesRefOf(office, target);
    // One of several is selected alone first.
    const opens = selected?.key === agentKey && chosen.length === 1;
    spatialSelection.set(ref ? [ref] : []);
    // A room pressed again while its close-up stands (a phone's first
    // press only opens it, port-54).
    const again = levels.standsAt(target.key);
    setFocused(target.key);
    closeCard();
    if (agentKey && opens) return peeks.press(agentKey, anchor);
    peeks.hover.close();
    setPeek(null);
    if (agentKey) return;
    // A desk no agent sits at opens what Town's opens (spatial/press.ts);
    // a crowded one, with no chooser here, its seated or first pane.
    if (target.kind === "desk" && target.item) {
      const press = townDeskPress(office, target.item);
      if (press.kind === "none")
        return void (press.reason && toast("error", press.reason));
      const open = openTerminal;
      const key = press.kind === "open" ? press.key : target.item;
      if (open)
        void inspectTownTerminal(office, key, open).catch(() => undefined);
      return;
    }
    // A room's + opens its launcher there, as Town's does.
    if (target.kind === "seat" && target.plot) {
      if (rooms?.canCreateSeat(target.plot)) rooms.onNewAgent(target.plot);
      else {
        const why = rooms?.createSeatReason(target.plot);
        if (why) toast("error", why);
      }
      return;
    }
    // A pier is walked in place (the Shipyard).
    if (target.kind === "pier" && target.item && places.walk(target.item))
      return;
    const robot = isRobotTarget(target);
    if (robot || target.kind === "truck" || target.kind === "rider") {
      // The camera flies to it and the card stands beside where it lands:
      // the stage's centre.
      levels.enter();
      stage?.focus(target.x, target.z, target.radius * 4);
      const box = overlay()?.getBoundingClientRect();
      (robot ? robotCards : cards).setCard({
        target,
        anchor: box
          ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
          : anchor,
      });
      return;
    }
    // GitHub off or signed out: the Warehouse and the empty quay open
    // Integrations (D15).
    if (
      (target.key === "place:warehouse" || target.key === "place:shipyard") &&
      delivery.closed
    ) {
      place.setConnecting(true);
      return;
    }
    // The Bus depot and a bus stop open the bin, as Town's stops do; the
    // camera goes to the stop, where those in the bin wait.
    if (target.kind === "stop") {
      levels.enter();
      stage?.focus(target.x, target.z, target.radius * 4);
    }
    if (target.key === ISLES_BUS_DEPOT_KEY || target.kind === "stop") {
      openWorldBin();
      return;
    }
    // The town centre opens the center ring, as in Town (D7).
    if (target.key === "place:town-centre") {
      centre.open();
      return;
    }
    // A room and an adopted place open in place; the rest open what Town
    // opens.
    if (
      (target.kind === "place" || target.kind === "house") &&
      target.plot &&
      places.open(target.plot)
    )
      return;
    // A building pressed is zoomed into, one level, and opens no Inspector
    // (owner try 6, item 2).
    if (!again) levels.enter(target.key);
    if (stage) islesFlyTo(stage, target);
  };
  const roomOpen = openKey !== null && byKey.has(`house:${openKey}`);
  // An open room's agents and desks are the world's own: the hands, its list
  // and keys stay for them; any other open building has its own controls.
  const insidePlace = openKey !== null && !roomOpen;
  /**
   * Before the camera goes to a target the keyboard, Next or a search found:
   * whether a room open on its floor shows it. An agent in its room opens
   * that room, whose roof would hide it; whatever else is open closes.
   */
  const shows = (target: IslesTarget) => {
    const { plot, kind, agent } = target;
    // An agent waiting or resting outside its room is not found in it.
    const seated =
      kind === "agent" &&
      scene.agents.find((one) => one.key === agent)?.place.kind === "desk";
    const stays = roomOpen && plot === openKey && (kind !== "agent" || seated);
    if (stays || (seated && plot && places.open(plot))) {
      // Wherever the user has moved the camera since it opened.
      places.controller.show(target);
      return true;
    }
    leavePlace();
    return false;
  };
  /** What stood open until this render; focus moves before it is updated. */
  const wasOpen = useRef(openKey);
  useEffect(() => {
    const was = wasOpen.current;
    wasOpen.current = openKey;
    if (!was || openKey) return;
    // Closed, a building's name goes too, unless the keyboard is on it.
    const held = document.activeElement?.closest(".isles-overlay, .isles-tree");
    if (!held)
      setFocused((now) =>
        now === `house:${was}` || now === `place:${was}` ? null : now,
      );
  }, [openKey]);
  /** The keyboard's target; from the list, whether its room shows it. */
  const focus = (key: string | null) => {
    // A building closing hands the keyboard back to the entry that opened
    // it: the camera is on its way to where it stood.
    if (key === focused && openKey === null && wasOpen.current) return true;
    setFocused(key);
    const target = key ? byKey.get(key) : undefined;
    const listed = document.activeElement?.closest(".isles-tree");
    return target && (listed || (roomOpen && target.kind === "island"))
      ? shows(target)
      : false;
  };
  const [overlayRoot, setOverlayRoot] = useState<HTMLElement | null>(null);
  const aim = useIslesHands({
    stage,
    layout,
    targets: labelled,
    focused,
    selectedRoom,
    places,
    leavePlace,
    busOut: bus.busOut,
    root: overlayRoot,
    carry: (pickAt) =>
      moves.carry({
        targets: byKey,
        pickAt(x, y) {
          const room = stage && islesRoomOnGround(layout, stage.rayAt(x, y));
          return pickAt(x, y) ?? byKey.get(`house:${room}`) ?? null;
        },
        nodeById: props.source.nodeById,
        agents: scene.agents,
        onCarry: setCarry,
        selected: new Set(chosen),
        onRooms: (answers) => stage?.setSigns({ answers }),
        // Close up a house's roof is off and its desks can be reached; an
        // office keeps its own until it opens in place.
        closed: (roomKey) =>
          stage !== null &&
          roomKey !== openKey &&
          !stage.roofless &&
          (!stage.open || Boolean(byKey.get(`house:${roomKey}`)?.tower)),
        open: (roomKey) => void places.open(roomKey),
      }),
    take: (target) => command.take(target),
    activate,
    onMiss: () => {
      spatialSelection.set([]);
      closeCard();
      setPeek(null);
    },
  });
  // An open building says its name on its own wall.
  const hides = (target: IslesTarget) =>
    (openKey !== null &&
      target.plot === openKey &&
      (target.kind === "house" || target.kind === "place")) ||
    aim.behindOpen(target);

  const command = useIslesCommand({
    stage,
    root: overlayRoot,
    office,
    agentByKey,
    selected: chosen,
    targets: labelled,
    aim,
    carry: aim.hands,
    placeOpen: insidePlace,
    mobile,
    order: (keys, target) =>
      moves.order(keys, islesOrderTarget(target, delivery.yard.trucks)),
    run: (order) =>
      moves.runOrder(order, { nodeById: props.source.nodeById, openChat }),
    onPlace: () => (setPeek(null), closeCard()),
    onList: moves.moveAgent,
  });

  /* ---------- What needs you, from afar ---------- */
  const others = useMemo(() => chosen.slice(0, -1), [chosen]);
  const lights = useIslesSigns({
    stage,
    layout,
    office,
    scene,
    visible,
    byKey,
    // The last one's ring is the card's own (`ringed`).
    selected: others,
    placeOpen: openKey !== null,
  });
  const asking = useAsksForWorld(props.asks, props.source);
  // Finished work Needs you still lists, as Town's arrows read it.
  const reviewing = useMemo(
    () =>
      new Set(
        spatialNextOrder(props.world, props.asks).flatMap(({ kind, leaf }) => {
          const key =
            kind === "done" &&
            townNeedsYouAgentKey(agentByKey, leaf?.id ?? null);
          return key ? [key] : [];
        }),
      ),
    // The review records are read as they are now: again when one changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.world, props.asks, agentByKey, props.work.reviewed],
  );
  const keepOut = useIslesKeepOut();
  const arrows = useIslesEdge({
    stage,
    targets,
    scene,
    reviewing,
    hidden: openKey !== null,
    keepOut,
  });
  // Hovering an agent shows its peek; pressing opens it as Town does.
  const peeks = useIslesPeek({
    world: props.source,
    office,
    agentByKey,
    peek,
    setPeek,
    mobile,
    hovered: aim.hovered ? byKey.get(aim.hovered) : undefined,
    targets: byKey,
    held: carry !== null,
    stage,
    openChat,
    onOpenTerminal: openTerminal,
    // Town's rule (SC4): a finished agent's work opened is marked reviewed.
    reviewed: (agent) => {
      const leaf = townLeaf(props.source, agent.nodeId);
      if (leaf) void props.work.mark(leaf);
    },
  });
  const find = useIslesFind({
    ...props,
    ...camera,
    targets,
    byKey,
    levels,
    shows,
  });
  const next = (direction: 1 | -1) => playSearch.get()?.next(direction);
  // A find made with something already selected goes on from there: Escape
  // lets go of it, then goes back to where the camera stood before the first.
  const finding = useRef(false);
  finding.current = selected !== null;
  const playPorts = islesPlayPorts({
    world: props.world,
    office,
    windowsOpen: props.floatingTerminals?.length ?? 0,
    // A phone's sheet makes way for the map too while it is drawn or tapped on.
    choosing: moves.choosing || (mobile && command.onMap),
    inside: openKey
      ? { kind: roomOpen ? "room" : "place", key: openKey }
      : null,
    stage,
    targets,
    byKey,
    hides,
    enter: (key) => {
      if (!finding.current) levels.enter(key);
    },
    setFocused,
    shows,
    placeOpen: insidePlace,
    leavePlace,
    openPlace: (target) => activate(target, { x: 0, y: 0 }),
    lens,
    onLens: setLens,
    rooms,
    openTerminal,
    openCard: (key, anchor) => peeks.hover.show({ key, anchor }),
    openChat,
    move: moves.moveAgent,
    team: moves.teamDesk,
    toast,
  });
  /** The camera goes to an agent, as Next's does. */
  const goToAgent = (key: string | undefined) => {
    const ref = key && spatialRef(office, "agent", key);
    if (ref) playPorts.goTo(ref);
  };

  return (
    <>
      {props.toolbarPortal
        ? createPortal(find.toolbar, props.toolbarPortal)
        : null}
      <IslesOverlay
        onRoot={setOverlayRoot}
        stage={stage}
        targets={labelled}
        focused={focused}
        selected={selectedKey}
        hovered={aim.hovered}
        onHover={aim.setHovered}
        hides={hides}
        onFocus={focus}
        onActivate={activate}
        onNext={next}
        status={notice}
        lens={lens}
        onLens={setLens}
        placeOpen={insidePlace}
        onLeavePlace={() => places.controller.stepTo(0)}
        map={
          <IslesMinimap
            stage={stage}
            drawing={minimap}
            placeOpen={insidePlace}
            onLeave={() => places.controller.stepTo(0)}
            bus={bus.busOut}
          />
        }
        legend={<IslesLegends view={lensMarks} lens={lens} />}
        onMove={(target) => {
          if (!target.agent) return;
          setPeek(null);
          moves.moveAgent(target.agent);
        }}
      >
        <IslesRoomQuestions
          stage={stage}
          lights={lights}
          world={props.source}
          agents={agentByKey}
          asks={asking}
          onGo={goToAgent}
          keepOut={keepOut}
        />
        <EdgeArrows
          store={arrows}
          buildingLabel={(key) =>
            byKey.get(`house:${key}`)?.text ?? "another building"
          }
          onGo={(arrow) => goToAgent(arrow.keys[0])}
        />
        {command.marks}
        {insidePlace ? null : command.bar}
        <IslesPhoneSummary
          world={props.source}
          asks={props.asks}
          work={props.work}
          islands={props.layout.islands.length}
          placeOpen={openKey !== null}
          now={props.now}
          stage={stage}
          lens={lens}
          onLens={setLens}
        />
        <IslesBusTag
          stage={stage}
          bus={bus.busOut}
          aboard={bus.riders.filter((rider) => rider.aboard).length}
          hidden={openKey !== null}
        />
        <IslesInPlaceStage controller={places.controller} stage={stage} />
        <IslesInPlaceChrome controller={places.controller} />
        {/* Under the selection's own layer: Escape lets go of it first. */}
        {levels.layers}
        <Suspense fallback={null}>
          <SpatialPlay ports={playPorts} />
        </Suspense>
        {cards.panel}
        {robotCards.panel}
        {place.connecting ? (
          <IntegrationsWindow onClose={() => place.setConnecting(false)} />
        ) : null}
        {peek && peekAgent ? (
          <IslesPeekPanel
            {...props}
            agent={peekAgent}
            anchor={peek.anchor}
            where={byKey.get(`agent:${peekAgent.key}`)?.detail ?? ""}
            data={data}
            peeks={peeks}
            toast={toast}
            onMove={moves.moveDesk}
            onChat={openChat}
            onNext={() => next(1)}
            onClose={() => setPeek(null)}
          />
        ) : null}
        {centre.ring}
        <div className="town-view-shell isles-peek-layer">{moves.dialogs}</div>
      </IslesOverlay>
    </>
  );
}
