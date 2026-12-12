import {
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { MemoryEntry, MemorySource } from "../../../../shared/memory";
import { closeTopLayer, useLayer } from "../../layerStack";
import { useMediaQuery } from "../deskMediaQuery";
import { ArtefactReader, type ArtefactRoute } from "../memory/LibraryArtefacts";
import { memoryHosts } from "../memory/memoryClient";
import type { MemoryLibraryRequest } from "../memory/memoryEvents";
import { memoryFixtureOn } from "../memory/memoryFixtureSwitch";
import {
  onLibraryRequest,
  takeLibraryRequest,
  useLibraryRoute,
} from "../memory/libraryRequest";
import { useLibrary, type Library } from "../memory/useLibrary";
import { HallBand, HallDesk } from "./LibraryHallDesk";
import { LibrarySectionsFound } from "./LibrarySectionsFound";
import { LightBar, ReaderCard, ReadingRoom, Stacks } from "./LibraryHallPanes";
import { HallIcon, plural, type HallView } from "./LibraryHallParts";
import { Board, OpenBook, Results, useResults } from "./LibraryHallSide";
import { usePublishedLooks } from "./townAppearance";
import {
  subscribeTownDaylight,
  townDaylightHour,
  townDaylightMode,
  townSky,
} from "../spatial/daylight";
import {
  TownInPlaceContext,
  useTownInPlace,
  type TownInPlaceController,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import { TownInPlaceScroll } from "../spatial/InPlaceScroll";
import {
  bookReaders,
  hallBooksNamed,
  hallCases,
  hallLit,
  hallPastReaders,
  hallReaders,
  hallShutAtFirst,
  libraryActivity,
  type HallAnyReader,
  type HallReader,
  type LibraryKind,
} from "../places/library/model";
import {
  TOWN_IN_PLACE_DENSITY as D,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlace";
import type { TownLayout } from "./townLayout";
import { townPlaceBoxes } from "./townPlaces";
import { requestTownPlace } from "../spatial/placeRequest";
import { townSectionHostOf, useTownSection } from "./townSections";
import "./townLibraryHall.css";
import "./townLibraryHallStacks.css";
import "./townLibraryHallBook.css";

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
 * (places/library/model.ts) arranges what the service gave. The view's own
 * choices (the lit reader, chip, shut cases) last for one visit.
 */

const PHONE = "(max-width: 719px)";
const NARROW = "(max-width: 1179px)";

const NO_ROUTE: ArtefactRoute = {
  workspace: () => null,
  openInFiles: () => null,
};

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
        // Opens as soon as the Library's place is there (its hosts read),
        // on the section of the host the request names.
        requestTownPlace("library", {
          from: "view",
          host: townSectionHostOf("library", next.connectionId),
        });
      }),
    [controller],
  );
  useEffect(() => {
    if (initial)
      requestTownPlace("library", {
        from: "view",
        host: townSectionHostOf("library", initial.connectionId),
      });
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
  // The hosts' sections (towns-per-host 3.1): with more than one host, the
  // hall shows the open section's host, and its strip replaces the picker.
  const sections = useTownSection("library");
  const synced = sections.sections.length > 1 && !memoryFixtureOn();
  const sectionOpen = synced ? sections.open : null;
  const sectionHost = sectionOpen
    ? (memoryHosts().find((each) =>
        sectionOpen.connections.includes(each.connection_id),
      ) ?? null)
    : null;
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
  // Another section shows another host: everything on the old one is left.
  const follow = useRef({ lib, clearLight });
  follow.current = { lib, clearLight };
  const sectionConnection = sectionHost?.connection_id ?? null;
  useEffect(() => {
    const { lib: now, clearLight: clear } = follow.current;
    if (!sectionConnection || sectionConnection === now.hostId) return;
    clear();
    now.chooseHost(sectionConnection);
  }, [sectionConnection]);
  /** Open a host's memory: its section, with more than one host. */
  const openHost = (connection: string) => {
    const section = synced ? townSectionHostOf("library", connection) : null;
    if (section) sections.choose(section);
    else lib.chooseHost(connection);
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
  const results = useResults(lib, view, readers, found);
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

  const header = (
    <HallBand
      lib={lib}
      sections={sections}
      phone={phone}
      night={night}
      close={() => controller.stepTo(0)}
    />
  );

  // The Hosts filter hides every host: the strip says so, and no host's
  // shelves or search show.
  if (synced && !sectionOpen)
    return (
      <div
        className="lamp"
        data-theme={night ? "night" : "day"}
        data-phone={phone || undefined}
      >
        {header}
      </div>
    );

  // No host, or the open section's host has no memory World can read now:
  // nothing of another host shows under its tab.
  if (!host || (sectionOpen && !sectionHost))
    return (
      <div
        className="lamp"
        data-theme={night ? "night" : "day"}
        data-phone={phone || undefined}
      >
        {header}
        <div className="lamp-notice" role="status">
          <span>
            {sectionOpen && sectionOpen.state !== "offline"
              ? `World can't read memory on ${sectionOpen.label} now.`
              : `${sectionOpen?.label ?? lib.hostLabel ?? "This host"} is no longer connected, so its memory is unavailable here.`}
          </span>
          {lib.hosts
            .filter(
              (candidate) =>
                !sectionOpen?.connections.includes(candidate.connection_id),
            )
            .map((candidate) => (
              <button
                key={candidate.connection_id}
                type="button"
                className="lamp-btn"
                onClick={() => openHost(candidate.connection_id)}
              >
                Open {candidate.label}
              </button>
            ))}
        </div>
      </div>
    );

  const desk = (
    <HallDesk
      lib={lib}
      host={host}
      readers={readers}
      chip={chip}
      phone={phone}
      narrow={narrow}
      boardOpen={boardOpen}
      setBoardOpen={setBoardOpen}
      search={search}
      onSearchKey={onSearchKey}
    />
  );

  const board = <Board lib={lib} names={names} tips={!phone} />;
  const resultsPane = (
    <>
      <Results lib={lib} view={view} items={results} kb={kb} />
      {synced ? (
        <LibrarySectionsFound
          shown={sections.shown}
          open={sectionOpen}
          query={lib.query}
          onOpen={sections.choose}
        />
      ) : null}
    </>
  );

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

/**
 * The Library's shape over its building's box: the house keeps its size and
 * its exterior; its hall opens on screen over the dimmed Town
 * (TownInPlacePlace.hall), so no wall fades.
 */
function libraryShape(box: TownBox): TownInPlaceShape {
  return {
    box,
    wall: null,
    keep: null,
    rise: 0,
    artPixel: 1 / D,
    door: { x: (box.x0 + box.x1) / 2, y: box.y1 },
  };
}
