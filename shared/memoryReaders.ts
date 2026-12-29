import {
  memoryHarness,
  type MemoryAgent,
  type MemoryCatalog,
  type MemoryEntry,
  type MemoryFix,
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
const MEMORY_PAST_READERS = 50;
/** How many things to fix a catalog lists. */
const MEMORY_FIXES = 64;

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
function memoryEntryMode(
  entry: MemoryEntry,
  harness: MemoryHarness,
): MemoryReadingList["files"][number]["mode"] {
  if (entry.state !== "available") return "refused";
  // An empty file of any kind gives the harness nothing to load.
  if (entry.size === 0) return "empty";
  return entry.harness_loads[harness]?.mode ?? entry.load;
}

/** Whether a mode counts: the harness would load it, at start or when needed. */
const memoryModeCounts = (mode: MemoryReadingList["files"][number]["mode"]) =>
  mode === "startup-candidate" || mode === "on-demand";

/**
 * Each observed agent with a memory adapter (`supported`), with the files of
 * the sources it reads for its harness and its counts by kind. Hidden, empty
 * and refused files are listed and not counted.
 */
function memoryReadingLists(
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
      missing_source_ids: [],
    };
    for (const source of sources) {
      if (
        !source.agent_ids.includes(agent.id) ||
        !source.harnesses.includes(harness)
      )
        continue;
      if (source.state === "missing")
        reading.missing_source_ids.push(source.id);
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
function memoryPastReaders(
  connectionId: string,
  residents: readonly MemoryResident[],
  projects: readonly MemoryProject[],
  folders: readonly { path: string; project_id: string }[],
  sources: readonly MemorySource[],
  supported: (harness: MemoryHarness) => boolean,
): MemoryPastReader[] {
  // A project is found by its main folder or any folder now worked in: a
  // linked worktree or a second clone usually lies outside the main one.
  const places = [
    ...projects.map((project) => ({ path: project.path, project })),
    ...folders.flatMap(({ path, project_id }) => {
      const project = projects.find((one) => one.id === project_id);
      return project ? [{ path, project }] : [];
    }),
  ].sort((a, b) => b.path.length - a.path.length);
  return residents
    .filter((resident) => resident.connection_id === connectionId)
    .flatMap((resident) => {
      const harness = memoryHarness(resident.harness);
      if (!harness || !supported(harness)) return [];
      const cwd = resident.cwd;
      const project = cwd
        ? places.find((place) => inside(cwd, place.path))?.project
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

/**
 * What changes what the agents start with, each with the live agents it
 * affects: projects whose agents read no project instructions, then files
 * hidden for a harness, empty files, and files unchanged in 30 days.
 */
function memoryFixes(
  agents: readonly MemoryAgent[],
  projects: readonly MemoryProject[],
  sources: readonly MemorySource[],
  entries: readonly MemoryEntry[],
  readers: readonly MemoryReadingList[],
): MemoryFix[] {
  const source = new Map(sources.map((one) => [one.id, one]));
  const entry = new Map(entries.map((one) => [one.id, one]));
  const projectOf = new Map(agents.map((one) => [one.id, one.project_id]));
  const fix = (
    kind: MemoryFix["kind"],
    rest: Partial<MemoryFix> & Pick<MemoryFix, "agent_ids">,
  ): MemoryFix => ({
    kind,
    project_id: null,
    source_id: null,
    entry_ids: [],
    harness: null,
    reason: null,
    ...rest,
  });
  const fixes: MemoryFix[] = [];
  for (const project of projects) {
    const mine = readers.filter(
      (reader) => projectOf.get(reader.agent_id) === project.id,
    );
    const instructed = (reader: MemoryReadingList) =>
      reader.files.some(
        (file) =>
          file.kind === "instructions" &&
          memoryModeCounts(file.mode) &&
          source.get(entry.get(file.entry_id)?.source_id ?? "")?.scope !==
            "user",
      );
    if (!mine.length || mine.some(instructed)) continue;
    // The missing instructions file most of them would read, to create.
    const missing = sources
      .filter(
        (one) =>
          one.kind === "instructions" &&
          one.scope === "project" &&
          one.state === "missing" &&
          one.project_ids.includes(project.id),
      )
      .map((one) => ({
        one,
        readers: mine.filter((reader) => one.harnesses.includes(reader.harness))
          .length,
      }))
      .sort((a, b) => b.readers - a.readers)[0];
    fixes.push(
      fix("no-instructions", {
        project_id: project.id,
        source_id: missing?.readers ? missing.one.id : null,
        agent_ids: mine.map((reader) => reader.agent_id),
      }),
    );
  }
  // Files one harness skips: hidden for it, or empty for all.
  const skipped = new Map<string, MemoryFix>();
  for (const reader of readers)
    for (const file of reader.files) {
      if (file.mode !== "shadowed" && file.mode !== "empty") continue;
      const one = entry.get(file.entry_id);
      if (!one) continue;
      const hidden = file.mode === "shadowed";
      const key = `${file.mode}\n${one.id}\n${hidden ? reader.harness : ""}`;
      let found = skipped.get(key);
      if (!found) {
        const from = source.get(one.source_id);
        found = fix(hidden ? "hidden" : "empty", {
          project_id:
            from?.scope === "user" ? null : (from?.project_ids[0] ?? null),
          source_id: one.source_id,
          entry_ids: [one.id],
          agent_ids: [],
          harness: hidden ? reader.harness : null,
          reason: hidden
            ? (one.harness_loads[reader.harness]?.reason ?? null)
            : null,
        });
        skipped.set(key, found);
      }
      found.agent_ids.push(reader.agent_id);
    }
  const order = ["hidden", "empty"];
  fixes.push(
    ...[...skipped.values()].sort(
      (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind),
    ),
  );
  // Old files: by date only, so one line for all of them.
  const old = new Set<string>();
  const oldReaders = new Set<string>();
  for (const reader of readers)
    for (const file of reader.files)
      if (memoryModeCounts(file.mode) && entry.get(file.entry_id)?.stale) {
        old.add(file.entry_id);
        oldReaders.add(reader.agent_id);
      }
  if (old.size)
    fixes.push(fix("old", { entry_ids: [...old], agent_ids: [...oldReaders] }));
  return fixes.slice(0, MEMORY_FIXES);
}

/** The catalog's reading lists, things to fix and past readers. */
export function memoryReadings(
  catalog: Pick<
    MemoryCatalog,
    "connection_id" | "agents" | "projects" | "sources" | "entries"
  >,
  residents: readonly MemoryResident[],
  supported: (harness: MemoryHarness) => boolean,
  /** Folders worked in now, with their projects; the agents' by default. */
  folders: readonly { path: string; project_id: string }[] = catalog.agents,
): Pick<MemoryCatalog, "readers" | "past_readers" | "fixes"> {
  const readers = memoryReadingLists(
    catalog.agents,
    catalog.sources,
    catalog.entries,
    supported,
  );
  return {
    readers,
    fixes: memoryFixes(
      catalog.agents,
      catalog.projects,
      catalog.sources,
      catalog.entries,
      readers,
    ),
    past_readers: memoryPastReaders(
      catalog.connection_id,
      residents,
      catalog.projects,
      folders,
      catalog.sources,
      supported,
    ),
  };
}
