import { RECEPTION_QUEUE_SLOTS } from "../spatial/agentPlaces";
import { islandCoast, islesHash } from "../spatial/islandCoast";
import {
  houseSize,
  ISLES_HARBOUR_ANGLE,
  islesDeskGrid,
  plotRect,
  ISLES_FLOOR_DESKS,
} from "../spatial/islands";

export { houseSize };
import type {
  ArchipelagoLayout,
  IslandBridge,
  IslandLayout,
  IslandPlot,
} from "../spatial/islands";

/**
 * Where things stand on an island, in metres from its centre (world-view
 * design D3, D4, D8): desks in houses and tower floors, their windows, the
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
 * A tower: the prototype's apartment block (`buildApartment`, at half
 * scale), a floor a Town row: up to four flats (ISLES_FLOOR_DESKS) this
 * far apart, a longer row sharing the floor evenly (port-67), as wide as
 * its plot allows.
 */
export const TOWER_WIDTH = 3.8;
export const TOWER_DEPTH = 2.9;
export const TOWER_STOREY = 1.175;
const TOWER_UNIT = 0.93;
/** A floor's inside, wall to wall, that a row of more than four flats shares. */
const TOWER_INSIDE = TOWER_WIDTH - 0.36;
/** A flat's width on a floor of `across` flats, in metres. */
export const towerFlat = (across: number) =>
  across <= ISLES_FLOOR_DESKS ? TOWER_UNIT : TOWER_INSIDE / across;
/**
 * A floor's flat `slot` across from the tower's middle, in metres, the
 * first on the left: up to four at the four flats' places, more evenly
 * across the floor.
 */
export const towerSlotX = (slot: number, across = ISLES_FLOOR_DESKS) =>
  across <= ISLES_FLOOR_DESKS
    ? (slot - (ISLES_FLOOR_DESKS - 1) / 2) * TOWER_UNIT
    : (slot - (across - 1) / 2) * towerFlat(across);

/** A tower's height to its roof, 0 for a house (the camera aims halfway up). */
export const towerHeight = (plot: Pick<IslandPlot, "kind" | "floors">) =>
  plot.kind === "tower" ? ISLES_FLOOR + plot.floors * TOWER_STOREY : 0;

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
    (island.plots ?? []).map(plotRect),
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

/**
 * @internal Exported for its tests.
 * A tower desk's top, as wide as its flat lets it be, in metres: a tab's
 * panes stand on it side by side as its monitors (port-66, X16).
 */
export const ISLES_TOWER_DESK = 0.86;
/** A desk's monitor's width, in metres (islesHouses.ts, islesActors.ts). */
const MONITOR = 0.6;

/**
 * How wide a monitor stands, a share of a full one: one of `of` on a
 * tower desk `width` wide, side by side across its top with a little gap.
 */
function islesMonitorShare(width: number, of: number) {
  return Math.min(1, (width / of - 0.04) / MONITOR);
}

/**
 * Whether drawn desk `unit` continues the one before it: its tab's next
 * pane on the same row (islesDeskGrid gives a house's tab of two or three
 * a row of its own, port-58), so they stand side by side as one desk, one
 * plate under all (port-55). A tower's tab is one desk already, its panes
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

/** A tower desk's floor (from the top) and place: Town's rows (islesTowerCells), else a floor's worth at a time in tab order. */
function towerCell(plot: Pick<IslandPlot, "cells">, desk: number) {
  return (
    plot.cells?.[desk] ?? {
      floor: Math.floor(desk / ISLES_FLOOR_DESKS),
      slot: desk % ISLES_FLOOR_DESKS,
      across: ISLES_FLOOR_DESKS,
      share: 0,
      of: 1,
    }
  );
}

/**
 * A desk's place in its plot, among the room's desks (each one's tab, so
 * a tab's desks stand together, islesDeskGrid): where its agent sits (its back to the
 * street, ISLES_SEAT_FACE), and where its window is lit on the wall
 * nearest it. In a tower a tab's panes share its desk: `monitor` is the
 * share of a full monitor's width each stands in, `desk` where the desk
 * they share stands (the first pane draws it) and each pane's stretch of
 * it, in metres.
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
} {
  // Each desk's tab, or a count of desks each its own tab.
  const tabs =
    typeof room === "number" ? Array.from({ length: room }, (_, n) => n) : room;
  const desks = tabs.length;
  if (plot.kind === "tower") {
    // Town's first row on the top floor (owner try 5), each floor's desks
    // left to right at its windows.
    const { floor, slot, across, share, of } = towerCell(plot, desk);
    const middle = plot.x + towerSlotX(slot, across);
    // Its desk as wide as its flat lets it be: narrower on a floor of more
    // than four (port-67).
    const width = Math.min(ISLES_TOWER_DESK, towerFlat(across) - 0.06);
    const x = middle + (share - (of - 1) / 2) * (width / of);
    const y = ISLES_FLOOR + (plot.floors - 1 - floor) * TOWER_STOREY;
    return {
      ...(of > 1 || across > ISLES_FLOOR_DESKS
        ? {
            monitor: islesMonitorShare(width, of),
            desk: { x: middle, first: !share, share: width / of, width },
          }
        : {}),
      // The prototype's desk a flat, set back from the window; its chair
      // between it and the window.
      seat: { x, y, z: plot.z + 0.125 + SEAT_TO_DESK, face: ISLES_SEAT_FACE },
      // Its flat's window, one a tab.
      window: {
        x: middle,
        y: y + TOWER_STOREY * 0.5,
        z: plot.z + TOWER_DEPTH / 2 + 0.03,
        face: Math.PI / 2,
      },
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
 * stand on one side of it; the lounge's benches take the rest of the beach.
 * Every bridge that lands here from an island farther out keeps its stretch
 * of beach clear, so no deck runs through a bench, a queue or the pavilion.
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
  /** Each bench's angle, in the order the lounge fills them. */
  benches: number[];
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
/**
 * The lounge: tables with a bench of three seats on each side, this far
 * apart along the beach, this long, the table this far inside the shore
 * and each bench this far from it.
 */
const BENCH_SEATS = 3;
const TABLE_SEATS = 2 * BENCH_SEATS;
const BENCH_GAP = 2.2;
const BENCH_HALF = 0.8;
const TABLE_INSET = 0.6;
const BENCH_FROM_TABLE = 0.4;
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
  const taken = [
    { at: beach(island, at(side, pavilion)), half: PAVILION_HALF },
    ...queue.map((angle) => ({ at: beach(island, angle), half: FIGURE_HALF })),
  ];
  const benches: { angle: number; x: number; z: number }[] = [];
  // Opposite the gate first, then alternating either side: clear of every
  // deck, the pavilion, the queue and the benches already placed.
  for (let step = 0; step * BENCH_GAP <= half; step++)
    for (const way of step ? [1, -1] : [1]) {
      const angle = gate + Math.PI + (way * step * BENCH_GAP) / r;
      const { x, z } = beach(island, angle, TABLE_INSET);
      if (
        clear(angle, BENCH_HALF) &&
        taken.every(
          (spot) =>
            Math.hypot(spot.at.x - x, spot.at.z - z) >=
            spot.half + BENCH_HALF + LANDING_CLEAR,
        ) &&
        benches.every(
          (other) => Math.hypot(other.x - x, other.z - z) >= BENCH_GAP,
        )
      )
        benches.push({ angle, x, z });
    }
  return {
    island,
    gate,
    side,
    pavilion: at(side, pavilion),
    deck,
    queue,
    benches: benches.map(({ angle }) => angle),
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

/** How many tables the lounge's spots need, of those the beach holds. */
export function benchCount(beachOf: IslesBeach, spots: number) {
  return Math.min(Math.ceil(spots / TABLE_SEATS), beachOf.benches.length);
}

/** Table `n`'s centre, facing out to sea. */
export function benchSpot(beachOf: IslesBeach, n: number) {
  return beach(
    beachOf.island,
    beachOf.benches[n % Math.max(1, beachOf.benches.length)] ??
      beachOf.gate + Math.PI,
    TABLE_INSET,
  );
}

/** Where table `n`'s two benches stand: inland, then seaward. */
export function tableBenches(table: IslesSpot): [IslesSpot, IslesSpot] {
  const out = { x: Math.cos(table.face), z: Math.sin(table.face) };
  return [
    {
      ...table,
      x: table.x - out.x * BENCH_FROM_TABLE,
      z: table.z - out.z * BENCH_FROM_TABLE,
    },
    {
      ...table,
      x: table.x + out.x * BENCH_FROM_TABLE,
      z: table.z + out.z * BENCH_FROM_TABLE,
      face: table.face + Math.PI,
    },
  ];
}

/**
 * Lounge spot `k`'s seat: at table k ÷ 6, the inland bench's three seats
 * (facing out to sea) first, then the seaward bench's (facing inland).
 */
export function loungeSpot(beachOf: IslesBeach, spot: number): IslesSpot {
  const table = benchSpot(beachOf, Math.floor(spot / TABLE_SEATS));
  const seat = spot % TABLE_SEATS;
  const bench = tableBenches(table)[seat < BENCH_SEATS ? 0 : 1];
  const along = ((seat % BENCH_SEATS) - 1) * 0.5;
  const tangent = table.face + Math.PI / 2;
  return {
    x: bench.x + Math.cos(tangent) * along,
    y: bench.y,
    z: bench.z + Math.sin(tangent) * along,
    face: bench.face,
  };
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
