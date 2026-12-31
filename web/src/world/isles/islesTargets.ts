/**
 * What the World view lets you reach (world-view design D2, D11): every
 * island, gate, reception, house (its + and the desks no agent sits at),
 * agent and place, in the keyboard order,
 * with its accessible name (which carries its state), its label text and
 * where its label stands. Pure: the labels, the list tree, keys, Next and
 * One search all read this one list, so they never disagree.
 */

import { islesDeskSolids } from "./islesShapes";
import type { PullRequestBay } from "../../../../shared/worldSources";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import {
  type Quest,
  QUEST_SOURCE_LABELS,
  questCurrentStep,
  questMark,
  questProgressText,
} from "../agentQuests";
import type { OfficeAgent } from "../officeProjectionTypes";
import { townLeaf } from "../spatial/peek/townChat";
import type { WorldObject } from "../worldObject";
import { townStatusText } from "../spatial/peek/TownPeek";
import { ISLES_CIVIC_LABELS } from "../spatial/civicPlaces";
import {
  type ArchipelagoLayout,
  ISLES_BUS_DEPOT,
  type IslandLayout,
} from "../spatial/islands";
import type { PlacedFigure } from "./islesActors";
import { islesLowLabel } from "./islesGeometry";
import type { IslesHarbour } from "./islesHarbour";
import { type IslesYard, ISLES_YARD_TOP, islesTruckWords } from "./islesYard";
import { type RoomMarks, roomMarksShown } from "../spatial/roomMarks";
import type {
  IslesAgent,
  IslesBridge,
  IslesLamp,
  IslesScene,
  IslesWindow,
} from "./islesModel";
import {
  deskSpot,
  islesJoinsLast,
  gateSpot,
  islesRoads,
  HOUSE_HEIGHT,
  houseSize,
  ISLES_FLOOR,
  TOWER_STOREY,
  type IslesBeach,
  ISLES_DESK_HALF,
  receptionSpot,
  TOWER_DEPTH,
  towerHeight,
} from "./islesPlaces";

export type IslesTargetKind =
  | "island"
  | "gate"
  | "reception"
  | "house"
  | "agent"
  | "desk"
  | "seat"
  | "place"
  | "truck"
  | "pier"
  | "rider"
  | "stop"
  /** A program that runs by itself (islesRobots.ts): never an agent, so it carries no `agent`. */
  | "robot";

/** A box in world metres: what a press on the stage lands on (islesSight.ts). */
export type IslesShape = {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  /** The spot it belongs to: it moves as that does (spatial/play/shownAt.ts). */
  at?: { x: number; z: number };
  /** How much smaller it is drawn in a closed office (islesShapes.ts), about `at` on this floor. */
  size?: number;
  floor?: number;
};

/**
 * A figure's box, and its desk's when it sits at one: the desk stands
 * before its chair, away from the street, as the agent faces its screen
 * (islesPlaces.ts `deskSpot`, ISLES_SEAT_FACE).
 */
function bodyShape(
  at: { x: number; y: number; z: number },
  desk: boolean,
  /** Its own stretch of a desk it shares (islesActors.ts `span`). */
  span?: { x0: number; x1: number },
  /** How much smaller it is drawn in a closed office (islesPlaces.ts `deskSpot`). */
  size?: number,
): IslesShape {
  const half = desk ? ISLES_DESK_HALF : 0.3;
  return {
    at: { x: at.x, z: at.z },
    ...(size ? { size, floor: at.y } : {}),
    x0: span?.x0 ?? at.x - half,
    y0: at.y,
    // Seated: its desk's back edge 0.56 m behind the chair, its chair's
    // back 0.13 m in front (islesHouses.ts), clear of the row behind.
    z0: at.z - (desk ? 0.6 : 0.3),
    x1: span?.x1 ?? at.x + half,
    y1: at.y + 1.1,
    z1: at.z + (desk ? 0.25 : 0.3),
  };
}

export type IslesTarget = {
  /** Unique: `<kind>:<island, room, agent or place key>`. */
  key: string;
  kind: IslesTargetKind;
  island: string;
  /** Its accessible name, with its state. */
  name: string;
  /** What its label says. */
  text: string;
  /**
   * What its label adds after its text when there is room (the Warehouse's
   * or the closed quay's sign); dropped before the label is (islesLabels.ts).
   */
  sign?: string;
  /**
   * A truck that wants you, tagged on the road as the prototype's: ready or
   * in your review (pass), or failing (fail).
   */
  tone?: "pass" | "fail";
  /**
   * The Post office's red POST board, while something waits on you; a
   * broken bridge's state over its gap; a bridge being built's over its
   * planks.
   */
  look?: "post" | "broken" | "building";
  /**
   * A bin bus stop's label read from any distance: someone waits there, or
   * an agent's plate is carried to the bin (useIslesCarry.ts), so it is
   * seen and can be dropped on wherever its island stands (port-58).
   */
  beacon?: boolean;
  /** A bin bus stop's: how many wait there, its badge on a phone's overview. */
  count?: number;
  /** Where its label stands, in world metres. */
  x: number;
  y: number;
  z: number;
  /** A building's: where its label stands with every roof off, at its back wall. */
  low?: { y: number; z: number };
  /** How much room it needs around it when the camera flies to it. */
  radius: number;
  /**
   * Which labels stay when they collide or the cap is reached: lower
   * first. An agent's pin (it needs you) outranks every name.
   */
  priority: number;
  /** An agent target's office key (its World node ID). */
  agent?: string;
  /** A house's room key, a place's id, or an agent's, desk's or +'s room. */
  plot?: string;
  /** Where an agent is, as its peek says it; a truck's lane and reason. */
  detail?: string;
  /**
   * A truck's work item key; a pier's repository; a rider's bin entry; a
   * desk's key; a robot's machine or checker.
   */
  item?: string;
  /** A working agent's current step, its bubble over its desk. */
  work?: string;
  /**
   * The bubble's status line and icon, as the prototype's: the quest's
   * progress ("2/5", "Loop ×3") and its source, else its state word and
   * the task its runtime publishes.
   */
  workLine?: string;
  workKind?: "todo" | "plan" | "goal" | "loop" | "task";
  /**
   * A seated agent's quest pennant, as Town's beside its seat
   * (town/townQuestPennant.tsx): a flag in its quest's status colour.
   */
  quest?: Quest["status"];
  /**
   * Which way a desk's bubble leans, as the prototype's: away from the
   * room's middle, so two working neighbours' bubbles stand apart.
   */
  lean?: "left" | "right";
  /**
   * A desk's bubble stands under its plate, not over it: in a tower the
   * floor above stands over the agent's head, and a bubble over the plate
   * would cover the desk's monitor (port-65, O3).
   */
  under?: boolean;
  /** An agent's pin: Town's mark over its head, when it has one. */
  mark?: IslesPinMark;
  /**
   * An island's status under its name, as the prototype's: who is busy and
   * who needs you, from the agents World places there, and its machine's
   * state while it is not ready.
   */
  line?: {
    busy: number;
    needs: number;
    local: boolean;
    /** Its machine's state while not ready; `down` while it is offline. */
    state?: string;
    down?: boolean;
  };
  /** An island's middle, its land drawn round it `radius` out. */
  middle?: { x: number; z: number };
  /** An island's runtimes, as its bridge's lanes publish them. */
  runtimes?: { kind: string; lamp: IslesLamp }[];
  /** A room's house: Herdr's focused pane is in it. */
  focus?: true;
  /**
   * A room's desks' windows its label shows, in the prototype's dots: as
   * the Room labels setting chooses (spatial/roomMarks.ts).
   */
  dots?: IslesWindow[];
  /** A room's desks, however many its label shows. */
  desks?: number;
  /**
   * A room's number as Herdr numbers its workspace (the World snapshot's),
   * on its plate: the order its houses stand in (owner try 4, step 10).
   */
  number?: number;
  /** A room's apartment block's height: the camera sees it from the front. */
  tower?: number;
  /** An agent's figure (and its desk), a desk or a robot: where a press lands. */
  shape?: IslesShape;
  /** The parts of its box a desk and its sitter fill, for a press to land on. */
  solids?: readonly IslesShape[];
};

/**
 * The marks that raise a pin: an agent needs you, asks, is out of fuel or
 * finished; and, as the prototype's chips, an agent with no signal or on an
 * offline machine, and an idle one.
 */
export type IslesPinMark =
  "blocked" | "ask" | "fuel" | "done" | "stale" | "idle";

/** The pins that only show who is where; an attention pin outranks them. */
export const CALM_PINS: ReadonlySet<IslesPinMark> = new Set(["stale", "idle"]);

/**
 * An agent's pin: its attention mark, else the Town master's star, else no
 * signal or an offline machine, else idle.
 * @internal exported for its test
 */
export function islesPinMark(agent: IslesAgent): IslesPinMark | null {
  const mark = agent.mark;
  if (mark && mark !== "unknown" && mark !== "quiet") return mark;
  if (agent.grey || mark === "unknown") return "stale";
  if (agent.status === "idle") return "idle";
  return null;
}

/** A bridge's state over its gap or planks: after the agents' pins, before every name. */
const BRIDGE_STATE = 0.5;

const PRIORITY: Record<IslesTargetKind, number> = {
  agent: 0,
  // Named close up, with the agents at their desks.
  desk: 5.5,
  // After the desks: a desk's plate stays on its desk (owner try 4).
  seat: 5.6,
  island: 1,
  // Places are always named at island distance, before a house's label.
  place: 2,
  gate: 3,
  reception: 4,
  house: 5,
  pier: 5,
  truck: 6,
  rider: 6,
  // A stop is named as its island's gate is.
  stop: 3,
  // Its look tells it from an agent; its name comes last, close up.
  robot: 6,
};

/**
 * @internal Exported for its test.
 * A working agent's bubble, as the prototype's: its quest's step under the
 * quest's icon, with the quest's progress as Town's pennant words it; else
 * the task its runtime publishes, with its state word. Nothing while it is
 * not working or has nothing to say.
 */
export function islesWork(
  agent: OfficeAgent,
  quest: Quest | undefined,
): Pick<IslesTarget, "work" | "workLine" | "workKind"> {
  if (agent.semanticStatus !== "working") return {};
  if (quest) {
    const progress = questProgressText(quest);
    const source = QUEST_SOURCE_LABELS[quest.source].toLowerCase();
    return {
      work: questCurrentStep(quest)?.text ?? quest.title,
      workLine:
        progress.toLowerCase() === source ? source : `${source} · ${progress}`,
      workKind: quest.source,
    };
  }
  return agent.taskSummary
    ? {
        work: agent.taskSummary,
        workLine: townStatusText(agent).toLowerCase(),
        workKind: "task",
      }
    : {};
}

/**
 * Each working agent's bubble by its key, as Town's step bubbles read it:
 * its quest's current step from World's desk reads, or else the task its
 * runtime publishes. Shared by the bubbles and the desks' screens.
 */
export function islesWorkOf(
  office: HerdrOfficeProjection,
  source: WorldObject,
  quests: ReadonlyMap<string, Quest>,
) {
  const agents = new Map(office.roster.map(({ agent }) => [agent.key, agent]));
  return (
    key: string,
  ): Pick<IslesTarget, "work" | "workLine" | "workKind" | "quest"> => {
    const agent = agents.get(key);
    if (!agent) return {};
    const leaf = townLeaf(source, agent.nodeId);
    const quest = leaf ? quests.get(leaf.id) : undefined;
    // Its quest's pennant whatever it does, as Town flies it (questMark).
    const pennant = quest ? { quest: questMark(quest).status } : {};
    if (agent.semanticStatus !== "working") return pennant;
    return { ...islesWork(agent, quest), ...pennant };
  };
}

/** The Bus depot's label, which opens the bin. */
export const ISLES_BUS_DEPOT_KEY = "place:bus-depot";

/** The trucks tagged on the road: the bays that want you. */
const TRUCK_TONES: Partial<Record<PullRequestBay, "pass" | "fail">> = {
  ready: "pass",
  your_review: "pass",
  failing: "fail",
};

/** The island's label: on its front beach (+z, where the camera starts). */
const ISLAND_LABEL_OUT = 0.86;
const ISLAND_LABEL_HEIGHT = 1.4;

/** An agent's mark as words; null when its pin is not shown. */
const MARK_WORDS: Record<string, string> = {
  blocked: "waiting for you",
  ask: "asking you",
  fuel: "out of fuel",
  done: "finished",
};

const GATE_WORDS: Record<IslesBridge["gate"], string> = {
  open: "open",
  half: "half open",
  closed: "closed",
  empty: "no runtime",
  unknown: "unknown",
};

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * The targets of the islands `shown` keeps (the Hosts filter), in the
 * keyboard order: islands, home first; within an island its gate,
 * reception, houses and agents; then the places.
 */
export function islesTargets(input: {
  layout: ArchipelagoLayout;
  scene: IslesScene;
  office: HerdrOfficeProjection;
  beaches: ReadonlyMap<string, IslesBeach>;
  figures: readonly PlacedFigure[];
  shown(island: IslandLayout): boolean;
  /**
   * A room's + (Town's, town/townRoomActions.ts): null where Town shows
   * none, else whether it can start a seat now and why not.
   */
  seat?(roomKey: string): { enabled: boolean; reason: string | null } | null;
  /** What a room's label shows of its desks (the Room labels setting); every desk if not given. */
  roomMarks?: RoomMarks;
}): IslesTarget[] {
  const { layout, scene, office } = input;
  const roomName = new Map(
    office.rooms.map((room) => [room.key, room.displayLabel]),
  );
  const roomOf = new Map(office.rooms.map((room) => [room.key, room]));
  const agentOf = new Map(office.roster.map(({ agent }) => [agent.key, agent]));
  const bridgeOf = new Map(scene.bridges.map((b) => [b.island, b]));
  // Each bridge's deck, for the state on a broken one's gap.
  const deckOf = new Map(
    islesRoads(layout, scene.bridges, () => true).map((road) => [
      road.bridge.island,
      road,
    ]),
  );
  const figuresOf = new Map<string, PlacedFigure[]>();
  for (const figure of input.figures) {
    const list = figuresOf.get(figure.agent.island) ?? [];
    list.push(figure);
    figuresOf.set(figure.agent.island, list);
  }
  const islands: IslesTarget[] = [];
  const places: IslesTarget[] = [];
  const ordered = [...layout.islands].sort(
    (a, b) => Number(b.home) - Number(a.home) || a.slot - b.slot,
  );
  for (const island of ordered) {
    const shown = input.shown(island);
    // The home island always shows its places (D5), whatever the filter.
    if (island.home)
      for (const plot of island.plots)
        if (plot.kind === "civic") {
          const label =
            ISLES_CIVIC_LABELS[plot.key as keyof typeof ISLES_CIVIC_LABELS] ??
            plot.key;
          places.push({
            key: `place:${plot.key}`,
            kind: "place",
            island: island.key,
            name: label,
            text: label,
            x: island.x + plot.x,
            y: HOUSE_HEIGHT + 2.4,
            z: island.z + plot.z,
            ...(plot.key === "town-centre"
              ? {}
              : {
                  low: islesLowLabel(island.z + plot.z, plot),
                }),
            radius: 6,
            priority: PRIORITY.place,
            plot: plot.key,
          });
        }
    // The prototype names the Bus depot too; it opens the bin, as the bus
    // does.
    if (island.home)
      places.push({
        key: ISLES_BUS_DEPOT_KEY,
        kind: "place",
        island: island.key,
        name: "Bus depot: open the bin",
        text: "Bus depot",
        x: island.x + ISLES_BUS_DEPOT.x,
        y: HOUSE_HEIGHT + 2.4,
        z: island.z + ISLES_BUS_DEPOT.z,
        low: {
          y: ISLES_FLOOR,
          z: island.z + ISLES_BUS_DEPOT.z - ISLES_BUS_DEPOT.d / 2 + 0.3,
        },
        radius: 5,
        priority: PRIORITY.place,
      });
    if (!shown) continue;
    const rooms = island.plots.filter((plot) => plot.kind !== "civic");
    const figures = figuresOf.get(island.key) ?? [];
    const reception = scene.receptions.get(island.key);
    const waiting = (reception?.queued ?? 0) + (reception?.overflow ?? 0);
    const bridge = bridgeOf.get(island.key);
    const grey = scene.greyIslands.has(island.key);
    const state = [
      plural(rooms.length, "room"),
      plural(figures.length, "agent"),
      ...(waiting ? [`${waiting} waiting`] : []),
      ...(bridge ? [`gate ${GATE_WORDS[bridge.gate]}`] : []),
      ...(grey ? ["offline, last known state"] : []),
    ].join(", ");
    // World's published figures for the island's connections (O-1).
    const counts = scene.counts.get(island.key) ?? { busy: 0, needs: 0 };
    islands.push({
      key: `island:${island.key}`,
      kind: "island",
      island: island.key,
      name: `${island.label}: ${state}`,
      text: island.label,
      line: {
        busy: counts.busy,
        needs: counts.needs,
        local: island.home,
        ...(grey
          ? { state: "offline", down: true }
          : bridge && bridge.gate !== "open"
            ? { state: bridge.gateText }
            : {}),
      },
      ...(bridge?.lanes.length
        ? {
            runtimes: bridge.lanes.map((lane) => ({
              kind: lane.kind,
              lamp: lane.lamp,
            })),
          }
        : {}),
      // On the front beach, as the prototype names its islands, so it never
      // covers the plot at the island's middle.
      x: island.x,
      y: ISLAND_LABEL_HEIGHT,
      z: island.z + island.radius * ISLAND_LABEL_OUT,
      middle: { x: island.x, z: island.z },
      radius: island.radius,
      priority: PRIORITY.island,
    });
    const beach = input.beaches.get(island.key);
    if (bridge && beach) {
      const at = gateSpot(beach);
      const lanes = bridge.lanes
        .map((lane) => `${lane.kind} ${lane.state}`)
        .join(", ");
      islands.push({
        key: `gate:${island.key}`,
        kind: "gate",
        island: island.key,
        name: `Gate of ${island.label}: ${bridge.gateText}${lanes ? ` (${lanes})` : ""}`,
        // As the prototype's gatehouse: "<island> connection", its state
        // the label's sign.
        text: `${island.label.charAt(0).toUpperCase()}${island.label.slice(1)} connection`,
        sign: bridge.gateText,
        x: island.x + at.x,
        y: at.y + 2.2,
        z: island.z + at.z,
        radius: 5,
        priority: PRIORITY.gate,
      });
    }
    // A broken bridge carries its state on its gap (owner try 4), and one
    // being built (World still reading its reach) on its planks (port-56);
    // pressed, it goes there as the gate does.
    const deck = deckOf.get(island.key);
    if (bridge && bridge.span !== "whole" && deck)
      islands.push({
        key: `gap:${island.key}`,
        kind: "gate",
        island: island.key,
        name:
          bridge.span === "broken"
            ? `Bridge to ${island.label} broken: ${bridge.spanText}`
            : `Bridge to ${island.label} being built: ${bridge.spanText}`,
        text: bridge.spanText,
        look: bridge.span,
        x: (deck.start.x + deck.end.x) / 2,
        y: 1.4,
        z: (deck.start.z + deck.end.z) / 2,
        radius: 5,
        // Before the islands' names: a phone's overview still reads which
        // bridge is down (port-56).
        priority: BRIDGE_STATE,
      });
    if (beach && (island.group !== null || island.home)) {
      const at = receptionSpot(beach);
      islands.push({
        key: `reception:${island.key}`,
        kind: "reception",
        island: island.key,
        name: `Reception of ${island.label}: ${waiting ? `${waiting} waiting` : "nobody waiting"}`,
        text: waiting ? `${waiting} waiting` : "Reception",
        x: island.x + at.x,
        y: at.y + 2.4,
        z: island.z + at.z,
        radius: 5,
        priority: PRIORITY.reception,
      });
    }
    for (const plot of rooms) {
      const look = scene.plots.get(plot.key);
      const name = roomName.get(plot.key) ?? plot.key;
      const lit = look?.windows.filter(Boolean).length ?? 0;
      const desks = look?.windows.length ?? 0;
      const number = roomOf.get(plot.key)?.order;
      islands.push({
        key: `house:${plot.key}`,
        kind: "house",
        island: island.key,
        name: `${name}${number === undefined ? "" : `, room ${number}`}: ${plural(desks, "desk")}, ${lit} lit${look?.grey ? ", offline" : ""}`,
        text: name,
        ...(number === undefined ? {} : { number }),
        // Just over its roof's ridge, as the prototype's plates stand.
        x: island.x + plot.x,
        y:
          ISLES_FLOOR +
          (plot.kind === "tower"
            ? plot.floors * TOWER_STOREY + 1.2
            : HOUSE_HEIGHT + 1.3),
        z: island.z + plot.z,
        low: islesLowLabel(island.z + plot.z, plot),
        radius: 4,
        priority: PRIORITY.house,
        plot: plot.key,
        ...(desks ? { desks } : {}),
        ...(look?.windows.length &&
        roomMarksShown(look.windows, input.roomMarks ?? "all").length
          ? { dots: roomMarksShown(look.windows, input.roomMarks ?? "all") }
          : {}),
        ...(plot.kind === "tower" ? { tower: towerHeight(plot) } : {}),
        ...(roomOf
          .get(plot.key)
          ?.desks.some((desk) => desk.paneDevices.some((pane) => pane.focused))
          ? { focus: true as const }
          : {}),
      });
      const room = roomOf.get(plot.key);
      if (!room || look?.grey) continue;
      // Its + by the door, as Town's seat +: a new agent or terminal here.
      const seat = input.seat?.(plot.key);
      if (seat) {
        const front =
          plot.kind === "tower" ? TOWER_DEPTH / 2 : houseSize(plot).d / 2;
        islands.push({
          key: `seat:${plot.key}`,
          kind: "seat",
          island: island.key,
          name: `New agent or terminal in ${name}${seat.enabled || !seat.reason ? "" : `: ${seat.reason}`}`,
          text: "+ New",
          // On the ground before the door, under the ground floor's desks.
          x: island.x + plot.x,
          y: ISLES_FLOOR + 0.05,
          z: island.z + plot.z + front + 1.2,
          radius: 3,
          priority: PRIORITY.seat,
          plot: plot.key,
        });
      }
      // The desks no agent sits at (a plain shell, an empty tab, an agent
      // away at reception or in the lounge): each named as Town names it
      // and opening what Town's desk opens (spatial/press.ts).
      const seated = new Set(
        scene.agents
          .filter(
            (agent) => agent.plot === plot.key && agent.place.kind === "desk",
          )
          .map((agent) => agent.desk),
      );
      // A tab of several terminals is one desk, named once: under its
      // panes' joined desk tops (port-55), else at its first one's desk.
      const units = look?.units ?? [];
      const tabs = units.map((unit) => unit.desk);
      room.desks.forEach((desk, index) => {
        const first = units.findIndex((unit) => unit.desk === index);
        if (seated.has(index) || desk.stale || first < 0) return;
        let last = first;
        while (islesJoinsLast(plot, tabs, last + 1)) last++;
        const head = deskSpot(plot, first, tabs);
        const one = head.seat;
        const end = deskSpot(plot, last, tabs).seat;
        // A tower tab's desk its panes share (port-66): at its middle.
        const spot = { ...one, x: head.desk?.x ?? (one.x + end.x) / 2 };
        const shape = bodyShape(
          { x: island.x + spot.x, y: spot.y, z: island.z + spot.z },
          true,
          undefined,
          head.size,
        );
        islands.push({
          key: `desk:${desk.key}`,
          kind: "desk",
          island: island.key,
          name: `Desk ${desk.displayLabel} in ${name}: opens its terminal`,
          text: desk.displayLabel,
          // At the desk, before its chair, as an agent's name plate.
          x: island.x + spot.x,
          y: spot.y + 0.15,
          z: island.z + spot.z + Math.sin(spot.face) * 0.39 * (head.size ?? 1),
          radius: 3,
          priority: PRIORITY.desk,
          plot: plot.key,
          item: desk.key,
          shape,
          solids: islesDeskSolids(shape, false),
        });
      });
    }
    for (const figure of figures) {
      const agent = agentOf.get(figure.agent.key);
      if (!agent) continue;
      const pin = islesPinMark(figure.agent);
      // A calm pin's agent reads its status, as an unpinned one does.
      const mark = pin && !CALM_PINS.has(pin) ? MARK_WORDS[pin] : null;
      const where =
        figure.agent.place.kind === "queue"
          ? "at reception"
          : figure.agent.place.kind === "lounge"
            ? "in the lounge"
            : `in ${roomName.get(figure.agent.plot) ?? "its room"}`;
      const home = island.plots.find((one) => one.key === figure.agent.plot);
      const lean =
        figure.agent.place.kind === "desk" && home
          ? figure.spot.x < island.x + home.x
            ? "left"
            : "right"
          : undefined;
      const sits = figure.agent.place.kind === "desk";
      const shape = bodyShape(figure.spot, sits, figure.span, figure.size);
      islands.push({
        key: `agent:${figure.agent.key}`,
        kind: "agent",
        island: island.key,
        name: `${agent.displayLabel}, ${mark ?? townStatusText(agent)}, ${where}`,
        text: agent.displayLabel,
        x: figure.spot.x,
        // A pin over its head; a name plate at its feet, as the prototype's
        // desk names. In a tower the floor above stands over its head, so
        // its pin stands at its desk, as its floor's name plates do.
        y: figure.spot.y + (pin && !figure.enclosed ? 2.1 : 0.15),
        z: figure.spot.z,
        radius: 3,
        // An agent that needs you raises a pin over its head; the rest are
        // named close up, after the houses, as the prototype's desks are.
        // The calm pins (CALM_PINS) after the islands' and places' names.
        priority: pin
          ? CALM_PINS.has(pin)
            ? PRIORITY.place + 0.5
            : PRIORITY.agent
          : PRIORITY.house + 0.5,
        agent: figure.agent.key,
        plot: figure.agent.plot,
        detail: where,
        ...(pin ? { mark: pin } : {}),
        ...(lean ? { lean } : {}),
        ...(lean && figure.enclosed ? { under: true } : {}),
        shape,
        ...(sits ? { solids: islesDeskSolids(shape, true) } : {}),
      });
    }
  }
  return [...islands, ...places];
}

/**
 * The Warehouse yard's trucks and the harbour's piers, after the places in
 * the keyboard order (D11): every open pull request, a folded one too, and
 * every pier. A truck's label shows only while it has the keyboard's focus.
 * With GitHub closed the quay stands empty: its name carries `closed`, the
 * Warehouse's sign ("Closed · connect GitHub in Integrations"), and its
 * label the short "connect GitHub".
 */
export function islesDeliveryTargets(
  home: string,
  yard: IslesYard,
  harbour: IslesHarbour | null,
  closed: string | null = null,
): IslesTarget[] {
  const trucks = yard.trucks.map((truck): IslesTarget => {
    const words = islesTruckWords(truck);
    const tone = truck.unknown ? undefined : TRUCK_TONES[truck.bay];
    return {
      key: `truck:${truck.key}`,
      kind: "truck",
      island: home,
      name: `${words.name}, ${words.detail}`,
      // A tagged truck reads its number, "#12", from the island's distance.
      text: tone ? `#${truck.ref.split("#").pop()}` : words.name,
      ...(tone ? { tone } : {}),
      x: truck.x,
      y: ISLES_YARD_TOP + 0.5,
      z: truck.z,
      // The camera comes close: a truck is half a metre long.
      radius: 0.8,
      // A tag after the calm pins; the rest only close up, last.
      priority: tone ? PRIORITY.place + 0.6 : Number.POSITIVE_INFINITY,
      detail: words.detail,
      item: truck.key,
    };
  });
  const piers = (harbour?.piers ?? []).map(
    (pier): IslesTarget => ({
      key: `pier:${pier.repo}`,
      kind: "pier",
      island: home,
      name: `${pier.name} pier: ${pier.detail}`,
      text: pier.name,
      x: pier.head.x,
      y: 2.6,
      z: pier.head.z,
      radius: 1.4,
      priority: PRIORITY.pier,
      detail: pier.detail,
      item: pier.repo,
    }),
  );
  // The harbour itself opens in place at its notice wall (the Shipyard).
  const shipyard: IslesTarget[] = harbour
    ? [
        {
          key: "place:shipyard",
          kind: "place",
          island: home,
          name: closed
            ? `Shipyard: ${closed}`
            : `Shipyard: ${harbour.piers.length + harbour.more} ${
                harbour.piers.length + harbour.more === 1
                  ? "project"
                  : "projects"
              }`,
          text: "Shipyard",
          // Short, so where to go stays readable on the label; open, the
          // prototype's yard line: its piers and what waits to ship.
          sign: closed
            ? "connect GitHub"
            : `${plural(harbour.piers.length + harbour.more, "pier")} · ${
                harbour.waiting
              } waiting to ship`,
          x: harbour.root.x,
          y: 2.4,
          z: harbour.root.z,
          radius: 3,
          priority: PRIORITY.place,
          plot: "shipyard",
        },
      ]
    : [];
  return [...trucks, ...shipyard, ...piers];
}

/**
 * Those in the bin at the stops (task 5.3), after the islands' own
 * targets: each by its name, waiting at its island's stop or riding the
 * bus once it is aboard (useIslesBus.ts). One folded into a stop's "+N"
 * stands where the last shown one does.
 */
export function islesRiderTargets(
  riders: readonly {
    entry: { id: string; label: string };
    aboard: boolean;
    agent: { key: string; displayLabel: string };
    stop: { island: { key: string } };
    at: { x: number; z: number };
  }[],
): IslesTarget[] {
  return riders.map(({ entry, aboard, agent, stop, at }) => {
    const label = agent.displayLabel || entry.label;
    const detail = aboard
      ? "in the bin, riding the bus"
      : "in the bin, waiting at the stop";
    return {
      key: `rider:${entry.id}`,
      kind: "rider",
      island: stop.island.key,
      name: `${label}, ${detail}`,
      text: label,
      x: at.x,
      // Above its head: a rider stands 0.71 m tall.
      y: 1.3,
      z: at.z,
      radius: 0.8,
      priority: Number.POSITIVE_INFINITY,
      agent: agent.key,
      detail,
      item: entry.id,
    };
  });
}

/**
 * Each shown island's bin bus stops (islesBus.ts): its label
 * says what it is and how many wait there, and a press opens the bin, as a
 * Town stop does; the bin's tray and chip carry its live clock.
 */
export function islesStopTargets(
  stops: readonly {
    key: string;
    at: { x: number; z: number };
    /** A street's stop (islesCornerStops.ts): its island; its plate shown only while someone waits there or an agent is carried. */
    corner?: { island: string };
  }[],
  waiting: ReadonlyMap<string, number>,
  carrying = false,
): IslesTarget[] {
  return stops.map(({ key, at, corner }) => {
    const count = waiting.get(key) ?? 0;
    return {
      ...(count || carrying ? { beacon: true } : {}),
      ...(count ? { count } : {}),
      key: `stop:${key}`,
      kind: "stop",
      island: corner?.island ?? key,
      name: count
        ? `Bin bus stop, ${count} waiting: open the bin, or drop an agent here`
        : "Bin bus stop: open the bin, or drop an agent here",
      text: count ? `Bin bus stop · ${count} waiting` : "Bin bus stop",
      x: at.x,
      // Over its sign (1.25 m).
      y: 1.8,
      z: at.z,
      // The sign and its line of those waiting.
      radius: corner ? 1 : 2.5,
      // A street's plate only while someone waits there or it is a place
      // to drop an agent, so the map is not strewn with them.
      priority:
        corner && !carrying && !count
          ? Number.POSITIVE_INFINITY
          : PRIORITY.stop,
    };
  });
}

/** Which target a press means when several are within reach. */
const PICK_ORDER: Record<IslesTargetKind, number> = {
  agent: 0,
  desk: 0,
  seat: 0,
  gate: 1,
  reception: 1,
  house: 2,
  place: 2,
  pier: 2,
  truck: 0,
  rider: 0,
  robot: 0,
  stop: 1,
  island: 3,
};

/** How near a press must land to a target's label anchor, in CSS pixels. */
const REACH: Record<IslesTargetKind, number> = {
  agent: 26,
  desk: 26,
  seat: 26,
  gate: 26,
  reception: 26,
  house: 34,
  place: 40,
  pier: 34,
  truck: 18,
  robot: 18,
  rider: 22,
  stop: 26,
  island: 56,
};

/** Screen radius used when a press resolves to a target's projected anchor. */
export function islesTargetReach(kind: IslesTargetKind) {
  return REACH[kind];
}

/**
 * A room's + shows only on the rooms the camera was brought to (`rooms`:
 * pressed, selected or the keyboard's): close up, the houses behind would
 * show theirs through its walls. The rest keep only their list entries.
 */
export function islesSeatsAt(
  targets: readonly IslesTarget[],
  rooms: ReadonlySet<string>,
): IslesTarget[] {
  return targets.map((target) =>
    target.kind === "seat" && !(target.plot && rooms.has(target.plot))
      ? { ...target, priority: Number.POSITIVE_INFINITY }
      : target,
  );
}

/**
 * The target a press at (x, y) on the stage means: the nearest within its
 * reach, agents before houses before islands. A desk and a room's + are
 * pressed only where their labels read (`reads`, islesLabels.ts), and
 * never while they have no label (islesSeatsAt): a press there means their
 * house.
 */
export function islesPick(
  targets: readonly IslesTarget[],
  project: (target: IslesTarget) => { x: number; y: number; front: boolean },
  x: number,
  y: number,
  reads: (target: IslesTarget) => boolean = () => true,
): IslesTarget | null {
  let best: { target: IslesTarget; score: number } | null = null;
  for (const target of targets) {
    if (
      (target.kind === "desk" || target.kind === "seat") &&
      (!Number.isFinite(target.priority) || !reads(target))
    )
      continue;
    const spot = project(target);
    if (!spot.front) continue;
    const distance = Math.hypot(spot.x - x, spot.y - y);
    if (distance > islesTargetReach(target.kind)) continue;
    // Each kind ranks ahead of the next at any distance within reach.
    const score = PICK_ORDER[target.kind] * 1000 + distance;
    if (!best || score < best.score) best = { target, score };
  }
  return best?.target ?? null;
}
