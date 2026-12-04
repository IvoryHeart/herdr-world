import {
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  memoryEntryEditable,
  type MemoryEntry,
  type MemorySource,
} from "../../../../shared/memory";
import { closeTopLayer, useLayer } from "../../layerStack";
import { useMediaQuery } from "../deskMediaQuery";
import {
  ArtefactReader,
  ArtefactShelfList,
  type ArtefactRoute,
} from "../memory/LibraryArtefacts";
import { MemoryBook } from "../memory/MemoryBook";
import { artefactMaker } from "../memory/artefactShelfModel";
import type { MemoryLibraryRequest } from "../memory/memoryEvents";
import { entryKey, shortPath } from "../memory/memoryModel";
import {
  onLibraryRequest,
  takeLibraryRequest,
  useLibraryRoute,
} from "../memory/libraryRequest";
import { useLibrary, type Library } from "../memory/useLibrary";
import {
  LightBar,
  ReaderCard,
  ReadingRoom,
  Stacks,
  useWidth,
} from "./LibraryHallPanes";
import {
  Face,
  HallIcon,
  PixelCanvas,
  plural,
  sourceColour,
  type HallView,
} from "./LibraryHallParts";
import { usePublishedLooks } from "./townAppearance";
import {
  subscribeTownDaylight,
  townDaylightHour,
  townDaylightMode,
  townSky,
} from "./townDaylight";
import {
  TownInPlaceContext,
  useTownInPlace,
  type TownInPlaceController,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import { TownInPlaceScroll } from "./TownInPlaceScroll";
import {
  bookReaders,
  hallBooksNamed,
  hallCases,
  hallLit,
  hallPastReaders,
  hallProjects,
  hallReaders,
  hallShutAtFirst,
  libraryActivity,
  libraryShape,
  librarySourceName,
  type HallAnyReader,
  type HallReader,
  type LibraryKind,
} from "./townLibraryHallModel";
import { LIBRARY_KIND_COLOURS, paintHallBand } from "./townLibraryHallPaint";
import type { TownLayout } from "./townLayout";
import { townPlaceBoxes } from "./townPlaces";
import { requestTownPlace } from "./townPlaceRequest";
import "./townLibraryHall.css";

/**
 * Town's Library, "Lamplight" (town-library-inside;
 * docs/design/library/design.md): pressing the building (its sign, the town
 * center's ring or any entry point in another view) opens its reading hall
 * on screen over the dimmed Town, on the shared open-in-place mechanism
 * (TownInPlaceLayer.tsx, TownInPlacePlace.hall). The hall has a circulation
 * desk (search and project chips), the Reading room (a table per project and
 * its readers, then the Visitors' book of past readers), the Stacks (a case
 * per scope, a shelf per source, a row per book) and a side pane: the
 * notice board of what agents made, a reader's card, results or an open
 * book. Pressing a reader lights the books it reads; a second reader
 * compares. A phone shows Readers, Shelves and Made as tabs, and opens the
 * side as a sheet.
 *
 * Everything comes from the Library's chosen host as the service derived it
 * (useLibrary.ts): its sources and files, each agent's reading list and
 * counts, and the past readers. Names, rooms, looks and activity are World's
 * (memoryTargets.ts). Nothing here counts files: the hall model
 * (townLibraryHallModel.ts) arranges what the service gave. The view's own
 * choices (the lit reader, chip, shut cases) last for one visit.
 */

const PHONE = "(max-width: 719px)";
const NARROW = "(max-width: 1179px)";

const NO_ROUTE: ArtefactRoute = {
  workspace: () => null,
  openInFiles: () => null,
};

const MADE_EMPTY =
  "Nothing made here yet. Reports, pages, images and links agents make show up here.";

/** Results the side lists before it says how many more lines there are. */
const LINES_SHOWN = 40;
const READERS_SHOWN = 8;
const BOOKS_SHOWN = 10;
const CHIPS_SHOWN = 5;

const noSubscribe = () => () => undefined;
const notShown = () => false;

/** What an entry point asked for, handed to the hall once it shows. */
type HallWant = {
  seq: number;
  agentId: string | null;
  /** A memory entry to open (`herdr-world open library`, #1383). */
  entryId: string | null;
  made: boolean;
};

const wantOf = (request: MemoryLibraryRequest, seq: number): HallWant => ({
  seq,
  agentId: request.agentId ?? null,
  entryId: request.entryId ?? null,
  made: request.wing === "artefacts" || !!request.artefactId,
});

/**
 * Mounted with Town while a host serves the Library; it starts afresh each
 * time the Library has closed.
 */
export function TownLibraryHall({ layout }: { layout: TownLayout }) {
  const controller = useContext(TownInPlaceContext);
  const state = controller?.state;
  const shown = useSyncExternalStore(
    state?.subscribe ?? noSubscribe,
    state ? () => state.shown?.key === "library" : notShown,
    state ? () => state.shown?.key === "library" : notShown,
  );
  const [session, setSession] = useState(0);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !shown) setSession((n) => n + 1);
    was.current = shown;
  }, [shown]);
  if (!controller) return null;
  return (
    <LibraryHall
      key={session}
      layout={layout}
      controller={controller}
      active={shown}
    />
  );
}

/**
 * Memoized: the place it defines is new each render, and defining a shown
 * place refreshes the in-place state, which re-renders Town around it; only
 * its own reads (host, shelves, search, looks, the sky) render it again.
 */
const LibraryHall = memo(function LibraryHall({
  layout,
  controller,
  active,
}: {
  layout: TownLayout;
  controller: TownInPlaceController;
  active: boolean;
}) {
  // A request left while Town was away opens the Library once it is here.
  const [initial] = useState(takeLibraryRequest);
  const [request] = useState<MemoryLibraryRequest>(() => initial ?? {});
  const lib = useLibrary(request, active);
  const route = useLibraryRoute();
  const phone = useMediaQuery(PHONE);
  const narrow = useMediaQuery(NARROW) && !phone;
  usePublishedLooks();
  const mode = useSyncExternalStore(
    subscribeTownDaylight,
    townDaylightMode,
    townDaylightMode,
  );
  const night = townSky(townDaylightHour(mode)).lights >= 0.5;
  const [want, setWant] = useState<HallWant | null>(() =>
    initial ? wantOf(initial, 1) : null,
  );
  const apply = useRef(lib.apply);
  apply.current = lib.apply;
  useEffect(
    () =>
      onLibraryRequest(() => {
        const next = takeLibraryRequest();
        if (!next) return;
        apply.current(next);
        setWant((before) => wantOf(next, (before?.seq ?? 0) + 1));
        // Opens as soon as the Library's place is there (its hosts read).
        requestTownPlace("library", { from: "view" });
      }),
    [controller],
  );
  useEffect(() => {
    if (initial) requestTownPlace("library", { from: "view" });
  }, [initial]);

  const box = townPlaceBoxes(layout).find(([key]) => key === "library")?.[1];
  const place: TownInPlacePlace | null = box
    ? {
        key: "library",
        name: "Library",
        shape: libraryShape(box),
        layers: [],
        controls: () => [],
        steps: () => [],
        hall: (
          <HallBody
            lib={lib}
            route={route}
            phone={phone}
            narrow={narrow}
            night={night}
            want={want}
            controller={controller}
          />
        ),
      }
    : null;
  useTownInPlace(lib.hosts.length ? place : null);
  return null;
});

/** Escape and Back while something in the hall is open: it steps back once. */
function EscLayer({ close }: { close(): void }) {
  useLayer(true, close, { element: () => null, stays: true });
  return null;
}

type Side = "book" | "made" | "board" | "card" | "results";
type Seg = "readers" | "stacks" | "board";

/** The hall's body, inside the shared hall frame; it lives for one visit. */
function HallBody({
  lib,
  route,
  phone,
  narrow,
  night,
  want,
  controller,
}: {
  lib: Library;
  route: ArtefactRoute | null;
  phone: boolean;
  narrow: boolean;
  night: boolean;
  want: HallWant | null;
  controller: TownInPlaceController;
}) {
  const { host, catalog } = lib;
  const names = host?.names ?? {};
  const rooms = host?.rooms;
  const agents = host?.agents;
  const activity = useMemo(() => libraryActivity({ agents }), [agents]);
  const readers = useMemo(
    () => (catalog ? hallReaders(catalog, names, rooms ?? {}, activity) : []),
    // `names` is the host's, as published.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [catalog, host?.names, rooms, activity],
  );
  const past = useMemo(
    () => (catalog ? hallPastReaders(catalog, rooms ?? {}) : []),
    [catalog, rooms],
  );
  const chip = lib.reader.kind === "project" ? lib.reader.id : "all";

  // The lit reader (A) and the compared one (B), by ID.
  const [litId, setLitId] = useState<{ id: string; live: boolean } | null>(
    null,
  );
  const [litBId, setLitBId] = useState<string | null>(null);
  const find = (one: { id: string; live: boolean } | null) =>
    !one
      ? null
      : one.live
        ? (readers.find((r) => r.id === one.id) ?? null)
        : (past.find((r) => r.id === one.id) ?? null);
  const lit: HallAnyReader | null = find(litId);
  const litB: HallReader | null =
    lit && litBId ? (readers.find((r) => r.id === litBId) ?? null) : null;
  const [card, setCard] = useState(false);
  const [tab, setTab] = useState<LibraryKind>("instructions");
  const [onlyLit, setOnlyLit] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [seg, setSeg] = useState<Seg>("readers");
  const [shutSet, setShutSet] = useState<Set<string> | null>(null);
  const [escapes, setEscapes] = useState(0);

  const litSet = useMemo(
    () => (catalog ? hallLit(catalog, lit) : new Set<string>()),
    [catalog, lit],
  );
  const litBSet = useMemo(
    () => (catalog ? hallLit(catalog, litB) : new Set<string>()),
    [catalog, litB],
  );
  const openEntryOf = lib.book?.kind === "entry" ? lib.book.entry : null;
  const bookLit = useMemo(() => {
    if (!openEntryOf) return new Set<string>();
    const who = bookReaders(readers, past, openEntryOf);
    return new Set([...who.live, ...who.past].map((one) => one.id));
  }, [openEntryOf, readers, past]);

  // What the settled search found: books by line or by name.
  const query = lib.madeFound;
  const found = useMemo(() => {
    if (query === null || !catalog) return null;
    const ids = new Set(lib.search?.matches.map((one) => one.entry.id) ?? []);
    const sources = new Map(catalog.sources.map((s) => [s.id, s]));
    for (const entry of hallBooksNamed(catalog, query)) {
      const source = sources.get(entry.source_id);
      if (
        chip === "all" ||
        source?.scope === "user" ||
        source?.project_ids.includes(chip)
      )
        ids.add(entry.id);
    }
    return ids as ReadonlySet<string>;
  }, [query, catalog, lib.search, chip]);
  const searching = lib.query.trim().length >= 2;

  const cases = useMemo(
    () =>
      catalog
        ? hallCases(catalog, readers, rooms ?? {}, host?.label ?? "", chip)
        : [],
    [catalog, readers, rooms, host?.label, chip],
  );
  const shut = shutSet ?? hallShutAtFirst(cases);

  // An entry point's ask, once the shelves it needs are read.
  const [handled, setHandled] = useState(0);
  useEffect(() => {
    if (!want || want.seq === handled) return;
    if ((want.agentId || want.entryId) && lib.hasMemory && !catalog) return;
    setHandled(want.seq);
    if (want.made) {
      if (phone) setSeg("board");
      else if (narrow) setBoardOpen(true);
    }
    const reader = want.agentId
      ? readers.find((one) => one.id === want.agentId)
      : undefined;
    if (reader) choose(reader);
    const entry =
      want.entryId && catalog?.entries.find((one) => one.id === want.entryId);
    const source =
      entry && catalog?.sources.find((one) => one.id === entry.source_id);
    if (entry && source) openEntry(source, entry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, handled, catalog, lib.hasMemory]);
  // A host with nothing but what agents made opens on its board.
  useEffect(() => {
    if (lib.host && !lib.hasMemory) {
      if (phone) setSeg("board");
      else if (narrow) setBoardOpen(true);
    }
  }, [lib.host, lib.hasMemory, phone, narrow]);

  const choose = (reader: HallAnyReader, kind?: LibraryKind) => {
    const same = lit && lit.id === reader.id && lit.live === reader.live;
    if (same && !kind && card) {
      clearLight();
      return;
    }
    setLitId({ id: reader.id, live: reader.live });
    if (!same) setLitBId(null);
    const counts = catalog ? countsOf(reader) : null;
    setTab(kind ?? counts ?? "instructions");
    setCard(true);
    setBoardOpen(false);
    lib.closeBook();
    lib.closeMade();
    // Opened for one agent, the Library's search and made things follow the
    // reader chosen next; a past reader's are everyone's.
    if (lib.reader.kind === "agent") {
      if (!reader.live) lib.setReader({ kind: "all" });
      else if (reader.id !== lib.reader.id)
        lib.setReader({ kind: "agent", id: reader.id });
    } else if (chip !== "all" && reader.live && reader.projectId !== chip)
      lib.setReader({ kind: "all" });
  };
  /** The first kind a reader's harness has a shelf of. */
  const countsOf = (reader: HallAnyReader): LibraryKind | null => {
    if (!catalog) return null;
    const harness = reader.live ? reader.reading.harness : reader.harnessId;
    return (
      (["instructions", "rules", "memory"] as const).find((kind) =>
        catalog.sources.some(
          (source) =>
            source.kind === kind && source.harnesses.includes(harness),
        ),
      ) ?? null
    );
  };
  const clearLight = () => {
    setLitId(null);
    setLitBId(null);
    setCard(false);
    setOnlyLit(false);
  };
  const openEntry = (
    source: MemorySource,
    entry: MemoryEntry,
    line?: number,
  ) => {
    lib.openEntry(source, entry, line);
    setBoardOpen(false);
  };
  const addEntry = (source: MemorySource, path: string | null) => {
    lib.addEntry(source, path);
    setBoardOpen(false);
  };

  // The side pane shows the top of what is open.
  const side: Side | null = lib.book
    ? "book"
    : lib.made
      ? "made"
      : narrow && boardOpen
        ? "board"
        : card && lit
          ? "card"
          : searching || query !== null
            ? "results"
            : null;
  // What Escape (and Back) close first; the Library itself last.
  const top: "side" | "board" | "card" | "query" | "light" | null =
    lib.book || lib.made
      ? "side"
      : narrow && boardOpen
        ? "board"
        : card && lit
          ? "card"
          : lib.query
            ? "query"
            : lit
              ? "light"
              : null;
  const back = () => {
    if (lib.book) lib.closeBook();
    else if (lib.made) lib.closeMade();
    else if (narrow && boardOpen) setBoardOpen(false);
    else if (card && lit) setCard(false);
    else if (lib.query) lib.clearSearch();
    else if (lit) clearLight();
  };

  const view: HallView | null =
    host && catalog
      ? {
          lib,
          host,
          catalog,
          route,
          phone,
          readers,
          past,
          chip,
          lit,
          litB,
          litSet,
          litBSet,
          bookLit,
          found,
          card,
          tab,
          onlyLit,
          cases,
          shut,
          choose,
          compareWith: (id) => setLitBId(id),
          clearLight,
          closeCard: () => setCard(false),
          setTab,
          setOnlyLit,
          setChip: (id) =>
            lib.setReader(
              id === "all" ? { kind: "all" } : { kind: "project", id },
            ),
          toggleCase: (id) => {
            const next = new Set(shut);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            setShutSet(next);
          },
          openAllCases: () => setShutSet(new Set()),
          openEntry,
          addEntry,
        }
      : null;

  // Search: "/" and any letter typed outside a field go to it.
  const search = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    search.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      const input = search.current;
      if (!input) return;
      const at = event.target as Element | null;
      if (at?.closest?.('.modal-backdrop, [aria-modal="true"]')) return;
      if (
        at instanceof HTMLElement &&
        (at.isContentEditable ||
          at.closest("input, textarea, select, [contenteditable]"))
      )
        return;
      if (event.key === "/") {
        event.preventDefault();
        input.focus({ preventScroll: true });
        input.select();
        return;
      }
      if (event.key.length === 1 && event.key !== " ")
        input.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Results in one list, for the arrow keys and Enter.
  const results = useResults(lib, view, readers, found, chip);
  const [kb, setKb] = useState(-1);
  useEffect(() => setKb(-1), [lib.query]);
  const onSearchKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!results.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setKb((at) => (at + step + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      results[Math.max(0, kb)]?.pick();
    }
  };

  const [bandRef, bandWidth] = useWidth(1200);
  const bandScale = phone ? 2 : 3;
  const bandH = phone ? 29 : 32;
  const bandW = Math.max(40, Math.ceil(bandWidth / bandScale));
  const hostLabel = host?.label ?? lib.hostLabel ?? "No host";

  const header = (
    <header className="lamp-hallband" ref={bandRef}>
      <PixelCanvas
        w={bandW}
        h={bandH}
        scale={bandScale}
        facts={`${night}`}
        paint={(g) => paintHallBand(g, bandW, bandH, night)}
      />
      <div className="lamp-hall-top">
        {phone ? (
          <button
            type="button"
            className="lamp-back"
            aria-label="Back to Town, closes the Library"
            onClick={() => controller.stepTo(0)}
          >
            {HallIcon.back}Town
          </button>
        ) : null}
        <nav className="lamp-path" aria-label="Location">
          {phone ? null : (
            <>
              <button
                type="button"
                className="lamp-town-crumb"
                onClick={() => controller.stepTo(0)}
              >
                Town
              </button>
              <span className="lamp-sep lamp-town-sep">›</span>
            </>
          )}
          <b>Library</b>
          <span className="lamp-sep">·</span>
          {host && lib.hosts.length > 1 ? (
            <select
              aria-label="Host"
              value={host.connection_id}
              onChange={(event) => {
                clearLight();
                lib.chooseHost(event.target.value);
              }}
            >
              {lib.hosts.map((candidate) => (
                <option
                  key={candidate.connection_id}
                  value={candidate.connection_id}
                >
                  {candidate.label}
                </option>
              ))}
            </select>
          ) : (
            <span className="lamp-host">{hostLabel}</span>
          )}
        </nav>
        {phone ? null : (
          <button
            type="button"
            className="lamp-close"
            aria-label="Close the Library"
            onClick={() => controller.stepTo(0)}
          >
            {HallIcon.x}Close <kbd>Esc</kbd>
          </button>
        )}
      </div>
      {phone ? null : (
        <div className="lamp-plaque" aria-hidden="true">
          LIBRARY
        </div>
      )}
    </header>
  );

  if (!host)
    return (
      <div
        className="lamp"
        data-theme={night ? "night" : "day"}
        data-phone={phone || undefined}
      >
        {header}
        <div className="lamp-notice" role="status">
          <span>
            {lib.hostLabel ?? "This host"} is no longer connected, so its memory
            is unavailable here.
          </span>
          {lib.hosts.map((candidate) => (
            <button
              key={candidate.connection_id}
              type="button"
              className="lamp-btn"
              onClick={() => lib.chooseHost(candidate.connection_id)}
            >
              Open {candidate.label}
            </button>
          ))}
        </div>
      </div>
    );

  const projects = hallProjects(readers);
  const chipsShown = phone ? projects : projects.slice(0, CHIPS_SHOWN);
  const chipsMore = phone ? [] : projects.slice(CHIPS_SHOWN);
  const moreChosen = chipsMore.find((one) => one.id === chip);
  const status: ReactNode =
    lib.hasMemory && lib.state?.status === "failed" ? (
      <span className="lamp-notice is-error" role="alert">
        <span>
          Couldn't read this host's memory:{" "}
          {(lib.state as { error?: string }).error}
        </span>
        <button type="button" className="lamp-btn" onClick={lib.refresh}>
          Try again
        </button>
      </span>
    ) : !lib.hasMemory ? (
      <span role="status">
        No agent that keeps memory is running on {host.label}, so only what
        agents made is here. Memory shows again when one starts.
      </span>
    ) : !catalog ? (
      <span aria-busy="true">Reading the shelves…</span>
    ) : lib.searchError ? (
      <span className="lamp-notice is-error" role="alert">
        Search failed: {lib.searchError}
      </span>
    ) : lib.searching ? (
      <span aria-busy="true">Searching…</span>
    ) : null;

  const desk = (
    <div className="lamp-desk" role="search" data-help="town.library">
      <div className="lamp-search" data-has={lib.query ? "" : undefined}>
        {HallIcon.search}
        <input
          ref={search}
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder={
            lib.hasMemory
              ? "Search books, lines and readers"
              : "Search what agents made"
          }
          aria-label="Search the Library"
          value={lib.query}
          onChange={(event) => {
            // Typing shows the results, so the narrow board steps aside.
            setBoardOpen(false);
            lib.setQuery(event.target.value);
          }}
          onKeyDown={onSearchKey}
        />
        <kbd aria-hidden="true">/</kbd>
        <button
          type="button"
          className="lamp-clear"
          aria-label="Clear search"
          onClick={() => {
            lib.clearSearch();
            search.current?.focus({ preventScroll: true });
          }}
        >
          {HallIcon.x}
        </button>
      </div>
      {projects.length ? (
        <div className="lamp-chips" role="group" aria-label="Project">
          <span className="lamp-lbl">Project</span>
          <button
            type="button"
            className="lamp-chip"
            aria-pressed={chip === "all"}
            onClick={() => lib.setReader({ kind: "all" })}
          >
            All <span className="lamp-n">{readers.length}</span>
          </button>
          {chipsShown.map((one) => (
            <button
              key={one.id}
              type="button"
              className="lamp-chip"
              aria-pressed={chip === one.id}
              onClick={() =>
                lib.setReader(
                  chip === one.id
                    ? { kind: "all" }
                    : { kind: "project", id: one.id },
                )
              }
            >
              {one.label} <span className="lamp-n">{one.count}</span>
            </button>
          ))}
          {chipsMore.length ? (
            <select
              className="lamp-chip"
              aria-label="More projects"
              data-on={moreChosen ? "" : undefined}
              value={moreChosen ? chip : ""}
              onChange={(event) =>
                lib.setReader(
                  event.target.value
                    ? { kind: "project", id: event.target.value }
                    : { kind: "all" },
                )
              }
            >
              <option value="">More projects ({chipsMore.length})</option>
              {chipsMore.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.label} ({one.count})
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}
      {narrow ? (
        <button
          type="button"
          className="lamp-btn quiet"
          aria-pressed={boardOpen}
          onClick={() => {
            lib.closeBook();
            lib.closeMade();
            setBoardOpen(!boardOpen);
          }}
        >
          Made by agents <span className="lamp-n">{lib.shelved.length}</span>
        </button>
      ) : null}
      {lib.reader.kind === "agent" ? (
        <p className="lamp-scope">
          <span>
            Only{" "}
            {names[lib.reader.id] ??
              (lib.shelved[0]
                ? artefactMaker(lib.shelved[0], names)
                : "one agent")}
            ’s books and things
          </span>
          <button
            type="button"
            className="lamp-btn quiet"
            onClick={() => lib.setReader({ kind: "all" })}
          >
            Show everything
          </button>
        </p>
      ) : null}
      {status ? <p className="lamp-status">{status}</p> : null}
    </div>
  );

  const board = <Board lib={lib} names={names} tips={!phone} />;
  const resultsPane = <Results lib={lib} view={view} items={results} kb={kb} />;

  const readersMeta = `${view ? view.readers.filter((r) => chip === "all" || r.projectId === chip).length : 0} readers`;
  const readingRoom = view ? (
    <ReadingRoom
      view={view}
      readers={
        query !== null
          ? readers.filter(
              (reader) =>
                lib.agentMatches.some((agent) => agent.id === reader.id) ||
                reader.reading.files.some((file) => found?.has(file.entry_id)),
            )
          : readers
      }
      searching={query}
    />
  ) : (
    <p className="lamp-empty">
      {lib.hasMemory ? "Reading the shelves…" : "Nobody reads here now."}
    </p>
  );
  const bookCount = catalog?.entries.length ?? 0;

  const sideTitle =
    side === "book"
      ? "Open book"
      : side === "made"
        ? "Made by agents"
        : side === "card"
          ? "Reader’s card"
          : side === "results"
            ? "Results"
            : "Notice board";
  const sheetTitle =
    side === "book"
      ? "Book"
      : side === "card"
        ? "Reader’s card"
        : "Made by agents";
  const sideBody =
    side === "book" && lib.book && catalog ? (
      <OpenBook lib={lib} view={view} />
    ) : side === "made" && lib.made ? (
      <ArtefactReader
        target={host}
        artefact={lib.made}
        names={names}
        project={lib.project}
        route={route ?? NO_ROUTE}
        onBack={lib.closeMade}
      />
    ) : side === "card" && view ? (
      <ReaderCard view={view} />
    ) : side === "results" ? (
      resultsPane
    ) : (
      board
    );
  // A phone opens the side as a sheet only for a book, a card or a made thing.
  const sheet =
    phone && (side === "book" || side === "card" || side === "made");

  return (
    <div
      className="lamp"
      data-theme={night ? "night" : "day"}
      data-phone={phone || undefined}
      data-narrow={narrow || undefined}
    >
      {top !== null ? (
        <EscLayer
          key={escapes}
          close={() => {
            back();
            setEscapes((n) => n + 1);
          }}
        />
      ) : null}
      {header}
      {desk}
      {phone ? (
        <div className="lamp-segs" role="tablist" aria-label="Library rooms">
          {(
            [
              ["readers", searching ? "Results" : "Readers"],
              ["stacks", "Shelves"],
              ["board", "Made"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              className="lamp-seg"
              aria-selected={seg === id}
              onClick={() => setSeg(id)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="lamp-room">
        <section
          className="lamp-pane lamp-readers-pane"
          aria-label="Reading room"
          data-on={seg === "readers" || undefined}
        >
          <div className="lamp-pane-h">
            <h2>Reading room</h2>
            <span className="lamp-meta">{readersMeta}</span>
          </div>
          <TownInPlaceScroll
            className="lamp-scroll"
            label={phone && searching ? "Results" : "Readers by project"}
          >
            {phone && searching ? resultsPane : readingRoom}
          </TownInPlaceScroll>
        </section>
        <section
          className="lamp-pane lamp-stacks"
          aria-label="Stacks"
          data-on={seg === "stacks" || undefined}
          data-lighting={lit ? "" : undefined}
        >
          <div className="lamp-pane-h">
            <h2>Stacks</h2>
            <span className="lamp-meta">{plural(bookCount, "book")}</span>
            {view && cases.some((one) => one.id.startsWith("project:")) ? (
              <div className="lamp-end">
                <button
                  type="button"
                  className="lamp-btn quiet"
                  onClick={() =>
                    shut.size
                      ? view.openAllCases()
                      : setShutSet(
                          new Set(
                            cases
                              .filter((one) => one.id.startsWith("project:"))
                              .map((one) => one.id),
                          ),
                        )
                  }
                >
                  {shut.size ? "Open all cases" : "Shut cases"}
                </button>
              </div>
            ) : null}
          </div>
          {view ? <LightBar view={view} /> : null}
          <TownInPlaceScroll className="lamp-scroll" label="Shelves">
            {view ? (
              <Stacks view={view} />
            ) : (
              <p className="lamp-empty">
                {lib.hasMemory
                  ? "Reading the shelves…"
                  : "No shelves read here now."}
              </p>
            )}
          </TownInPlaceScroll>
        </section>
        {phone ? (
          <section
            className="lamp-pane lamp-board"
            aria-label="Made by agents"
            data-on={seg === "board" || undefined}
          >
            <TownInPlaceScroll className="lamp-scroll" label="Made by agents">
              {board}
            </TownInPlaceScroll>
          </section>
        ) : null}
        <aside
          className="lamp-pane lamp-side"
          aria-label={sideTitle}
          data-has={side !== null || undefined}
          data-sheet={sheet || undefined}
        >
          <div
            className="lamp-sheet-scrim"
            aria-hidden="true"
            onClick={() => back()}
          />
          <div className="lamp-sheet-body">
            {phone ? (
              <div className="lamp-sheet-bar">
                <button
                  type="button"
                  className="lamp-btn quiet"
                  aria-label="Back"
                  data-layer-back=""
                  onClick={() => {
                    if (!closeTopLayer()) back();
                  }}
                >
                  {HallIcon.back}Back
                </button>
                <b>{sheetTitle}</b>
              </div>
            ) : null}
            <div className="lamp-pane-h">
              <h2>{sideTitle}</h2>
            </div>
            <TownInPlaceScroll className="lamp-scroll" label={sideTitle}>
              {sideBody}
            </TownInPlaceScroll>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** The notice board: what agents made, pinned as notes, and a few tips. */
function Board({
  lib,
  names,
  tips,
}: {
  lib: Library;
  names: Readonly<Record<string, string>>;
  tips: boolean;
}) {
  return (
    <>
      <section className="lamp-cork" aria-label="Made by agents">
        <h3>Made by agents</h3>
        {lib.shelfError !== undefined ? (
          <div className="lamp-notice is-error" role="alert">
            <span>Couldn't read what agents made here: {lib.shelfError}</span>
            <button type="button" className="lamp-btn" onClick={lib.refresh}>
              Try again
            </button>
          </div>
        ) : null}
        <ArtefactShelfList
          artefacts={lib.shelved}
          names={names}
          project={lib.project}
          selected={lib.made?.id ?? null}
          onOpen={lib.openMade}
          empty={lib.shelf ? MADE_EMPTY : "Reading what agents made…"}
        />
      </section>
      {tips && lib.hasMemory ? (
        <ul className="lamp-tips">
          <li>
            Start typing: search is ready. <kbd>/</kbd> comes back to it.
          </li>
          <li>Press a reader’s name to light the books it reads.</li>
          <li>Press a count to list those files.</li>
          <li>Press a book to open it here. Esc closes the top thing first.</li>
        </ul>
      ) : null}
    </>
  );
}

/** One result the arrow keys reach. */
type HallResult = {
  key: string;
  group: "readers" | "books" | "lines" | "made";
  pick(): void;
  node: ReactNode;
};

/** The results, grouped and flat: readers, books, lines, then made things. */
function useResults(
  lib: Library,
  view: HallView | null,
  readers: readonly HallReader[],
  found: ReadonlySet<string> | null,
  chip: string,
): HallResult[] {
  const query = lib.madeFound;
  const items: HallResult[] = [];
  if (query === null) return items;
  const catalog = lib.catalog;
  if (view && catalog) {
    for (const agent of lib.agentMatches.slice(0, READERS_SHOWN)) {
      const reader = readers.find((one) => one.id === agent.id);
      if (!reader) continue;
      items.push({
        key: `r:${reader.id}`,
        group: "readers",
        pick: () => {
          lib.clearSearch();
          view.choose(reader);
        },
        node: (
          <>
            <Face host={view.host} reader={reader} size={28} />
            <span>
              <b>
                <Marked text={reader.name} query={query} />
              </b>
              <span className="lamp-small-meta">
                {reader.harness} · {reader.project}
              </span>
            </span>
          </>
        ),
      });
    }
    const sources = new Map(catalog.sources.map((s) => [s.id, s]));
    const named = hallBooksNamed(catalog, query).filter((entry) =>
      found?.has(entry.id),
    );
    for (const entry of named.slice(0, BOOKS_SHOWN)) {
      const source = sources.get(entry.source_id);
      if (!source) continue;
      items.push({
        key: `b:${entryKey(entry)}`,
        group: "books",
        pick: () => view.openEntry(source, entry),
        node: (
          <>
            <b>
              <Marked text={entry.path} query={query} />
            </b>
            <span className="lamp-scope-label">{scopeLabel(view, source)}</span>
          </>
        ),
      });
    }
    for (const match of (lib.search?.matches ?? []).slice(0, LINES_SHOWN)) {
      const source = sources.get(match.entry.source_id);
      if (!source) continue;
      items.push({
        key: `l:${entryKey(match.entry)}:${match.line}`,
        group: "lines",
        pick: () => view.openEntry(source, match.entry, match.line),
        node: (
          <>
            <b>
              {match.entry.path}
              <span className="lamp-ln">:{match.line}</span>
            </b>
            <span className="lamp-scope-label">{scopeLabel(view, source)}</span>
            <span>
              <Marked text={match.excerpt} query={query} />
            </span>
          </>
        ),
      });
    }
  }
  for (const artefact of lib.madeMatches) {
    items.push({
      key: `m:${artefact.id}`,
      group: "made",
      pick: () => lib.openMade(artefact),
      node: (
        <>
          <b>
            <Marked text={artefact.title} query={query} />
          </b>
          <span className="lamp-small-meta">
            {artefactMaker(artefact, lib.host?.names ?? {})}
          </span>
        </>
      ),
    });
  }
  void chip;
  return items;
}

function scopeLabel(view: HallView, source: MemorySource) {
  if (source.scope === "user") return `Yours · ${librarySourceName(source)}`;
  if (source.scope === "agent")
    return `Agent memory · ${shortPath(source.path)}`;
  const project = source.project_ids[0];
  return `${(project && view.lib.project(project)) ?? "Project"} · ${librarySourceName(source)}`;
}

/** `text` with each literal, case-blind `query` marked. */
function Marked({ text, query }: { text: string; query: string }) {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return <>{text}</>;
  const parts: ReactNode[] = [];
  const lower = text.toLowerCase();
  let at = 0;
  for (;;) {
    const next = lower.indexOf(needle, at);
    if (next < 0) break;
    if (next > at) parts.push(text.slice(at, next));
    parts.push(
      <mark key={next}>{text.slice(next, next + needle.length)}</mark>,
    );
    at = next + needle.length;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

const GROUPS: Record<HallResult["group"], string> = {
  readers: "Readers",
  books: "Books",
  lines: "Lines",
  made: "Made by agents",
};

/** The results pane. */
function Results({
  lib,
  view,
  items,
  kb,
}: {
  lib: Library;
  view: HallView | null;
  items: readonly HallResult[];
  kb: number;
}) {
  const query = lib.madeFound;
  if (query === null)
    return (
      <p className="lamp-empty" aria-busy={lib.searching || undefined}>
        {lib.query.trim().length >= 2
          ? "Searching…"
          : "Type two letters or more."}
      </p>
    );
  const lines = lib.search?.matches.length ?? 0;
  const more = Math.max(0, lines - LINES_SHOWN);
  const project = view && view.chip !== "all" ? lib.project(view.chip) : null;
  return (
    <div className="lamp-results">
      <div className="lamp-results-h">
        <b>“{query}”</b>
        <span>
          {items.length} found{project ? ` in ${project}` : ""}
        </span>
      </div>
      {items.length ? (
        (["readers", "books", "lines", "made"] as const).map((group) => {
          const mine = items
            .map((item, index) => ({ item, index }))
            .filter(({ item }) => item.group === group);
          if (!mine.length) return null;
          return (
            <section key={group} aria-label={GROUPS[group]}>
              <h3 className="lamp-rgroup">{GROUPS[group]}</h3>
              <ul>
                {mine.map(({ item, index }) => (
                  <li key={item.key}>
                    <button
                      type="button"
                      className={`lamp-res${group === "readers" ? " lamp-agent" : ""}`}
                      data-kb={index === kb || undefined}
                      onClick={item.pick}
                    >
                      {item.node}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      ) : (
        <p className="lamp-empty">
          Nothing matches. Search looks at book names, every line and reader
          names on {lib.host?.label ?? "this host"}.
        </p>
      )}
      {more || lib.search?.truncated ? (
        <p className="lamp-hint">
          {more ? `${more} more lines. ` : ""}Narrow the words or pick a
          project.
        </p>
      ) : null}
    </div>
  );
}

/** The open book, with who reads it. */
function OpenBook({ lib, view }: { lib: Library; view: HallView | null }) {
  const book = lib.book;
  const host = lib.host;
  const catalog = lib.catalog;
  if (!book || !host || !catalog) return null;
  const entry = book.kind === "entry" ? book.entry : null;
  const who =
    entry && view
      ? bookReaders(view.readers, view.past, entry)
      : { live: [], past: [] };
  const readBy = (
    <>
      {who.live.length || who.past.length ? (
        [...who.live, ...who.past].map((one) => (
          <span
            key={`${one.live}:${one.id}`}
            className="lamp-who-chip"
            data-past={one.live ? undefined : ""}
          >
            <Face host={host} reader={one} size={18} />
            {one.name}
          </span>
        ))
      ) : (
        <span className="lamp-nobody">Nobody reading now</span>
      )}
    </>
  );
  const colour =
    entry && /\.mdc$/i.test(entry.path) && !memoryEntryEditable(entry.path)
      ? LIBRARY_KIND_COLOURS.readonly
      : sourceColour(book.source);
  return (
    <MemoryBook
      key={entry ? entryKey(entry) : `new:${book.source.id}`}
      target={host}
      open={book}
      catalog={catalog}
      names={host.names}
      onBack={lib.closeBook}
      onChanged={lib.refresh}
      onDeleted={lib.closeBook}
      onCreated={(path) => lib.created(book.source, path)}
      readBy={readBy}
      colour={colour}
      query={lib.madeFound ?? ""}
    />
  );
}
