import {
  memoryHarness,
  type MemoryAgent,
  type MemoryCatalog,
  type MemoryEntry,
  type MemoryHarness,
  type MemoryPastReader,
  type MemoryProject,
  type MemoryReadingList,
  type MemorySource,
} from "./memory";

/**
 * Each agent's reading list by kind and the host's past readers (Library,
 * world-memory "Agents' reading lists by kind" and "Past readers"): derived
 * once from the catalog the service built, so every view shows the same
 * counts and no view counts files itself. Pure and browser-safe: the
 * service calls it, and the synthetic memory fixture stands in for the
 * service with it.
 */

/** How many past readers a catalog lists, newest first. */
export const MEMORY_PAST_READERS = 50;

/** What a past reader needs from an Apartments resident. */
export type MemoryResident = {
  id: string;
  name: string;
  harness: string | null;
  cwd: string | null;
  room: string | null;
  connection_id: string;
  moved_out_at: number;
};

/** One file's load for a harness: its evidence, else empty or refused. */
export function memoryEntryMode(
  entry: MemoryEntry,
  harness: MemoryHarness,
): MemoryReadingList["files"][number]["mode"] {
  if (entry.state !== "available") return "refused";
  // An empty file of any kind gives the harness nothing to load.
  if (entry.size === 0) return "empty";
  return entry.harness_loads[harness]?.mode ?? entry.load;
}

/** Whether a mode counts: the harness would load it, at start or when needed. */
export const memoryModeCounts = (
  mode: MemoryReadingList["files"][number]["mode"],
) => mode === "startup-candidate" || mode === "on-demand";

/**
 * Each observed agent with a memory adapter (`supported`), with the files of
 * the sources it reads for its harness and its counts by kind. Hidden, empty
 * and refused files are listed and not counted.
 */
export function memoryReadingLists(
  agents: readonly MemoryAgent[],
  sources: readonly MemorySource[],
  entries: readonly MemoryEntry[],
  supported: (harness: MemoryHarness) => boolean,
): MemoryReadingList[] {
  const bySource = new Map<string, MemoryEntry[]>();
  for (const entry of entries) {
    const list = bySource.get(entry.source_id);
    if (list) list.push(entry);
    else bySource.set(entry.source_id, [entry]);
  }
  return agents.flatMap((agent) => {
    const harness = memoryHarness(agent.harness);
    if (!harness || !supported(harness)) return [];
    const reading: MemoryReadingList = {
      agent_id: agent.id,
      harness,
      counts: { instructions: 0, rules: 0, memory: 0 },
      files: [],
    };
    for (const source of sources) {
      if (
        !source.agent_ids.includes(agent.id) ||
        !source.harnesses.includes(harness)
      )
        continue;
      for (const entry of bySource.get(source.id) ?? []) {
        const mode = memoryEntryMode(entry, harness);
        reading.files.push({ entry_id: entry.id, kind: source.kind, mode });
        if (memoryModeCounts(mode)) reading.counts[source.kind] += 1;
      }
    }
    return [reading];
  });
}

const inside = (cwd: string, root: string) =>
  cwd === root || cwd.startsWith(root.endsWith("/") ? root : `${root}/`);

/**
 * The host's Apartments residents whose harness has a memory adapter, newest
 * first and bounded. A past reader adds no sources: it names the user-scope
 * sources of its harness the catalog already holds and, while live agents
 * keep its project in the catalog, that project's.
 */
export function memoryPastReaders(
  connectionId: string,
  residents: readonly MemoryResident[],
  projects: readonly MemoryProject[],
  sources: readonly MemorySource[],
  supported: (harness: MemoryHarness) => boolean,
): MemoryPastReader[] {
  return residents
    .filter((resident) => resident.connection_id === connectionId)
    .flatMap((resident) => {
      const harness = memoryHarness(resident.harness);
      if (!harness || !supported(harness)) return [];
      const cwd = resident.cwd;
      const project = cwd
        ? projects
            .filter((project) => inside(cwd, project.path))
            .sort((a, b) => b.path.length - a.path.length)[0]
        : undefined;
      const mine = sources.filter((source) =>
        source.harnesses.includes(harness),
      );
      const projectSources = project
        ? mine.filter(
            (source) =>
              source.scope !== "user" &&
              source.project_ids.includes(project.id),
          )
        : [];
      const live = projectSources.length > 0 ? project! : null;
      return [
        {
          id: resident.id,
          name: resident.name,
          harness,
          project_id: live?.id ?? null,
          project_label: live?.label ?? resident.room ?? null,
          moved_out_at: resident.moved_out_at,
          source_ids: [
            ...mine.filter((source) => source.scope === "user"),
            ...projectSources,
          ].map((source) => source.id),
        },
      ];
    })
    .sort((a, b) => b.moved_out_at - a.moved_out_at)
    .slice(0, MEMORY_PAST_READERS);
}

/** The catalog's reading lists and past readers, from its own parts. */
export function memoryReadings(
  catalog: Pick<
    MemoryCatalog,
    "connection_id" | "agents" | "projects" | "sources" | "entries"
  >,
  residents: readonly MemoryResident[],
  supported: (harness: MemoryHarness) => boolean,
): Pick<MemoryCatalog, "readers" | "past_readers"> {
  return {
    readers: memoryReadingLists(
      catalog.agents,
      catalog.sources,
      catalog.entries,
      supported,
    ),
    past_readers: memoryPastReaders(
      catalog.connection_id,
      residents,
      catalog.projects,
      catalog.sources,
      supported,
    ),
  };
}
