/**
 * The viewer's Library side (#2035): which project it shows, its shelves,
 * the project's rules on one page, and who reads a file. Pure: the catalog
 * the Library's service derived goes in (sources, files, each agent's
 * reading list) with World's agent names, and lists come out. Readers are
 * the Library hall's own (`hallReaders`, `bookReaders`), so the viewer and
 * Town always name the same agents.
 */
import {
  memoryEntryPath,
  type MemoryCatalog,
  type MemoryEntry,
  type MemorySource,
} from "../../../../shared/memory";
import type { MemoryAgentNames } from "../memory/memoryModel";
import {
  bookReaders,
  hallPastReaders,
  hallReaders,
  type LibraryActivity,
} from "../town/townLibraryHallModel";
import {
  FILE_VIEWER_ALL_PROJECTS,
  type FileViewerPane,
} from "./fileViewerState";

/** Files the rules page shows at most, each read on its own. */
const FILE_VIEWER_RULES_LIMIT = 24;

const SCOPE_ORDER: Record<MemorySource["scope"], number> = {
  user: 0,
  project: 1,
  agent: 2,
};
const KIND_ORDER: Record<MemorySource["kind"], number> = {
  instructions: 0,
  rules: 1,
  memory: 2,
};

/**
 * The project the Library side shows: the one picked, else the pane's
 * agent's project (the Library's agent ID is the pane's), else its room's.
 */
export function libraryProjectOf(
  pane: Pick<FileViewerPane, "libraryProject" | "paneId" | "workspaceId">,
  catalog: MemoryCatalog,
): string {
  const picked = pane.libraryProject;
  if (
    picked === FILE_VIEWER_ALL_PROJECTS ||
    (picked && catalog.projects.some((project) => project.id === picked))
  )
    return picked;
  return (
    catalog.agents.find((agent) => agent.id === pane.paneId)?.project_id ??
    catalog.room_projects[pane.workspaceId] ??
    FILE_VIEWER_ALL_PROJECTS
  );
}

/** A Library file with its source and absolute path on the host. */
export type LibraryFile = {
  entry: MemoryEntry;
  source: MemorySource;
  /** The tab it opens as, the same one Files opens. */
  path: string;
};

/**
 * The project's shelves (every shelf for all projects): sources its agents
 * would read, user's first, each with its files.
 */
export function libraryShelves(
  catalog: MemoryCatalog,
  project: string,
): { source: MemorySource; files: LibraryFile[] }[] {
  return catalog.sources
    .filter(
      (source) =>
        project === FILE_VIEWER_ALL_PROJECTS ||
        source.project_ids.includes(project),
    )
    .sort(
      (a, b) =>
        SCOPE_ORDER[a.scope] - SCOPE_ORDER[b.scope] ||
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
        a.path.localeCompare(b.path),
    )
    .map((source) => ({
      source,
      files: catalog.entries
        .filter((entry) => entry.source_id === source.id)
        .map((entry) => ({
          entry,
          source,
          path: memoryEntryPath(source, entry.path),
        })),
    }))
    .filter((shelf) => shelf.files.length);
}

/**
 * The project's rules on one page: its instructions and rules files that
 * can be read, in shelf order and bounded.
 */
export function projectRules(
  catalog: MemoryCatalog,
  project: string,
): { files: LibraryFile[]; more: number } {
  const all = libraryShelves(catalog, project)
    .filter((shelf) => shelf.source.kind !== "memory")
    .flatMap((shelf) => shelf.files)
    .filter((file) => file.entry.state === "available");
  return {
    files: all.slice(0, FILE_VIEWER_RULES_LIMIT),
    more: Math.max(0, all.length - FILE_VIEWER_RULES_LIMIT),
  };
}

/** The Library file at an absolute path on the host, if it holds one. */
export function libraryFileAt(
  catalog: MemoryCatalog,
  path: string,
): LibraryFile | null {
  for (const entry of catalog.entries) {
    const source = catalog.sources.find((one) => one.id === entry.source_id);
    if (source && memoryEntryPath(source, entry.path) === path)
      return { entry, source, path };
  }
  return null;
}

/**
 * Who reads the file, as the Library hall names them: the live agents that
 * load it, then past readers of its shelf.
 */
export function libraryReaders(
  catalog: MemoryCatalog,
  names: MemoryAgentNames,
  activity: LibraryActivity,
  entry: MemoryEntry,
): { live: string[]; past: string[] } {
  const who = bookReaders(
    hallReaders(catalog, names, activity),
    hallPastReaders(catalog),
    entry,
  );
  return {
    live: who.live.map((reader) => reader.name),
    past: who.past.map((reader) => reader.name),
  };
}
