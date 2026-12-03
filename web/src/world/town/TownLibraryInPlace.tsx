import {
  memo,
  Suspense,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import type { MemoryFix } from "../../../../shared/memory";
import { clock } from "../../clock";
import { lazyWithReload } from "../../lazyWithReload";
import { useMediaQuery } from "../deskMediaQuery";
import type { MemoryLibraryRequest } from "../memory/memoryEvents";
import {
  agentDisplayName,
  formatAge,
  harnessLabel,
  KIND_LABELS,
  shortPath,
} from "../memory/memoryModel";
import {
  onLibraryRequest,
  takeLibraryRequest,
  useLibraryRoute,
} from "../memory/libraryRequest";
import { useLibrary, type Library } from "../memory/useLibrary";
import { townTerminalLookNow, usePublishedLooks } from "./townAppearance";
import {
  TownInPlaceContext,
  requestTownPlace,
  useTownInPlace,
  type TownInPlaceCardOpen,
  type TownInPlaceControl,
  type TownInPlaceController,
  type TownInPlaceLabel,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import type { TownBox } from "./townInPlace";
import {
  libraryActivity,
  libraryBookBoxes,
  libraryCardAgent,
  libraryFloor,
  libraryFloorChoices,
  libraryFloorLayout,
  libraryFloorOf,
  libraryRoom,
  libraryRoomLayout,
  libraryShape,
  type LibraryBook,
  type LibraryLayout,
  type LibraryPlaque,
  type LibrarySeat,
} from "./townLibraryInside";
import {
  paintLibraryInside,
  type LibraryInsideArt,
} from "./townLibraryInsidePaint";
import type { TownLayout } from "./townLayout";
import { townPlaceBoxes } from "./townPlaces";
import "./townLibraryInside.css";

/**
 * Town's Library opened in place (town-library-inside): pressing the
 * building (or its sign, the town center's ring, or any entry point in
 * another view, which switch to Town first) fades its front wall to show the
 * reading room: the Made by agents board, a bookcase for Yours and for each
 * busy project, and at each table the agents reading there. Pressing a
 * bookcase opens its project's floor inside the same house, one bookcase per
 * source; pressing an agent opens its floor with what it reads. Shared
 * mechanics (TownInPlaceLayer.tsx) do the camera, the path, the cards and
 * stepping out; this file says what the Library holds.
 *
 * Everything comes from the Library's chosen host as the service derived it
 * (useLibrary.ts): its sources and files, each agent's reading list, the
 * things to fix and the past readers. Names, rooms, looks and activity are
 * World's, as memoryTargets.ts publishes them. Nothing here counts files.
 */

const LibraryCard = lazyWithReload("town-library-card", () =>
  import("../memory/LibraryCards").then((module) => ({
    default: module.LibraryCard,
  })),
);

const PHONE = "(max-width: 640px)";
/**
 * A desktop card's width in screen pixels. Cards stand right of the
 * building, CARD_GAP world pixels from it; the camera keeps this much of the
 * view free beside the frame, so the whole card shows at any zoom.
 */
const CARD_WIDTH = 340;
const CARD_GAP = 4;

const NO_ROOMS: Readonly<Record<string, string>> = {};
const noSubscribe = () => () => undefined;
const notShown = () => false;

/** The card an entry point asks for, once the Library shows. */
function cardFor(request: MemoryLibraryRequest): string | null {
  if (request.artefactId || request.wing === "artefacts") return "made";
  if (request.agentId) return `what:${request.agentId}`;
  return null;
}

/**
 * Mounted with Town while a host serves the Library; it starts afresh each
 * time the Library has closed.
 */
export function TownLibraryInside({ layout }: { layout: TownLayout }) {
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
    <LibraryInside
      key={session}
      layout={layout}
      controller={controller}
      active={shown}
    />
  );
}

/** What the Library's picture depends on in the in-place state. */
function openKey(controller: TownInPlaceController) {
  const open = controller.state.open;
  return open && open.place.key === "library"
    ? `${open.level}\n${open.target ?? ""}\n${open.card ?? ""}`
    : "";
}

/**
 * Memoized: the place it defines is new each render, and defining a shown
 * place refreshes the in-place state, which re-renders Town around it; only
 * its own reads (host, shelves, search, looks, the open level and card)
 * render it again.
 */
const LibraryInside = memo(function LibraryInside({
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
  usePublishedLooks();
  useSyncExternalStore(
    controller.state.subscribe,
    () => openKey(controller),
    () => openKey(controller),
  );
  // The card an entry point asked for, shown once the Library is open.
  // "" asks for the default card: the board on a host with only what
  // agents made.
  const [wanted, setWanted] = useState<string | null>(
    () => (initial && cardFor(initial)) || "",
  );
  // The thing to fix marked on its floor, from a To fix row.
  const [mark, setMark] = useState<MemoryFix | null>(null);
  const apply = useRef(lib.apply);
  apply.current = lib.apply;
  useEffect(
    () =>
      onLibraryRequest(() => {
        const next = takeLibraryRequest();
        if (!next) return;
        apply.current(next);
        setWanted(cardFor(next) ?? "");
        // Opens as soon as the Library's place is there (its hosts read).
        requestTownPlace("library", { from: "view" });
      }),
    [controller],
  );
  useEffect(() => {
    if (initial) requestTownPlace("library", { from: "view" });
  }, [initial]);
  const card = () => controller.state.open?.card ?? null;
  const prior = useRef<string | null>(null);
  const catalog = lib.catalog;
  /**
   * Open a floor with `card`, or stay on it. The floor and its card change
   * together, so the phone's Back guard never closes a card that stays open.
   */
  const toFloor = (floor: string, next: string | null) => {
    const open = controller.state.open;
    if (open?.level === 2 && open.target === floor) return;
    controller.stepTo(2, floor, next);
  };
  const show = (id: string | null) => {
    const now = card();
    if ((id === "book" || id === "made") && now !== id) prior.current = now;
    if (id !== "fix") setMark(null);
    // An agent's card scopes search to what it reads, until cleared, and
    // opens on the agent's floor, where its table and books are.
    const agent = libraryCardAgent(id)?.agentId;
    if (agent) {
      lib.setReader({ kind: "agent", id: agent });
      const known = catalog?.agents.find((one) => one.id === agent);
      if (catalog && known)
        toFloor(libraryFloorOf(catalog, known.project_id), id);
    }
    controller.showCard(id);
  };
  const goFloor = (floor: string) => {
    setMark(null);
    toFloor(floor, "files");
    controller.showCard("files");
  };
  // A To fix row marks its file (or the source with no file) on its floor
  // and keeps the list beside it.
  const markFix = (fix: MemoryFix) => {
    if (!catalog) return;
    const entry = catalog.entries.find((one) => one.id === fix.entry_ids[0]);
    const source = catalog.sources.find(
      (one) => one.id === (entry?.source_id ?? fix.source_id),
    );
    const project = fix.project_id ?? source?.project_ids[0] ?? null;
    setMark(fix);
    toFloor(
      source?.scope === "user" ? "yours" : libraryFloorOf(catalog, project),
      "fix",
    );
    controller.showCard("fix");
  };
  // "+ N more" opens everyone reading here with the search focused, where
  // any agent can be found by name.
  const search = useRef<HTMLInputElement | null>(null);
  const more = () => {
    show("more");
    search.current?.focus({ preventScroll: true });
  };
  const back = () => {
    lib.closeBook();
    controller.showCard(prior.current);
    prior.current = null;
  };
  useEffect(() => {
    if (!active || wanted === null) return;
    // An agent asked for waits for the shelves, to open on its floor.
    if (wanted.startsWith("what:") && !catalog) return;
    // A host with nothing but what agents made opens on its board.
    const next = wanted || (!lib.hasMemory && lib.host ? "made" : null);
    setWanted(null);
    if (next) show(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, wanted, lib.hasMemory, lib.host, catalog, controller]);
  useEffect(() => {
    if (active && !lib.host && lib.hostId !== null)
      controller.showCard("host-gone");
  }, [active, lib.host, lib.hostId, controller]);
  // Live results show as they arrive and leave when the search is cleared.
  // An open book stays: a reply arriving while it is read or edited never
  // replaces it (nor its unsaved draft); the books still glow, and going
  // back from the book shows the results.
  const found = lib.madeFound !== null || lib.search !== null;
  useEffect(() => {
    if (!active) return;
    const now = card();
    if (found) {
      if (now === "book") prior.current = "results";
      else if (now !== "results") controller.showCard("results");
    } else if (now === "results") controller.showCard(null);
    else if (now === "book" && prior.current === "results")
      prior.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, lib.madeFound, lib.search, controller]);

  const box = townPlaceBoxes(layout).find(([key]) => key === "library")?.[1];
  const place = useLibraryPlace({
    lib,
    box: box ?? null,
    phone,
    controller,
    show,
    back,
    route,
    more,
    goFloor,
    mark,
    markFix,
    search,
  });
  useTownInPlace(lib.hosts.length ? place : null);
  return null;
});

/** A box in world pixels as a style. */
const place = (one: TownBox): CSSProperties => ({
  left: one.x0,
  top: one.y0,
  width: one.x1 - one.x0,
  height: one.y1 - one.y0,
});

/**
 * Text over the art that keeps one size on screen as Town zooms, at most
 * 14 px and never taller than its box (`--h`, its world height).
 */
function Text({
  height,
  children,
  warn,
}: {
  height: number;
  children: ReactNode;
  warn?: boolean;
}) {
  return (
    <span
      className="town-library-text"
      data-warn={warn || undefined}
      style={{ "--h": height } as CSSProperties}
    >
      {children}
    </span>
  );
}

const height = (one: TownBox) => one.y1 - one.y0;
const union = (a: TownBox, b: TownBox): TownBox => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});

type LibraryPlaceInput = {
  lib: Library;
  box: TownBox | null;
  phone: boolean;
  controller: TownInPlaceController;
  show(id: string | null): void;
  back(): void;
  route: ReturnType<typeof useLibraryRoute>;
  more(): void;
  goFloor(floor: string): void;
  mark: MemoryFix | null;
  markFix(fix: MemoryFix): void;
  search: RefObject<HTMLInputElement | null>;
};

/** The Library as a place that opens in place. */
function useLibraryPlace({
  lib,
  box,
  phone,
  controller,
  show,
  back,
  route,
  more,
  goFloor,
  mark,
  markFix,
  search,
}: LibraryPlaceInput): TownInPlacePlace | null {
  const { catalog, host } = lib;
  const agents = host?.agents;
  const rooms = host?.rooms ?? NO_ROOMS;
  const activity = useMemo(() => libraryActivity({ agents }), [agents]);
  const open = controller.state.open;
  const level = open?.place.key === "library" ? open.level : 1;
  const target = level === 2 ? (open?.target ?? null) : null;
  const chosen = libraryCardAgent(open?.card)?.agentId ?? null;
  const reading = chosen
    ? (catalog?.readers.find((one) => one.agent_id === chosen) ?? null)
    : null;
  const room = useMemo(
    () => (catalog ? libraryRoom(catalog, activity, rooms, phone) : []),
    [catalog, activity, rooms, phone],
  );
  const choices = useMemo(
    () => (catalog ? libraryFloorChoices(catalog, activity, rooms) : []),
    [catalog, activity, rooms],
  );
  const floor = useMemo(
    () =>
      catalog && target
        ? libraryFloor(
            catalog,
            activity,
            rooms,
            target,
            phone,
            harnessLabel,
            reading,
          )
        : null,
    [catalog, activity, rooms, target, phone, reading],
  );
  if (!box) return null;
  const shape = libraryShape(box);
  const wall = shape.wall!;
  const names = host?.names ?? {};
  const nameOf = (seat: LibrarySeat) => agentDisplayName(seat.agent, names);
  const lookOf = (seat: LibrarySeat) => {
    const known = host?.agents?.[seat.agent.id];
    return townTerminalLookNow(
      host?.connection_id ?? "",
      known?.terminal,
      known?.node ?? seat.agent.id,
    );
  };
  const made = lib.shelf?.artefacts ?? [];
  const newest = made[0]?.made_at ? Date.parse(made[0].made_at) : NaN;

  // What each level shows: its cases (each with plaque and books), its
  // tables and the layout they stand in. Town may ask for a level before
  // this description follows it, so each level's parts come from one view.
  type View = {
    floor: boolean;
    layout: LibraryLayout;
    tables: readonly { seated: readonly LibrarySeat[]; more: number }[];
    cases: readonly {
      id: string;
      plaque: LibraryPlaque;
      books: readonly LibraryBook[];
      missing: boolean;
    }[];
  };
  const roomView: View = {
    floor: false,
    layout: libraryRoomLayout(
      wall,
      room.map((one) => ({ seated: one.seated.length, more: one.more })),
      phone,
    ),
    tables: room,
    cases: room.map((one) => ({ ...one, missing: false })),
  };
  const floorView: View | null = floor
    ? {
        floor: true,
        layout: libraryFloorLayout(
          wall,
          floor.cases.length,
          floor.seated.length,
          floor.more > 0,
          phone,
        ),
        tables: [{ seated: floor.seated, more: floor.more }],
        cases: floor.cases.map((one) => ({
          id: one.source.id,
          plaque: one.plaque,
          books: one.books,
          missing: one.source.state === "missing",
        })),
      }
    : null;
  const viewAt = (at: 1 | 2) => (at === 2 && floorView) || roomView;
  const onFloor = level === 2 && floorView !== null;
  const shownView = viewAt(level);
  const view = shownView.layout;
  const art: LibraryInsideArt = {
    level: onFloor ? 2 : 1,
    wall,
    layout: view,
    cases: shownView.cases.map((one) => ({
      books: one.books.map((book) => ({ skipped: book.skipped })),
      missing: one.missing,
    })),
    seats: shownView.tables.map((table) => table.seated.map(lookOf)),
    made: made.length,
  };
  const right = (y0: number): TownBox => ({
    x0: box.x1 - 1,
    y0,
    x1: box.x1,
    y1: y0 + 1,
  });

  const seatControls = (list: TownInPlaceControl[], { layout, tables }: View) =>
    tables.forEach((table, at) => {
      table.seated.forEach((seat, index) => {
        const spot = layout.seats[at]?.[index];
        if (!spot) return;
        list.push({
          id: `seat-${seat.agent.id}`,
          label: `${nameOf(seat)}, ${harnessLabel(seat.agent.harness)}: what it reads`,
          box: phone ? spot.agent : union(spot.agent, spot.plate),
          run: () => show(`what:${seat.agent.id}`),
        });
      });
      const plate = layout.more[at];
      if (plate && table.more)
        list.push({
          id: `more-${at}`,
          label: `${table.more} more reading here: find them by name`,
          box: plate,
          look: "more",
          content: <Text height={height(plate)}>+{table.more} more</Text>,
          run: more,
        });
    });

  const controls = (at: 1 | 2): TownInPlaceControl[] => {
    const list: TownInPlaceControl[] = [];
    const shown = viewAt(at);
    const { layout } = shown;
    if (!shown.floor || !floor) {
      if (layout.board)
        list.push({
          id: "board",
          label: `Made by agents: ${made.length} things`,
          box: layout.boardPlaque
            ? union(layout.board, layout.boardPlaque)
            : layout.board,
          run: () => show("made"),
        });
      room.forEach((one, index) =>
        list.push({
          id: `case-${one.id}`,
          label: `${one.plaque.name}: ${one.plaque.line}. Open its floor`,
          box: union(layout.cases[index]!, layout.plaques[index]!),
          run: () => goFloor(one.floor),
        }),
      );
      seatControls(list, shown);
      return list;
    }
    floor.cases.forEach((one, index) =>
      list.push({
        id: `shelf-${one.source.id}`,
        label: `${one.plaque.name}: ${one.plaque.line}`,
        box: union(layout.cases[index]!, layout.plaques[index]!),
        run: () => show(`case:${one.source.id}`),
      }),
    );
    seatControls(list, shown);
    return list;
  };

  const labels = (asked: 1 | 2): TownInPlaceLabel[] => {
    const shown = viewAt(asked);
    const { layout } = shown;
    const list: TownInPlaceLabel[] = shown.cases.map((one, index) => {
      const at = layout.plaques[index]!;
      return {
        id: `plaque-${one.id}`,
        box: at,
        look: "plaque",
        content: (
          <Text height={height(at)} warn={one.plaque.warn}>
            <b>{one.plaque.name}</b>
            <span>{phone ? one.plaque.short : one.plaque.line}</span>
          </Text>
        ),
      };
    });
    if (!shown.floor && layout.boardPlaque)
      list.push({
        id: "board",
        box: layout.boardPlaque,
        look: "plaque",
        content: (
          <Text height={height(layout.boardPlaque)}>
            <b>Made by agents</b>
            <span>
              {made.length}
              {Number.isFinite(newest)
                ? ` · newest ${formatAge(clock.now() - newest)}`
                : ""}
            </span>
          </Text>
        ),
      });
    if (!phone)
      shown.tables.forEach((table, at) =>
        table.seated.forEach((seat, index) => {
          const plate = layout.seats[at]?.[index]?.plate;
          if (!plate) return;
          list.push({
            id: `plate-${seat.agent.id}`,
            box: plate,
            look: seat.agent.id === chosen ? "plate chosen" : "plate",
            content: <Text height={height(plate)}>{nameOf(seat)}</Text>,
          });
        }),
      );
    return list;
  };

  const marks = (asked: 1 | 2): ReactNode => {
    const shown = viewAt(asked);
    const { layout } = shown;
    const found = lib.search
      ? new Set(lib.search.matches.map((one) => one.entry.id))
      : null;
    const modes = new Map(
      reading?.files.map((file) => [file.entry_id, file.mode]),
    );
    const marked = new Set(mark?.entry_ids ?? []);
    const out: ReactNode[] = [];
    shown.cases.forEach((one, index) => {
      const at = layout.cases[index]!;
      if (reading && shown.floor)
        out.push(
          <div
            key={`dim:${one.id}`}
            className="town-library-dim"
            style={place(at)}
          />,
        );
      if (
        one.missing &&
        mark &&
        mark.source_id === one.id &&
        !mark.entry_ids.length
      )
        out.push(
          <div
            key={`fix:${one.id}`}
            className="town-library-mark"
            data-mark="fix"
            style={place(at)}
          />,
        );
      const { boxes } = libraryBookBoxes(at, one.books);
      boxes.forEach((spot, n) => {
        const entry = one.books[n]!.entry;
        const mode = shown.floor ? modes.get(entry.id) : undefined;
        const kind = marked.has(entry.id)
          ? "fix"
          : found?.has(entry.id)
            ? "found"
            : mode === "startup-candidate" || mode === "on-demand"
              ? "read"
              : null;
        if (kind)
          out.push(
            <div
              key={`${one.id}:${entry.id}`}
              className="town-library-mark"
              data-mark={kind}
              style={place(spot)}
            />,
          );
      });
    });
    if (!shown.floor && layout.board && lib.madeMatches.length)
      out.push(
        <div
          key="board"
          className="town-library-mark"
          data-mark="found"
          style={place(layout.board)}
        />,
      );
    if (chosen)
      shown.tables.forEach((table, at) =>
        table.seated.forEach((seat, index) => {
          const spot = layout.seats[at]?.[index];
          if (spot && seat.agent.id === chosen)
            out.push(
              <div
                key="seat"
                className="town-library-seat-mark"
                style={place(spot.agent)}
              />,
            );
        }),
      );
    return (
      <div className="town-library-marks" aria-hidden="true">
        {out}
      </div>
    );
  };

  const titleOf = (id: string) => {
    if (id === "results") return `Found for “${lib.query.trim()}”`;
    if (id === "made") return lib.made ? lib.made.title : "Made by agents";
    if (id === "book")
      return lib.book?.kind === "entry"
        ? lib.book.entry.path
        : lib.book
          ? "New note"
          : "Book";
    if (id === "fix") return `To fix · ${catalog?.fixes.length ?? 0}`;
    if (id === "files") return floor ? `${floor.label}: its files` : "Files";
    if (id === "more" || id === "past") return "Everyone reading here";
    if (id === "host-gone") return "Host gone";
    if (id.startsWith("past:"))
      return (
        catalog?.past_readers.find((one) => one.id === id.slice(5))?.name ??
        "Past reader"
      );
    if (id.startsWith("case:")) {
      const source = catalog?.sources.find((one) => one.id === id.slice(5));
      return source ? shortPath(source.path) : "Shelf";
    }
    const { agentId = "", kind } = libraryCardAgent(id) ?? {};
    const agent = catalog?.agents.find((one) => one.id === agentId);
    const name = agent
      ? agentDisplayName(agent, names)
      : (names[agentId] ?? agentId);
    if (kind) return `${name}: ${KIND_LABELS[kind]}`;
    return `${name}: what it reads`;
  };
  const cardOf = (id: string): TownInPlaceCardOpen => ({
    title: titleOf(id),
    box: right(box.y0),
    body: (
      <Suspense fallback={<p className="memory-hint">Opening…</p>}>
        <LibraryCard
          id={id}
          lib={lib}
          route={route}
          show={show}
          back={back}
          floor={floor?.cases.map((one) => one.source) ?? []}
          mark={markFix}
        />
      </Suspense>
    ),
  });

  const fixes = catalog?.fixes.length ?? 0;
  const bar = (
    <div className="town-library-bar" role="search" data-help="town.library">
      <input
        type="search"
        className="town-library-search"
        data-in-place-focus
        ref={search}
        value={lib.query}
        maxLength={200}
        placeholder={
          !lib.hasMemory
            ? "Search what agents made"
            : phone
              ? "Search files, agents, made things"
              : "Search files, agents and what they made"
        }
        aria-label={
          lib.hasMemory
            ? "Search files, agents and what they made"
            : "Search what agents made"
        }
        onChange={(event) => lib.setQuery(event.target.value)}
      />
      <span className="town-library-bar-buttons">
        {lib.hasMemory ? (
          <button
            type="button"
            className="town-library-fix"
            data-warn={fixes > 0 || undefined}
            onClick={() => show("fix")}
          >
            To fix
            <span className="town-library-count">{fixes}</span>
          </button>
        ) : null}
        {phone || !lib.hasMemory ? (
          <button type="button" onClick={() => show("made")}>
            Made by agents
            <span className="town-library-count">{made.length}</span>
          </button>
        ) : null}
      </span>
      {lib.reader.kind !== "all" ? (
        <span className="town-library-reader">
          For{" "}
          {lib.reader.kind === "agent"
            ? (names[lib.reader.id] ?? lib.reader.id)
            : (lib.project(lib.reader.id) ?? lib.reader.id)}
          <button
            type="button"
            aria-label="Search everyone's shelves"
            onClick={() => lib.setReader({ kind: "all" })}
          >
            ×
          </button>
        </span>
      ) : null}
      {lib.hasMemory && lib.state?.status === "failed" ? (
        <span className="memory-notice is-error" role="alert">
          <span>Couldn't read this host's memory: {lib.state.error}</span>
          <button type="button" onClick={lib.refresh}>
            Try again
          </button>
        </span>
      ) : lib.hasMemory && !catalog ? (
        <span className="town-library-status" aria-busy="true">
          Reading the shelves…
        </span>
      ) : lib.searching ? (
        <span className="town-library-status" aria-busy="true">
          Searching…
        </span>
      ) : null}
    </div>
  );
  const hostPicker =
    host && lib.hosts.length > 1 ? (
      <select
        className="town-library-host"
        aria-label="Host"
        value={host.connection_id}
        onChange={(event) => {
          lib.chooseHost(event.target.value);
          controller.stepTo(1);
          show(null);
        }}
      >
        {lib.hosts.map((candidate) => (
          <option key={candidate.connection_id} value={candidate.connection_id}>
            {candidate.label}
          </option>
        ))}
      </select>
    ) : (
      <span className="town-library-host">
        {host?.label ?? lib.hostLabel ?? "No host"}
      </span>
    );
  const slot = (
    <>
      {onFloor && floor && choices.length > 1 ? (
        <span className="town-library-floors-wrap">
          <select
            className="town-library-floors"
            aria-label="Switch floor"
            value={floor.id}
            onChange={(event) => goFloor(event.target.value)}
          >
            {choices.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </select>
        </span>
      ) : null}
      {hostPicker}
    </>
  );

  return {
    key: "library",
    name: "Library",
    shape,
    layers: [
      {
        id: "room",
        level: 1,
        box: wall,
        facts: JSON.stringify([
          art.level,
          target,
          art.cases,
          art.seats,
          art.made,
          view,
        ]),
        paint: (context) => paintLibraryInside(context, art),
      },
    ],
    controls: (at) => controls(at),
    labels: (at) => labels(at),
    steps: (at, on) =>
      at === 2 && floor && on === floor.id
        ? [{ label: floor.label, level: 2, target: on }]
        : [],
    slot,
    bar,
    card: (id) => cardOf(id),
    cardWidth: phone ? undefined : CARD_WIDTH,
    marks: (at) => marks(at),
    frame: () => ({
      x0: box.x0 - 4,
      y0: box.y0,
      x1: box.x1 + CARD_GAP,
      y1: box.y1 + 2,
    }),
  };
}
