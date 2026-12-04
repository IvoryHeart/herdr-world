/**
 * The Library's reading hall (town-library-inside, "Lamplight"): who reads
 * here, which books they read and which shelves hold them. Pure: the
 * catalog the service derived goes in (its sources and files, each agent's
 * reading list, the past readers) with World's names, rooms and activity,
 * and lists come out. Nothing here counts a file for a count the service
 * gives; a reader's counts are its reading list's. TownLibraryHall.tsx
 * shows it and townLibraryHallPaint.ts paints its art.
 */

import {
  memoryHarness,
  type MemoryAgent,
  type MemoryCatalog,
  type MemoryEntry,
  type MemoryHarness,
  type MemoryLoadMode,
  type MemoryReadingList,
  type MemorySource,
} from "../../../../shared/memory";
import {
  agentDisplayName,
  harnessLabel,
  type MemoryAgentNames,
} from "../memory/memoryModel";
import {
  TOWN_IN_PLACE_DENSITY as D,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlace";

export type LibraryKind = MemorySource["kind"];
export const LIBRARY_KINDS: readonly LibraryKind[] = [
  "instructions",
  "rules",
  "memory",
];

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

/**
 * Room names as World publishes them (memoryTargets.ts), by workspace ID.
 * A project's label is World's room name; the catalog's label stands only
 * for a project World no longer has.
 */
export type LibraryRooms = Readonly<Record<string, string>>;

export const libraryProjectLabel = (
  catalog: MemoryCatalog,
  id: string,
  rooms: LibraryRooms,
) =>
  rooms[id] ??
  catalog.projects.find((project) => project.id === id)?.label ??
  id;

/** A live agent at a reading table. */
export type HallReader = {
  live: true;
  id: string;
  agent: MemoryAgent;
  name: string;
  harness: string;
  projectId: string;
  project: string;
  /** Its reading list, as the service derived it. */
  reading: MemoryReadingList;
};

/** A past reader, signed in the Visitors' book. */
export type HallPastReader = {
  live: false;
  id: string;
  name: string;
  harness: string;
  harnessId: MemoryHarness;
  projectId: string | null;
  project: string | null;
  movedOutAt: number;
  sourceIds: readonly string[];
};

export type HallAnyReader = HallReader | HallPastReader;

/** A reading table: one project and the agents reading there. */
export type HallTable = {
  projectId: string;
  label: string;
  readers: readonly HallReader[];
};

/**
 * Every agent reading here, in seat order: projects by latest activity
 * (then as the catalog lists them), each project's agents most recently
 * active first. Only agents whose harness World reads and that the service
 * gave a reading list sit: a shell or an unsupported harness never shows,
 * so never as zero.
 */
export function hallReaders(
  catalog: MemoryCatalog,
  names: MemoryAgentNames,
  rooms: LibraryRooms,
  activity: LibraryActivity,
): HallReader[] {
  const readings = new Map(catalog.readers.map((r) => [r.agent_id, r]));
  const order = new Map(catalog.agents.map((agent, i) => [agent.id, i]));
  const latest = new Map<string, number>();
  const first = new Map<string, number>();
  for (const agent of catalog.agents) {
    const at = activity[agent.id] ?? 0;
    latest.set(
      agent.project_id,
      Math.max(latest.get(agent.project_id) ?? 0, at),
    );
    if (!first.has(agent.project_id))
      first.set(agent.project_id, order.get(agent.id) ?? 0);
  }
  return catalog.agents
    .filter((agent) => memoryHarness(agent.harness) && readings.has(agent.id))
    .sort(
      (a, b) =>
        (latest.get(b.project_id) ?? 0) - (latest.get(a.project_id) ?? 0) ||
        (first.get(a.project_id) ?? 0) - (first.get(b.project_id) ?? 0) ||
        (activity[b.id] ?? 0) - (activity[a.id] ?? 0) ||
        (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
    )
    .map((agent) => ({
      live: true,
      id: agent.id,
      agent,
      name: agentDisplayName(agent, names),
      harness: harnessLabel(agent.harness),
      projectId: agent.project_id,
      project: libraryProjectLabel(catalog, agent.project_id, rooms),
      reading: readings.get(agent.id)!,
    }));
}

/** The Visitors' book: past readers, newest first, as the service lists them. */
export function hallPastReaders(
  catalog: MemoryCatalog,
  rooms: LibraryRooms,
): HallPastReader[] {
  return catalog.past_readers.map((past) => ({
    live: false,
    id: past.id,
    name: past.name,
    harness: harnessLabel(past.harness),
    harnessId: past.harness,
    projectId: past.project_id,
    project: past.project_id
      ? libraryProjectLabel(catalog, past.project_id, rooms)
      : past.project_label,
    movedOutAt: past.moved_out_at,
    sourceIds: past.source_ids,
  }));
}

/** The project chips: every project with a reader, in seat order. */
export function hallProjects(readers: readonly HallReader[]) {
  const chips: { id: string; label: string; count: number }[] = [];
  for (const reader of readers) {
    const chip = chips.find((one) => one.id === reader.projectId);
    if (chip) chip.count += 1;
    else chips.push({ id: reader.projectId, label: reader.project, count: 1 });
  }
  return chips;
}

/** Reading tables for `project` ("all" for every project). */
export function hallTables(
  readers: readonly HallReader[],
  project: string,
): HallTable[] {
  const tables: HallTable[] = [];
  for (const reader of readers) {
    if (project !== "all" && reader.projectId !== project) continue;
    const table = tables.find((one) => one.projectId === reader.projectId);
    if (table) (table.readers as HallReader[]).push(reader);
    else
      tables.push({
        projectId: reader.projectId,
        label: reader.project,
        readers: [reader],
      });
  }
  return tables;
}

/** Whether a reading-list mode counts (the agent loads the file). */
export const countedMode = (mode: MemoryLoadMode) =>
  mode === "startup-candidate" || mode === "on-demand";

/** Whether `harness` has any shelf of `kind` on this host. */
export function harnessHasKind(
  catalog: MemoryCatalog,
  harness: MemoryHarness,
  kind: LibraryKind,
) {
  return catalog.sources.some(
    (source) => source.kind === kind && source.harnesses.includes(harness),
  );
}

/** A file on a reader's card: its entry, source and how the reader loads it. */
export type HallReadItem = {
  entry: MemoryEntry;
  source: MemorySource;
  mode: MemoryLoadMode;
  counted: boolean;
};

/**
 * What a reader reads of `kind`: a live reader's reading list (counted
 * first, then the files it skips), a past reader's sources' files as its
 * harness loads them today.
 */
export function hallReads(
  catalog: MemoryCatalog,
  reader: HallAnyReader,
  kind: LibraryKind,
): HallReadItem[] {
  const entries = new Map(catalog.entries.map((e) => [e.id, e]));
  const sources = new Map(catalog.sources.map((s) => [s.id, s]));
  const items: HallReadItem[] = [];
  if (reader.live) {
    for (const file of reader.reading.files) {
      if (file.kind !== kind) continue;
      const entry = entries.get(file.entry_id);
      const source = entry && sources.get(entry.source_id);
      if (entry && source)
        items.push({
          entry,
          source,
          mode: file.mode,
          counted: countedMode(file.mode),
        });
    }
  } else {
    const own = new Set(reader.sourceIds);
    for (const entry of catalog.entries) {
      const source = sources.get(entry.source_id);
      if (!source || source.kind !== kind || !own.has(source.id)) continue;
      const mode = pastMode(entry, reader.harnessId);
      items.push({ entry, source, mode, counted: countedMode(mode) });
    }
  }
  return [
    ...items.filter((item) => item.counted),
    ...items.filter((item) => !item.counted),
  ];
}

function pastMode(entry: MemoryEntry, harness: MemoryHarness): MemoryLoadMode {
  if (entry.state === "refused") return "refused";
  return entry.harness_loads[harness]?.mode ?? entry.load;
}

/** A reader's counts by kind, or null for a kind its harness has no shelf of. */
export function hallCounts(
  catalog: MemoryCatalog,
  reader: HallAnyReader,
): Record<LibraryKind, number | null> {
  if (reader.live) {
    const reading = reader.reading;
    return Object.fromEntries(
      LIBRARY_KINDS.map((kind) => [
        kind,
        harnessHasKind(catalog, reading.harness, kind)
          ? reading.counts[kind]
          : null,
      ]),
    ) as Record<LibraryKind, number | null>;
  }
  return Object.fromEntries(
    LIBRARY_KINDS.map((kind) => [
      kind,
      harnessHasKind(catalog, reader.harnessId, kind)
        ? hallReads(catalog, reader, kind).filter((item) => item.counted).length
        : null,
    ]),
  ) as Record<LibraryKind, number | null>;
}

/** The entries a reader counts: its lit books. */
export function hallLit(
  catalog: MemoryCatalog,
  reader: HallAnyReader | null,
): Set<string> {
  if (!reader) return new Set();
  if (reader.live)
    return new Set(
      reader.reading.files
        .filter((file) => countedMode(file.mode))
        .map((file) => file.entry_id),
    );
  return new Set(
    LIBRARY_KINDS.flatMap((kind) =>
      hallReads(catalog, reader, kind)
        .filter((item) => item.counted)
        .map((item) => item.entry.id),
    ),
  );
}

/** A reader's mode for one entry, if it reads it. */
export function hallModeOf(
  catalog: MemoryCatalog,
  reader: HallAnyReader,
  entry: MemoryEntry,
): MemoryLoadMode | null {
  if (reader.live)
    return (
      reader.reading.files.find((file) => file.entry_id === entry.id)?.mode ??
      null
    );
  return reader.sourceIds.includes(entry.source_id)
    ? pastMode(entry, reader.harnessId)
    : null;
}

/** Who reads a book: live readers that count it, then past readers of its shelf. */
export function bookReaders(
  readers: readonly HallReader[],
  past: readonly HallPastReader[],
  entry: MemoryEntry,
) {
  return {
    live: readers.filter((reader) =>
      reader.reading.files.some(
        (file) => file.entry_id === entry.id && countedMode(file.mode),
      ),
    ),
    past: past.filter((reader) => reader.sourceIds.includes(entry.source_id)),
  };
}

/** Compare two readers' counted books: only A, only B and both. */
export function hallCompare(a: Set<string>, b: Set<string>) {
  return {
    onlyA: [...a].filter((id) => !b.has(id)),
    onlyB: [...b].filter((id) => !a.has(id)),
    both: [...a].filter((id) => b.has(id)),
  };
}

const KIND_ORDER: Record<LibraryKind, number> = {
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
export function entriesBySource(catalog: MemoryCatalog) {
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

/** A bookcase in the Stacks: Yours, a project or the subagents'. */
export type HallCase = {
  /** "yours", "project:<id>" or "agents". */
  id: string;
  title: string;
  sub: string;
  sources: readonly MemorySource[];
};

/**
 * The Stacks' cases: Yours (every project on the host), then each
 * project with shelves (those with readers first, in seat order, then by
 * their files' latest change) and the subagents' memory last.
 */
export function hallCases(
  catalog: MemoryCatalog,
  readers: readonly HallReader[],
  rooms: LibraryRooms,
  host: string,
  project: string,
): HallCase[] {
  const sorted = [...catalog.sources].sort(bySourceOrder);
  const cases: HallCase[] = [
    {
      id: "yours",
      title: "Yours",
      sub: `every project on ${host}`,
      sources: sorted.filter((source) => source.scope === "user"),
    },
  ];
  const active: string[] = [];
  for (const reader of readers)
    if (!active.includes(reader.projectId)) active.push(reader.projectId);
  const changed = new Map<string, number>();
  const sources = new Map(catalog.sources.map((s) => [s.id, s]));
  for (const entry of catalog.entries)
    for (const id of sources.get(entry.source_id)?.project_ids ?? [])
      changed.set(id, Math.max(changed.get(id) ?? 0, entry.modified_at));
  const rest = catalog.projects
    .map((one) => one.id)
    .filter((id) => !active.includes(id))
    .sort((a, b) => (changed.get(b) ?? 0) - (changed.get(a) ?? 0));
  for (const id of [...active, ...rest]) {
    if (project !== "all" && id !== project) continue;
    const own = sorted.filter(
      (source) => source.scope === "project" && source.project_ids.includes(id),
    );
    if (own.length)
      cases.push({
        id: `project:${id}`,
        title: libraryProjectLabel(catalog, id, rooms),
        sub: "project",
        sources: own,
      });
  }
  const agents = sorted.filter(
    (source) =>
      source.scope === "agent" &&
      (project === "all" || source.project_ids.includes(project)),
  );
  if (agents.length)
    cases.push({
      id: "agents",
      title: "Agents",
      sub: "named subagent memory",
      sources: agents,
    });
  return cases.filter((one) => one.sources.length);
}

/** Cases shut at first: with more than four projects, all but the first project. */
export function hallShutAtFirst(cases: readonly HallCase[]): Set<string> {
  const projects = cases.filter((one) => one.id.startsWith("project:"));
  return new Set(
    projects.length > 4 ? projects.slice(1).map((one) => one.id) : [],
  );
}

/** Whether a book is lowered on its shelf: empty, refused or hidden from all. */
export function bookSkipped(entry: MemoryEntry) {
  if (entry.state !== "available" || entry.size === 0) return true;
  const loads = Object.values(entry.harness_loads);
  return loads.length > 0 && loads.every((load) => load?.mode === "shadowed");
}

/** A spine's state, as the shelf paints it. */
export type SpineState = "ok" | "empty" | "hidden" | "refused" | "readonly";

export function spineState(entry: MemoryEntry): SpineState {
  if (entry.state === "refused") return "refused";
  if (/\.mdc$/i.test(entry.path)) return "readonly";
  if (entry.size === 0) return "empty";
  const loads = Object.values(entry.harness_loads);
  if (loads.length > 0 && loads.every((load) => load?.mode === "shadowed"))
    return "hidden";
  return "ok";
}

/**
 * The search's results, grouped: readers it names, books it names and
 * lines it found, each book once.
 */
export function hallBooksFound(
  matches: readonly { entry: MemoryEntry }[],
): MemoryEntry[] {
  const seen = new Set<string>();
  const books: MemoryEntry[] = [];
  for (const match of matches)
    if (!seen.has(match.entry.id)) {
      seen.add(match.entry.id);
      books.push(match.entry);
    }
  return books;
}

/**
 * The Library's shape over its building's box: the house keeps its size and
 * its exterior; its hall opens on screen over the dimmed Town
 * (TownInPlacePlace.hall), so no wall fades.
 */
export function libraryShape(box: TownBox): TownInPlaceShape {
  return {
    box,
    wall: null,
    keep: null,
    rise: 0,
    inside: true,
    artPixel: 1 / D,
    door: { x: (box.x0 + box.x1) / 2, y: box.y1 },
  };
}

/**
 * Books whose path names `query`: literal and case-blind, as search reads
 * it (the service's search reads lines, not paths). Under two characters
 * names nothing.
 */
export function hallBooksNamed(
  catalog: MemoryCatalog,
  query: string,
): MemoryEntry[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  return catalog.entries.filter((entry) =>
    entry.path.toLowerCase().includes(needle),
  );
}
