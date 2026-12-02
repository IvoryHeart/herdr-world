/**
 * The Library opened in place (town-library-inside D1–D6): what its reading
 * room and its floors hold, and where each thing stands in world pixels.
 * Pure: the catalog the service derived goes in (its sources, each agent's
 * reading list and counts) and boxes come out; nothing here counts files for
 * a count the service gives. TownLibraryInPlace.tsx shows it and
 * townLibraryInsidePaint.ts paints it.
 *
 * The reading room is the house's front room: shelves on the back wall (one
 * bookcase for Yours, one per project with active agents), the Made by
 * agents board left of them, and agents at reading tables, one table per
 * project in the order of the project's latest activity. The second level,
 * All shelves, grows the house upward a floor at a time: Yours at the
 * bottom, then projects (at most six floors, the rest on More projects),
 * then Agents, the named subagent memory.
 */

import {
  memoryHarness,
  type MemoryAgent,
  type MemoryCatalog,
  type MemoryEntry,
  type MemoryReadingList,
  type MemorySource,
} from "../../../../shared/memory";
import {
  TOWN_IN_PLACE_DENSITY as D,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlace";

/** Agents seated at most; past that, the last seat is "+ N more". @internal */
export const LIBRARY_SEATS = 12;
/** Project floors at most; past that, the last one is More projects. @internal */
export const LIBRARY_PROJECT_FLOORS = 6;
/** Bookcases on the back wall at most (Yours and projects, else More). */
const WALL_CASES = 5;
/** One floor of All shelves, in world pixels. @internal */
export const LIBRARY_FLOOR_HEIGHT = 48;

/** When each agent (pane ID) was last active, from World. */
export type LibraryActivity = Readonly<Record<string, number>>;

/** A host's agents' activity, as World published it (memoryTargets.ts). */
export function libraryActivity(
  host: { agents?: Readonly<Record<string, { activeAt: number }>> } | null,
): LibraryActivity {
  const activity: Record<string, number> = {};
  for (const [id, agent] of Object.entries(host?.agents ?? {}))
    activity[id] = agent.activeAt;
  return activity;
}

/** A floor of All shelves, and the back-wall case that leads up to it. */
export type LibraryFloor = {
  /** "yours", "project:<id>", "more" or "agents". */
  id: string;
  label: string;
  /** Its sources, one bookcase each, in shelf order. */
  sources: readonly MemorySource[];
};

/** A bookcase on the reading room's back wall. */
export type LibraryWallCase = {
  /** The floor it leads up to; "all" for More projects. */
  id: string;
  label: string;
  /** Its files: the books on it. */
  entries: readonly MemoryEntry[];
  /** Live agents reading any of its sources. */
  readers: number;
};

/** An agent at a reading table, with its reading list. */
export type LibrarySeat = {
  agent: MemoryAgent;
  reading: MemoryReadingList;
};

/** A reading table: one project's run of seats. */
export type LibraryTable = {
  project: string | null;
  /** Its seats, as indexes into the seat list (to exclusive). */
  from: number;
  to: number;
};

const KIND_ORDER: Record<MemorySource["kind"], number> = {
  instructions: 0,
  rules: 1,
  memory: 2,
};

const bySourceOrder = (a: MemorySource, b: MemorySource) =>
  KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.path.localeCompare(b.path);

/** Entries by source, each source's in shelf order (MEMORY.md first). */
function entriesBySource(catalog: MemoryCatalog) {
  const map = new Map<string, MemoryEntry[]>();
  for (const entry of catalog.entries) {
    const list = map.get(entry.source_id);
    if (list) list.push(entry);
    else map.set(entry.source_id, [entry]);
  }
  for (const list of map.values())
    list.sort(
      (a, b) =>
        Number(b.path === "MEMORY.md") - Number(a.path === "MEMORY.md") ||
        a.path.localeCompare(b.path),
    );
  return map;
}

/**
 * The agents that read memory here, in seat order: their projects by latest
 * activity, then each project's agents most recently active first. Agents of
 * harnesses without a memory adapter have no reading list and never sit.
 */
export function librarySeats(
  catalog: MemoryCatalog,
  activity: LibraryActivity,
): LibrarySeat[] {
  const readings = new Map(catalog.readers.map((r) => [r.agent_id, r]));
  const order = new Map(
    catalog.agents.map((agent, index) => [agent.id, index]),
  );
  const seats = catalog.agents.flatMap((agent) => {
    const reading = readings.get(agent.id);
    return reading && memoryHarness(agent.harness) ? [{ agent, reading }] : [];
  });
  const latest = new Map<string | null, number>();
  for (const { agent } of seats) {
    const at = activity[agent.id] ?? 0;
    latest.set(
      agent.project_id,
      Math.max(latest.get(agent.project_id) ?? 0, at),
    );
  }
  const first = new Map<string | null, number>();
  for (const { agent } of seats)
    if (!first.has(agent.project_id))
      first.set(agent.project_id, order.get(agent.id) ?? 0);
  return seats.sort(
    (a, b) =>
      (latest.get(b.agent.project_id) ?? 0) -
        (latest.get(a.agent.project_id) ?? 0) ||
      (first.get(a.agent.project_id) ?? 0) -
        (first.get(b.agent.project_id) ?? 0) ||
      (activity[b.agent.id] ?? 0) - (activity[a.agent.id] ?? 0) ||
      (order.get(a.agent.id) ?? 0) - (order.get(b.agent.id) ?? 0),
  );
}

/**
 * The seats shown: at most `capacity` (LIBRARY_SEATS by default), the last
 * "+ N more" past that.
 * @internal librarySeating's step, exported for its tests.
 */
export function librarySeated(
  seats: readonly LibrarySeat[],
  capacity = LIBRARY_SEATS,
) {
  if (seats.length <= capacity) return { seated: seats, more: 0 };
  const seated = seats.slice(0, Math.max(0, capacity - 1));
  return { seated, more: seats.length - seated.length };
}

/**
 * The seats that fit the reading room's one row along a wall `width` world
 * pixels wide: at most LIBRARY_SEATS, fewer when the tables' gaps leave less
 * room, so however many agents read here none sits outside the house;
 * "+ N more" (which opens the search) stands for the rest.
 */
export function librarySeating(seats: readonly LibrarySeat[], width: number) {
  const span = width - 8;
  for (
    let capacity = Math.min(LIBRARY_SEATS, seats.length);
    capacity > 0;
    capacity -= 1
  ) {
    const { seated, more } = librarySeated(seats, capacity);
    const tables = libraryTables(seated);
    const slots = seated.length + (more ? 1 : 0);
    const gaps = Math.max(0, tables.length - (more ? 0 : 1)) * TABLE_GAP;
    if (slots * AGENT.w + gaps <= span) return { seated, more, tables };
  }
  return { seated: [], more: seats.length, tables: [] };
}

/**
 * Consecutive seats of one project make its table.
 * @internal librarySeating's step, exported for its tests.
 */
export function libraryTables(seated: readonly LibrarySeat[]): LibraryTable[] {
  const tables: LibraryTable[] = [];
  seated.forEach(({ agent }, index) => {
    const last = tables.at(-1);
    if (last && last.project === agent.project_id) last.to = index + 1;
    else tables.push({ project: agent.project_id, from: index, to: index + 1 });
  });
  return tables;
}

/**
 * The projects in floor order: those with active agents first (by latest
 * activity, as their tables), then the rest by their files' latest change.
 */
function projectOrder(catalog: MemoryCatalog, activity: LibraryActivity) {
  const seated = librarySeats(catalog, activity);
  const active: string[] = [];
  for (const { agent } of seated)
    if (agent.project_id && !active.includes(agent.project_id))
      active.push(agent.project_id);
  const changed = new Map<string, number>();
  const sources = new Map(catalog.sources.map((s) => [s.id, s]));
  for (const entry of catalog.entries)
    for (const id of sources.get(entry.source_id)?.project_ids ?? [])
      changed.set(id, Math.max(changed.get(id) ?? 0, entry.modified_at));
  const rest = catalog.projects
    .map((project) => project.id)
    .filter((id) => !active.includes(id))
    .sort((a, b) => (changed.get(b) ?? 0) - (changed.get(a) ?? 0));
  return { active, all: [...active, ...rest] };
}

const projectSources = (catalog: MemoryCatalog, ids: readonly string[]) =>
  catalog.sources
    .filter(
      (source) =>
        source.scope === "project" &&
        source.project_ids.some((id) => ids.includes(id)),
    )
    .sort(bySourceOrder);

/**
 * Room names as World publishes them (memoryTargets.ts), by workspace ID.
 * A project's label is World's room name; the catalog's label stands only
 * for a project World no longer has.
 */
export type LibraryRooms = Readonly<Record<string, string>>;

const projectLabel = (
  catalog: MemoryCatalog,
  id: string,
  rooms: LibraryRooms,
) =>
  rooms[id] ??
  catalog.projects.find((project) => project.id === id)?.label ??
  id;

/**
 * All shelves' floors from the bottom: Yours, each project (at most
 * LIBRARY_PROJECT_FLOORS, the last More projects past that), then Agents.
 * A floor with no source is left out.
 */
export function libraryFloors(
  catalog: MemoryCatalog,
  activity: LibraryActivity,
  rooms: LibraryRooms = {},
): LibraryFloor[] {
  const floors: LibraryFloor[] = [];
  const yours = catalog.sources
    .filter((source) => source.scope === "user")
    .sort(bySourceOrder);
  if (yours.length)
    floors.push({ id: "yours", label: "Yours", sources: yours });
  const projects = projectOrder(catalog, activity).all.filter(
    (id) => projectSources(catalog, [id]).length,
  );
  const own =
    projects.length > LIBRARY_PROJECT_FLOORS
      ? projects.slice(0, LIBRARY_PROJECT_FLOORS - 1)
      : projects;
  for (const id of own)
    floors.push({
      id: `project:${id}`,
      label: projectLabel(catalog, id, rooms),
      sources: projectSources(catalog, [id]),
    });
  const rest = projects.slice(own.length);
  if (rest.length)
    floors.push({
      id: "more",
      label: "More projects",
      sources: projectSources(catalog, rest),
    });
  const agents = catalog.sources
    .filter((source) => source.scope === "agent")
    .sort(bySourceOrder);
  if (agents.length)
    floors.push({ id: "agents", label: "Agents", sources: agents });
  return floors;
}

/**
 * The back wall's bookcases: Yours and one per project with active agents,
 * at most WALL_CASES; past that the last is More projects, which leads to
 * All shelves. Each holds its scope's files.
 */
export function libraryWallCases(
  catalog: MemoryCatalog,
  activity: LibraryActivity,
  rooms: LibraryRooms = {},
): LibraryWallCase[] {
  const entries = entriesBySource(catalog);
  const caseOf = (
    id: string,
    label: string,
    sources: readonly MemorySource[],
  ): LibraryWallCase => {
    const readers = new Set(sources.flatMap((source) => source.agent_ids));
    return {
      id,
      label,
      entries: sources.flatMap((source) => entries.get(source.id) ?? []),
      readers: readers.size,
    };
  };
  const cases: LibraryWallCase[] = [];
  const yours = catalog.sources.filter((source) => source.scope === "user");
  if (yours.length)
    cases.push(caseOf("yours", "Yours", [...yours].sort(bySourceOrder)));
  const active = projectOrder(catalog, activity).active.filter(
    (id) => projectSources(catalog, [id]).length,
  );
  const room = WALL_CASES - cases.length;
  const own = active.length > room ? active.slice(0, room - 1) : active;
  for (const id of own)
    cases.push(
      caseOf(
        `project:${id}`,
        projectLabel(catalog, id, rooms),
        projectSources(catalog, [id]),
      ),
    );
  const rest = active.slice(own.length);
  if (rest.length)
    cases.push(caseOf("all", "More projects", projectSources(catalog, rest)));
  return cases;
}

/** Where the reading room's things stand, in world pixels. */
export type LibraryRoomLayout = {
  board: TownBox;
  cases: readonly TownBox[];
  /** Each seat's agent box (a close-up character, 14 × 20). */
  seats: readonly TownBox[];
  /** The "+ N more" seat, if any. */
  more: TownBox | null;
  tables: readonly TownBox[];
};

/** A close-up character's size in world pixels (56 × 80 art pixels). */
const AGENT = { w: 56 / D, h: 80 / D };
/** World pixels between two reading tables. */
const TABLE_GAP = 6;

/** The house's art: its eave and plinth rows, below a tile of roof. */
const ROOF = 16;
const EAVE = 30;
const PLINTH_FROM_FOOT = 6;
const SIDE = 4;

/** The front wall that fades, inside the house's box. @internal */
export function libraryWall(box: TownBox): TownBox {
  return {
    x0: box.x0 + SIDE,
    y0: box.y0 + ROOF + EAVE,
    x1: box.x1 - SIDE,
    y1: box.y1 - PLINTH_FROM_FOOT,
  };
}

/** The Library's shape over its building's box, grown by `floors` floors. */
export function libraryShape(box: TownBox, floors: number): TownInPlaceShape {
  return {
    box,
    wall: libraryWall(box),
    keep: null,
    rise: floors * LIBRARY_FLOOR_HEIGHT + (floors ? ROOF : 0),
    artPixel: 1 / D,
    door: { x: (box.x0 + box.x1) / 2, y: box.y1 },
  };
}

/**
 * The reading room in the wall: the board at the left of the back wall, the
 * cases right of it, and one row of seats at tables along the front.
 */
export function libraryRoomLayout(
  wall: TownBox,
  cases: number,
  seats: number,
  more: boolean,
  tables: readonly LibraryTable[],
): LibraryRoomLayout {
  const board = {
    x0: wall.x0 + 3,
    y0: wall.y0 + 4,
    x1: wall.x0 + 41,
    y1: wall.y0 + 28,
  };
  const left = board.x1 + 5;
  const right = wall.x1 - 3;
  const gap = 3;
  const n = Math.max(1, cases);
  const width = Math.min(34, (right - left - gap * (n - 1)) / n);
  const start = left + (right - left - (width * n + gap * (n - 1))) / 2;
  const caseBoxes = Array.from({ length: cases }, (_, index) => ({
    x0: start + index * (width + gap),
    y0: wall.y0 + 2,
    x1: start + index * (width + gap) + width,
    y1: wall.y0 + 30,
  }));
  // One row of seats; a gap between tables; "+ N more" takes the last seat.
  const slots = seats + (more ? 1 : 0);
  const tableGap = TABLE_GAP;
  const gaps = Math.max(0, tables.length - 1) * tableGap;
  const span = wall.x1 - wall.x0 - 8;
  const pitch = Math.min(
    36,
    Math.max(AGENT.w, (span - gaps) / Math.max(1, slots)),
  );
  const used = pitch * slots + gaps;
  let x = wall.x0 + 4 + (span - used) / 2;
  const top = wall.y1 - 8 - AGENT.h;
  const seatBoxes: TownBox[] = [];
  const tableBoxes: TownBox[] = [];
  for (const [index, table] of tables.entries()) {
    if (index) x += tableGap;
    const x0 = x;
    for (let seat = table.from; seat < table.to; seat += 1) {
      const cx = x + pitch / 2;
      seatBoxes.push({
        x0: cx - AGENT.w / 2,
        y0: top,
        x1: cx + AGENT.w / 2,
        y1: top + AGENT.h,
      });
      x += pitch;
    }
    tableBoxes.push({ x0: x0 + 1, y0: top + 12, x1: x - 1, y1: top + 18 });
  }
  const moreBox = more
    ? {
        x0: x + (tables.length ? tableGap : 0),
        y0: top,
        x1: x + pitch,
        y1: top + AGENT.h,
      }
    : null;
  return {
    board,
    cases: caseBoxes,
    seats: seatBoxes,
    more: moreBox,
    tables: tableBoxes,
  };
}

/** Each floor's box in the grown part above the house, from the bottom. */
export function libraryFloorBoxes(box: TownBox, floors: number): TownBox[] {
  return Array.from({ length: floors }, (_, index) => ({
    x0: box.x0 + SIDE,
    y0: box.y0 - (index + 1) * LIBRARY_FLOOR_HEIGHT,
    x1: box.x1 - SIDE,
    y1: box.y0 - index * LIBRARY_FLOOR_HEIGHT,
  }));
}

/** A floor's bookcases, one per source, spread along it. */
export function libraryFloorCases(floor: TownBox, count: number): TownBox[] {
  const gap = 4;
  const n = Math.max(1, count);
  const width = Math.min(30, (floor.x1 - floor.x0 - 8 - gap * (n - 1)) / n);
  const pitch = (floor.x1 - floor.x0 - 8) / n;
  return Array.from({ length: count }, (_, index) => {
    const cx = floor.x0 + 4 + pitch * (index + 0.5);
    return {
      x0: cx - width / 2,
      y0: floor.y0 + 8,
      x1: cx + width / 2,
      y1: floor.y0 + 36,
    };
  });
}

/** Rows of books a case holds, and how wide one book is (world pixels). */
const SHELF_ROWS = 3;
const BOOK_WIDTH = 2;

/**
 * Where a case's books stand, in reading order (rows top to bottom), as
 * many as fit; the case's own files come first and the rest is filler.
 */
export function libraryBookSlots(caseBox: TownBox): TownBox[] {
  const inner = {
    x0: caseBox.x0 + 2,
    x1: caseBox.x1 - 2,
    y0: caseBox.y0 + 3,
    y1: caseBox.y1 - 2,
  };
  const row = (inner.y1 - inner.y0) / SHELF_ROWS;
  const perRow = Math.max(1, Math.floor((inner.x1 - inner.x0) / BOOK_WIDTH));
  const slots: TownBox[] = [];
  for (let r = 0; r < SHELF_ROWS; r += 1) {
    const base = Math.round((inner.y0 + (r + 1) * row) * D) / D - 1;
    for (let c = 0; c < perRow; c += 1)
      slots.push({
        x0: inner.x0 + c * BOOK_WIDTH,
        y0: base - Math.max(3, row - 3),
        x1: inner.x0 + (c + 1) * BOOK_WIDTH - 0.5,
        y1: base,
      });
  }
  return slots;
}

/** A floor's frame for the camera: the floor and a little of its neighbours. */
export function libraryFloorFrame(floor: TownBox, house: TownBox): TownBox {
  return { x0: house.x0, y0: floor.y0 - 8, x1: house.x1, y1: floor.y1 + 8 };
}

/** The files a case's sources hold (a floor's bookcase). */
export function libraryCaseEntries(
  catalog: MemoryCatalog,
  source: MemorySource,
): MemoryEntry[] {
  return entriesBySource(catalog).get(source.id) ?? [];
}

const SOURCE_KINDS: readonly MemorySource["kind"][] = [
  "instructions",
  "rules",
  "memory",
];

/**
 * The agent (and kind) a Library card is for: `what:<agent>` (what it
 * reads) or `kind:<agent>:<kind>` (a count chip's shelves). Agent IDs are
 * pane IDs and may hold colons themselves (a Herdr TUI pane is `w1:p1`), so
 * the agent is everything between the prefix and, for a kind card, its last
 * colon; null for any other card.
 */
export function libraryCardAgent(
  id: string | null | undefined,
): { agentId: string; kind?: MemorySource["kind"] } | null {
  if (id?.startsWith("what:")) return { agentId: id.slice(5) };
  if (!id?.startsWith("kind:")) return null;
  const at = id.lastIndexOf(":");
  const kind = id.slice(at + 1) as MemorySource["kind"];
  if (at <= 4 || !SOURCE_KINDS.includes(kind)) return null;
  return { agentId: id.slice(5, at), kind };
}
