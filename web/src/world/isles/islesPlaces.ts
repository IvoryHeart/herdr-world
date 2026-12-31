import { RECEPTION_QUEUE_SLOTS } from "../spatial/agentPlaces";
import { islandCoast, islesHash } from "../spatial/islandCoast";
import {
  houseSize,
  ISLES_HARBOUR_ANGLE,
  islesDeskGrid,
  islandGroundRects,
  ISLES_FLOOR_DESKS,
  islesTowerCells,
} from "../spatial/islands";
import {
  type OfficeCell,
  type OfficePlan,
  officePlan,
} from "../spatial/campus";

export { houseSize };
import type {
  ArchipelagoLayout,
  IslandBridge,
  IslandLayout,
  IslandPlot,
} from "../spatial/islands";

/**
 * Where things stand on an island, in metres from its centre (world-view
 * design D3, D4, D8): desks in houses and offices, their windows, the
 * reception pavilion by the bridge gate with its queue, the lounge's beach
 * benches, and each bridge's ends. Pure, so tests read the same positions
 * the stage draws; no three.js here.
 *
 * The beach is a band about a metre wide inside the shore. The reception,
 * its queue and the lounge stand on it, so they never collide with a plot.
 */

/** The grass top's height above the sea. */
export const ISLES_GROUND = 0.9;
/** The beach's top. */
export const ISLES_BEACH = 0.5;
/** A plot's pad top, where house floors stand. */
export const ISLES_FLOOR = ISLES_GROUND + 0.14;

/** A house's walls' height (the prototype's 2.25 at half scale). */
export const HOUSE_HEIGHT = 1.125;
/**
 * An office, a room too big for a house: one floor, however many its desks.
 * Closed it is this small building with a chimney a row of desks; opened in
 * place its floor unfolds to Town's rows (spatial/campus.ts officePlan).
 */
export const TOWER_WIDTH = 3.8;
export const TOWER_DEPTH = 2.9;
export const TOWER_STOREY = 1.175;

/** A closed room's walls: a house's or an office's, in metres. */
export const islesRoomSize = (plot: IslandPlot) =>
  plot.kind === "tower" ? { w: TOWER_WIDTH, d: TOWER_DEPTH } : houseSize(plot);

/** An office's height to its eaves, 0 for a house. */
export const towerHeight = (plot: Pick<IslandPlot, "kind">) =>
  plot.kind === "tower" ? ISLES_FLOOR + TOWER_STOREY : 0;

export { islesHash };

const shores = new WeakMap<IslandLayout, (angle: number) => number>();

/**
 * The island's shore (spatial/islandCoast.ts), as the layout spaces islands
 * by it: how far the shore stands from `island.radius` at an angle, the same
 * for every layer: the land, the beach, the sea's shallows and the bridges'
 * ends.
 */
export function shoreWobble(island: IslandLayout) {
  const known = shores.get(island);
  if (known) return known;
  const coast = islandCoast(
    island.key,
    islandGroundRects(island),
    island.radius,
  );
  const shore = (angle: number) => coast(angle) - island.radius;
  shores.set(island, shore);
  return shore;
}

/** A point on an island, facing `face` radians (0 = +x, counter-clockwise from above). */
export type IslesSpot = { x: number; y: number; z: number; face: number };

/** A point on the beach band at `angle`, facing out to sea. */
function beach(island: IslandLayout, angle: number, inset = 0.55): IslesSpot {
  const shore = shoreWobble(island);
  const r = island.radius + shore(angle) - inset;
  // Facing straight out across the coast, not along the radius: a squarish
  // coast turns its corners faster than a circle.
  const step = 0.01;
  const slope = (shore(angle + step) - shore(angle - step)) / (2 * step);
  return {
    x: Math.cos(angle) * r,
    y: ISLES_BEACH,
    z: Math.sin(angle) * r,
    face: angle - Math.atan2(slope, island.radius + shore(angle)),
  };
}

/** The angle a point on an island faces from its centre. */
const angleOf = (x: number, z: number) => Math.atan2(z, x);

/** Half a desk's width that a press on its agents covers, in metres. */
export const ISLES_DESK_HALF = 0.45;

/**
 * @internal Exported for the desk tests.
 * Where an agent sits at its desk: its back to the street (+z) and its
 * desk 0.39 m in front of it, so its screen faces the street and the camera
 * looks over its shoulder at it (owner try 4).
 */
export const ISLES_SEAT_FACE = -Math.PI / 2;
const SEAT_TO_DESK = 0.39;

/** A desk's monitor's width, in metres (islesHouses.ts, islesActors.ts). */
const MONITOR = 0.6;

/**
 * Whether drawn desk `unit` continues the one before it: its tab's next
 * pane on the same row (islesDeskGrid gives a house's tab of two or three
 * a row of its own, port-58), so they stand side by side as one desk, one
 * plate under all (port-55). An office's tab is one desk already, its panes
 * its monitors (port-66). `tabs` is each drawn desk's tab.
 */
export function islesJoinsLast(
  plot: Pick<IslandPlot, "kind" | "cells">,
  tabs: readonly number[],
  unit: number,
): boolean {
  if (unit < 1 || tabs[unit] !== tabs[unit - 1] || plot.kind === "tower")
    return false;
  return islesDeskGrid(tabs)[unit]?.row === islesDeskGrid(tabs)[unit - 1]?.row;
}

const plans = new WeakMap<object, OfficePlan>();

/**
 * A room's floor as it opens in place: Town's rows of it (its cells), else
 * its desks four to a row in tab order.
 */
export function islesOfficePlan(
  plot: Pick<IslandPlot, "kind" | "cells" | "desks">,
): OfficePlan {
  const held = plot.cells ?? plot;
  let plan = plans.get(held);
  if (!plan) {
    const cells =
      plot.cells ??
      islesTowerCells(
        Array.from({ length: Math.max(1, plot.desks ?? 1) }, (_, n) => n),
        [],
      ).cells;
    // A house draws its panes' monitors whole; its opened floor does too.
    plan = officePlan(cells, plot.kind === "house" ? cells.length : undefined);
    plans.set(held, plan);
  }
  return plan;
}

/** A closed office's walls and a hand's breadth inside them, in metres. */
const OFFICE_INSET = 0.1;
/** A desk with its chair from front to back, and air beside it, in metres. */
const DESK_DEEP = 0.8;
const DESK_AIR = 0.06;

/**
 * How an open office's floor goes into its closed walls: how much nearer its
 * desks stand each way, and how much smaller they and their agents are drawn
 * there so none overlaps (whole, until a room has many rows).
 */
function officeInside({ floor, pitch, seats }: OfficePlan) {
  const x = (TOWER_WIDTH - 2 * OFFICE_INSET) / floor.w;
  const z = (TOWER_DEPTH - 2 * OFFICE_INSET) / floor.d;
  const widest = Math.max(...seats.map(({ desk }) => desk.width));
  const size = Math.min(
    1,
    (pitch.x * x) / (widest + DESK_AIR),
    (pitch.z * z) / DESK_DEEP,
  );
  return { x, z, size };
}

/** The office's windows round its walls, one a desk: the front row's on the front, the others' on the sides, any more at the back. */
function officeWindow(plot: IslandPlot, cell: OfficeCell, rows: number) {
  const from = rows - 1 - cell.floor;
  const walls: [number, number][] = [
    [Math.PI / 2, TOWER_WIDTH],
    [0, TOWER_DEPTH],
    [Math.PI, TOWER_DEPTH],
    [-Math.PI / 2, TOWER_WIDTH],
  ];
  const [face, length] = walls[Math.min(from, 3)]!;
  // Close together, every other one stands lower.
  const step = Math.min(0.62, (length - 0.6) / Math.max(1, cell.across - 1));
  const along = (cell.slot - (cell.across - 1) / 2) * step;
  const low = step < 0.46 && cell.slot % 2 === 1;
  const out = length === TOWER_WIDTH ? TOWER_DEPTH : TOWER_WIDTH;
  // Rows past the back wall's first share it, a hair in front of each other.
  const wall = out / 2 + 0.03 + Math.max(0, from - 3) * 0.004;
  return {
    x: plot.x + Math.cos(face) * wall + Math.abs(Math.sin(face)) * along,
    y: ISLES_FLOOR + (low ? 0.36 : 0.82),
    z: plot.z + Math.sin(face) * wall + Math.abs(Math.cos(face)) * along,
    face,
  };
}

/**
 * A desk's place in its plot, among the room's desks (each one's tab, so
 * a tab's desks stand together, islesDeskGrid): where its agent sits (its back to the
 * street, ISLES_SEAT_FACE), and where its window is lit on the wall
 * nearest it. In an office a tab's panes share its desk: `monitor` is the
 * share of a full monitor's width each stands in, `desk` where the desk
 * they share stands (the first pane draws it) and each pane's stretch of
 * it, in metres. An office's places are its opened floor's, drawn in to the
 * closed building's walls, `size` as large there (what stands at them, and
 * the widths here, are drawn so much smaller): opening takes each out to its
 * own place (islesOffice.ts `unpacked`).
 */
export function deskSpot(
  plot: IslandPlot,
  desk: number,
  room: readonly number[] | number,
): {
  seat: IslesSpot;
  window: IslesSpot;
  monitor?: number;
  desk?: { x: number; first: boolean; share: number; width: number };
  size?: number;
} {
  // Each desk's tab, or a count of desks each its own tab.
  const tabs =
    typeof room === "number" ? Array.from({ length: room }, (_, n) => n) : room;
  const desks = tabs.length;
  if (plot.kind === "tower") {
    const plan = islesOfficePlan(plot);
    const place = plan.seats[desk] ?? plan.seats[0]!;
    const cell = plot.cells?.[desk] ?? {
      floor: Math.floor(desk / ISLES_FLOOR_DESKS),
      slot: desk % ISLES_FLOOR_DESKS,
      across: ISLES_FLOOR_DESKS,
      share: 0,
      of: 1,
    };
    const inside = officeInside(plan);
    const middle = plot.x + place.desk.x * inside.x;
    const share = place.desk.width / place.of;
    return {
      ...(place.of > 1
        ? {
            monitor: Math.min(1, (share - 0.04) / MONITOR),
            desk: {
              x: middle,
              first: place.first,
              share,
              width: place.desk.width,
            },
          }
        : {}),
      seat: {
        x: middle + (place.x - place.desk.x) * inside.size,
        y: ISLES_FLOOR,
        z: plot.z + place.z * inside.z,
        face: ISLES_SEAT_FACE,
      },
      size: inside.size,
      window: officeWindow(plot, cell, plan.rows),
    };
  }
  // The prototype's two columns facing the street, a row of two behind the
  // other; the chair 0.39 m on the street side of its desk; the light in
  // the side window.
  // A tab's row of three closer, so they stand as one desk (islesDeskGrid).
  const { w, d } = houseSize(plot);
  const grid = islesDeskGrid(tabs);
  const rows = Math.max(1, (grid.at(-1)?.row ?? 0) + 1);
  const cell = grid[desk] ?? { row: 0, column: 0, across: 2 };
  const row = cell.row;
  const along =
    desks <= 1
      ? 0
      : cell.across === 3
        ? (cell.column - 1) * 0.8
        : (cell.column - 0.5) * (w >= 3 ? 1.4 : 1.2);
  const column = along > 0 ? 1 : 0;
  const x = plot.x + along;
  const front = rows === 1 ? 0.175 : d / 2 - 0.8;
  const z = plot.z + front - row * (rows >= 3 ? 0.9 : 1.15);
  const wall = w / 2 + 0.03;
  return {
    seat: { x, y: ISLES_FLOOR, z: z + SEAT_TO_DESK, face: ISLES_SEAT_FACE },
    window:
      desks === 1
        ? {
            x: plot.x + wall,
            y: ISLES_FLOOR + 0.65,
            z,
            face: 0,
          }
        : {
            x: plot.x + (column ? wall : -wall),
            y: ISLES_FLOOR + 0.65,
            z,
            face: column ? 0 : Math.PI,
          },
  };
}

/**
 * @internal Exported for the place tests.
 *
 * The direction an island's gate faces: toward the island its bridge comes
 * from, or toward +z (the camera's first view) for the home island and an
 * island with no bridge.
 */
export function gateAngle(island: IslandLayout, from: IslandLayout | null) {
  return from ? angleOf(from.x - island.x, from.z - island.z) : Math.PI / 2;
}

/**
 * An island's beach as laid out (world-view design D3, D4): the gate faces
 * the island its bridge comes from; the reception pavilion and its queue
 * stand on one side of it (the lounge is in the island's centre,
 * islesLounge.ts). Every bridge that lands here from an island farther out
 * keeps its stretch of beach clear, so no deck runs through a queue or the
 * pavilion.
 */
export type IslesBeach = {
  island: IslandLayout;
  /** The gate's angle (gateAngle). */
  gate: number;
  /** The reception's side of the gate: 1 counter-clockwise, -1 clockwise. */
  side: 1 | -1;
  /** The pavilion's angle. */
  pavilion: number;
  /**
   * The queue's first slots, on the bridge's deck leading into the gate
   * (island-relative, nearest the gate first); none without a bridge.
   */
  deck: IslesSpot[];
  /** The rest of the queue's slots as angles on the beach, nearest the pavilion first. */
  queue: number[];
  /** Where bridges and the harbour land, besides the gate. */
  landings: readonly number[];
};

/** Half a bridge's widest deck (three lanes and rails), in metres. */
const LANDING_HALF = 1.4;
/** Clear beach between a landing's deck and a figure or the pavilion. */
const LANDING_CLEAR = 0.5;
/** The pavilion's half length along the beach. */
const PAVILION_HALF = 0.85;
/** Queue slots this far apart, starting this far past the pavilion. */
const QUEUE_STEP = 0.55;
const QUEUE_AFTER = 0.35;
/** A queuing figure's half width. */
const FIGURE_HALF = 0.25;
/**
 * The queue on a bridge: from just past the gatehouse (0.9 m in from the
 * deck's island end, islesBridges.ts), a figure every QUEUE_STEP back along
 * the deck, stopping this short of its far end; beside the bus's path down
 * the middle (0.52 m wide), inside the rail; on the deck (islesBridges.ts
 * DECK_Y and its 0.12 m planks).
 */
const DECK_QUEUE_FROM = 1.6;
const DECK_QUEUE_CLEAR = 1.2;
const DECK_QUEUE_SIDE = 0.56;
const DECK_TOP = 0.68;
/** How far along the beach a search moves at a time, in metres. */
const SEARCH_STEP = 0.1;

/** How far point (x, z) is from the deck running out along `angle`. */
function fromDeck(x: number, z: number, angle: number) {
  const along = x * Math.cos(angle) + z * Math.sin(angle);
  return along > 0
    ? Math.abs(x * Math.sin(angle) - z * Math.cos(angle))
    : Math.hypot(x, z);
}

/** An island's beach, clear of its gate's deck and the bridges landing at `landings`. */
function islesBeach(
  island: IslandLayout,
  gate: number,
  landings: readonly number[],
  /** The bridge's length into the gate, 0 without one. */
  bridge = 0,
): IslesBeach {
  // Metres along the beach to angles by its nearest stretch of coast, so
  // spots set metres apart stay at least that far apart all round it.
  const shore = shoreWobble(island);
  let r = island.radius;
  for (let k = 0; k < 72; k++)
    r = Math.min(r, island.radius + shore((k / 72) * Math.PI * 2) - 0.55);
  const decks = [gate, ...landings];
  // A spot `half` metres wide clears every deck by LANDING_CLEAR.
  const clear = (angle: number, half: number) => {
    const { x, z } = beach(island, angle);
    return decks.every(
      (deck) => fromDeck(x, z, deck) >= LANDING_HALF + LANDING_CLEAR + half,
    );
  };
  const at = (side: number, m: number) => gate + (side * m) / r;
  const half = Math.PI * r;
  // The first clear stretch from the gate, on `side`, for a spot `size` wide.
  const firstClear = (side: number, from: number, size: number) => {
    let m = from;
    while (m < half && !clear(at(side, m), size)) m += SEARCH_STEP;
    return m;
  };
  // The pavilion's side: counter-clockwise unless a landing crowds it.
  const near = (side: number) => firstClear(side, PAVILION_HALF, PAVILION_HALF);
  const side: 1 | -1 = near(1) <= near(-1) + 1 ? 1 : -1;
  const pavilion = near(side);
  // The queue lines up on the bridge into the gate first, as the prototype's
  // waiting agents stand at its gate; the rest wait on the beach.
  const deck: IslesSpot[] = [];
  const end = beach(island, gate, 0.7);
  const out = { x: Math.cos(gate), z: Math.sin(gate) };
  for (
    let along = DECK_QUEUE_FROM;
    deck.length < RECEPTION_QUEUE_SLOTS && along <= bridge - DECK_QUEUE_CLEAR;
    along += QUEUE_STEP
  )
    deck.push({
      x: end.x + out.x * along - out.z * side * DECK_QUEUE_SIDE,
      y: DECK_TOP,
      z: end.z + out.z * along + out.x * side * DECK_QUEUE_SIDE,
      // Facing along the deck, into the gate.
      face: gate + Math.PI,
    });
  const queue: number[] = [];
  let m = pavilion + PAVILION_HALF + QUEUE_AFTER;
  for (
    let slot = deck.length;
    slot < RECEPTION_QUEUE_SLOTS && m < half;
    slot++
  ) {
    m = firstClear(side, m, FIGURE_HALF);
    queue.push(at(side, m));
    m += QUEUE_STEP;
  }
  return {
    island,
    gate,
    side,
    pavilion: at(side, pavilion),
    deck,
    queue,
    landings,
  };
}

/**
 * Every island's beach: its gate from the unfiltered bridge tree
 * (spatial/islands.ts islandBridges), so the Hosts filter never turns a
 * gate or moves a reception, queue or bench (design D3), and every bridge
 * landing on it from farther out kept clear.
 */
export function islesBeaches(
  layout: ArchipelagoLayout,
  bridges: readonly IslandBridge[],
): Map<string, IslesBeach> {
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const fromOf = new Map(bridges.map(({ island, from }) => [island, from]));
  const landings = new Map<string, number[]>();
  for (const { island, from } of bridges) {
    const outer = byKey.get(island);
    const inner = byKey.get(from);
    if (!outer || !inner) continue;
    const list = landings.get(from) ?? [];
    list.push(angleOf(outer.x - inner.x, outer.z - inner.z));
    landings.set(from, list);
  }
  return new Map(
    layout.islands.map((island) => {
      const from = byKey.get(fromOf.get(island.key) ?? "") ?? null;
      const ends = from
        ? bridgeEnds(from, island, { from: false, to: false })
        : null;
      return [
        island.key,
        islesBeach(
          island,
          gateAngle(island, from),
          [
            ...(landings.get(island.key) ?? []),
            ...(island.home ? [ISLES_HARBOUR_ANGLE] : []),
          ],
          ends
            ? Math.hypot(ends.end.x - ends.start.x, ends.end.z - ends.start.z)
            : 0,
        ),
      ];
    }),
  );
}

export { ISLES_HARBOUR_ANGLE };

/** Where the gate stands on the beach. */
export function gateSpot(beachOf: IslesBeach): IslesSpot {
  return beach(beachOf.island, beachOf.gate);
}

/** The reception pavilion on the beach, beside the gate. */
export function receptionSpot(beachOf: IslesBeach): IslesSpot {
  return beach(beachOf.island, beachOf.pavilion);
}

/** Queue position `slot`: on the bridge into the gate, then on the beach past the pavilion. */
export function queueSpot(beachOf: IslesBeach, slot: number): IslesSpot {
  const onDeck = beachOf.deck[slot];
  if (onDeck) return onDeck;
  const last = beachOf.deck.at(-1);
  if (last && !beachOf.queue.length) return last;
  const rest = slot - beachOf.deck.length;
  const angle =
    beachOf.queue[Math.min(rest, beachOf.queue.length - 1)] ?? beachOf.gate;
  const spot = beach(beachOf.island, angle);
  // Queuing agents face along the line, toward the pavilion.
  return { ...spot, face: spot.face - (beachOf.side * Math.PI) / 2 };
}

/**
 * A bridge's two ends, on each island's beach facing the other. A hidden
 * island's end is its centre, so a road through it stays one road.
 */
function bridgeEnds(
  from: IslandLayout,
  to: IslandLayout,
  hidden: { from: boolean; to: boolean },
) {
  const out = angleOf(to.x - from.x, to.z - from.z);
  const back = out + Math.PI;
  const start = hidden.from ? { x: 0, z: 0 } : beach(from, out, 0.7);
  const end = hidden.to ? { x: 0, z: 0 } : beach(to, back, 0.7);
  return {
    start: { x: from.x + start.x, z: from.z + start.z },
    end: { x: to.x + end.x, z: to.z + end.z },
  };
}

/** A road as drawn: a bridge, its ends, and whether it is a causeway. */
export type IslesRoad<B extends IslandBridge> = {
  bridge: B;
  start: { x: number; z: number };
  end: { x: number; z: number };
  /**
   * The bridge of an island the Hosts filter hides, drawn faint because a
   * shown island's road home runs through it.
   */
  causeway: boolean;
};

/**
 * The roads drawn for the islands `shown` (world-view design D3, D4): each
 * shown island's bridge, and a causeway for each hidden island on a shown
 * island's road home, so every shown island's road still reaches home
 * along the same tree. A hidden island's other bridges are not drawn.
 */
export function islesRoads<B extends IslandBridge>(
  layout: ArchipelagoLayout,
  bridges: readonly B[],
  shown: (island: IslandLayout) => boolean,
): IslesRoad<B>[] {
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const bridgeOf = new Map(bridges.map((bridge) => [bridge.island, bridge]));
  const onRoad = new Set<string>();
  for (const island of layout.islands) {
    if (!shown(island)) continue;
    let at = bridgeOf.get(island.key);
    for (let n = 0; at && n <= layout.islands.length; n++) {
      onRoad.add(at.island);
      at = bridgeOf.get(at.from);
    }
  }
  return bridges.flatMap((bridge) => {
    const from = byKey.get(bridge.from);
    const to = byKey.get(bridge.island);
    if (!from || !to || !onRoad.has(bridge.island)) return [];
    return [
      {
        bridge,
        ...bridgeEnds(from, to, { from: !shown(from), to: !shown(to) }),
        causeway: !shown(to),
      },
    ];
  });
}
