import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clock } from "../../clock";
import { formatShortcut } from "../../shortcutBindings";
import { getShortcutSnapshot } from "../../shortcutPreferences";
import type { AgentDeskReads } from "../agentQuests";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { openNeedsYou } from "../needsYou";
import { officePresentationKey } from "../officeSelection";
import type { ArchipelagoLayout } from "../spatial/islands";
import {
  spatialNextOrder,
  type TownNextCursor,
  townNextLabel,
  townNextStep,
} from "../spatial/next";
import { TownPeek } from "../spatial/peek/TownPeek";
import { useGreetingHold } from "../townMasterGreeting";
import { IslesInPlaceChrome, IslesInPlaceStage } from "./IslesInPlace";
import { useIslesPlaces } from "./useIslesPlaces";
import { islesPreviewInside } from "./islesPreviewView";
import { townLeaf, townPaneIdentity } from "../spatial/peek/townChat";
import {
  peekDeskColor,
  sendPeekReply,
  useAgentPeek,
} from "../spatial/peek/useAgentPeek";
import {
  inspectTownTerminal,
  openPeekTerminal,
  openTownDeskMate,
  townDeskMates,
  townDeskPress,
  townTargetActionable,
} from "../spatial/press";
import type { RoomSeats } from "../spatial/roomSeats";
import { officeRoomKeyForSelection } from "../officeRoomActions";
import { townQuietText } from "../spatial/quietWork";
import type { SpatialViewProps } from "../spatial/spatialView";
import { IslesMinimap } from "./IslesMinimap";
import { islesMinimap } from "./islesMinimapDrawing";
import { IslesPhoneSummary } from "./IslesPhoneSummary";
import "../town/town.css";
import "../town/townLens.css";
import type { TerminalColors } from "../terminalColor";
import type { useReviewedWork } from "../useReviewedWork";
import type { WorldAsk } from "../worldAsks";
import { useWorldFinderSearch, worldFinder } from "../worldFinder";
import type { WorldObject } from "../worldObject";
import { worldSearchResults, type WorldSearchResult } from "../worldSearch";
import { WorldViewToolbar } from "../WorldViewToolbar";
import { placeFigures } from "./islesActors";
import type { IslesScene } from "./islesModel";
import { type IslesAnchor, IslesOverlay } from "./IslesOverlay";
import { islesBeaches } from "./islesPlaces";
import type { IslesStageHandle } from "./islesStage";
import type { IslesLensId } from "./islesLens";
import {
  ISLES_BUS_DEPOT_KEY,
  type IslesTarget,
  islesWorkOf,
  islesDeliveryTargets,
  islesRiderTargets,
  islesStopTargets,
  islesSeatsAt,
  islesTargets,
} from "./islesTargets";
import { useIslesAim } from "./useIslesAim";
import { useIslesLens } from "./useIslesLens";
import { useIslesDelivery } from "./useIslesDelivery";
import { useIslesBinDrag } from "./useIslesBinDrag";
import { islesPressBus, useIslesBus } from "./useIslesBus";
import { IslesBusTag } from "./IslesBusTag";
import { useIslesMoves } from "./useIslesMoves";
import { useIslesCenter } from "./IslesCenter";
import type { DeskPins } from "../deskPins";
import { islesStopSign, islesStopSpot, islesStopWaiting } from "./islesBus";
import { useWorldBin, worldBinStore } from "../bin/useWorldBin";
import type { OfficeAgent } from "../officeProjectionTypes";
import type { TownLook } from "../spatial/look";
import { IslesCard } from "./IslesCard";
import { PullRequestCard } from "../PullRequestCard";
import { IntegrationsWindow } from "../places/IntegrationsWindow";
import {
  townWarehouseShortSign,
  townWarehouseSignText,
} from "../places/warehouse/model";
import { townPostShort, townPostSpoken } from "../places/post/model";
import { usePostCounts } from "../places/post/usePostCounts";
import { openWorldBin } from "../bin/worldBinEvents";
import { IslesPeekBin } from "./IslesPeekBin";
import { useIslesLevels } from "./useIslesLevels";
import { binnableAgent } from "../bin/putInBin";
import {
  townObservatory,
  townObservatoryShort,
} from "../places/observatory/model";
import { useUsageAnalytics } from "../usage/usageStore";
import type { TownLensView } from "../spatial/lens";
import { useLayoutPreferences } from "../../layoutPreferences";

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

/** A notice the World view shows for a moment, such as a sent answer. */
function useNotice() {
  const [notice, setNotice] = useState("");
  const timer = useRef<ReturnType<typeof clock.setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clock.clearTimeout(timer.current);
    },
    [],
  );
  const show = (text: string) => {
    setNotice(text);
    if (timer.current !== null) clock.clearTimeout(timer.current);
    timer.current = clock.setTimeout(() => setNotice(""), 2_400);
  };
  return { notice, show };
}

/**
 * The World view's interaction (world-view design D11, task 4.3): the
 * targets its labels, list tree and keys reach; pressing an agent opens the
 * same peek as Town, with its Chat, terminal and answers; N steps through
 * Needs you; One search's chosen result flies the camera to it.
 */
/** The bus's middle over the road, in metres, and how near a press lands on it at least, in pixels. */
const BUS_MIDDLE = 0.3;
const BUS_REACH = 12;

/** No lights: the label reads only the windows. */
const NO_LIGHTS: ReadonlyMap<string, number> = new Map();

export function IslesLayer(props: Props) {
  const { stage, office, scene, layout, visible } = props;
  const rooms = props.roomActions;
  const beaches = useMemo(
    () => islesBeaches(layout, scene.bridges),
    [layout, scene.bridges],
  );
  const delivery = useIslesDelivery(stage, layout);
  const [connecting, setConnecting] = useState(false);
  const places = useIslesPlaces(
    stage,
    layout,
    props.world,
    delivery,
    () => setConnecting(true),
    props.now,
  );
  /**
   * Before a flight to the world (a search result, Next): an open place
   * closes, so the camera never leaves one open behind it.
   */
  const leavePlace = () => {
    if (places.controller.state.open) places.controller.stepTo(0);
  };
  usePreviewInside(places);
  // An open place is a window over the world: the Town Master's greeting
  // waits until it closes, as it waits behind any window or sheet.
  useGreetingHold(!!places.controller.state.open);
  // The open place's world part: presses on it never close the place.
  useEffect(() => {
    places.controller.stage = document.querySelector(".isles-overlay");
  });
  const bus = useIslesBus(
    stage,
    layout,
    scene.bridges,
    beaches,
    office,
    props.look,
    visible,
  );
  // A working agent's bubble, as the prototype's desks show it and Town's
  // step bubbles do: its quest's current step from World's desk reads, or
  // else the task its runtime publishes for it.
  const workOf = useMemo(
    () => islesWorkOf(office, props.source, props.deskReads.quests),
    [office, props.source, props.deskReads.quests],
  );
  // An agent's bubble while it works unpinned, and its quest's pennant
  // while it sits at its desk, as Town flies it beside the seat.
  const withWork = useMemo(() => {
    const seated = new Set(
      scene.agents
        .filter((agent) => agent.place.kind === "desk")
        .map((agent) => agent.key),
    );
    return (target: IslesTarget, key: string): IslesTarget => {
      const { quest, ...work } = workOf(key);
      return {
        ...target,
        ...(target.mark ? {} : work),
        ...(quest && seated.has(key) ? { quest } : {}),
      };
    };
  }, [scene, workOf]);
  // Each room's + as Town shows it, by value: Town's actions are new each
  // render, and the targets are rebuilt only when one changes.
  const seatText = JSON.stringify(
    office.rooms.flatMap((room) =>
      rooms?.showCreateSeat(room.key)
        ? [
            [
              room.key,
              {
                enabled: rooms.canCreateSeat(room.key),
                reason: rooms.createSeatReason(room.key),
              },
            ],
          ]
        : [],
    ),
  );
  const seats = useMemo(
    () =>
      new Map<string, { enabled: boolean; reason: string | null }>(
        JSON.parse(seatText),
      ),
    [seatText],
  );
  const post = usePostCounts(props.world);
  // The Observatory's label carries the 5-hour window nearest its limit, as
  // Town's sign reads it (places/observatory/model.ts).
  const usage = useUsageAnalytics("run", "7d");
  const used = useMemo(
    () => townObservatoryShort(townObservatory(usage, NO_LIGHTS, clock.now())),
    [usage],
  );
  const bin = useWorldBin();
  const binned = bin.entries.length + bin.closing.length;
  // An agent's plate carried to the bin (useIslesBinDrag.ts).
  const [carrying, setCarrying] = useState(false);
  const targets = useMemo(() => {
    const byKey = new Map(layout.islands.map((island) => [island.key, island]));
    const shown = scene.agents.filter((agent) => visible.has(agent.island));
    const home = layout.islands.find((island) => island.home)?.key ?? "";
    const sign = townWarehouseSignText(delivery.warehouse);
    const posted = townPostShort(post);
    return [
      ...islesTargets({
        layout,
        scene,
        office,
        beaches,
        figures: placeFigures(shown, byKey, beaches, scene.plots),
        shown: (island) => visible.has(island.key),
        seat: (room) => seats.get(room) ?? null,
      }).map((target) =>
        // The Warehouse's label carries its short sign (ready, failing and
        // waiting; closed, "connect GitHub") when there is room; its name always shows
        // (islesLabels.ts) and its accessible name carries the whole sign.
        target.key === "place:warehouse"
          ? {
              ...target,
              name: `${target.name}: ${sign}`,
              sign: delivery.closed
                ? "connect GitHub"
                : townWarehouseShortSign(delivery.warehouse),
            }
          : // The prototype's red POST board while something is addressed
            // to you: its counts by kind (places/post/model.ts).
            target.key === "place:observatory" && used
            ? { ...target, name: `${target.name}: ${used}`, sign: used }
            : target.key === "place:post-office" && posted
              ? {
                  ...target,
                  name: `${target.name}: ${townPostSpoken(post)}`,
                  text: "POST",
                  sign: posted,
                  look: "post" as const,
                }
              : // The prototype's Bus depot sign: who waits in the bin.
                target.key === ISLES_BUS_DEPOT_KEY && binned
                ? {
                    ...target,
                    name: `${target.name}: ${binned} in the bin`,
                    sign: `${binned} in the bin`,
                  }
                : target.kind === "agent" && target.agent
                  ? withWork(target, target.agent)
                  : target,
      ),
      ...islesDeliveryTargets(
        home,
        delivery.yard,
        delivery.harbour,
        delivery.closed ? sign : null,
      ),
      ...islesRiderTargets(
        bus.riders.map((rider) => ({
          ...rider,
          at: islesStopSpot(rider.stop, rider.slot),
        })),
      ),
      ...islesStopTargets(
        [...bus.route.stops.values()]
          .filter((stop) => visible.has(stop.key))
          .map((stop) => ({ key: stop.key, at: islesStopSign(stop) })),
        islesStopWaiting(bus.riders),
        carrying,
      ),
    ];
  }, [
    carrying,
    layout,
    scene,
    office,
    beaches,
    visible,
    delivery,
    bus.riders,
    bus.route,
    withWork,
    seats,
    post,
    used,
    binned,
  ]);
  const byKey = useMemo(
    () => new Map(targets.map((target) => [target.key, target])),
    [targets],
  );
  const minimap = useMemo(
    () =>
      islesMinimap({
        layout,
        bridges: scene.bridges,
        shown: (island) => visible.has(island.key),
        targets,
        trucks: delivery.yard.trucks,
      }),
    [layout, scene.bridges, visible, targets, delivery.yard.trucks],
  );
  const [focused, setFocused] = useState<string | null>(null);
  const { mobile } = useLayoutPreferences();
  // The rooms the camera was brought to: selected, or the keyboard's.
  const selectedRoom = officeRoomKeyForSelection(
    props.world,
    props.selectedId ?? null,
  );
  const focusedRoom = focused ? (byKey.get(focused)?.plot ?? null) : null;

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
  const labelled = useMemo(
    () =>
      islesSeatsAt(
        lensMarks
          ? targets.map((target) => {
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
          : targets,
        new Set(
          [selectedRoom, focusedRoom, props.previewRoom ?? null].filter(
            (room) => room !== null,
          ),
        ),
      ),
    [targets, lensMarks, selectedRoom, focusedRoom, props.previewRoom],
  );
  const { notice, show } = useNotice();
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
  };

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
      setCard(null);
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

  /* ---------- Delivery cards ---------- */
  const [card, setCard] = useState<{
    target: IslesTarget;
    anchor: IslesAnchor;
  } | null>(null);
  const cardItem =
    card?.target.kind === "truck"
      ? delivery.sources.items.find((item) => item.key === card.target.item)
      : undefined;
  const cardRider =
    card?.target.kind === "rider"
      ? bus.riders.find((rider) => rider.entry.id === card.target.item)
      : undefined;
  // A card whose pull request, project or rider is gone closes.
  useEffect(() => {
    if (card && !cardItem && !cardRider) setCard(null);
  }, [card, cardItem, cardRider]);
  // Escape goes back one level: the panel, then the camera's (owner try 5).
  const panel = peek || card ? () => (setPeek(null), setCard(null)) : null;
  const levels = useIslesLevels({ stage, focused, setFocused, panel });
  const putBack = (id: string) =>
    void worldBinStore()
      .restore(id)
      .then((failed) => show(failed ?? "Put back"));

  /* ---------- Pressing a target ---------- */
  const activate = (target: IslesTarget, anchor: IslesAnchor) => {
    // A room pressed again while its close-up stands (a phone's first
    // press only opens it, port-54).
    const again = focused === target.key;
    setFocused(target.key);
    setCard(null);
    if (target.kind === "agent" && target.agent) {
      setPeek({ key: target.agent, anchor });
      return;
    }
    setPeek(null);
    // A desk no agent sits at opens what Town's opens (spatial/press.ts);
    // a crowded one, with no chooser here, its seated or first pane.
    if (target.kind === "desk" && target.item) {
      const press = townDeskPress(office, target.item);
      if (press.kind === "none")
        return void (press.reason && toast("error", press.reason));
      if (press.kind === "open" && agentByKey.has(press.key))
        return setPeek({ key: press.key, anchor });
      const open = props.onOpenTerminal;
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
    if (target.kind === "truck" || target.kind === "rider") {
      // The camera flies to it and the card stands beside where it lands:
      // the stage's centre.
      levels.enter();
      stage?.focus(target.x, target.z, target.radius * 4);
      const box = overlay()?.getBoundingClientRect();
      setCard({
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
      setConnecting(true);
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
    // An adopted place opens in place; the rest open what Town opens.
    if (target.kind === "place" && target.plot && places.open(target.plot))
      return;
    if (!again) levels.enter();
    if (target.kind === "island") stage?.frameIsland(target.island);
    else if (target.kind === "house")
      stage?.focusHouse(target.x, target.z, target.tower ?? 0);
    else stage?.focus(target.x, target.z, target.radius * 4);
    // A room is selected as Town selects it; World shows its Inspector. On
    // a phone, where the Inspector covers the close-up, the first press
    // shows the open house, its desks named; a second opens the Inspector.
    if (target.kind === "house" && target.plot && (!mobile || again))
      void props.onSelect?.(target.plot);
  };
  const activateRef = useRef(activate);
  activateRef.current = activate;
  // A press means the figure, desk or building it lands on, through any
  // drawn see-through, else the nearest label (useIslesAim.ts).
  const aim = useIslesAim({
    stage,
    layout,
    targets: labelled,
    focused,
    selectedRoom,
    placeOpen: places.controller.state.open !== null,
  });
  const pickRef = useRef(aim.pickAt);
  pickRef.current = aim.pickAt;
  const busOutRef = useRef(bus.busOut);
  busOutRef.current = bus.busOut;
  // An agent's plate dragged onto a stop or the bin goes in the bin, as an
  // agent window's Put in bin does (WorldControlPlane.tsx).
  const [overlayRoot, setOverlayRoot] = useState<HTMLElement | null>(null);
  useIslesBinDrag(
    overlayRoot,
    (label) => {
      const agent = office.roster.find(
        ({ agent }) => agent.key === byKey.get(label)?.agent,
      )?.agent;
      const node = agent && props.source.nodeById.get(agent.nodeId);
      return binnableAgent(node) ? node : null;
    },
    setCarrying,
  );
  useEffect(() => {
    if (!stage) return;
    return stage.onTap((x, y) => {
      // While a place is open the world around it is inert.
      if (places.controller.state.open) return;
      // The bus out on a trip: pressed, it stops (Town's bus). Parked, the
      // Bus depot beside it opens the bin; its places take their presses.
      const at = busOutRef.current();
      const spot = at && stage.project(at.x, BUS_MIDDLE, at.z);
      // Within its length on screen (1.15 m), at least a finger's width.
      const end = at && stage.project(at.x + 0.6, BUS_MIDDLE, at.z);
      const reach = Math.max(
        BUS_REACH,
        spot && end ? Math.hypot(end.x - spot.x, end.y - spot.y) : 0,
      );
      if (spot?.front && Math.hypot(spot.x - x, spot.y - y) < reach)
        return islesPressBus();
      const hit = pickRef.current(x, y);
      if (!hit) {
        setCard(null);
        return setPeek(null);
      }
      const box = (
        document.querySelector(".isles-overlay") as HTMLElement | null
      )?.getBoundingClientRect();
      activateRef.current(hit, {
        x: (box?.left ?? 0) + x,
        y: (box?.top ?? 0) + y,
      });
    });
  }, [stage]);

  /* ---------- Next: the next thing that needs you ---------- */
  const cursor = useRef<TownNextCursor>(null);
  const [status, setStatus] = useState("");
  const statusTimer = useRef<ReturnType<typeof clock.setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (statusTimer.current !== null) clock.clearTimeout(statusTimer.current);
    },
    [],
  );
  const say = (text: string) => {
    setStatus(text);
    if (statusTimer.current !== null) clock.clearTimeout(statusTimer.current);
    statusTimer.current = clock.setTimeout(() => setStatus(""), 2_200);
  };
  const next = (direction: 1 | -1) => {
    // The presented World, as Town's Next: the Hosts filter's hidden
    // islands are left out.
    const order = spatialNextOrder(props.world, props.asks);
    const step = townNextStep(
      order.map((item) => item.key),
      cursor.current,
      direction,
    );
    cursor.current = step;
    if (!step) return say("Nothing needs you");
    const item = order[step.index]!;
    const target = item.leaf ? byKey.get(`agent:${item.leaf.id}`) : undefined;
    if (target) {
      levels.enter();
      setFocused(target.key);
      leavePlace();
      stage?.focus(target.x, target.z, target.radius * 4);
    }
    openNeedsYou(item.key);
    const { preset, platform } = getShortcutSnapshot();
    const key = preset.bindings["town.next"][0];
    say(
      townNextLabel(
        step.index,
        order.length,
        key ? formatShortcut(key, platform) : "",
      ),
    );
  };

  /* ---------- One search ---------- */
  const running = useWorldFinderSearch("world");
  const query = running?.query ?? "";
  const results = useMemo(
    () => (query.trim() ? worldSearchResults(props.world, query) : []),
    [props.world, query],
  );
  const chosen = running?.chosen ?? null;
  const targetOf = (result: WorldSearchResult) => {
    const key =
      result.kind === "terminal"
        ? (officePresentationKey(office, result.id) ?? result.id)
        : result.id;
    return (
      byKey.get(`agent:${key}`) ??
      byKey.get(`house:${key}`) ??
      targets.find(
        (target) => target.kind === "island" && target.text === result.label,
      )
    );
  };
  const goneTo = useRef<number | null>(null);
  useEffect(() => {
    if (!chosen || goneTo.current === chosen.seq) return;
    goneTo.current = chosen.seq;
    const target = targetOf(chosen.result);
    // Nothing to fly to: open it as selecting does, as Town does.
    if (!target) return void props.onSelect?.(chosen.result.nodeId);
    levels.enter();
    setFocused(target.key);
    leavePlace();
    if (target.kind === "island") stage?.frameIsland(target.island);
    else if (target.kind === "house")
      stage?.focusHouse(target.x, target.z, target.tower ?? 0);
    else stage?.focus(target.x, target.z, target.radius * 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen]);
  const toolbar = (
    <WorldViewToolbar
      viewLabel="World"
      query={query}
      resultLabel={
        query.trim()
          ? results.length
            ? `${results.length} ${results.length === 1 ? "match" : "matches"}`
            : "No matches"
          : undefined
      }
      onClear={() => worldFinder.end("world")}
    />
  );

  const leaf = data.leaf;
  return (
    <>
      {props.toolbarPortal ? createPortal(toolbar, props.toolbarPortal) : null}
      <IslesOverlay
        onRoot={setOverlayRoot}
        stage={stage}
        targets={labelled}
        focused={focused}
        hovered={aim.hovered}
        onHover={aim.setHovered}
        hides={aim.behindOpen}
        onFocus={setFocused}
        onActivate={activate}
        onNext={next}
        status={status || notice}
        lens={lens}
        onLens={setLens}
        placeOpen={places.controller.state.open !== null}
        onLeavePlace={() => places.controller.stepTo(0)}
        onMove={(target) => {
          if (!target.agent) return;
          setPeek(null);
          moves.moveAgent(target.agent);
        }}
      >
        <IslesPhoneSummary
          world={props.source}
          asks={props.asks}
          work={props.work}
          islands={props.layout.islands.length}
          placeOpen={places.controller.state.open !== null}
          now={props.now}
          stage={stage}
        />
        <IslesBusTag
          stage={stage}
          bus={bus.busOut}
          aboard={bus.riders.filter((rider) => rider.aboard).length}
          hidden={places.controller.state.open !== null}
        />
        <IslesInPlaceStage controller={places.controller} stage={stage} />
        <IslesInPlaceChrome controller={places.controller} />
        <IslesMinimap
          stage={stage}
          drawing={minimap}
          placeOpen={places.controller.state.open !== null}
          bus={bus.busOut}
        >
          {lensMarks ? <IslesLegend view={lensMarks} /> : null}
          {lens === "pulls" ? (
            <div className="isles-legend" role="note">
              <strong>Pull requests</strong>
              <span>
                The Warehouse holds open pull requests and their checks; the
                harbour, main's checks and what waits to ship.
              </span>
            </div>
          ) : null}
        </IslesMinimap>
        {levels.layers}
        {card && (cardItem || cardRider) ? (
          <div className="town-view-shell isles-peek-layer">
            <IslesCard
              title={card.target.text}
              detail={card.target.detail}
              label={card.target.name}
              anchor={card.anchor}
              onClose={() => setCard(null)}
              fallback={() => overlay() as HTMLElement | null}
            >
              {cardItem ? <PullRequestCard item={cardItem} compact /> : null}
              {cardRider ? (
                <div className="isles-card-actions">
                  <button
                    type="button"
                    onClick={() => putBack(cardRider.entry.id)}
                  >
                    Put back
                  </button>
                </div>
              ) : null}
            </IslesCard>
          </div>
        ) : null}
        {connecting ? (
          <IntegrationsWindow onClose={() => setConnecting(false)} />
        ) : null}
        {peekAgent ? (
          <div className="town-view-shell isles-peek-layer">
            <TownPeek
              key={leaf ? townPaneIdentity(leaf) : peekAgent.key}
              agent={peekAgent}
              where={byKey.get(`agent:${peekAgent.key}`)?.detail ?? ""}
              conversation={data.conversation}
              question={data.question}
              choices={data.choices}
              canReply={data.canReply}
              anchor={peek!.anchor}
              onAnswer={(key) =>
                void sendPeekReply(
                  leaf,
                  peekAgent.displayLabel,
                  key,
                  false,
                  toast,
                )
              }
              deskColor={peekDeskColor(office, props.colors, peekAgent.key)}
              review={data.report.review}
              onReviewed={() =>
                void data.report.markShown(
                  props.work.mark,
                  peekAgent.displayLabel,
                  toast,
                )
              }
              onMove={moves.moveDesk}
              actions={
                <IslesPeekBin
                  leaf={leaf}
                  label={peekAgent.displayLabel}
                  onDone={() => setPeek(null)}
                />
              }
              onChat={() => openChat(peekAgent.key)}
              onTerminal={() => {
                setPeek(null);
                const open = props.onOpenTerminal;
                // Town's rule (SC4): a stale agent never opens, and a
                // finished one's work is marked reviewed.
                if (open)
                  void openPeekTerminal(office, peekAgent, open, (agent) => {
                    const leaf = townLeaf(props.source, agent.nodeId);
                    if (leaf) void props.work.mark(leaf);
                  }).catch(() => undefined);
              }}
              deskMates={townDeskMates(office, peekAgent)}
              onMateTerminal={(key) => {
                setPeek(null);
                const open = props.onOpenTerminal;
                if (open)
                  void openTownDeskMate(office, key, open, (agent) => {
                    const leaf = townLeaf(props.source, agent.nodeId);
                    if (leaf) void props.work.mark(leaf);
                  }).catch(() => undefined);
              }}
              leaf={leaf}
              artefacts={leaf && props.deskReads.artefacts.get(leaf.id)}
              onFiles={
                peekAgent.viewOnly &&
                props.onOpenInspectorView &&
                props.source.nodeById.get(peekAgent.nodeId)?.capabilities.files
                  ? () => {
                      setPeek(null);
                      props.onOpenInspectorView?.(
                        peekAgent.nodeId,
                        "files",
                        true,
                      );
                    }
                  : null
              }
              quiet={
                props.quiet.has(peekAgent.key)
                  ? townQuietText(props.quiet.get(peekAgent.key)!, props.now)
                  : null
              }
              onNext={() => next(1)}
              onClose={() => setPeek(null)}
              onHold={() => undefined}
            />
          </div>
        ) : null}
        {centre.ring}
        <div className="town-view-shell isles-peek-layer">{moves.dialogs}</div>
      </IslesOverlay>
    </>
  );
}

/** Spend's legend: its scale, low to high, and what it measures. */
function IslesLegend({ view }: { view: TownLensView }) {
  return (
    <div className="isles-legend" role="note" aria-label="Spend legend">
      <strong>Spend</strong>
      <ul>
        {view.swatches.map((swatch) => (
          <li key={swatch.label}>
            <span
              className="isles-swatch"
              style={{ background: swatch.color }}
              aria-hidden="true"
            />
            {swatch.label}
          </li>
        ))}
        {view.noData ? (
          <li>
            <span
              className="isles-swatch isles-swatch-no-data"
              aria-hidden="true"
            />
            No data
          </li>
        ) : null}
      </ul>
      {view.note ? <span>{view.note}</span> : null}
    </div>
  );
}

/**
 * The preview scene's open place (`&inside=<id>&level=<n>`,
 * islesPreviewView.ts), opened once it can open, so a parity screen is
 * taken inside it as the prototype's deep link does.
 */
function usePreviewInside(places: ReturnType<typeof useIslesPlaces>) {
  const done = useRef(false);
  const opened = useRef(false);
  useEffect(() => {
    if (done.current) return;
    const inside = islesPreviewInside(globalThis.location?.search ?? "");
    if (!inside) {
      done.current = true;
      return;
    }
    if (!opened.current) {
      if (!places.open(inside.place)) return;
      opened.current = true;
    }
    if (inside.level !== 2) {
      done.current = true;
      return;
    }
    // As the prototype's link does: up its first way up (Apartments' first
    // block), once the place shows one.
    const up = places.controller
      .place(inside.place)
      ?.controls(1, null)
      .find((control) => control.up)?.up;
    if (!up) return;
    done.current = true;
    places.controller.stepTo(2, up.target);
  });
}
