import type { HostGrouping } from "../../../../shared/hostGrouping";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { TOWN_PRESENTATION_BOUNDS } from "../herdrOfficeProjection";
import { townBuildingOf } from "./hostGroups";
import type { PublishedHost } from "./publishedHosts";

/**
 * The World view's archipelago (world-view design D5): a pure function of
 * published structure, so two browsers at one revision draw the same world.
 * It reads World's host groups in published order, computed over the
 * aggregate (every host, never the Hosts filter's list), each group's rooms
 * in published order, and their tab counts under Town's presentation bounds.
 *
 * - The home island holds every civic place and the first local group's
 *   rooms; with no local group it holds the civic places alone.
 * - Other islands take slots on rings around it, in published group order:
 *   the first ring holds 8, each further ring 8 more than the last. Adding,
 *   removing or reordering groups moves later islands, the same way in
 *   every browser, as Town's buildings follow its order.
 * - Within an island, rooms take plots on a square spiral from its middle,
 *   so a new room is added at the edge; a room with more than six tabs is a
 *   tower on the same plot, three desks a floor, folded at Town's 24.
 * - An island that outgrows its slot moves outward along its slot's ray,
 *   away from the home island, until it overlaps no island placed before
 *   it; later rings start beyond it.
 *
 * Units are world metres; y is up and the islands sit on the sea at y = 0.
 */

/** A room as the layout reads it: its key and its tab (desk) count. */
type IslandRoomInput = { key: string; desks: number };

/** One published group: an island. */
export type IslandInput = {
  key: string;
  label: string;
  /** Its runtimes run on this computer (`HostGrouping` host `local`). */
  local: boolean;
  /** Rooms in published order. */
  rooms: readonly IslandRoomInput[];
};

/** @internal The civic places on the home island, in plot order (D5). */
export const ISLES_CIVIC_PLACES = [
  "town-centre",
  "library",
  "observatory",
  "apartments",
  "university",
  "post-office",
  "warehouse",
] as const;

/**
 * Civic places that cover more than one plot along x: the Apartments' long
 * block, the longest building in town as in the prototype, covers two
 * (spiral cells 3 and 4, side by side in the front row, so nothing stands
 * between it and the camera when it opens). The Warehouse stands behind the
 * Town centre's low plaza, for the same reason.
 */
const CIVIC_SPAN: Partial<Record<(typeof ISLES_CIVIC_PLACES)[number], number>> =
  { apartments: 2 };

/** Each civic place's name, as every view shows it. */
export const ISLES_CIVIC_LABELS: Record<
  (typeof ISLES_CIVIC_PLACES)[number],
  string
> = {
  "town-centre": "Town centre",
  library: "Library",
  apartments: "Apartments",
  warehouse: "Warehouse",
  observatory: "Observatory",
  university: "University",
  "post-office": "Post office",
};

export type IslandPlot = {
  /** A room's key, or a civic place's id. */
  key: string;
  kind: "house" | "tower" | "civic";
  /** Floors of a tower (three desks each); 1 for a house or a civic place. */
  floors: number;
  /** Desks beyond Town's fold, shown as "+N". */
  folded: number;
  /** Desks drawn (Town's fold applied); absent for a civic place. */
  desks?: number;
  /** Centre, relative to the island's centre. */
  x: number;
  z: number;
  /** Plots it covers along x, side by side (the Apartments: 2); else 1. */
  span?: number;
};

/**
 * A house's walls as the prototype sizes them (`buildHouse`, at half
 * scale), in metres: wider for three desks or more, deeper for each row of
 * two. Tab counts of one size draw the same house.
 */
export function houseSize(plot: Pick<IslandPlot, "desks">) {
  const desks = plot.desks ?? 2;
  const rows = Math.max(1, Math.ceil(desks / 2));
  return {
    w: desks >= 3 ? 3 : 2.6,
    d: rows >= 3 ? 3.3 : rows === 2 ? 2.9 : 2.3,
  };
}

/** The centres of the plot cells a plot covers, relative to the island. */
export function plotCells(plot: IslandPlot): { x: number; z: number }[] {
  const span = plot.span ?? 1;
  return Array.from({ length: span }, (_, k) => ({
    x: plot.x + (k - (span - 1) / 2) * ISLES_PLOT,
    z: plot.z,
  }));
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
export const ISLES_PLOT = 4;
/** Sand between the outermost plots' corners and the shore. */
const SHORE = 2.5;
/** An island with no rooms still holds its gate and reception. */
const MIN_RADIUS = 6;
/**
 * @internal Open water between any two islands' circles. The coasts inside
 * them are squarish (isles/islesPlaces.ts `shoreWobble`), so the water
 * between shores is wider: the prototype's tight cluster of short bridges.
 */
export const ISLES_GAP = 4;
/** @internal A slot's radius: an island of up to nine plots fits it. */
export const ISLES_SLOT_RADIUS = islandRadius(9);
/** A room with more than this many tabs is a tower (D3). */
const HOUSE_TABS = 6;
const DESKS_PER_FLOOR = 3;
const FOLDED_DESKS = TOWN_PRESENTATION_BOUNDS.foldedDesksPerRoom;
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

function roomPlot(room: IslandRoomInput, n: number): IslandPlot {
  const [cx, cz] = spiralCell(n);
  const shown = Math.min(room.desks, FOLDED_DESKS);
  const tower = room.desks > HOUSE_TABS;
  return {
    key: room.key,
    kind: tower ? "tower" : "house",
    floors: tower ? Math.ceil(shown / DESKS_PER_FLOOR) : 1,
    folded: Math.max(0, room.desks - FOLDED_DESKS),
    desks: shown,
    x: cx * ISLES_PLOT,
    z: cz * ISLES_PLOT,
  };
}

/** An island's plots and how many spiral cells they cover. */
function plotsOf(rooms: readonly IslandRoomInput[], civic: boolean) {
  const plots: IslandPlot[] = [];
  let cells = 0;
  if (civic)
    for (const key of ISLES_CIVIC_PLACES) {
      const span = CIVIC_SPAN[key] ?? 1;
      const first = spiralCell(cells);
      const last = spiralCell(cells + span - 1);
      plots.push({
        key,
        kind: "civic",
        floors: 1,
        folded: 0,
        x: ((first[0] + last[0]) / 2) * ISLES_PLOT,
        z: first[1] * ISLES_PLOT,
        ...(span > 1 ? { span } : {}),
      });
      cells += span;
    }
  rooms.forEach((room, n) => plots.push(roomPlot(room, cells + n)));
  return { plots, cells: cells + rooms.length };
}

const overlaps = (
  a: { x: number; z: number; radius: number },
  b: { x: number; z: number; radius: number },
) => Math.hypot(a.x - b.x, a.z - b.z) < a.radius + b.radius + ISLES_GAP - 1e-9;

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
  const homeGround = plotsOf(homeGroup?.rooms ?? [], true);
  const home: IslandLayout = {
    key: homeGroup?.key ?? "home",
    label: homeGroup?.label ?? "Home",
    home: true,
    group: homeGroup?.key ?? null,
    slot: 0,
    x: 0,
    z: 0,
    radius: islandRadius(homeGround.cells),
    plots: homeGround.plots,
  };
  const islands: IslandLayout[] = [home];
  const others = groups.filter((group) => group !== homeGroup);
  // Ring k's slots sit at least this far out: clear of everything before it,
  // and with neighbouring slots one gap apart.
  let floor = home.radius + ISLES_GAP + ISLES_SLOT_RADIUS;
  let index = 0;
  for (let k = 1; index < others.length; k++) {
    const count = RING_SLOTS * k;
    const spread =
      (ISLES_SLOT_RADIUS + ISLES_GAP / 2) / Math.sin(Math.PI / count);
    const base = Math.max(floor, spread);
    let outer = base + ISLES_SLOT_RADIUS;
    for (let j = 0; j < count && index < others.length; j++, index++) {
      const group = others[index]!;
      const { plots, cells } = plotsOf(group.rooms, false);
      const radius = islandRadius(cells);
      const angle = slotAngle(k, j);
      const ray = { x: Math.cos(angle), z: Math.sin(angle) };
      // As close to home as its slot's angle allows: the prototype's tight
      // cluster, each island pushed out only as far as it must go.
      let distance = Math.min(
        base + Math.max(0, radius - ISLES_SLOT_RADIUS),
        home.radius + ISLES_GAP + radius,
      );
      const at = (d: number) => ({
        x: ray.x * d,
        z: ray.z * d,
        radius,
      });
      for (
        let tries = 0;
        tries < PUSH_LIMIT &&
        islands.some((placed) => overlaps(placed, at(distance)));
        tries++
      )
        distance += PUSH_STEP;
      const { x, z } = at(distance);
      islands.push({
        key: group.key,
        label: group.label,
        home: false,
        group: group.key,
        slot: index + 1,
        x,
        z,
        radius,
        plots,
      });
      outer = Math.max(outer, distance + radius);
    }
    floor = outer + ISLES_GAP + ISLES_SLOT_RADIUS;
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
    )?.push({ key: room.key, desks: room.observedDeskCount });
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
