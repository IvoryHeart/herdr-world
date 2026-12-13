import type { HostGrouping } from "../../../../shared/hostGrouping";
import type {
  HerdrOfficeProjection,
  OfficePresentationBounds,
} from "../herdrOfficeProjection";
import { TOWN_PRESENTATION_BOUNDS } from "../herdrOfficeProjection";
import type { OfficePaneDevice, OfficeRoom } from "../officeProjectionTypes";
import { townBuildingOf } from "./hostGroups";
import { ISLES_CIVIC_PLACES } from "./civicPlaces";
import { islandCoast } from "./islandCoast";
import type { PublishedHost } from "./publishedHosts";

/**
 * The World view's archipelago (world-view design D5): a pure function of
 * published structure, so two browsers at one revision draw the same world.
 * It reads World's host groups in published order, computed over the
 * aggregate (every host, never the Hosts filter's list), each group's rooms
 * in published order, and their tab counts under Town's presentation bounds.
 *
 * - The home island holds every civic place and the first local group's
 *   rooms; with no local group it holds the civic places alone. It is the
 *   prototype's town (`ISLES_HOME_TOWN`): the civic places on fixed
 *   footprints along its avenue and lane, the rooms in its house slots
 *   (`homeSlot`), nearest the plaza first.
 * - Other islands take slots on rings around it, in published group order:
 *   the first ring holds 8, each further ring 8 more than the last. Adding,
 *   removing or reordering groups moves later islands, the same way in
 *   every browser, as Town's buildings follow its order.
 * - Within any other island, rooms take plots on a square spiral round its
 *   middle, which is its garden (the lounge), so a new room is added at the
 *   edge; a room with more than six desks is
 *   a tower on the same plot, a Town row a floor, never folded: a desk
 *   for each of its terminals (`islesDeskUnits`), floors added as needed.
 * - An island that outgrows its slot moves outward along its slot's ray,
 *   away from the home island, until it overlaps no island placed before
 *   it; later rings start beyond it.
 *
 * Units are world metres; y is up and the islands sit on the sea at y = 0.
 */

/**
 * The World view's projection bounds: Town's, but a room's desks and a
 * desk's terminals never fold, so every tab and every pane is drawn.
 */
export const ISLES_PRESENTATION_BOUNDS: OfficePresentationBounds =
  Object.freeze({
    ...TOWN_PRESENTATION_BOUNDS,
    desksPerRoom: Number.MAX_SAFE_INTEGER,
    foldedDesksPerRoom: Number.MAX_SAFE_INTEGER,
    paneDevicesPerDesk: Number.MAX_SAFE_INTEGER,
    roomAgentsPerRoom: Number.MAX_SAFE_INTEGER,
  });

/** One desk drawn in a room: a terminal (pane) of a tab, or a tab with none. */
export type IslesDeskUnit = {
  /** Its tab's index among the room's desks. */
  desk: number;
  /** Its terminal, or null for a tab whose panes are not seen yet. */
  pane: OfficePaneDevice | null;
};

/**
 * A room's desks as drawn: a desk for each terminal (pane) of each tab, in
 * tab order and each tab's pane order, so a tab of three panes is three
 * desks side by side; a tab with no pane seen yet is one.
 */
export function islesDeskUnits(
  room: Pick<OfficeRoom, "desks">,
): IslesDeskUnit[] {
  return room.desks.flatMap((desk, index): IslesDeskUnit[] =>
    desk.paneDevices.length
      ? desk.paneDevices.map((pane) => ({ desk: index, pane }))
      : [{ desk: index, pane: null }],
  );
}

/** Where a house's desk stands: its row, its place in that row and how many the row holds. */
export type IslesDeskCell = { row: number; column: number; across: number };

/**
 * A house's desks in rows, in tab order (port-58): two to a row, but a tab
 * of two or three terminals takes a row of its own, its desks side by side
 * as one desk; a tab of more in rows of up to three. `tabs` is each desk's
 * tab.
 */
export function islesDeskGrid(tabs: readonly number[]): IslesDeskCell[] {
  const rows: number[][] = [];
  let open = false;
  for (let start = 0; start < tabs.length; ) {
    let end = start + 1;
    while (end < tabs.length && tabs[end] === tabs[start]) end++;
    const count = end - start;
    if (count === 1) {
      if (open) rows.at(-1)!.push(start);
      else rows.push([start]);
      open = !open;
    } else {
      const lines = Math.ceil(count / 3);
      for (let line = 0, at = start; line < lines; line++) {
        const take = Math.ceil((end - at) / (lines - line));
        rows.push(Array.from({ length: take }, (_, n) => at + n));
        at += take;
      }
      open = false;
    }
    start = end;
  }
  const cells: IslesDeskCell[] = [];
  rows.forEach((row, r) =>
    row.forEach((unit, column) => {
      cells[unit] = { row: r, column, across: row.length };
    }),
  );
  return cells;
}

/**
 * Where a tower's drawn desk (a terminal) stands: its floor counted from
 * the top, its tab's place on that floor and how many the floor holds,
 * and which of its tab's monitors it is (`share` of `of`): a tab is one
 * desk, as in Town, its panes monitors side by side on it.
 */
type IslesTowerCell = {
  floor: number;
  slot: number;
  across: number;
  share: number;
  of: number;
};

/**
 * @internal Exported for its tests.
 * A tower's desks on its floors (owner try 5): Town's rows from the top
 * floor down, each row's desks left to right on one floor (a row longer
 * than Town's widest, as the tabs it leaves out, over as few floors as
 * hold it, evenly). A desk is a tab, as
 * Town's is: its panes share its place as monitors (port-66, X16), so a
 * floor is a Town row whatever its tabs hold. `tabs` is each drawn
 * terminal's tab (islesDeskUnits); `rows`, Town's rows of tabs (a tab Town
 * leaves out comes last).
 */
export function islesTowerCells(
  tabs: readonly number[],
  rows: readonly (readonly number[])[],
): { floors: number; cells: IslesTowerCell[] } {
  const unitsOf = new Map<number, number[]>();
  tabs.forEach((tab, unit) => {
    unitsOf.set(tab, [...(unitsOf.get(tab) ?? []), unit]);
  });
  const placed = new Set(rows.flat());
  const left = [...unitsOf.keys()].filter((tab) => !placed.has(tab));
  const cells: IslesTowerCell[] = [];
  let floor = 0;
  for (const row of [...rows, left]) {
    const desks = row.filter((tab) => unitsOf.has(tab));
    // A Town row on one floor; tabs Town leaves out four a floor.
    const most = row === left ? ISLES_FLOOR_DESKS : ISLES_ROW_DESKS;
    const floors = Math.ceil(desks.length / most);
    for (let f = 0, at = 0; f < floors; f++, floor++) {
      const across = Math.ceil((desks.length - at) / (floors - f));
      for (let slot = 0; slot < across; slot++) {
        const units = unitsOf.get(desks[at + slot]!)!;
        units.forEach((unit, share) => {
          cells[unit] = { floor, slot, across, share, of: units.length };
        });
      }
      at += across;
    }
  }
  return { floors: Math.max(1, floor), cells };
}

/**
 * A room's desks in Town's rows, as indices of its desks (tabs), top row
 * first, each left to right: the World view passes Town's own placement
 * (townLayout.ts `townRoomRows`), so a tower's floors read as Town's room.
 */
export type IslesTownRows = (
  room: Pick<OfficeRoom, "key" | "desks">,
) => readonly (readonly number[])[];

/** A room as the layout reads it: its key, its desks (one per terminal, pane), their rows in a house (islesDeskGrid) and a tower's floors. */
type IslandRoomInput = {
  key: string;
  desks: number;
  rows?: number;
  tower?: { floors: number; cells: readonly IslesTowerCell[] };
};

function roomInput(
  room: Pick<OfficeRoom, "key" | "desks">,
  townRows: IslesTownRows | undefined,
): IslandRoomInput {
  const units = islesDeskUnits(room);
  const tabs = units.map((unit) => unit.desk);
  const grid = islesDeskGrid(tabs);
  return {
    key: room.key,
    desks: units.length,
    rows: (grid.at(-1)?.row ?? 0) + 1,
    ...(units.length > HOUSE_TABS
      ? { tower: islesTowerCells(tabs, townRows?.(room) ?? []) }
      : {}),
  };
}

/** One published group: an island. */
export type IslandInput = {
  key: string;
  label: string;
  /** Its runtimes run on this computer (`HostGrouping` host `local`). */
  local: boolean;
  /** Rooms in published order. */
  rooms: readonly IslandRoomInput[];
};

type CivicKey = (typeof ISLES_CIVIC_PLACES)[number];

/** A footprint on the home island: its centre and size, in metres. */
export type IslesFootprint = { x: number; z: number; w: number; d: number };

/**
 * The home town as the prototype lays out its home island (`ROOMS`,
 * `landmark(...)` and `block(...)` in docs/design/world-view/prototype.html,
 * at half scale): a lane behind the plaza and an avenue in front of it,
 * the civic row on the far side of the lane, the rooms' houses and the
 * Warehouse either side of the plaza between them, and the Apartments'
 * row on the near side of the avenue. The Library and University, which
 * the prototype puts on other islands, take the civic row either side of
 * the Town hall. Every building faces the camera across open street, so
 * nothing stands in front of a place framed from its street (design D7).
 *
 * @internal exported for islands.test.ts.
 */
export const ISLES_HOME_TOWN: Readonly<Record<CivicKey, IslesFootprint>> = {
  "town-centre": { x: 0, z: 1.9, w: 5.4, d: 5.4 },
  university: { x: -12.6, z: -6.4, w: 8, d: 3.1 },
  library: { x: 6.1, z: -6.4, w: 5, d: 3.3 },
  warehouse: { x: 8.35, z: 2, w: 7.9, d: 5.2 },
  "post-office": { x: -6, z: -6.4, w: 4.4, d: 3.2 },
  apartments: { x: -0.6, z: 8.8, w: 11, d: 2.6 },
  observatory: { x: 8.75, z: 8.3, w: 4.9, d: 3.2 },
};

/**
 * The Town hall behind the plaza, and the bus depot beside Apartments in
 * the front row, the bin bus's terminus as Town's stands by its Apartments
 * (owner try 6, X27); scenery, not places.
 */
export const ISLES_TOWN_HALL: IslesFootprint = {
  x: 0,
  z: -6.4,
  w: 5.6,
  d: 4.3,
};
export const ISLES_BUS_DEPOT: IslesFootprint = {
  x: -9.5,
  z: 8.6,
  w: 4.2,
  d: 4.1,
};

/**
 * The bus depot's yard: the street down its far side from the avenue and
 * its bay along its front, where the bin bus parks (isles/islesBus.ts).
 */
export const ISLES_BUS_DEPOT_YARD = {
  x: ISLES_BUS_DEPOT.x - ISLES_BUS_DEPOT.w / 2 - 0.9,
  z: ISLES_BUS_DEPOT.z + ISLES_BUS_DEPOT.d / 2 + 0.45,
};

/** The home town's streets: [x0, z0, x1, z1, width], in metres. */
export const ISLES_HOME_STREETS: readonly (readonly [
  number,
  number,
  number,
  number,
  number,
])[] = [
  // The avenue in front of the plaza, the lane behind it, joined at both ends.
  [-16.4, 5.25, 16.4, 5.25, 1.3],
  [-16.4, -2.75, 16.4, -2.75, 0.9],
  [-16.4, -2.75, -16.4, 5.25, 0.9],
  [16.4, -2.75, 16.4, 5.25, 0.9],
  // The Town hall's walk to the plaza, across the lane.
  [0, -3.6, 0, -1.4, 1.1],
  // The bus depot's yard, off the avenue.
  [
    ISLES_BUS_DEPOT_YARD.x,
    5.25,
    ISLES_BUS_DEPOT_YARD.x,
    ISLES_BUS_DEPOT_YARD.z,
    1,
  ],
  [
    ISLES_BUS_DEPOT_YARD.x,
    ISLES_BUS_DEPOT_YARD.z,
    ISLES_BUS_DEPOT.x + ISLES_BUS_DEPOT.w / 2,
    ISLES_BUS_DEPOT_YARD.z,
    1,
  ],
];

/**
 * The home town's room slots, one path in Herdr's room order (owner try 4,
 * step 10): out from the plaza west along the avenue, then clockwise round
 * the town (the row behind it west to east, down its east end, the row in
 * front east to west, up its west end), and each further ring the same, a
 * row further out. A slot depends only on its place in the order, so a room
 * added or closed moves only the rooms after it.
 */
const HOME_AVENUE = [
  { x: -5, z: 1.25 },
  { x: -9, z: 1.25 },
  { x: -13, z: 1.25 },
];
const HOME_COLUMNS = [-12, -8, -4, 0, 4, 8, 12];
/** The first ring's ends: the civic rows' east ends, then the front row's west end. */
const HOME_EAST = [
  { x: 13, z: -6.4 },
  { x: 14, z: 8.6 },
];
const HOME_WEST = { x: -15, z: 8.6 };
const FIRST_RING = HOME_COLUMNS.length * 2 + HOME_EAST.length + 1;
const RING = HOME_COLUMNS.length * 2;

function homeSlot(n: number): { x: number; z: number } {
  if (n < HOME_AVENUE.length) return HOME_AVENUE[n]!;
  const k = n - HOME_AVENUE.length;
  const columns = HOME_COLUMNS.length;
  const behind = (i: number, out: number) => ({
    x: HOME_COLUMNS[i]!,
    z: -11.5 - out * 4.5,
  });
  const front = (i: number, out: number) => ({
    x: HOME_COLUMNS[columns - 1 - i]!,
    z: 13.5 + out * 4.5,
  });
  if (k < FIRST_RING) {
    if (k < columns) return behind(k, 0);
    if (k < columns + HOME_EAST.length) return HOME_EAST[k - columns]!;
    const i = k - columns - HOME_EAST.length;
    return i < columns ? front(i, 0) : HOME_WEST;
  }
  const ring = Math.floor((k - FIRST_RING) / RING) + 1;
  const i = (k - FIRST_RING) % RING;
  return i < columns ? behind(i, ring) : front(i - columns, ring);
}

export type IslandPlot = {
  /** A room's key, or a civic place's id. */
  key: string;
  kind: "house" | "tower" | "civic";
  /** Floors of a tower (up to four desks each); 1 for a house or a civic place. */
  floors: number;
  /** A tower's desks on its floors, in Town's rows from the top (islesTowerCells). */
  cells?: readonly IslesTowerCell[];
  /** Desks drawn, one per terminal, never folded; absent for a civic place. */
  desks?: number;
  /** A house's rows of desks (islesDeskGrid); two desks to a row when absent. */
  rows?: number;
  /** Centre, relative to the island's centre. */
  x: number;
  z: number;
  /** A civic place's footprint across and deep (ISLES_HOME_TOWN); else a 4 m cell. */
  w?: number;
  d?: number;
};

/**
 * A house's walls as the prototype sizes them (`buildHouse`, at half
 * scale), in metres: wider for three desks or more, deeper for each row of
 * two. Tab counts of one size draw the same house.
 */
export function houseSize(plot: Pick<IslandPlot, "desks" | "rows">) {
  const desks = plot.desks ?? 2;
  const rows = Math.max(1, plot.rows ?? Math.ceil(desks / 2));
  return {
    w: desks >= 3 ? 3 : 2.6,
    d: rows >= 3 ? 3.3 : rows === 2 ? 2.9 : 2.3,
  };
}

/** The ground a plot covers, relative to the island: its footprint or its cell. */
export function plotRect(plot: Pick<IslandPlot, "x" | "z" | "w" | "d">) {
  const w = plot.w ?? ISLES_PLOT;
  const d = plot.d ?? ISLES_PLOT;
  return {
    x0: plot.x - w / 2,
    x1: plot.x + w / 2,
    z0: plot.z - d / 2,
    z1: plot.z + d / 2,
  };
}

/**
 * The ground an island's coast goes round: its plots, and on any island
 * but home its middle cell, its garden (the lounge, owner try 6, item 1).
 */
export function islandGroundRects(
  island: Pick<IslandLayout, "home"> & { plots?: readonly IslandPlot[] },
) {
  const rects = (island.plots ?? []).map(plotRect);
  if (!island.home) rects.push(plotRect({ x: 0, z: 0 }));
  return rects;
}

export type IslandLayout = {
  key: string;
  label: string;
  home: boolean;
  /** Its published group, or null for a home island of civic places only. */
  group: string | null;
  /** Its slot: 0 for home, then 1, 2, … in published group order. */
  slot: number;
  x: number;
  z: number;
  radius: number;
  plots: IslandPlot[];
};

export type ArchipelagoLayout = {
  islands: IslandLayout[];
  /** The distance from the home island's centre to the farthest shore. */
  extent: number;
};

/** A plot's side: a house's footprint plus its street. */
/** A plot cell's side, in metres. */
const ISLES_PLOT = 4;
/** Sand between the outermost plots' corners and the shore. */
const SHORE = 2.5;
/**
 * An island with no rooms still holds its gate and reception; one room's
 * island is little more than its cell, as the prototype's smallest island.
 */
const MIN_RADIUS = 5.4;
/**
 * @internal Open water between any two islands' circles. The coasts inside
 * them are squarish (isles/islesPlaces.ts `shoreWobble`), so the water
 * between shores is wider: the prototype's tight cluster of short bridges.
 */
export const ISLES_GAP = 2;
/**
 * The harbour quay's angle from the home island's centre (isles/islesHarbour.ts):
 * on the gate's clockwise side, halfway between two first-ring bridge
 * directions. The home beach keeps it clear, as a bridge's landing.
 */
export const ISLES_HARBOUR_ANGLE = (3 * Math.PI) / 8;
/**
 * The harbour's water, kept clear of islands (isles/islesHarbour.ts and its
 * tests): the quay runs about fourteen metres out from the home shore with
 * its piers off one side, so circles this wide, this far out along it and
 * this far to the piers' side, hold it.
 */
const HARBOUR_ALONG = [2.5, 6, 9.5, 13];
const HARBOUR_SIDE = 2.3;
const HARBOUR_RADIUS = 3.6;

/** @internal A slot's radius: an island of up to nine plots fits it. */
export const ISLES_SLOT_RADIUS = islandRadius(9);
/** A room with more than this many desks is a tower (D3). */
const HOUSE_TABS = 6;
/**
 * A tower floor's desks (tabs) at their four flats' places: a Town row of
 * up to four (owner try 5, X16); a longer row shares its floor evenly
 * (ISLES_ROW_DESKS). A tab's panes share its desk (port-66).
 */
export const ISLES_FLOOR_DESKS = 4;
/**
 * A floor's most desks: Town's widest row (TOWN_DESK_COLUMNS.wide), so a
 * floor is always one Town row, a row of more than four on a floor shared
 * evenly (port-67: Town's rows of five on a desktop).
 */
const ISLES_ROW_DESKS = 8;
/** The first ring's slot count; ring k holds k times as many. */
const RING_SLOTS = 8;
/** How far an outgrowing island moves per try. */
const PUSH_STEP = 0.5;
/** Pushes before giving up: far beyond any real archipelago. */
const PUSH_LIMIT = 4000;

/** @internal The nth cell of a square spiral from (0, 0): right, then anticlockwise. */
export function spiralCell(n: number): [number, number] {
  if (n === 0) return [0, 0];
  const ring = Math.ceil((Math.sqrt(n + 1) - 1) / 2);
  const side = 2 * ring;
  const last = (2 * ring + 1) ** 2 - 1;
  const steps = last - n;
  // Walk back from the ring's last cell, (ring, -ring), clockwise.
  if (steps < side) return [ring - steps, -ring];
  if (steps < 2 * side) return [-ring, -ring + (steps - side)];
  if (steps < 3 * side) return [-ring + (steps - 2 * side), ring];
  return [ring, ring - (steps - 3 * side)];
}

/** An island's radius over its plots' ground (and the home town's scenery). */
function groundRadius(plots: readonly IslandPlot[], home: boolean) {
  let far = 0;
  const rects = plots.map(plotRect);
  if (home) rects.push(plotRect(ISLES_TOWN_HALL), plotRect(ISLES_BUS_DEPOT));
  for (const rect of rects)
    for (const x of [rect.x0, rect.x1])
      for (const z of [rect.z0, rect.z1]) far = Math.max(far, Math.hypot(x, z));
  return Math.max(MIN_RADIUS, far + SHORE);
}

/** An island's radius for a number of plot cells on its spiral. */
function islandRadius(cells: number) {
  let far = 0;
  for (let n = 0; n < cells; n++) {
    const [cx, cz] = spiralCell(n);
    // The plot's outer corner.
    far = Math.max(
      far,
      Math.hypot(
        (Math.abs(cx) + 0.5) * ISLES_PLOT,
        (Math.abs(cz) + 0.5) * ISLES_PLOT,
      ),
    );
  }
  return Math.max(MIN_RADIUS, far + SHORE);
}

function roomPlot(
  room: IslandRoomInput,
  at: { x: number; z: number },
): IslandPlot {
  const tower = room.desks > HOUSE_TABS;
  return {
    key: room.key,
    kind: tower ? "tower" : "house",
    floors: tower
      ? (room.tower?.floors ?? Math.ceil(room.desks / ISLES_FLOOR_DESKS))
      : 1,
    ...(tower && room.tower ? { cells: room.tower.cells } : {}),
    desks: room.desks,
    ...(!tower && room.rows !== undefined ? { rows: room.rows } : {}),
    x: at.x,
    z: at.z,
  };
}

const spiralAt = (n: number) => {
  const [cx, cz] = spiralCell(n);
  return { x: cx * ISLES_PLOT, z: cz * ISLES_PLOT };
};

/** The home island's plots: the town's civic places, then its rooms in their slots. */
function homePlots(rooms: readonly IslandRoomInput[]) {
  const plots: IslandPlot[] = ISLES_CIVIC_PLACES.map((key) => ({
    key,
    kind: "civic",
    floors: 1,
    ...ISLES_HOME_TOWN[key],
  }));
  rooms.forEach((room, n) => plots.push(roomPlot(room, homeSlot(n))));
  return plots;
}

/**
 * Another island's plots: its rooms on a square spiral round its middle,
 * whose cell is the island's garden, its lounge (owner try 6, item 1;
 * isles/islesLounge.ts).
 */
function plotsOf(rooms: readonly IslandRoomInput[]) {
  const plots = rooms.map((room, n) => roomPlot(room, spiralAt(n + 1)));
  return { plots, cells: rooms.length + 1 };
}

/** The angle of slot `j` on ring `k`; even rings turn half a slot. */
function slotAngle(k: number, j: number) {
  const count = RING_SLOTS * k;
  return (2 * Math.PI * (j + (k % 2 ? 0 : 0.5))) / count;
}

/** The archipelago for published groups, in published order. */
export function layoutIslands(
  groups: readonly IslandInput[],
): ArchipelagoLayout {
  const homeGroup = groups.find((group) => group.local) ?? null;
  const homeGround = homePlots(homeGroup?.rooms ?? []);
  const home: IslandLayout = {
    key: homeGroup?.key ?? "home",
    label: homeGroup?.label ?? "Home",
    home: true,
    group: homeGroup?.key ?? null,
    slot: 0,
    x: 0,
    z: 0,
    radius: groundRadius(homeGround, true),
    plots: homeGround,
  };
  const islands: IslandLayout[] = [home];
  const coasts = new Map<IslandLayout, (angle: number) => number>([
    [home, coastOf(home)],
  ]);
  const side = ISLES_HARBOUR_ANGLE + Math.PI / 2;
  const harbour = HARBOUR_ALONG.map((along) => ({
    x:
      Math.cos(ISLES_HARBOUR_ANGLE) * (home.radius + along) +
      Math.cos(side) * HARBOUR_SIDE,
    z:
      Math.sin(ISLES_HARBOUR_ANGLE) * (home.radius + along) +
      Math.sin(side) * HARBOUR_SIDE,
    radius: HARBOUR_RADIUS,
  }));
  const others = groups.filter((group) => group !== homeGroup);
  // Ring k's slots sit at least this far out: clear of everything before it,
  // and with neighbouring slots one gap apart.
  let floor = home.radius + ISLES_GAP + ISLES_SLOT_RADIUS;
  // A ring's islands stand past the ring before it: rings keep their order.
  let past = 0;
  let index = 0;
  for (let k = 1; index < others.length; k++) {
    const count = RING_SLOTS * k;
    const spread =
      (ISLES_SLOT_RADIUS + ISLES_GAP / 2) / Math.sin(Math.PI / count);
    const base = Math.max(floor, spread);
    let outer = base + ISLES_SLOT_RADIUS;
    for (let j = 0; j < count && index < others.length; j++, index++) {
      const group = others[index]!;
      const { plots, cells } = plotsOf(group.rooms);
      const radius = islandRadius(cells);
      const angle = slotAngle(k, j);
      const ray = { x: Math.cos(angle), z: Math.sin(angle) };
      const coast = islandCoast(
        group.key,
        islandGroundRects({ home: false, plots }),
        radius,
      );
      // As close to home as its slot's angle allows: the prototype's tight
      // cluster, the coasts drawn one gap apart, each island pushed out only
      // as far as it must go.
      let distance = Math.max(
        past,
        coasts.get(home)!(angle) + coast(angle + Math.PI) + ISLES_GAP - 2,
      );
      const at = (d: number) => ({
        x: ray.x * d,
        z: ray.z * d,
        coast,
      });
      for (
        let tries = 0;
        tries < PUSH_LIMIT &&
        (islands.some((placed) =>
          coastsMeet({ ...placed, coast: coasts.get(placed)! }, at(distance)),
        ) ||
          harbour.some((water) => reaches(at(distance), water)));
        tries++
      )
        distance += PUSH_STEP;
      const { x, z } = at(distance);
      const island: IslandLayout = {
        key: group.key,
        label: group.label,
        home: false,
        group: group.key,
        slot: index + 1,
        x,
        z,
        radius,
        plots,
      };
      islands.push(island);
      coasts.set(island, coast);
      outer = Math.max(outer, distance + radius);
    }
    floor = outer + ISLES_GAP + ISLES_SLOT_RADIUS;
    past = Math.max(
      past,
      ...islands.slice(1).map((one) => Math.hypot(one.x, one.z) + PUSH_STEP),
    );
  }
  return {
    islands,
    extent: Math.max(
      ...islands.map(
        (island) => Math.hypot(island.x, island.z) + island.radius,
      ),
    ),
  };
}

type Coasted = { x: number; z: number; coast: Coast };
type Coast = (angle: number) => number;

const coastOf = (island: IslandLayout) =>
  islandCoast(island.key, islandGroundRects(island), island.radius);

const farthest = new WeakMap<Coast, number>();
/** A coast's farthest point from its island's centre. */
function reach(coast: Coast) {
  let far = farthest.get(coast);
  if (far === undefined) {
    far = 0;
    for (let k = 0; k < 360; k++)
      far = Math.max(far, coast((k / 360) * Math.PI * 2));
    farthest.set(coast, far);
  }
  return far;
}

/** Rays a coast is sampled along when two islands are checked. */
const COAST_SAMPLES = 48;

/** Whether `b`'s coast comes within a gap of `a`'s, either way round. */
function coastsMeet(a: Coasted, b: Coasted) {
  if (
    Math.hypot(a.x - b.x, a.z - b.z) >=
    reach(a.coast) + reach(b.coast) + ISLES_GAP
  )
    return false;
  const into = (from: Coasted, to: Coasted) => {
    for (let k = 0; k < COAST_SAMPLES; k++) {
      const angle = (k / COAST_SAMPLES) * Math.PI * 2;
      const r = from.coast(angle);
      const x = from.x + Math.cos(angle) * r - to.x;
      const z = from.z + Math.sin(angle) * r - to.z;
      if (Math.hypot(x, z) < to.coast(Math.atan2(z, x)) + ISLES_GAP)
        return true;
    }
    return false;
  };
  return into(a, b) || into(b, a);
}

/** Whether an island's coast reaches into the harbour's water. */
function reaches(
  island: Coasted,
  water: { x: number; z: number; radius: number },
) {
  const dx = water.x - island.x;
  const dz = water.z - island.z;
  return Math.hypot(dx, dz) < water.radius + island.coast(Math.atan2(dz, dx));
}

/**
 * The layout's input from the office projection after Town's building
 * grouping (spatial/hostGroups.ts), and World's published host grouping:
 * one island per building, in published group order (groups World has not
 * published yet follow, in the projection's order), with its rooms in their
 * published order. Pass the aggregate's projection, never the filtered one.
 */
export function islandInputs(
  office: HerdrOfficeProjection,
  grouping: HostGrouping | undefined,
  hosts: readonly PublishedHost[] = [],
  /** Town's rows of each room's desks, for a tower's floors; else in tab order. */
  townRows?: IslesTownRows,
): IslandInput[] {
  const rank = new Map<string, number>();
  const localOf = new Map<string, boolean>();
  grouping?.groups.forEach((group, index) => {
    for (const member of group.members) {
      rank.set(member.connection_id, index);
      localOf.set(member.connection_id, group.host === "local");
    }
  });
  const islands = new Map<
    string,
    { input: IslandInput; rank: number; seen: number }
  >();
  office.hosts.forEach((host, seen) => {
    const key = host.buildingKey ?? host.key;
    if (islands.has(key)) return;
    const connection = host.placeConnectionId ?? host.connectionId;
    islands.set(key, {
      input: {
        key,
        label: host.displayLabel,
        local: localOf.get(connection) ?? false,
        rooms: [],
      },
      rank: rank.get(connection) ?? Number.MAX_SAFE_INTEGER,
      seen,
    });
  });
  const rooms = office.rooms
    .map((room, seen) => ({ room, seen }))
    .sort(
      (a, b) =>
        (a.room.buildingOrder ?? a.room.order) -
          (b.room.buildingOrder ?? b.room.order) || a.seen - b.seen,
    );
  for (const { room } of rooms)
    (
      islands.get(townBuildingOf(room))?.input.rooms as
        | IslandRoomInput[]
        | undefined
    )?.push(roomInput(room, townRows));
  const groups = [...islands.values()]
    .sort((a, b) => a.rank - b.rank || a.seen - b.seen)
    .map(({ input }) => input);
  // A machine World publishes but observes no runtime of (one with none
  // installed, or never reached) is an island with no rooms, after the
  // groups in catalogue order, so its gate can say why (D3, D4).
  const observed = new Set(
    office.hosts.flatMap((host) => [
      host.connectionId,
      host.placeConnectionId ?? host.connectionId,
    ]),
  );
  for (const host of hosts) {
    const connections = [
      ...host.connection_ids,
      ...host.runtimes.map((runtime) => runtime.connection_id),
    ];
    if (connections.some((id) => observed.has(id))) continue;
    groups.push({
      key: publishedHostIslandKey(host.host_id),
      label: host.label,
      local: host.type === "local",
      rooms: [],
    });
  }
  return groups;
}

/** The island of a published machine with no observed runtime. */
export const publishedHostIslandKey = (hostId: string) => `host:${hostId}`;

/**
 * The islands the Hosts filter keeps: those with a runtime among the shown
 * connections. Filtering hides islands and never moves the others (D3), so
 * the layout itself always comes from the aggregate.
 */
export function islandsShown(
  office: HerdrOfficeProjection,
  shownConnections: ReadonlySet<string>,
  hosts: readonly PublishedHost[] = [],
): Set<string> {
  const shown = new Set<string>();
  for (const host of office.hosts)
    if (shownConnections.has(host.connectionId))
      shown.add(host.buildingKey ?? host.key);
  // A machine with no observed runtime shows unless the filter leaves out
  // every connection it has.
  for (const host of hosts)
    if (
      !host.connection_ids.length ||
      host.connection_ids.some((id) => shownConnections.has(id))
    )
      shown.add(publishedHostIslandKey(host.host_id));
  return shown;
}

/** A bridge: from an island nearer home out to `island`. */
export type IslandBridge = { island: string; from: string };

/**
 * The bridges between the islands (world-view design D4): each island other
 * than home connects to the nearest island that is nearer the home island
 * than it is, so every island's road leads home and no bridge crosses an
 * island nearer home. A pure function of the published, unfiltered layout:
 * the Hosts filter never changes it, so gates, receptions, queues and
 * benches never move under the filter and two browsers at one revision
 * agree (D3, D5).
 */
export function islandBridges(layout: ArchipelagoLayout): IslandBridge[] {
  const shown = layout.islands;
  const out = (island: IslandLayout) => Math.hypot(island.x, island.z);
  const bridges: IslandBridge[] = [];
  for (const island of shown) {
    if (island.home) continue;
    let best: IslandLayout | null = null;
    let gap = Infinity;
    for (const other of shown) {
      if (other === island || out(other) >= out(island) - 1e-9) continue;
      const between =
        Math.hypot(island.x - other.x, island.z - other.z) -
        island.radius -
        other.radius;
      if (between < gap - 1e-9) {
        gap = between;
        best = other;
      }
    }
    if (best) bridges.push({ island: island.key, from: best.key });
  }
  return bridges;
}

/**
 * What a view draws of a layout, as one string: it changes only when an
 * island appears, leaves, moves, changes its plots or is shown or hidden.
 * A World revision that changes none of these (an agent's status, a
 * terminal's output) keeps the key, so the view neither rebuilds nor
 * wakes its motion for it.
 */
export function archipelagoKey(
  layout: ArchipelagoLayout,
  visible: ReadonlySet<string>,
): string {
  return JSON.stringify([
    layout.extent,
    layout.islands.map((island) => [
      island.key,
      island.x,
      island.z,
      island.radius,
      // A house's size, not its tab count: one size draws one house.
      island.plots.map(({ desks, ...plot }) =>
        plot.kind === "house" ? { ...plot, size: houseSize({ desks }) } : plot,
      ),
      island.group === null || visible.has(island.key),
    ]),
  ]);
}
