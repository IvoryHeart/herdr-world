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
import { RefreshCw } from "lucide-react";
import type { MemoryCatalog, MemorySource } from "../../../../shared/memory";
import { lazyWithReload } from "../../lazyWithReload";
import { useMediaQuery } from "../deskMediaQuery";
import type { MemoryLibraryRequest } from "../memory/memoryEvents";
import {
  agentDisplayName,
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
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import { townInPlaceUpper, type TownBox } from "./townInPlace";
import {
  libraryActivity,
  libraryBookSlots,
  libraryCaseEntries,
  libraryFloorBoxes,
  libraryFloorCases,
  libraryFloorFrame,
  libraryFloors,
  libraryRoomLayout,
  librarySeating,
  librarySeats,
  libraryShape,
  libraryWall,
  libraryWallCases,
  type LibrarySeat,
} from "./townLibraryInside";
import { paintLibraryFloors, paintLibraryRoom } from "./townLibraryInsidePaint";
import type { TownLayout } from "./townLayout";
import { townPlaceBoxes } from "./townPlaces";
import "./townLibraryInside.css";

/**
 * Town's Library opened in place (town-library-inside): pressing the
 * building (or its sign, the town center's ring, or any entry point in
 * another view, which switch to Town first) fades its front wall to show the
 * reading room, and All shelves grows the house upward a floor at a time.
 * Shared mechanics (TownInPlaceLayer.tsx) do the camera, the path, the
 * cards and stepping out; this file says what the Library holds.
 *
 * Everything comes from the Library's chosen host as the service derived it
 * (useLibrary.ts): its sources and files, each agent's reading list and its
 * counts, its past readers. Names, rooms, looks and activity are World's,
 * as memoryTargets.ts publishes them. Nothing here counts files.
 */

const LibraryCard = lazyWithReload("town-library-card", () =>
  import("../memory/LibraryCards").then((module) => ({
    default: module.LibraryCard,
  })),
);
const LibraryFloorCards = lazyWithReload("town-library-floor-cards", () =>
  import("../memory/LibraryCards").then((module) => ({
    default: module.LibraryFloorCards,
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
/** World pixels below the building for the readers' tags. */
const TAG_ROOM = 40;
/** World pixels below a framed floor for its shelf cards. */
const SHELF_CARD_ROOM = 80;

const KINDS = ["instructions", "rules", "memory"] as const;
const SHORT_KINDS: Record<(typeof KINDS)[number], string> = {
  instructions: "I",
  rules: "R",
  memory: "M",
};
const CHIP_KINDS: Record<(typeof KINDS)[number], string> = {
  instructions: "Instr.",
  rules: "Rules",
  memory: "Memory",
};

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

/**
 * Memoized: the place it defines is new each render, and defining a shown
 * place refreshes the in-place state, which re-renders Town around it; only
 * its own reads (host, shelves, search, looks) render it again.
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
  // The card an entry point asked for, shown once the Library is open.
  // "" asks for the default card: the board on a host with only what
  // agents made.
  const [wanted, setWanted] = useState<string | null>(
    () => (initial && cardFor(initial)) || "",
  );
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
  const show = (id: string | null) => {
    // An agent's shelves scope search to what it reads, until cleared.
    const agent = id?.match(/^(?:what|kind):([^:]+)/)?.[1];
    if (agent) lib.setReader({ kind: "agent", id: agent });
    const now = card();
    if ((id === "book" || id === "made") && now !== id) prior.current = now;
    // Pressing an agent goes up to All shelves, where every shelf it reads
    // is marked (a Library without floors stays); its counts (kind:) stay
    // in the Reading room.
    if (id?.startsWith("what:") && controller.state.open?.level === 1)
      controller.stepTo(2, null);
    controller.showCard(id);
  };
  // "+ N more" opens the search, where any agent can be found by name.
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
    // A host with nothing but what agents made opens on its board.
    const next = wanted || (!lib.hasMemory && lib.host ? "made" : null);
    setWanted(null);
    if (next) controller.showCard(next);
  }, [active, wanted, lib.hasMemory, lib.host, controller]);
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
  const place = useLibraryPlace(
    lib,
    box ?? null,
    phone,
    controller,
    show,
    back,
    route,
    more,
    search,
  );
  useTownInPlace(lib.hosts.length ? place : null);
  return null;
});

/** The Library as a place that opens in place. */
function useLibraryPlace(
  lib: Library,
  box: TownBox | null,
  phone: boolean,
  controller: TownInPlaceController,
  show: (id: string | null) => void,
  back: () => void,
  route: ReturnType<typeof useLibraryRoute>,
  more: () => void,
  search: RefObject<HTMLInputElement | null>,
): TownInPlacePlace | null {
  const { catalog, host } = lib;
  const agents = host?.agents;
  const rooms = host?.rooms;
  const activity = useMemo(() => libraryActivity({ agents }), [agents]);
  const model = useMemo(() => {
    if (!catalog) return null;
    return {
      seats: librarySeats(catalog, activity),
      floors: libraryFloors(catalog, activity, rooms),
      cases: libraryWallCases(catalog, activity, rooms),
    };
  }, [catalog, activity, rooms]);
  const width = box ? libraryWall(box).x1 - libraryWall(box).x0 : 0;
  const seating = useMemo(
    () => librarySeating(model?.seats ?? [], width),
    [model, width],
  );
  if (!box) return null;
  const floors = model?.floors ?? [];
  const shape = libraryShape(box, floors.length);
  const wall = shape.wall!;
  const upper = townInPlaceUpper(shape);
  const room = libraryRoomLayout(
    wall,
    model?.cases.length ?? 0,
    seating.seated.length,
    seating.more > 0,
    seating.tables,
  );
  const floorBoxes = libraryFloorBoxes(box, floors.length);
  const floorCases = floors.map((floor, index) =>
    libraryFloorCases(floorBoxes[index]!, floor.sources.length),
  );
  const made = lib.shelf?.artefacts.length ?? 0;
  const names = host?.names ?? {};
  const nameOf = (seat: LibrarySeat) => agentDisplayName(seat.agent, names);
  const looks = seating.seated.map(({ agent }) => {
    const known = host?.agents?.[agent.id];
    return townTerminalLookNow(
      host?.connection_id ?? "",
      known?.terminal,
      known?.node ?? agent.id,
    );
  });
  const roomCases = (model?.cases ?? []).map((one, index) => ({
    box: room.cases[index]!,
    books: Math.min(
      one.entries.length,
      libraryBookSlots(room.cases[index]!).length,
    ),
  }));
  const floorArt = floors.map((floor, index) => ({
    box: floorBoxes[index]!,
    cases: floor.sources.map((source, at) => ({
      box: floorCases[index]![at]!,
      books: catalog ? libraryCaseEntries(catalog, source).length : 0,
    })),
  }));

  // A bookcase's floor upstairs (All shelves when it has none of its own).
  const floorFor = (id: string) =>
    floors.some((floor) => floor.id === id) ? id : null;
  const floorOf = (target: string | null) =>
    target === null ? -1 : floors.findIndex((floor) => floor.id === target);
  const right = (y0: number): TownBox => ({
    x0: box.x1 - 1,
    y0,
    x1: box.x1,
    y1: y0 + 1,
  });

  const controls = (level: 1 | 2, target: string | null) => {
    if (level === 1) {
      const list: TownInPlaceControl[] = [
        {
          id: "board",
          label: `Made by agents: ${made} things`,
          box: room.board,
          text: `Made by agents · ${made}`,
          run: () => show("made"),
        },
      ];
      (model?.cases ?? []).forEach((one, index) =>
        list.push({
          id: `case-${one.id}`,
          label: `${one.label}: ${one.entries.length} files, read by ${one.readers}. Go up to its floor`,
          box: room.cases[index]!,
          up: { target: floorFor(one.id) },
        }),
      );
      if (room.more)
        list.push({
          id: "more",
          label: `${seating.more} more reading here: find them by name`,
          box: room.more,
          text: `+ ${seating.more} more`,
          run: more,
        });
      seating.seated.forEach((seat, index) =>
        list.push({
          id: `seat-${seat.agent.id}`,
          label: `${nameOf(seat)}: what it reads`,
          box: room.seats[index]!,
          run: () => show(`what:${seat.agent.id}`),
        }),
      );
      return list;
    }
    const framed = floorOf(target);
    const list: TownInPlaceControl[] = [];
    floors.forEach((floor, index) => {
      if (index === framed)
        floor.sources.forEach((source, at) =>
          list.push({
            id: `shelf-${source.id}`,
            label: `Shelf ${shortPath(source.path)}`,
            box: floorCases[index]![at]!,
            run: () => {
              const card = phone
                ? null
                : document.querySelector<HTMLElement>(
                    `[data-library-shelf="${CSS.escape(source.id)}"]`,
                  );
              if (card) card.focus({ preventScroll: true });
              else show(`case:${source.id}`);
            },
          }),
        );
      else
        list.push({
          id: `floor-${floor.id}`,
          label: `${floor.label} floor: ${floor.sources.length} shelves`,
          box: floorBoxes[index]!,
          up: { target: floor.id },
        });
    });
    return list;
  };

  const cardBox = (level: 1 | 2, target: string | null): TownBox => {
    if (level === 1) return right(wall.y0 - 8);
    const framed = floorOf(target);
    return right(framed >= 0 ? floorBoxes[framed]!.y0 : (upper?.y0 ?? box.y0));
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
    if (id === "more") return "Everyone reading here";
    if (id === "past") return "Past readers";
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
    const [what, agentId = "", kind] = id.split(":");
    const agent = catalog?.agents.find((one) => one.id === agentId);
    const name = agent
      ? agentDisplayName(agent, names)
      : (names[agentId] ?? agentId);
    if (what === "kind" && kind)
      return `${name}: ${KIND_LABELS[kind as MemorySource["kind"]] ?? kind}`;
    return `${name}: what it reads`;
  };
  const cardOf = (
    id: string,
    level: 1 | 2,
    target: string | null,
  ): TownInPlaceCardOpen => ({
    title: titleOf(id),
    box: cardBox(level, target),
    body: (
      <Suspense fallback={<p className="memory-hint">Opening…</p>}>
        <LibraryCard id={id} lib={lib} route={route} show={show} back={back} />
      </Suspense>
    ),
  });

  const overlay = (level: 1 | 2, target: string | null): ReactNode => {
    const open = lib.search
      ? new Set(lib.search.matches.map((m) => m.entry.id))
      : null;
    const card = controller.state.open?.card ?? null;
    const chosen = card?.match(/^(?:what|kind):([^:]+)/)?.[1] ?? null;
    const reading = chosen
      ? catalog?.readers.find((one) => one.agent_id === chosen)
      : undefined;
    const modes = new Map(
      reading?.files.map((file) => [file.entry_id, file.mode]),
    );
    const marks = (
      caseBox: TownBox,
      entries: readonly { id: string }[],
      key: string,
    ) => {
      const slots = libraryBookSlots(caseBox);
      return entries.slice(0, slots.length).flatMap((entry, index) => {
        const mode = modes.get(entry.id);
        const kind = open?.has(entry.id)
          ? "found"
          : mode === "startup-candidate"
            ? "start"
            : mode === "on-demand"
              ? "needed"
              : null;
        if (!kind) return [];
        return [
          <div
            key={`${key}:${entry.id}`}
            className="town-library-mark"
            data-mark={kind}
            style={place(slots[index]!)}
          />,
        ];
      });
    };
    const dims = (boxes: readonly TownBox[]) =>
      reading
        ? boxes.map((one, index) => (
            <div
              key={`dim${index}`}
              className="town-library-dim"
              style={place(one)}
            />
          ))
        : null;
    if (level === 1) {
      return (
        <>
          <div className="town-library-marks" aria-hidden="true">
            {dims(room.cases)}
            {(model?.cases ?? []).map((one, index) =>
              marks(room.cases[index]!, one.entries, one.id),
            )}
            {lib.madeMatches.length ? (
              <div
                className="town-library-mark"
                data-mark="found"
                style={place(room.board)}
              />
            ) : null}
            {chosen
              ? seating.seated.map((seat, index) =>
                  seat.agent.id === chosen ? (
                    <div
                      key="seat"
                      className="town-library-seat-mark"
                      style={place(room.seats[index]!)}
                    />
                  ) : null,
                )
              : null}
            {(model?.cases ?? []).map((one, index) => {
              const at = room.cases[index]!;
              return (
                // Its bookcase's control is the keyboard's way up; the label
                // goes up too when pressed.
                <div
                  key={`label:${one.id}`}
                  className="town-library-case-label"
                  data-up
                  style={{ left: (at.x0 + at.x1) / 2, top: at.y0 }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => controller.stepTo(2, floorFor(one.id))}
                >
                  <b>{one.label}</b>
                  <span>
                    {one.entries.length} files · read by {one.readers}
                  </span>
                </div>
              );
            })}
          </div>
          {model ? (
            <LibraryTags
              lib={lib}
              catalog={catalog!}
              seated={seating.seated}
              more={seating.more}
              onMore={more}
              chosen={chosen}
              box={box}
              phone={phone}
              show={show}
              nameOf={nameOf}
            />
          ) : null}
        </>
      );
    }
    const framed = floorOf(target);
    return (
      <>
        <div className="town-library-marks" aria-hidden="true">
          {floors.map((floor, index) => {
            const at = floorBoxes[index]!;
            return (
              <div
                key={`label:${floor.id}`}
                className="town-library-floor-label"
                data-framed={index === framed || undefined}
                data-up={index === framed ? undefined : true}
                style={{ left: box.x0, top: at.y0 + 4 }}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => controller.stepTo(2, floor.id)}
              >
                {floor.label}
              </div>
            );
          })}
          {floors.map((floor, index) =>
            floor.sources.map((source, at) =>
              catalog
                ? marks(
                    floorCases[index]![at]!,
                    libraryCaseEntries(catalog, source),
                    source.id,
                  )
                : null,
            ),
          )}
        </div>
        {framed >= 0 && !phone ? (
          <div
            className="town-library-cards"
            style={
              {
                left: box.x0 + 4,
                top: floorBoxes[framed]!.y1 + 1,
                "--w": box.x1 - box.x0 - 8,
              } as CSSProperties
            }
            onPointerDown={(event) => event.stopPropagation()}
          >
            <Suspense fallback={null}>
              <LibraryFloorCards
                lib={lib}
                sources={floors[framed]!.sources}
                show={show}
              />
            </Suspense>
          </div>
        ) : null}
      </>
    );
  };
  const words = lib.query;
  const bar = (
    <div className="town-library-bar" role="search" data-help="town.library">
      <input
        type="search"
        className="town-library-search"
        data-in-place-focus
        ref={search}
        value={words}
        maxLength={200}
        placeholder={
          lib.hasMemory
            ? "Search memory and what agents made"
            : "Search what agents made"
        }
        aria-label={lib.hasMemory ? "Search memory" : "Search what agents made"}
        onChange={(event) => lib.setQuery(event.target.value)}
      />
      <span className="town-library-bar-buttons">
        {lib.hasMemory && floors.length ? (
          <button
            type="button"
            className="town-library-level"
            onClick={() => {
              const up = controller.state.open?.level === 2;
              controller.stepTo(up ? 1 : 2, null);
            }}
          >
            <span className="town-library-level-up">All shelves</span>
            <span className="town-library-level-down">Reading room</span>
          </button>
        ) : null}
        {lib.hasMemory ? (
          <button type="button" onClick={() => show("past")}>
            Past readers
            {catalog?.past_readers.length ? (
              <span className="town-library-count">
                {catalog.past_readers.length}
              </span>
            ) : null}
          </button>
        ) : null}
        <button type="button" onClick={() => show("made")}>
          Made by agents
          <span className="town-library-count">{made}</span>
        </button>
        <button
          type="button"
          className="town-library-refresh"
          onClick={lib.refresh}
          disabled={lib.reading}
          aria-label="Read again"
          title="Read again from the host"
        >
          <RefreshCw
            size={14}
            aria-hidden="true"
            className={lib.reading ? "is-spinning" : undefined}
          />
        </button>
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
  const slot =
    host && lib.hosts.length > 1 ? (
      <select
        className="town-library-host"
        aria-label="Host"
        value={host.connection_id}
        onChange={(event) => {
          lib.chooseHost(event.target.value);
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
          roomCases,
          room.seats,
          made,
          looks,
          room.tables,
        ]),
        paint: (context) =>
          paintLibraryRoom(context, {
            wall,
            board: room.board,
            cases: roomCases,
            tables: room.tables,
            seats: room.seats.map((seat, index) => ({
              box: seat,
              look: looks[index]!,
            })),
            more: room.more,
            made,
          }),
      },
      ...(upper && floors.length
        ? [
            {
              id: "floors",
              level: 2 as const,
              box: upper,
              facts: JSON.stringify(floorArt),
              paint: (context: CanvasRenderingContext2D) =>
                paintLibraryFloors(context, { upper, floors: floorArt }),
            },
          ]
        : []),
    ],
    controls,
    steps: (level, target) => {
      if (level === 1) return [];
      const framed = floorOf(target);
      return [
        { label: "All shelves", level: 2, target: null },
        ...(framed >= 0
          ? [{ label: floors[framed]!.label, level: 2 as const, target }]
          : []),
      ];
    },
    slot,
    bar,
    card: cardOf,
    cardWidth: phone ? undefined : CARD_WIDTH,
    marks: overlay,
    frame: (level, target) => {
      if (level === 1)
        return {
          x0: box.x0 - 4,
          y0: box.y0,
          x1: box.x1 + CARD_GAP,
          y1: box.y1 + TAG_ROOM,
        };
      const framed = floorOf(target);
      if (framed >= 0) {
        const frame = libraryFloorFrame(floorBoxes[framed]!, box);
        return {
          ...frame,
          x1: Math.max(frame.x1, box.x1 + CARD_GAP),
          y1: frame.y1 + (phone ? 0 : SHELF_CARD_ROOM),
        };
      }
      return {
        x0: box.x0 - 4,
        y0: upper?.y0 ?? box.y0,
        x1: box.x1 + CARD_GAP,
        y1: box.y1 + 8,
      };
    },
  };
}

/** A box in world pixels as a style. */
const place = (one: TownBox): CSSProperties => ({
  left: one.x0,
  top: one.y0,
  width: one.x1 - one.x0,
  height: one.y1 - one.y0,
});

/**
 * The readers' tags below the building: one for each seated agent, its name
 * (what it reads), its harness and project, and its counts by kind, which
 * open that kind's shelves for it; "+ N more" stands for the rest and opens
 * the search, where any agent can be found by name.
 */
function LibraryTags({
  lib,
  catalog,
  seated,
  more,
  onMore,
  chosen,
  box,
  phone,
  show,
  nameOf,
}: {
  lib: Library;
  catalog: MemoryCatalog;
  seated: readonly LibrarySeat[];
  more: number;
  onMore(): void;
  chosen: string | null;
  box: TownBox;
  phone: boolean;
  show(id: string): void;
  nameOf(seat: LibrarySeat): string;
}) {
  return (
    <ul
      className="town-library-tags"
      aria-label="Agents reading here"
      style={
        {
          left: box.x0,
          top: box.y1 + 2,
          "--w": box.x1 - box.x0,
          "--h": TAG_ROOM - 2,
        } as CSSProperties
      }
      onPointerDown={(event) => event.stopPropagation()}
    >
      {seated.map((seat) => {
        const name = nameOf(seat);
        return (
          <li
            key={seat.agent.id}
            className="town-library-tag"
            data-chosen={seat.agent.id === chosen || undefined}
          >
            <button
              type="button"
              className="town-library-tag-name"
              aria-label={`${name}: what it reads`}
              onClick={() => show(`what:${seat.agent.id}`)}
            >
              {name}
            </button>
            <span className="town-library-tag-facts">
              {harnessLabel(seat.agent.harness)}
              {seat.agent.project_id
                ? ` · ${lib.project(seat.agent.project_id) ?? ""}`
                : ""}
            </span>
            <span className="town-library-tag-chips">
              {KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="town-library-chip"
                  data-kind={kind}
                  aria-label={`${name}: ${KIND_LABELS[kind]} ${seat.reading.counts[kind]}`}
                  onClick={() => show(`kind:${seat.agent.id}:${kind}`)}
                >
                  {phone ? SHORT_KINDS[kind] : CHIP_KINDS[kind]}{" "}
                  {seat.reading.counts[kind]}
                </button>
              ))}
            </span>
          </li>
        );
      })}
      {more ? (
        <li className="town-library-tag is-note" data-more>
          <button
            type="button"
            aria-label={`${more} more reading here: find them by name`}
            onClick={onMore}
          >
            + {more} more
          </button>
        </li>
      ) : null}
      {catalog.unsupported.length ? (
        <li className="town-library-tag is-note">
          <button type="button" onClick={() => show("more")}>
            {catalog.unsupported.length} not read here
          </button>
        </li>
      ) : null}
    </ul>
  );
}
