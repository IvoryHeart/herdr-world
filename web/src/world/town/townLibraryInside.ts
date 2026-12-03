/**
 * The Library opened in place (town-library-inside): what its reading room
 * and its project floors hold, and where each thing stands in world pixels.
 * Pure: the catalog the service derived goes in (its sources, each agent's
 * reading list, the things to fix) and boxes come out; nothing here counts
 * a file for a count the service gives. TownLibraryInPlace.tsx shows it and
 * townLibraryInsidePaint.ts paints it.
 *
 * Both levels stand inside the same house, behind its faded front wall. The
 * reading room has a beam of plaques over its bookcases: Yours, the projects
 * by activity (at most three, two on a phone) and More, with the Made by
 * agents board left of them on a desktop; agents sit at the table in front
 * of their project's bookcase, two at most, "+N more" below for the rest. A
 * project floor (the second level, opened inside the house) has one bookcase
 * per source, a missing one as an outline, and one table of its agents.
 */

import {
  memoryHarness,
  type MemoryAgent,
  type MemoryCatalog,
  type MemoryEntry,
  type MemoryFix,
  type MemoryReadingList,
  type MemorySource,
} from "../../../../shared/memory";
import {
  TOWN_IN_PLACE_DENSITY as D,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlace";

/**
 * Agents at one reading-room table at most; "+N more" stands for the rest.
 * @internal Exported for its unit test.
 */
export const LIBRARY_TABLE_SEATS = 2;
/** Agents at a project floor's table at most, on a desktop and a phone. */
const FLOOR_SEATS = { desktop: 6, phone: 4 };
/** Projects with their own bookcase in the reading room at most. */
const ROOM_PROJECTS = { desktop: 3, phone: 2 };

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

/** An agent that reads here, with its reading list. */
export type LibrarySeat = {
  agent: MemoryAgent;
  reading: MemoryReadingList;
};

/** A plaque on the beam: a name and one line, amber when there is a fix. */
export type LibraryPlaque = {
  name: string;
  /** Its line on a desktop, and the shorter one a phone shows. */
  line: string;
  short: string;
  warn: boolean;
};

/** A book on a case: its file, and whether its readers skip it. */
export type LibraryBook = { entry: MemoryEntry; skipped: boolean };

/** A reading-room bookcase and the table in front of it. */
export type LibraryRoomCase = {
  /** "yours", "project:<id>" or "more". */
  id: string;
  /** The floor pressing it opens. */
  floor: string;
  plaque: LibraryPlaque;
  books: readonly LibraryBook[];
  /** The agents at its table, in seat order, and how many more read here. */
  seated: readonly LibrarySeat[];
  more: number;
};

/** A project floor's bookcase: one source. */
type LibrarySourceCase = {
  source: MemorySource;
  plaque: LibraryPlaque;
  books: readonly LibraryBook[];
};

/** A floor: Yours or one project, its sources and its readers. */
export type LibraryFloor = {
  /** "yours" or "project:<id>". */
  id: string;
  label: string;
  cases: readonly LibrarySourceCase[];
  seated: readonly LibrarySeat[];
  more: number;
};

const KIND_ORDER: Record<MemorySource["kind"], number> = {
  instructions: 0,
  rules: 1,
  memory: 2,
};
const SCOPE_ORDER: Record<MemorySource["scope"], number> = {
  user: 0,
  project: 1,
  agent: 2,
};

const bySourceOrder = (a: MemorySource, b: MemorySource) =>
  SCOPE_ORDER[a.scope] - SCOPE_ORDER[b.scope] ||
  KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
  a.path.localeCompare(b.path);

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

/** A project's sources: its own and its subagents', in shelf order. */
const projectSources = (catalog: MemoryCatalog, id: string) =>
  catalog.sources
    .filter(
      (source) => source.scope !== "user" && source.project_ids.includes(id),
    )
    .sort(bySourceOrder);

const userSources = (catalog: MemoryCatalog) =>
  catalog.sources
    .filter((source) => source.scope === "user")
    .sort(bySourceOrder);

/**
 * The projects with sources, in floor order: those with agents reading
 * first (by latest activity, as their agents sit), then the rest by their
 * files' latest change.
 */
function projectOrder(
  catalog: MemoryCatalog,
  seats: readonly LibrarySeat[],
): string[] {
  const active: string[] = [];
  for (const { agent } of seats)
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
  return [...active, ...rest].filter(
    (id) => projectSources(catalog, id).length,
  );
}

/** Whether a file is skipped by everyone reading it: empty, refused or hidden. */
function skippedByAll(entry: MemoryEntry) {
  if (entry.state !== "available" || entry.size === 0) return true;
  const loads = Object.values(entry.harness_loads);
  return loads.length > 0 && loads.every((load) => load?.mode === "shadowed");
}

/** Books in shelf order, the skipped ones lying flat at the end. */
function shelve(
  entries: readonly MemoryEntry[],
  skipped: (entry: MemoryEntry) => boolean,
): LibraryBook[] {
  const books = entries.map((entry) => ({ entry, skipped: skipped(entry) }));
  return [
    ...books.filter((book) => !book.skipped),
    ...books.filter((book) => book.skipped),
  ];
}

const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

/** The seats shown at a table of `capacity`, and how many more read there. */
function seat(seats: readonly LibrarySeat[], capacity: number) {
  return {
    seated: seats.slice(0, capacity),
    more: Math.max(0, seats.length - capacity),
  };
}

/** The floor a project's agents and files are on: its own, else Yours. */
export function libraryFloorOf(
  catalog: MemoryCatalog,
  projectId: string | null,
): string {
  return projectId && projectSources(catalog, projectId).length
    ? `project:${projectId}`
    : "yours";
}

/**
 * The reading room's bookcases: Yours, then the projects by activity (at
 * most ROOM_PROJECTS, More past that, which opens the first project it
 * holds). Each has its plaque and the agents at its table: a project's
 * agents at its own, More's at More's, and agents of no project with a
 * source at Yours'.
 */
export function libraryRoom(
  catalog: MemoryCatalog,
  activity: LibraryActivity,
  rooms: LibraryRooms,
  phone: boolean,
): LibraryRoomCase[] {
  const entries = entriesBySource(catalog);
  const seats = librarySeats(catalog, activity);
  const projects = projectOrder(catalog, seats);
  const room = ROOM_PROJECTS[phone ? "phone" : "desktop"];
  const own = projects.length > room ? projects.slice(0, room) : projects;
  const rest = projects.slice(own.length);
  const fixes = (id: string) =>
    catalog.fixes.filter((fix) => fix.project_id === id);
  const at = (ids: readonly (string | null)[]) =>
    seat(
      seats.filter(({ agent }) => ids.includes(agent.project_id)),
      LIBRARY_TABLE_SEATS,
    );
  const cases: LibraryRoomCase[] = [];
  const yours = userSources(catalog).flatMap(
    (source) => entries.get(source.id) ?? [],
  );
  if (yours.length || userSources(catalog).length)
    cases.push({
      id: "yours",
      floor: "yours",
      plaque: {
        name: "Yours",
        line: `${files(yours.length)} · all projects`,
        short: files(yours.length),
        warn: false,
      },
      books: shelve(yours, skippedByAll),
      ...seat(
        seats.filter(
          ({ agent }) =>
            !agent.project_id || !projects.includes(agent.project_id),
        ),
        LIBRARY_TABLE_SEATS,
      ),
    });
  for (const id of own) {
    const books = projectSources(catalog, id).flatMap(
      (source) => entries.get(source.id) ?? [],
    );
    const mine = fixes(id);
    const bare = mine.some((fix) => fix.kind === "no-instructions");
    const count = mine.filter((fix) => fix.kind !== "no-instructions").length;
    cases.push({
      id: `project:${id}`,
      floor: `project:${id}`,
      plaque: {
        name: projectLabel(catalog, id, rooms),
        line: bare
          ? "No instructions"
          : count
            ? `${files(books.length)} · ${count} to fix`
            : files(books.length),
        short: bare
          ? "No instr."
          : count
            ? `${count} to fix`
            : files(books.length),
        warn: bare || count > 0,
      },
      books: shelve(books, skippedByAll),
      ...at([id]),
    });
  }
  if (rest.length) {
    const books = rest.flatMap((id) =>
      projectSources(catalog, id).flatMap(
        (source) => entries.get(source.id) ?? [],
      ),
    );
    const line = `${rest.length} ${rest.length === 1 ? "project" : "projects"}`;
    cases.push({
      id: "more",
      floor: `project:${rest[0]}`,
      plaque: { name: "More", line, short: line, warn: false },
      books: shelve(books, skippedByAll),
      ...at(rest),
    });
  }
  return cases;
}

/** The floors the path's menu switches between: Yours, then each project. */
export function libraryFloorChoices(
  catalog: MemoryCatalog,
  activity: LibraryActivity,
  rooms: LibraryRooms,
): { id: string; label: string }[] {
  const seats = librarySeats(catalog, activity);
  return [
    ...(userSources(catalog).length ? [{ id: "yours", label: "Yours" }] : []),
    ...projectOrder(catalog, seats).map((id) => ({
      id: `project:${id}`,
      label: projectLabel(catalog, id, rooms),
    })),
  ];
}

/** The last part of a path; a dot folder keeps its parent (".claude/rules"). */
export function librarySourceName(source: MemorySource) {
  const parts = source.path.split("/").filter(Boolean);
  const last = parts.at(-1) ?? source.path;
  const parent = parts.at(-2);
  return source.shape === "directory" &&
    source.scope !== "agent" &&
    parent?.startsWith(".")
    ? `${parent}/${last}`
    : last;
}

const KIND_WORDS: Record<MemorySource["kind"], string> = {
  instructions: "Instructions",
  rules: "Rules",
  memory: "Memory",
};

/** A source's plaque: its name, and its count or what to fix in it. */
function sourcePlaque(
  source: MemorySource,
  count: number,
  fixes: readonly MemoryFix[],
  harnessName: (harness: string) => string,
): LibraryPlaque {
  const name = librarySourceName(source);
  const plaque = (line: string, warn = false) => ({
    name,
    line,
    short: line,
    warn,
  });
  if (source.state === "missing") return plaque("No file yet");
  if (source.state === "refused") return plaque("Can't read", true);
  const hidden = fixes.find(
    (fix) => fix.kind === "hidden" && fix.source_id === source.id,
  );
  if (hidden?.harness)
    return plaque(`Hidden for ${harnessName(hidden.harness)}`, true);
  const empty = fixes.filter(
    (fix) => fix.kind === "empty" && fix.source_id === source.id,
  ).length;
  const kind = source.scope === "agent" ? "Subagent" : KIND_WORDS[source.kind];
  if (empty) return plaque(`${KIND_WORDS[source.kind]} · ${empty} empty`, true);
  return plaque(`${kind} · ${count}`);
}

/**
 * One floor: Yours (every user-scope source) or a project (its sources and
 * its subagents'), one bookcase per source, missing ones included; and its
 * table, the agents reading there (FLOOR_SEATS, "+N more" past that). With
 * `chosen`, the books that agent skips lie flat; otherwise those everyone
 * skips do. Null for a floor the catalog no longer has.
 */
export function libraryFloor(
  catalog: MemoryCatalog,
  activity: LibraryActivity,
  rooms: LibraryRooms,
  floor: string,
  phone: boolean,
  harnessName: (harness: string) => string,
  chosen: MemoryReadingList | null = null,
): LibraryFloor | null {
  const project = floor.startsWith("project:") ? floor.slice(8) : null;
  if (floor !== "yours" && !project) return null;
  const sources = project
    ? projectSources(catalog, project)
    : userSources(catalog);
  if (!sources.length) return null;
  const entries = entriesBySource(catalog);
  const modes = chosen
    ? new Map(chosen.files.map((file) => [file.entry_id, file.mode]))
    : null;
  const skipped = (entry: MemoryEntry) => {
    const mode = modes?.get(entry.id);
    return mode
      ? mode !== "startup-candidate" && mode !== "on-demand"
      : skippedByAll(entry);
  };
  const seats = librarySeats(catalog, activity).filter(({ agent }) =>
    project
      ? agent.project_id === project
      : sources.some((source) => source.agent_ids.includes(agent.id)),
  );
  return {
    id: floor,
    label: project ? projectLabel(catalog, project, rooms) : "Yours",
    cases: sources.map((source) => {
      const mine = entries.get(source.id) ?? [];
      return {
        source,
        plaque: sourcePlaque(source, mine.length, catalog.fixes, harnessName),
        books: shelve(mine, skipped),
      };
    }),
    ...seat(seats, FLOOR_SEATS[phone ? "phone" : "desktop"]),
  };
}

/** A close-up character at half size, in world pixels (28 × 40 art pixels). */
const AGENT = { w: 28 / D, h: 40 / D };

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

/**
 * The Library's shape over its building's box: both levels open inside
 * the house, which keeps its size.
 */
export function libraryShape(box: TownBox): TownInPlaceShape {
  return {
    box,
    wall: libraryWall(box),
    keep: null,
    rise: 0,
    inside: true,
    artPixel: 1 / D,
    door: { x: (box.x0 + box.x1) / 2, y: box.y1 },
  };
}

/** Where a level's things stand inside the wall, in world pixels. */
export type LibraryLayout = {
  /** The beam the plaques sit on. */
  beam: TownBox;
  /** The Made by agents board and its plaque (a desktop reading room). */
  board: TownBox | null;
  boardPlaque: TownBox | null;
  cases: readonly TownBox[];
  /** Each case's plaque on the beam. */
  plaques: readonly TownBox[];
  /** The table the agents sit at, across the room. */
  table: TownBox;
  /** Each table's seats: the agent's box and its nameplate. */
  seats: readonly (readonly { agent: TownBox; plate: TownBox }[])[];
  /** Each table's "+N more" plate, if it has more. */
  more: readonly (TownBox | null)[];
};

/** World pixels: the beam (taller on a phone, whose text is larger). */
const BEAM = { desktop: 9, phone: 15 };
/** The table's top, from the wall's foot, and its front's height. */
const TABLE_FROM_FOOT = 11;
const TABLE_FRONT = 4;

function spread(x0: number, x1: number, count: number, max: number, gap = 2) {
  const n = Math.max(1, count);
  const width = Math.min(max, (x1 - x0 - gap * (n - 1)) / n);
  const start = x0 + (x1 - x0 - (width * n + gap * (n - 1))) / 2;
  return Array.from({ length: count }, (_, index) => ({
    x0: start + index * (width + gap),
    x1: start + index * (width + gap) + width,
  }));
}

/** An agent standing behind the table at `cx`, and its nameplate. */
function seatAt(cx: number, table: TownBox, plate: number) {
  return {
    agent: {
      x0: cx - AGENT.w / 2,
      y0: table.y0 + 3 - AGENT.h,
      x1: cx + AGENT.w / 2,
      y1: table.y0 + 3,
    },
    plate: {
      x0: cx - plate / 2,
      y0: table.y0 + 1,
      x1: cx + plate / 2,
      y1: table.y1,
    },
  };
}

/**
 * The reading room in the wall: the beam with a plaque per case, the board
 * left of the cases on a desktop, and the table along the front with each
 * case's agents in front of it and its "+N more" plate on the floor below.
 */
export function libraryRoomLayout(
  wall: TownBox,
  tables: readonly { seated: number; more: number }[],
  phone: boolean,
): LibraryLayout {
  const beam = { ...wall, y1: wall.y0 + BEAM[phone ? "phone" : "desktop"] };
  const table = {
    x0: wall.x0 + 2,
    y0: wall.y1 - TABLE_FROM_FOOT,
    x1: wall.x1 - 2,
    y1: wall.y1 - TABLE_FROM_FOOT + TABLE_FRONT,
  };
  const board = phone
    ? null
    : { x0: wall.x0 + 3, y0: beam.y1 + 3, x1: wall.x0 + 35, y1: beam.y1 + 19 };
  const boardPlaque = board
    ? { x0: board.x0, y0: board.y1 + 1, x1: board.x1, y1: table.y0 - 1 }
    : null;
  const left = board ? board.x1 + 4 : wall.x0 + 3;
  const columns = spread(left, wall.x1 - 3, tables.length, 40);
  const cases = columns.map((column) => ({
    ...column,
    y0: beam.y1 + 1,
    y1: table.y0 + 1,
  }));
  const plaques = columns.map((column) => ({
    ...column,
    y0: beam.y0 + 0.5,
    y1: beam.y1 - 0.5,
  }));
  const seats = columns.map((column, index) => {
    const n = tables[index]!.seated;
    const w = column.x1 - column.x0;
    return Array.from({ length: n }, (_, at) =>
      seatAt(
        column.x0 + (n === 1 ? w / 2 : (w * (at * 2 + 1)) / (n * 2)),
        table,
        Math.min(w / Math.max(1, n) - 1, 16),
      ),
    );
  });
  const more = columns.map((column, index) =>
    tables[index]!.more
      ? {
          x0: (column.x0 + column.x1) / 2 - 7,
          y0: table.y1 + 1.5,
          x1: (column.x0 + column.x1) / 2 + 7,
          y1: Math.min(wall.y1 - 0.5, table.y1 + 5.5),
        }
      : null,
  );
  return { beam, board, boardPlaque, cases, plaques, table, seats, more };
}

/**
 * A project floor in the wall: the beam with a plaque per source, one
 * bookcase per source across the room, and one table of its agents with
 * "+N more" after the last.
 */
export function libraryFloorLayout(
  wall: TownBox,
  sources: number,
  seated: number,
  more: boolean,
  phone: boolean,
): LibraryLayout {
  const beam = { ...wall, y1: wall.y0 + BEAM[phone ? "phone" : "desktop"] };
  const table = {
    x0: wall.x0 + 2,
    y0: wall.y1 - TABLE_FROM_FOOT,
    x1: wall.x1 - 2,
    y1: wall.y1 - TABLE_FROM_FOOT + TABLE_FRONT,
  };
  const columns = spread(wall.x0 + 3, wall.x1 - 3, sources, 30);
  const pitch = phone ? 12 : 16;
  const slots = seated + (more ? 1 : 0);
  const start = (wall.x0 + wall.x1) / 2 - (slots * pitch) / 2;
  const seats = Array.from({ length: seated }, (_, at) =>
    seatAt(start + pitch * (at + 0.5), table, pitch - 1),
  );
  const cx = start + pitch * (seated + 0.5);
  return {
    beam,
    board: null,
    boardPlaque: null,
    cases: columns.map((column) => ({
      ...column,
      y0: beam.y1 + 1,
      y1: table.y0 + 1,
    })),
    plaques: columns.map((column) => ({
      ...column,
      y0: beam.y0 + 0.5,
      y1: beam.y1 - 0.5,
    })),
    table,
    seats: [seats],
    more: [
      more
        ? {
            x0: cx - pitch / 2 + 0.5,
            y0: table.y0 + 1,
            x1: cx + pitch / 2 - 0.5,
            y1: table.y1,
          }
        : null,
    ],
  };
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
    y0: caseBox.y0 + 2,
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
        y0: base - Math.max(2, row - 2.5),
        x1: inner.x0 + (c + 1) * BOOK_WIDTH - 0.5,
        y1: base,
      });
  }
  return slots;
}

/**
 * Where each of a case's books stands, in order, as many as fit: a real
 * book in its slot, a skipped one lying flat across two slots of its row.
 * `used` is how many slots they take; filler stands in the rest.
 */
export function libraryBookBoxes(
  caseBox: TownBox,
  books: readonly { skipped: boolean }[],
): { boxes: TownBox[]; used: number } {
  const slots = libraryBookSlots(caseBox);
  const boxes: TownBox[] = [];
  let at = 0;
  for (const book of books) {
    const slot = slots[at];
    if (!slot) break;
    if (!book.skipped) {
      boxes.push(slot);
      at += 1;
      continue;
    }
    const next = slots[at + 1];
    const pair = next !== undefined && next.y1 === slot.y1;
    boxes.push({
      x0: slot.x0,
      y0: slot.y1 - 0.75,
      x1: pair ? next.x1 : slot.x1,
      y1: slot.y1,
    });
    at += pair ? 2 : 1;
  }
  return { boxes, used: at };
}

/** The files a source holds (a floor's bookcase). */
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
 * reads) or `kind:<agent>:<kind>` (one kind of it). Agent IDs are pane IDs
 * and may hold colons themselves (a Herdr TUI pane is `w1:p1`), so the
 * agent is everything between the prefix and, for a kind card, its last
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
