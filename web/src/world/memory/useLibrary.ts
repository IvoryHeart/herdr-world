import { memoryHarness } from "../../../../shared/memory";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  MemoryEntry,
  MemorySearch,
  MemorySource,
} from "../../../../shared/memory";
import type { ShelvedArtefact } from "../../../../shared/agentArtefacts";
import { clock } from "../../clock";
import type { MemoryBookOpen } from "./MemoryBook";
import {
  artefactShelfState,
  requestArtefactShelf,
  useArtefactShelves,
} from "./artefactShelfClient";
import {
  artefactProjects,
  readerArtefacts,
  searchArtefacts,
} from "./artefactShelfModel";
import {
  hostHasMemory,
  libraryHosts,
  memoryCatalogState,
  memoryClient,
  memoryErrorText,
  memoryHosts,
  memoryTargetKey,
  requestMemoryCatalog,
  useMemoryStore,
  type MemoryFilter,
} from "./memoryClient";
import type { MemoryLibraryRequest } from "./memoryEvents";
import { memoryFixtureOn } from "./memoryFixtureSwitch";
import {
  agentDisplayName,
  ALL_READERS,
  entryKey,
  harnessLabel,
  searchAgents,
  type MemoryReader,
} from "./memoryModel";

/**
 * The Library's state on one host (#1027; town-library-inside), shown in
 * place by Town's library hall (TownLibraryHall.tsx): the chosen host and
 * reader, the open book or made thing, and live search. It reads and writes
 * only through the chosen host's connection and generation; contents live
 * in this state and leave with it.
 *
 * The chosen host is explicit (the request's, or the one picked): when its
 * connection goes away the Library says so and never falls through to
 * another host, whose agents may share native IDs. Any host or reader change
 * retires replies still in flight (catalog, search, book).
 *
 * A host where no agent that keeps memory runs (every agent stopped, #1342)
 * shows only what agents made: its memory is not read, and search looks
 * through the made things alone. Memory returns when such an agent starts.
 *
 * Search runs as the user types: after two characters and a short pause,
 * literal as before, and a new query retires the one in flight.
 */

/** Characters before search starts, and the pause after the last key. */
const LIBRARY_SEARCH_MIN = 2;
const LIBRARY_SEARCH_PAUSE_MS = 250;

function libraryReaderOf(request: MemoryLibraryRequest): MemoryReader {
  if (request.agentId) return { kind: "agent", id: request.agentId };
  if (request.workspaceId) return { kind: "project", id: request.workspaceId };
  return ALL_READERS;
}

/**
 * `active` is whether the Library shows: reads happen only then, and
 * opening reads the host fresh.
 */
export function useLibrary(request: MemoryLibraryRequest, active = true) {
  useMemoryStore();
  useArtefactShelves();
  const offered = libraryHosts();
  // Only an open with no host named, before any host is known, takes the
  // first one to appear; a named or picked host is never replaced silently.
  // The testing switch has one synthetic host, which stands for any named one.
  const [hostId, setHostId] = useState<string | null>(() =>
    memoryFixtureOn()
      ? (offered[0]?.connection_id ?? null)
      : (request.connectionId ?? offered[0]?.connection_id ?? null),
  );
  useEffect(() => {
    if (hostId === null && offered[0]) setHostId(offered[0].connection_id);
  }, [hostId, offered]);
  // The chosen host stays while it is connected, even if it stops being
  // offered (its last made thing deleted); only a lost connection ends it.
  const host =
    memoryHosts().find((candidate) => candidate.connection_id === hostId) ??
    null;
  const hosts = useMemo(
    () => (host && !offered.includes(host) ? [host, ...offered] : offered),
    [host, offered],
  );
  const hasMemory = host ? hostHasMemory(host) : false;
  const hostLabel = useRef<string | null>(null);
  if (host) hostLabel.current = host.label;
  const hostKey = host ? memoryTargetKey(host) : null;
  const state = host ? memoryCatalogState(host) : null;
  const catalog = state?.catalog ?? null;
  const [reader, setReader] = useState<MemoryReader>(() =>
    libraryReaderOf(request),
  );
  const [book, setBook] = useState<MemoryBookOpen | null>(null);
  const shelf = host ? (artefactShelfState(host)?.shelf ?? null) : null;
  // The picked one by ID: the reader shows the shelf's current record, so a
  // refresh that finds the file deleted (or the record gone) shows that.
  const [madeId, setMadeId] = useState<string | null>(null);
  const made = madeId
    ? (shelf?.artefacts.find((one) => one.id === madeId) ?? null)
    : null;
  const [madeFound, setMadeFound] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<MemorySearch | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchToken = useRef(0);

  // Opening reads the host fresh; another host (or generation), or losing
  // it, starts over and retires a search still under way.
  useEffect(() => {
    searchToken.current += 1;
    setSearching(false);
    setSearchError(null);
    setBook(null);
    setMadeId(null);
    setMadeFound(null);
    setSearch(null);
  }, [hostKey]);
  useEffect(() => {
    if (host && active) void requestArtefactShelf(host, { force: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostKey, active]);
  // Memory is read only while an agent that keeps it runs there (#1342).
  useEffect(() => {
    if (host && hasMemory && active)
      void requestMemoryCatalog(host, { force: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostKey, hasMemory, active]);

  // The made thing asked for opens once the shelf has it (after the resets
  // above, which run first on open).
  const [wanted, setWanted] = useState(request.artefactId ?? null);
  useEffect(() => {
    const found = wanted && shelf?.artefacts.find((one) => one.id === wanted);
    if (!found) return;
    setWanted(null);
    setBook(null);
    setMadeId(found.id);
  }, [wanted, shelf]);

  // A reader the host doesn't have (gone, or another host's) shows everything;
  // the testing switch maps any agent to its first one. One that made things
  // on this host's shelf stays (#1327), so it is kept until the shelf is read.
  const shelfStatus = host ? artefactShelfState(host)?.status : "none";
  const projects = useMemo(
    () => artefactProjects(catalog, host?.rooms),
    [catalog, host?.rooms],
  );
  const shelfRead =
    shelfStatus === "ready" ||
    shelfStatus === "failed" ||
    shelfStatus === "none";
  useEffect(() => {
    if (reader.kind === "all" || !shelfRead) return;
    if (readerArtefacts(shelf?.artefacts ?? [], reader, projects).length)
      return;
    if (!hasMemory) {
      setReader(ALL_READERS);
      return;
    }
    if (!catalog) return;
    // Opened on a room: its project, which other rooms may share.
    const own =
      reader.kind === "project" ? catalog.room_projects[reader.id] : undefined;
    if (own && own !== reader.id) {
      setReader({ kind: "project", id: own });
      return;
    }
    const known =
      reader.kind === "project"
        ? catalog.agents.some(
            (a) => a.project_id === reader.id && memoryHarness(a.harness),
          )
        : catalog.agents.some(
            (a) => a.id === reader.id && memoryHarness(a.harness),
          );
    if (known) return;
    const first = catalog.agents[0];
    setReader(
      memoryFixtureOn() && reader.kind === "agent" && first
        ? { kind: "agent", id: first.id }
        : ALL_READERS,
    );
  }, [catalog, reader, shelf, shelfRead, hasMemory, projects]);

  // A book whose file left the catalog (deleted elsewhere) closes.
  const live = useMemo(() => {
    if (!book || book.kind !== "entry" || !catalog) return book;
    const entry = catalog.entries.find(
      (e) => entryKey(e) === entryKey(book.entry),
    );
    const source = catalog.sources.find((s) => s.id === book.source.id);
    return entry && source ? { ...book, entry, source } : null;
  }, [book, catalog]);

  const refresh = () => {
    if (!host) return;
    if (hasMemory) void requestMemoryCatalog(host, { force: true });
    void requestArtefactShelf(host, { force: true });
  };
  const reading = (hasMemory ? state?.status : shelfStatus) === "loading";
  // A project's name is World's (server/src/world/projects.ts), not a room's.
  const project = (id: string) =>
    catalog?.projects.find((p) => p.id === id)?.label ?? null;
  const shelved = readerArtefacts(shelf?.artefacts ?? [], reader, projects);
  const madeMatches =
    madeFound === null
      ? []
      : searchArtefacts(shelved, madeFound, host?.names, projects);
  // The agents reading here that the settled search names: however many
  // read here, any one is found by its name, harness or project.
  const agentMatches =
    madeFound === null || !catalog
      ? []
      : searchAgents(
          catalog.agents.filter(
            (agent) =>
              memoryHarness(agent.harness) &&
              catalog.readers.some((one) => one.agent_id === agent.id),
          ),
          madeFound,
          (agent) =>
            [
              agentDisplayName(agent, host?.names),
              harnessLabel(agent.harness),
              project(agent.project_id) ?? "",
            ].join(" · "),
        );

  // Live search: after LIBRARY_SEARCH_MIN characters and a short pause, on
  // this host for this reader; a new query, host or reader retires the one
  // in flight, so its matches never show under the new one.
  const words = query.trim();
  const readerKey =
    reader.kind === "all" ? "all" : `${reader.kind}:${reader.id}`;
  const searchScope = useRef("");
  useEffect(() => {
    const mine = ++searchToken.current;
    setSearching(false);
    setSearchError(null);
    // Another host or reader: the last matches are not theirs.
    const scope = `${hostKey}|${readerKey}`;
    if (searchScope.current !== scope) {
      searchScope.current = scope;
      setSearch(null);
    }
    if (!host || words.length < LIBRARY_SEARCH_MIN) {
      setSearch(null);
      setMadeFound(null);
      return;
    }
    const timer = clock.setTimeout(() => {
      if (mine !== searchToken.current) return;
      setMadeFound(words);
      if (!hasMemory) {
        // Only what agents made is here: it is searched in place.
        setSearch(null);
        return;
      }
      const filter: MemoryFilter =
        reader.kind === "agent"
          ? { agent_id: reader.id }
          : reader.kind === "project"
            ? { project_id: reader.id }
            : {};
      setSearching(true);
      memoryClient()
        .search(host, words, filter)
        .then(
          (result) => {
            if (mine === searchToken.current) setSearch(result);
          },
          (error: unknown) => {
            if (mine === searchToken.current)
              setSearchError(memoryErrorText(error));
          },
        )
        .finally(() => {
          if (mine === searchToken.current) setSearching(false);
        });
    }, LIBRARY_SEARCH_PAUSE_MS);
    return () => clock.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, hostKey, readerKey, hasMemory]);

  const openEntry = (
    source: MemorySource,
    entry: MemoryEntry,
    line?: number,
  ) => {
    setMadeId(null);
    setBook({ kind: "entry", source, entry, line });
  };
  const addEntry = (source: MemorySource, path: string | null) => {
    setMadeId(null);
    setBook({ kind: "new", source, path });
  };
  const openMade = (artefact: ShelvedArtefact) => {
    setBook(null);
    setMadeId(artefact.id);
  };
  /** After a new file is saved: show it once the catalog has it. */
  const created = (source: MemorySource, path: string) => {
    if (!host) return;
    void requestMemoryCatalog(host, { force: true }).then(() => {
      const next = memoryCatalogState(host)?.catalog;
      const entry = next?.entries.find(
        (e) => e.source_id === source.id && e.path === path,
      );
      const fresh = next?.sources.find((s) => s.id === source.id);
      if (entry && fresh) setBook({ kind: "entry", source: fresh, entry });
      else setBook(null);
    });
  };
  /** Choose another host: everything on the old one is left. */
  const chooseHost = (id: string) => {
    setHostId(id);
    setReader(ALL_READERS);
  };
  /** Apply a later request (another entry point while the Library shows). */
  const apply = (next: MemoryLibraryRequest) => {
    if (next.connectionId && !memoryFixtureOn()) setHostId(next.connectionId);
    setReader(libraryReaderOf(next));
    setWanted(next.artefactId ?? null);
  };
  const shelfError =
    host && shelfStatus === "failed"
      ? (artefactShelfState(host) as { error?: string } | null)?.error
      : undefined;
  return {
    hostId,
    host,
    hosts,
    hostLabel: hostLabel.current,
    hasMemory,
    state,
    catalog,
    reader,
    setReader,
    book: live,
    closeBook: () => setBook(null),
    openEntry,
    addEntry,
    created,
    made,
    openMade,
    closeMade: () => setMadeId(null),
    shelf,
    shelved,
    shelfStatus,
    shelfError,
    query,
    setQuery,
    search,
    searching,
    searchError,
    madeFound,
    madeMatches,
    agentMatches,
    clearSearch: () => setQuery(""),
    refresh,
    reading,
    project,
    projects,
    chooseHost,
    apply,
  };
}

export type Library = ReturnType<typeof useLibrary>;
