import {
  type CSSProperties,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type ApartmentBlock,
  type ApartmentBlocksQuery,
  type ApartmentFloor,
  apartmentBlockName,
  apartmentBlockOf,
  type WorldApartmentCounts,
} from "../../../../shared/apartmentBlocks";
import {
  type ApartmentResident,
  apartmentDay,
} from "../../../../shared/apartments";
import { lazyWithReload } from "../../lazyWithReload";
import { UI_LOCALE } from "../../uiLocale";
import { noteAgentStarted } from "../agentStarts";
import { residentLook } from "../apartments/residentLook";
import { ResumeAgents } from "../apartments/ResumeAgents";
import {
  useApartmentBlocks,
  useApartmentPage,
} from "../apartments/useApartmentBlocks";
import { useMediaQuery } from "../deskMediaQuery";
import { TERMINAL_COLOR_HEX } from "../terminalColor";
import {
  type TownInPlaceControl,
  TownInPlaceContext,
  type TownInPlaceLayer,
  type TownInPlacePlace,
  useTownInPlace,
} from "./TownInPlaceLayer";
import {
  paintTownApartmentsBlock,
  paintTownApartmentsLobby,
  TOWN_APARTMENTS_BLANKET,
  TOWN_APARTMENTS_BLOCKS_WIDE,
  TOWN_APARTMENTS_WALKER,
  type TownApartmentsFloorBox,
  type TownApartmentsSleeper,
  townApartmentsBlocks,
  townApartmentsDayLabel,
  townApartmentsFloorText,
  townApartmentsLobby,
  townApartmentsShape,
  townApartmentsUpper,
  townApartmentsWalk,
} from "./townApartmentsInside";
import { type TownBox, townInPlaceUpper } from "./townInPlace";
import type { TownPoint } from "./townLayout";
import { TownSectionStrip, type TownSectionNouns } from "./TownSectionStrip";
import { useTownSection } from "./townSections";
import { type TownLook, townLookFor } from "./townSprites";
import { TownWorldObjectContext } from "./townWorldObject";
import { useTownWalker } from "./useTownWalker";
import "./townApartmentsInside.css";

/**
 * Apartments opened in place (openspec town-apartments-blocks): the front
 * wall fades to the lobby and one block per harness; a block's plate grows it
 * upward to its older floors. Counts come from `world.snapshot`, floors from
 * the service's `world.apartments.list` query, so this file neither counts
 * residents nor picks a floor's residents. The open level, the chosen block
 * and the open card are this browser's presentation.
 */

// The cards load when the first opens, not with Town's first frame (#1479).
const cards = () => import("./TownApartmentsCards");
const ResidentBody = lazyWithReload("town-apartments-resident", () =>
  cards().then((module) => ({ default: module.TownApartmentsResident })),
);
const DayBody = lazyWithReload("town-apartments-day", () =>
  cards().then((module) => ({ default: module.TownApartmentsDay })),
);
const DirectoryBody = lazyWithReload("town-apartments-directory", () =>
  cards().then((module) => ({ default: module.TownApartmentsDirectory })),
);
const SearchBody = lazyWithReload("town-apartments-search", () =>
  cards().then((module) => ({ default: module.TownApartmentsSearch })),
);

const reading = <p className="town-apartments-note">Reading…</p>;

/** World's first census, still reading the hosts' histories (D8). */
const STILL_READING =
  "Still reading past agents. World is reading each harness's history for the first time; the numbers settle when it finishes.";

/** The second level's target: a block, its directory page, a resident. */
type OlderTarget = { h: string | null; p?: number; r?: string };

/** @internal exported for tests. */
export function townApartmentsTarget(value: string | null): OlderTarget | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<OlderTarget>;
    if (parsed.h !== null && typeof parsed.h !== "string") return null;
    return {
      h: parsed.h,
      ...(Number.isInteger(parsed.p) && parsed.p! >= 0 ? { p: parsed.p } : {}),
      ...(typeof parsed.r === "string" ? { r: parsed.r } : {}),
    };
  } catch {
    return null;
  }
}

const olderTarget = (target: OlderTarget) => JSON.stringify(target);

/**
 * The query a level asks the service for: the lobby's, or a block's, with
 * as many flats per floor as that level draws, so every resident the service
 * picks has a flat.
 * @internal
 */
export function townApartmentsQuery(
  target: OlderTarget | null,
  flats: number,
  connections: readonly string[] | null = null,
): ApartmentBlocksQuery {
  const host = connections ? { connections: [...connections] } : {};
  if (!target) return { flats, ...host };
  return {
    harness: target.h,
    ...(target.p !== undefined ? { page: target.p } : {}),
    ...(target.r ? { resident: target.r } : {}),
    flats,
    ...host,
  };
}

/**
 * The counts one host's section shows (towns-per-host 3.3): with more than
 * one section, the open host's own counts World published in
 * `apartments.hosts`, or none yet; with one, the whole census.
 * @internal
 */
export function townApartmentsSectionCounts(
  counts: WorldApartmentCounts | null,
  sections: number,
  host: string | null,
): WorldApartmentCounts | null {
  if (sections <= 1) return counts;
  return host ? (counts?.hosts?.[host] ?? null) : null;
}

const blockKey = (harness: string | null) => JSON.stringify(harness);

const time = (at: number) =>
  new Date(at).toLocaleTimeString(UI_LOCALE, {
    hour: "numeric",
    minute: "2-digit",
  });

const short = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

const sleeper = (resident: ApartmentResident): TownApartmentsSleeper => ({
  look: residentLook(resident),
  blanket:
    (resident.appearance?.color &&
      TERMINAL_COLOR_HEX[resident.appearance.color]) ||
    TOWN_APARTMENTS_BLANKET,
});

/** What a painted floor depends on: its residents' looks and blankets. */
const floorFacts = (residents: readonly ApartmentResident[]) =>
  residents
    .map(
      (r) =>
        `${r.id}:${JSON.stringify(r.shown_look?.look ?? null)}:${r.appearance?.color ?? ""}`,
    )
    .join(",");

const CONCIERGE: TownLook = townLookFor("apartments-concierge");

const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

type Started = {
  connectionId: string;
  generation: number;
  terminalId: string;
};

type Leaving = {
  look: TownLook;
  /** Where it wakes: its flat, else its block's ground floor or the lobby. */
  flat: TownBox;
  started: Started;
};

/**
 * A resumed resident walking from its bed to the door, its two close-up
 * walking frames stepping as it goes; Town's own walk takes it on from the
 * door. Leaving early (the place closed) hands over at once.
 */
function TownApartmentsWalker({
  leaving,
  door,
  onDone,
}: {
  leaving: Leaving;
  door: TownPoint;
  onDone(): void;
}) {
  const { strip, hand } = useTownWalker(leaving.look, onDone);
  const walk = townApartmentsWalk(leaving.flat, door);
  const legs =
    Math.abs(walk.turn.x - walk.from.x) + Math.abs(walk.to.y - walk.from.y);
  return (
    <span
      className="town-apartments-walker"
      data-walking=""
      style={
        {
          width: TOWN_APARTMENTS_WALKER.w,
          height: TOWN_APARTMENTS_WALKER.h,
          backgroundImage: `url(${strip})`,
          "--from-x": `${walk.from.x}px`,
          "--from-y": `${walk.from.y}px`,
          "--turn-x": `${walk.turn.x}px`,
          "--to-y": `${walk.to.y}px`,
          "--walk-ms": `${Math.round(Math.min(3200, Math.max(1200, legs * 25)))}ms`,
        } as CSSProperties
      }
      onAnimationEnd={(event) => {
        if (event.animationName === "town-apartments-walk") hand();
      }}
    />
  );
}

/** One floor's controls: its plate (the day's list), then its flats. */
function floorControls({
  floor,
  box,
  harness,
  page,
  flats,
  today,
  yesterday,
  residents,
  residentCard,
  pick,
  connections,
}: {
  floor: ApartmentFloor;
  box: TownApartmentsFloorBox;
  harness: string | null;
  page: number;
  flats: number;
  today: string;
  yesterday: string;
  residents: readonly ApartmentResident[];
  residentCard(resident: ApartmentResident, flat: TownBox): TownInPlaceControl;
  pick(resident: ApartmentResident): void;
  /** The open section's connections, or null for the whole census. */
  connections: readonly string[] | null;
}): TownInPlaceControl[] {
  const label = townApartmentsDayLabel(floor.day, today, yesterday);
  const full = townApartmentsFloorText(label, floor.count, residents.length);
  const more = floor.count - residents.length;
  const plate: TownInPlaceControl = {
    id: `day:${blockKey(harness)}:${floor.day}`,
    label: `${apartmentBlockName(harness)}, ${full}. List them`,
    box: box.plate,
    text:
      flats >= 3
        ? full
        : `${label} · ${floor.count.toLocaleString("en-US")}${more > 0 ? ` · +${more.toLocaleString("en-US")}` : ""}`,
    card: {
      title: `${label}: ${floor.count.toLocaleString("en-US")} moved in`,
      body: (
        <Suspense fallback={reading}>
          <DayBody
            harness={harness}
            day={floor.day}
            page={page}
            connections={connections}
            onPick={pick}
          />
        </Suspense>
      ),
    },
  };
  return [
    plate,
    // The service picked these for this many flats (townApartmentsQuery);
    // an answer to an older query waits for the next one without a flat.
    ...residents.flatMap((resident, index) => {
      const flat = box.flats[index];
      return flat ? [residentCard(resident, flat)] : [];
    }),
  ];
}

/**
 * The Apartments building opened in place, over its box with its door.
 * Returns how its sign opens it, or null outside Town.
 */
export function useTownApartmentsInPlace({
  box,
  door,
  counts: census,
}: {
  box: TownBox;
  door: TownPoint;
  counts: WorldApartmentCounts | null;
}) {
  const controller = useContext(TownInPlaceContext);
  const world = useContext(TownWorldObjectContext);
  const subscribe = controller?.state.subscribe ?? noSubscribe;
  const snapshot = controller?.state.snapshot ?? noSnapshot;
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const state = controller?.state;
  const shown = state?.shown?.key === "apartments";
  const open = state?.open?.place.key === "apartments" ? state.open : null;
  const level = open?.level ?? 1;
  const target =
    level === 2 ? townApartmentsTarget(open?.target ?? null) : null;
  const phone = useMediaQuery("(max-width: 640px)");
  // Each host's section holds its own blocks and day floors
  // (towns-per-host 3.3); with one host, the whole census as before.
  const sections = useTownSection("apartments");
  const many = sections.sections.length > 1;
  const section = many ? sections.open : null;
  const counts = townApartmentsSectionCounts(
    census,
    sections.sections.length,
    section?.host ?? null,
  );
  const connections = many ? (section?.connections ?? []) : null;
  const wide = phone ? 1 : TOWN_APARTMENTS_BLOCKS_WIDE;
  const harnesses = counts?.harnesses.filter((h) => h.total > 0) ?? [];
  const slots = Math.max(1, Math.min(harnesses.length, wide));
  const shape = useMemo(() => townApartmentsShape(box, door), [box, door]);
  // Each level asks for as many flats per floor as it draws.
  const lobbyFlats = townApartmentsBlocks(shape.wall!, slots).flats;
  const upperFlats = townApartmentsUpper(townInPlaceUpper(shape)!, 0).flats;
  const lobby = useApartmentBlocks(
    shown ? townApartmentsQuery(null, lobbyFlats, connections) : null,
  );
  const older = useApartmentBlocks(
    shown && target
      ? townApartmentsQuery(target, upperFlats, connections)
      : null,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<readonly Leaving[]>([]);
  /** Residents resumed at a revision: hidden until the next one. */
  const [gone, setGone] = useState<ReadonlyMap<string, number>>(new Map());
  /**
   * A resident picked from search or a day list that has no flat on screen:
   * its card pins to its floor's plate, or the block's directory.
   */
  // The resident itself, as search or the day list gave it: Town holds no
  // list to find it in (#1740); its card reads it fresh.
  const [picked, setPicked] = useState<ApartmentResident | null>(null);
  // Gone once the service no longer lists it (evicted, or running again).
  const stillListed = useApartmentPage(
    picked ? { ids: [picked.id] } : null,
  ).result;
  const pickedResident =
    picked && stillListed?.found !== 0
      ? (stillListed?.residents[0] ?? picked)
      : null;
  /** A resident search jumped to, whose card opens once its floor shows. */
  const wanted = useRef<string | null>(null);
  /** The flats on screen, for search to open one in place. */
  const onScreen = useRef<ReadonlyMap<string, TownBox>>(new Map());
  /** Where a resumed resident wakes, and the revision it is hidden at. */
  const wakes = useRef<(resident: ApartmentResident) => [TownBox, number]>(
    () => [box, -1],
  );

  const pick = useCallback(
    (resident: ApartmentResident) => {
      if (!controller) return;
      if (onScreen.current.has(resident.id)) {
        controller.showCard(`flat:${resident.id}`);
        return;
      }
      setPicked(resident);
      const next = olderTarget({
        h: apartmentBlockOf(resident),
        r: resident.id,
      });
      const open = controller.state.open;
      if (open?.level === 2 && open.target === next) {
        // Its floor is already up: open its card where it is.
        controller.showCard(`resident:${resident.id}`);
        return;
      }
      wanted.current = resident.id;
      controller.stepTo(2, next);
    },
    [controller],
  );

  // A search jump: once its floor shows, open the resident's card, on its
  // flat or, with no flat on screen, pinned to its floor.
  const olderResult = older.result;
  useEffect(() => {
    const id = wanted.current;
    if (!controller || !id || !olderResult) return;
    wanted.current = null;
    controller.showCard(
      onScreen.current.has(id) ? `flat:${id}` : `resident:${id}`,
    );
  }, [controller, olderResult]);

  /**
   * A confirmed resume, from a card or the away line: the resident wakes
   * and walks out to the door, where Town's arrival walk takes it on; with
   * reduced motion, or the place already left, it is handed on at once.
   */
  const walkOut = useCallback(
    (resident: ApartmentResident, started: Started) => {
      const [flat, at] = wakes.current(resident);
      setGone((before) => new Map(before).set(resident.id, at));
      if (reducedMotion() || controller?.state.open?.place.key !== "apartments")
        noteAgentStarted({ ...started, from: "elsewhere", door });
      else
        setLeaving((before) => [
          ...before,
          { look: residentLook(resident), flat, started },
        ]);
    },
    [controller, door],
  );

  // An empty town says so as it opens, with how agents move in; while
  // World's first census still reads, it says that instead.
  const stillReading = counts?.reading === true;
  const empty = counts?.total === 0 && !stillReading;
  const opened = open ? `${open.level}:${open.from}` : "";
  useEffect(() => {
    if (controller && empty && opened.startsWith("1:"))
      controller.showCard("empty");
  }, [controller, empty, opened]);

  const place = useMemo<TownInPlacePlace>(() => {
    const wall = shape.wall!;
    const lobbyBox = townApartmentsLobby(wall, door);
    const result = lobby.result;
    const revision = result?.revision ?? -1;
    const today = result?.today ?? "";
    const yesterday = result?.yesterday ?? "";
    const blocks = result?.blocks ?? [];
    const at = Math.max(
      0,
      blocks.findIndex((block) => blockKey(block.harness) === chosen),
    );
    const start = Math.max(0, Math.min(at, blocks.length - wide));
    const shownBlocks = blocks.slice(start, start + wide);
    const grown = target ? blockKey(target.h) : null;
    const geometry = townApartmentsBlocks(wall, shownBlocks.length);
    // The service picked each floor's residents; a resumed one leaves its bed.
    const visible = (list: readonly ApartmentResident[], at: number) =>
      list.filter((r) => gone.get(r.id) !== at);
    const olderBlock: ApartmentBlock | undefined = older.result?.blocks[0];
    const olderRevision = older.result?.revision ?? -1;
    const upper = townInPlaceUpper(shape)!;
    const olderGeometry = townApartmentsUpper(
      upper,
      olderBlock?.floors.length ?? 0,
    );
    const page = older.result?.directory?.page ?? 0;

    // Keyed by the resident, so one card's state (an Evict… confirmation,
    // history, a room choice) never carries over to the next resident's.
    const residentDetail = (resident: ApartmentResident) => ({
      title: resident.name,
      body: world ? (
        <Suspense key={resident.id} fallback={reading}>
          <ResidentBody
            resident={resident}
            world={world}
            onClose={() => controller?.showCard(null)}
            onResumed={(started) => {
              controller?.showCard(null);
              walkOut(resident, started);
            }}
          />
        </Suspense>
      ) : (
        reading
      ),
    });
    const residentCard = (
      resident: ApartmentResident,
      flat: TownBox,
    ): TownInPlaceControl => {
      const moved = time(resident.moved_out_at);
      const away = resident.away_agent_id ? "away" : moved;
      return {
        id: `flat:${resident.id}`,
        label: `${resident.name}, ${resident.away_agent_id ? "away" : `moved in ${moved}`}. Open`,
        box: flat,
        text: `${short(resident.name, 16)} · ${away}`,
        card: residentDetail(resident),
      };
    };

    // The first level: one layer per block, dimmed while another grows.
    const blockLayers: TownInPlaceLayer[] = shownBlocks.map((block, index) => {
      const boxes = geometry.blocks[index]!;
      const floors = block.floors.map((floor) =>
        visible(floor.residents, revision),
      );
      const dim = grown !== null && grown !== blockKey(block.harness);
      return {
        id: `block-${index}`,
        level: 1,
        box: boxes.box,
        facts: `${blockKey(block.harness)}|${dim}|${floors.map(floorFacts).join("/")}`,
        paint(context) {
          paintTownApartmentsBlock(
            context,
            boxes,
            floors.map((list) => list.map(sleeper)),
            start + index,
            dim,
          );
        },
      };
    });
    const olderFloors =
      olderBlock?.floors.map((floor) =>
        visible(floor.residents, olderRevision),
      ) ?? [];
    const olderIndex = olderBlock
      ? Math.max(
          0,
          blocks.findIndex(
            (block) => blockKey(block.harness) === blockKey(olderBlock.harness),
          ),
        )
      : 0;
    const layers: TownInPlaceLayer[] = [
      {
        id: "lobby",
        level: 1,
        box: lobbyBox.box,
        facts: "lobby",
        paint(context) {
          paintTownApartmentsLobby(context, lobbyBox, door, CONCIERGE);
        },
      },
      ...blockLayers,
      {
        id: "older",
        level: 2,
        box: upper,
        facts: `${grown}|${page}|${olderFloors.map(floorFacts).join("/")}`,
        paint(context) {
          if (!olderBlock) return;
          paintTownApartmentsBlock(
            context,
            olderGeometry,
            olderFloors.map((list) => list.map(sleeper)),
            olderIndex,
            false,
          );
        },
      },
    ];

    const lobbyControls: TownInPlaceControl[] = [
      {
        id: "concierge",
        label: "Concierge: search everyone",
        box: lobbyBox.concierge,
        text: "Search",
        card: {
          title: "Search everyone",
          body: (
            <Suspense fallback={reading}>
              <SearchBody onPick={pick} />
            </Suspense>
          ),
        },
      },
      {
        id: "board",
        label: "Resident board",
        box: lobbyBox.board,
        text: "Board",
        card: {
          title: "Residents",
          body: (
            <>
              {stillReading ? (
                <p className="town-apartments-note" data-reading="">
                  {STILL_READING}
                </p>
              ) : null}
              <ul className="town-apartments-board">
                {(counts?.harnesses ?? []).map((h) => (
                  <li key={blockKey(h.harness)}>
                    <button
                      type="button"
                      onClick={() => {
                        setChosen(blockKey(h.harness));
                        controller?.stepTo(2, olderTarget({ h: h.harness }));
                      }}
                    >
                      <span>{apartmentBlockName(h.harness)}</span>
                      {/* A first census shows no climbing numbers. */}
                      {stillReading ? null : (
                        <>
                          <span>{h.total.toLocaleString("en-US")}</span>
                          <small>
                            today {h.today.toLocaleString("en-US")} · yesterday{" "}
                            {h.yesterday.toLocaleString("en-US")}
                          </small>
                        </>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ),
        },
      },
    ];
    const blocksArea: TownBox = {
      x0: wall.x0,
      y0: wall.y0,
      x1: wall.x1,
      y1: lobbyBox.box.y0,
    };
    const emptyControl: TownInPlaceControl = {
      id: "empty",
      label: "No one lives here yet",
      box: blocksArea,
      text: "No one lives here yet",
      card: {
        title: "No one lives here yet",
        body: (
          <p>
            An agent moves in when its session ends: when Town sees it finish,
            when the bus retires it, or when World finds its conversation in a
            harness's history. Each harness gets a block here, and Resume in
            room brings an agent back.
          </p>
        ),
      },
    };
    const readingControl: TownInPlaceControl = {
      id: "reading",
      label: "Still reading past agents",
      box: blocksArea,
      text: "Still reading past agents…",
      card: { title: "Still reading", body: <p>{STILL_READING}</p> },
    };
    const plates = (onlyOthers: boolean) =>
      shownBlocks.flatMap((block, index): TownInPlaceControl[] => {
        if (onlyOthers && blockKey(block.harness) === grown) return [];
        const name = apartmentBlockName(block.harness);
        const count = block.count.toLocaleString("en-US");
        return [
          {
            id: `plate:${blockKey(block.harness)}`,
            label: `${name}: ${count} residents. Older floors`,
            box: geometry.blocks[index]!.plate,
            text: `${shownBlocks.length > 2 ? short(name, 9) : name} ${count}`,
            up: { target: olderTarget({ h: block.harness }) },
          },
        ];
      });
    const firstLevel = (): TownInPlaceControl[] => {
      if (empty) return [...lobbyControls, emptyControl];
      if (stillReading && !shownBlocks.length)
        return [...lobbyControls, readingControl];
      return [
        ...lobbyControls,
        ...shownBlocks.flatMap((block, index) => {
          const boxes = geometry.blocks[index]!;
          const plate = plates(false)[index]!;
          return [
            plate,
            ...block.floors.flatMap((floor, at) =>
              floorControls({
                floor,
                box: boxes.floors[at]!,
                harness: block.harness,
                page: 0,
                flats: geometry.flats,
                today,
                yesterday,
                residents: visible(floor.residents, revision),
                residentCard,
                pick,
                connections,
              }),
            ),
          ];
        }),
      ];
    };
    // A picked resident with no flat on this level: its card pins to its
    // floor's plate when that floor shows, else to the block's directory.
    const pinned = (onLevel: TownInPlaceControl[]): TownInPlaceControl[] => {
      if (!pickedResident || level !== 2) return onLevel;
      if (onLevel.some((c) => c.id === `flat:${pickedResident.id}`))
        return onLevel;
      const day = olderBlock?.floors.findIndex(
        (floor) =>
          floor.day === apartmentDay(pickedResident.moved_out_at) &&
          blockKey(olderBlock.harness) ===
            blockKey(apartmentBlockOf(pickedResident)),
      );
      const at = day !== undefined && day >= 0 ? day : -1;
      return [
        ...onLevel,
        {
          id: `resident:${pickedResident.id}`,
          label: pickedResident.name,
          box:
            at >= 0 ? olderGeometry.floors[at]!.plate : olderGeometry.directory,
          pinned: true,
          card: residentDetail(pickedResident),
        },
      ];
    };
    const secondLevel = (): TownInPlaceControl[] => {
      if (!olderBlock) return [];
      const directory = older.result?.directory;
      const name = apartmentBlockName(olderBlock.harness);
      const label = (day: string) =>
        townApartmentsDayLabel(day, today, yesterday);
      return [
        {
          id: "directory",
          label: `${name} directory`,
          box: olderGeometry.directory,
          text: `${name} · ${olderBlock.count.toLocaleString("en-US")} · Directory`,
          card: directory
            ? {
                title: `${name} directory`,
                body: (
                  <Suspense fallback={reading}>
                    <DirectoryBody
                      directory={directory}
                      label={label}
                      onPage={(next) =>
                        controller?.stepTo(
                          2,
                          olderTarget({ h: olderBlock.harness, p: next }),
                        )
                      }
                    />
                  </Suspense>
                ),
              }
            : undefined,
        },
        ...olderBlock.floors.flatMap((floor, at) =>
          floorControls({
            floor,
            box: olderGeometry.floors[at]!,
            harness: olderBlock.harness,
            page,
            flats: olderGeometry.flats,
            today,
            yesterday,
            residents: olderFloors[at] ?? [],
            residentCard,
            pick,
            connections,
          }),
        ),
        ...plates(true),
      ];
    };
    const first = firstLevel();
    const second = pinned(secondLevel());
    onScreen.current = new Map(
      (level === 2 ? second : first)
        .filter((control) => control.id.startsWith("flat:"))
        .map((control) => [control.id.slice(5), control.box]),
    );
    // A resident without a flat on screen wakes where its card is pinned,
    // on its block's ground floor if its block shows, else in the lobby
    // beside the concierge.
    const grounds = new Map(
      shownBlocks.map((block, index) => [
        blockKey(block.harness),
        geometry.blocks[index]!.floors[0]!.box,
      ]),
    );
    wakes.current = (resident) => [
      onScreen.current.get(resident.id) ??
        second.find((c) => c.id === `resident:${resident.id}`)?.box ??
        (level === 1
          ? grounds.get(blockKey(apartmentBlockOf(resident)))
          : undefined) ??
        lobbyBox.concierge,
      level === 2 ? olderRevision : revision,
    ];

    // The away line reads its own pages (ResumeAgents) while World
    // publishes away agents; in one host's section, that host's only, and
    // only while World allows that section to resume.
    const away =
      (counts?.away ?? 0) > 0 &&
      (!section || section.actions.includes("resume"));
    const chooser = phone || blocks.length > wide;
    return {
      key: "apartments",
      name: "Apartments",
      shape,
      layers,
      controls: (at) => (at === 2 ? second : first),
      steps: (at, value) => {
        if (at === 1) return [];
        const next = townApartmentsTarget(value);
        return next
          ? [
              {
                label: `${apartmentBlockName(next.h)} older floors`,
                level: 2,
                target: value,
              },
            ]
          : [];
      },
      slot:
        many || (world && away) || (chooser && level === 1 && blocks.length) ? (
          <div className="town-apartments-slot">
            {many ? (
              <TownSectionStrip model={sections} nouns={APARTMENTS_NOUNS} />
            ) : null}
            {world && away ? (
              <ResumeAgents
                world={world}
                connections={connections}
                onDone={noop}
                onStarted={walkOut}
              />
            ) : null}
            {chooser && level === 1 && blocks.length ? (
              <select
                className="town-apartments-chooser"
                aria-label="Block"
                value={blockKey(shownBlocks[0]?.harness ?? null)}
                onChange={(event) => setChosen(event.currentTarget.value)}
              >
                {blocks.map((block) => (
                  <option
                    key={blockKey(block.harness)}
                    value={blockKey(block.harness)}
                  >
                    {apartmentBlockName(block.harness)} ·{" "}
                    {block.count.toLocaleString("en-US")}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        ) : undefined,
      overlay: leaving.length
        ? leaving.map((each) => (
            <TownApartmentsWalker
              key={each.started.terminalId}
              leaving={each}
              door={door}
              onDone={() => {
                noteAgentStarted({ ...each.started, from: "elsewhere", door });
                setLeaving((before) => before.filter((one) => one !== each));
              }}
            />
          ))
        : undefined,
    };
  }, [
    shape,
    door,
    counts,
    lobby.result,
    older.result,
    chosen,
    gone,
    leaving,
    level,
    target?.h,
    phone,
    wide,
    world,
    controller,
    empty,
    stillReading,
    pick,
    pickedResident,
    walkOut,
    many,
    sections,
  ]);
  return useTownInPlace(place);
}

const APARTMENTS_NOUNS: TownSectionNouns = {
  count: (n) => `${n.toLocaleString("en-US")} resident${n === 1 ? "" : "s"}`,
  needs: () => "",
};

const noop = () => undefined;
const noSubscribe = () => noop;
const noSnapshot = () => 0;
