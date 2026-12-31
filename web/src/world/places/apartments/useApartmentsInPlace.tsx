import {
  Suspense,
  useCallback,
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
} from "../../../../../shared/apartmentBlocks";
import {
  type ApartmentResident,
  apartmentDay,
} from "../../../../../shared/apartments";
import { lazyWithReload } from "../../../lazyWithReload";
import { UI_LOCALE } from "../../../uiLocale";
import type {
  InPlaceControl,
  TownInPlaceLevel,
  TownInPlaceState,
  TownInPlaceStep,
} from "../../spatial/inPlace";
import type { WorldObject } from "../../worldObject";
import { ResumeAgents } from "./ResumeAgents";
import { useApartmentBlocks, useApartmentPage } from "./useApartmentBlocks";
import "./apartmentsInPlace.css";

/**
 * Apartments opened in place, the same in every spatial view (openspec
 * town-apartments-blocks; world-view design D6): the lobby with its
 * concierge and resident board, one block per harness with its floors and
 * flats, a block's older floors at the second level, the cards, the path
 * and the slot. Counts come from `world.snapshot`, floors from the service's
 * `world.apartments.list` query, so no view counts residents or picks a
 * floor's residents. Each view draws the place its own way and pins each
 * control over its own drawing of the control's `spot`.
 *
 * The open level, the chosen block and the open card are this browser's
 * presentation.
 */

// The cards load when the first opens, not with the view's first frame (#1479).
const cards = () => import("./ApartmentsCards");
const ResidentBody = lazyWithReload("apartments-resident", () =>
  cards().then((module) => ({ default: module.ApartmentsResident })),
);
const DayBody = lazyWithReload("apartments-day", () =>
  cards().then((module) => ({ default: module.ApartmentsDay })),
);
const DirectoryBody = lazyWithReload("apartments-directory", () =>
  cards().then((module) => ({ default: module.ApartmentsDirectory })),
);
const SearchBody = lazyWithReload("apartments-search", () =>
  cards().then((module) => ({ default: module.ApartmentsSearch })),
);

const reading = <p className="town-apartments-note">Reading…</p>;

/** World's first census, still reading the hosts' histories (D8). */
const STILL_READING =
  "Still reading past agents. World is reading each harness's history for the first time; the numbers settle when it finishes.";

/** The second level's target: a block, its directory page, a resident. */
type OlderTarget = { h: string | null; p?: number; r?: string };

/** @internal exported for tests. */
export function apartmentsTarget(value: string | null): OlderTarget | null {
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
export function apartmentsQuery(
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

/** A floor plate's day: "Today", "Yesterday" or "Fri 27 Nov". @internal */
export function apartmentsDayLabel(
  day: string,
  today: string,
  yesterday: string,
) {
  if (day === today) return "Today";
  if (day === yesterday) return "Yesterday";
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** A floor plate's text: its day, how many moved in, how many more. @internal */
export function apartmentsFloorText(
  label: string,
  count: number,
  shown: number,
) {
  const more = count - shown;
  return `${label} · ${count.toLocaleString("en-US")} moved in${more > 0 ? ` · +${more.toLocaleString("en-US")} more` : ""}`;
}

/** A block's key among the shown ones: its harness. */
export const apartmentsBlockKey = (harness: string | null) =>
  JSON.stringify(harness);

const time = (at: number) =>
  new Date(at).toLocaleTimeString(UI_LOCALE, {
    hour: "numeric",
    minute: "2-digit",
  });

const short = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/**
 * Where a control stands, in the place's own terms; each view finds it in
 * its drawing. `block` counts the first level's shown blocks; the second
 * level shows one block, 0.
 */
export type ApartmentsSpot =
  | { at: "concierge" | "board" | "blocks" | "directory" }
  | { at: "plate"; block: number }
  | {
      at: "day" | "floor";
      level: TownInPlaceLevel;
      block: number;
      floor: number;
    }
  | {
      at: "flat";
      level: TownInPlaceLevel;
      block: number;
      floor: number;
      flat: number;
    };

export type ApartmentsControl = InPlaceControl & { spot: ApartmentsSpot };

type Started = {
  connectionId: string;
  generation: number;
  terminalId: string;
};

/** What the place drives in its view: the shared open place. */
export type ApartmentsDriver = {
  readonly state: Pick<
    TownInPlaceState<{ key: string }>,
    "open" | "shown" | "subscribe" | "snapshot"
  >;
  stepTo(level: 0 | TownInPlaceLevel, target?: string | null): void;
  showCard(id: string | null): void;
};

export type ApartmentsInPlace = {
  name: string;
  /** The first level's shown blocks and each floor's residents in a bed. */
  lobby: {
    blocks: readonly ApartmentBlock[];
    /** The first shown block's place among every block (its colour). */
    start: number;
    floors: readonly (readonly (readonly ApartmentResident[])[])[];
  };
  /** The block whose older floors the second level shows. */
  older: {
    block: ApartmentBlock | null;
    /** Its place among every block (its colour). */
    index: number;
    floors: readonly (readonly ApartmentResident[])[];
  };
  /** The block the second level grew on (apartmentsBlockKey), or null. */
  grown: string | null;
  controls(level: TownInPlaceLevel): readonly ApartmentsControl[];
  steps(
    level: TownInPlaceLevel,
    target: string | null,
  ): readonly TownInPlaceStep[];
  slot: React.ReactNode;
};

const noop = () => undefined;
const noSubscribe = () => noop;
const noSnapshot = () => 0;

/** One floor's controls: its plate (the day's list), then its flats. */
function floorControls({
  floor,
  level,
  block,
  at,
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
  level: TownInPlaceLevel;
  block: number;
  at: number;
  harness: string | null;
  page: number;
  flats: number;
  today: string;
  yesterday: string;
  residents: readonly ApartmentResident[];
  residentCard(
    resident: ApartmentResident,
    spot: ApartmentsSpot,
  ): ApartmentsControl;
  pick(resident: ApartmentResident): void;
  /** The open section's connections, or null for the whole census. */
  connections: readonly string[] | null;
}): ApartmentsControl[] {
  const label = apartmentsDayLabel(floor.day, today, yesterday);
  const full = apartmentsFloorText(label, floor.count, residents.length);
  const more = floor.count - residents.length;
  const plate: ApartmentsControl = {
    id: `day:${apartmentsBlockKey(harness)}:${floor.day}`,
    label: `${apartmentBlockName(harness)}, ${full}. List them`,
    spot: { at: "day", level, block, floor: at },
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
    // The service picked these for this many flats (apartmentsQuery); an
    // answer to an older query waits for the next one without a flat.
    ...residents.flatMap((resident, index) =>
      index < flats
        ? [
            residentCard(resident, {
              at: "flat",
              level,
              block,
              floor: at,
              flat: index,
            }),
          ]
        : [],
    ),
  ];
}

/**
 * Apartments opened in place in a view: `wide` blocks on the first level,
 * `flats` per floor on each level (as many as the view draws). A resident
 * resumed from a card or the away line leaves its bed; `onResumed` gets
 * where it woke, for the view to walk it to the door.
 */
export function useApartmentsInPlace({
  driver,
  world,
  counts,
  wide,
  flats,
  phone,
  oneFloor = false,
  section = null,
  onResumed,
}: {
  driver: ApartmentsDriver | null;
  world: WorldObject | null;
  counts: WorldApartmentCounts | null;
  /**
   * One host's section of a view that splits the place by host (Town's
   * towns-per-host 3.3): its counts come in `counts`; its connections scope
   * every read; `resume` says whether World lets it resume; `strip` is its
   * section links, shown in the slot. Null: the whole census.
   */
  section?: {
    connections: readonly string[];
    resume: boolean;
    strip: React.ReactNode;
  } | null;
  wide: number;
  flats: { lobby(blocks: number): number; upper: number };
  phone: boolean;
  /** The view lays every day on one floor: "days", never "floors". */
  oneFloor?: boolean;
  onResumed(
    resident: ApartmentResident,
    started: Started,
    wake: ApartmentsSpot,
  ): void;
}): ApartmentsInPlace & { shown: boolean } {
  const subscribe = driver?.state.subscribe ?? noSubscribe;
  const snapshot = driver?.state.snapshot ?? noSnapshot;
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const state = driver?.state;
  const shown = state?.shown?.key === "apartments";
  const open = state?.open?.place.key === "apartments" ? state.open : null;
  const level = open?.level ?? 1;
  const target = level === 2 ? apartmentsTarget(open?.target ?? null) : null;
  const harnesses = counts?.harnesses.filter((h) => h.total > 0) ?? [];
  const slots = Math.max(1, Math.min(harnesses.length, wide));
  const connections = section?.connections ?? null;
  const lobbyFlats = flats.lobby(slots);
  const upperFlats = flats.upper;
  const lobby = useApartmentBlocks(
    shown ? apartmentsQuery(null, lobbyFlats, connections) : null,
  );
  const older = useApartmentBlocks(
    shown && target ? apartmentsQuery(target, upperFlats, connections) : null,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  /** Residents resumed at a revision: hidden until the next one. */
  const [gone, setGone] = useState<ReadonlyMap<string, number>>(new Map());
  /**
   * A resident picked from search or a day list that has no flat on screen:
   * its card pins to its floor's plate, or the block's directory.
   */
  // The resident itself, as search or the day list gave it: no view holds a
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
  const onScreen = useRef<ReadonlyMap<string, ApartmentsSpot>>(new Map());
  /** Where a resumed resident wakes, and the revision it is hidden at. */
  const wakes = useRef<
    (resident: ApartmentResident) => [ApartmentsSpot, number]
  >(() => [{ at: "concierge" }, -1]);
  const resumed = useRef(onResumed);
  resumed.current = onResumed;

  const pick = useCallback(
    (resident: ApartmentResident) => {
      if (!driver) return;
      if (onScreen.current.has(resident.id)) {
        driver.showCard(`flat:${resident.id}`);
        return;
      }
      setPicked(resident);
      const next = olderTarget({
        h: apartmentBlockOf(resident),
        r: resident.id,
      });
      const now = driver.state.open;
      if (now?.level === 2 && now.target === next) {
        // Its floor is already up: open its card where it is.
        driver.showCard(`resident:${resident.id}`);
        return;
      }
      wanted.current = resident.id;
      driver.stepTo(2, next);
    },
    [driver],
  );

  // A search jump: once its floor shows, open the resident's card, on its
  // flat or, with no flat on screen, pinned to its floor.
  const olderResult = older.result;
  useEffect(() => {
    const id = wanted.current;
    if (!driver || !id || !olderResult) return;
    wanted.current = null;
    driver.showCard(onScreen.current.has(id) ? `flat:${id}` : `resident:${id}`);
  }, [driver, olderResult]);

  /** A confirmed resume, from a card or the away line: it leaves its bed. */
  const walkOut = useCallback(
    (resident: ApartmentResident, started: Started) => {
      const [wake, at] = wakes.current(resident);
      setGone((before) => new Map(before).set(resident.id, at));
      resumed.current(resident, started, wake);
    },
    [],
  );

  // An empty town says so as it opens, with how agents move in; while
  // World's first census still reads, it says that instead.
  const stillReading = counts?.reading === true;
  const empty = counts?.total === 0 && !stillReading;
  const opened = open ? `${open.level}:${open.from}` : "";
  useEffect(() => {
    if (driver && empty && opened.startsWith("1:")) driver.showCard("empty");
  }, [driver, empty, opened]);

  const place = useMemo(() => {
    const result = lobby.result;
    const revision = result?.revision ?? -1;
    const today = result?.today ?? "";
    const yesterday = result?.yesterday ?? "";
    const blocks = result?.blocks ?? [];
    const at = Math.max(
      0,
      blocks.findIndex((block) => apartmentsBlockKey(block.harness) === chosen),
    );
    const start = Math.max(0, Math.min(at, blocks.length - wide));
    const shownBlocks = blocks.slice(start, start + wide);
    const grown = target ? apartmentsBlockKey(target.h) : null;
    // The service picked each floor's residents; a resumed one leaves its bed.
    const visible = (list: readonly ApartmentResident[], at: number) =>
      list.filter((r) => gone.get(r.id) !== at);
    const olderBlock: ApartmentBlock | null = older.result?.blocks[0] ?? null;
    const olderRevision = older.result?.revision ?? -1;
    const page = older.result?.directory?.page ?? 0;
    const lobbyFloors = shownBlocks.map((block) =>
      block.floors.map((floor) => visible(floor.residents, revision)),
    );
    const olderFloors =
      olderBlock?.floors.map((floor) =>
        visible(floor.residents, olderRevision),
      ) ?? [];
    const olderIndex = olderBlock
      ? Math.max(
          0,
          blocks.findIndex(
            (block) =>
              apartmentsBlockKey(block.harness) ===
              apartmentsBlockKey(olderBlock.harness),
          ),
        )
      : 0;

    // Keyed by the resident, so one card's state (an Evict… confirmation,
    // history, a room choice) never carries over to the next resident's.
    const residentDetail = (resident: ApartmentResident) => ({
      title: resident.name,
      body: world ? (
        <Suspense key={resident.id} fallback={reading}>
          <ResidentBody
            resident={resident}
            world={world}
            onClose={() => driver?.showCard(null)}
            onResumed={(started) => {
              driver?.showCard(null);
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
      spot: ApartmentsSpot,
    ): ApartmentsControl => {
      const moved = time(resident.moved_out_at);
      const away = resident.away_agent_id ? "away" : moved;
      return {
        id: `flat:${resident.id}`,
        label: `${resident.name}, ${resident.away_agent_id ? "away" : `moved in ${moved}`}. Open`,
        spot,
        text: `${short(resident.name, 16)} · ${away}`,
        card: residentDetail(resident),
      };
    };

    const lobbyControls: ApartmentsControl[] = [
      {
        id: "concierge",
        label: "Concierge: search everyone",
        spot: { at: "concierge" },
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
        spot: { at: "board" },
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
                  <li key={apartmentsBlockKey(h.harness)}>
                    <button
                      type="button"
                      onClick={() => {
                        setChosen(apartmentsBlockKey(h.harness));
                        driver?.stepTo(2, olderTarget({ h: h.harness }));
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
    const emptyControl: ApartmentsControl = {
      id: "empty",
      label: "No one lives here yet",
      spot: { at: "blocks" },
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
    const readingControl: ApartmentsControl = {
      id: "reading",
      label: "Still reading past agents",
      spot: { at: "blocks" },
      text: "Still reading past agents…",
      card: { title: "Still reading", body: <p>{STILL_READING}</p> },
    };
    const plates = (onlyOthers: boolean) =>
      shownBlocks.flatMap((block, index): ApartmentsControl[] => {
        if (onlyOthers && apartmentsBlockKey(block.harness) === grown)
          return [];
        const name = apartmentBlockName(block.harness);
        const count = block.count.toLocaleString("en-US");
        return [
          {
            id: `plate:${apartmentsBlockKey(block.harness)}`,
            label: `${name}: ${count} residents. Older ${oneFloor ? "days" : "floors"}`,
            spot: { at: "plate", block: index },
            text: `${shownBlocks.length > 2 ? short(name, 9) : name} ${count}`,
            up: { target: olderTarget({ h: block.harness }) },
          },
        ];
      });
    const firstLevel = (): ApartmentsControl[] => {
      if (empty) return [...lobbyControls, emptyControl];
      if (stillReading && !shownBlocks.length)
        return [...lobbyControls, readingControl];
      return [
        ...lobbyControls,
        ...shownBlocks.flatMap((block, index) => [
          plates(false)[index]!,
          ...block.floors.flatMap((floor, at) =>
            floorControls({
              floor,
              level: 1,
              block: index,
              at,
              harness: block.harness,
              page: 0,
              flats: lobbyFlats,
              today,
              yesterday,
              residents: lobbyFloors[index]![at]!,
              residentCard,
              pick,
              connections,
            }),
          ),
        ]),
      ];
    };
    // A picked resident with no flat on this level: its card pins to its
    // floor's plate when that floor shows, else to the block's directory.
    const pinned = (onLevel: ApartmentsControl[]): ApartmentsControl[] => {
      if (!pickedResident || level !== 2) return onLevel;
      if (onLevel.some((c) => c.id === `flat:${pickedResident.id}`))
        return onLevel;
      const day = olderBlock?.floors.findIndex(
        (floor) =>
          floor.day === apartmentDay(pickedResident.moved_out_at) &&
          apartmentsBlockKey(olderBlock.harness) ===
            apartmentsBlockKey(apartmentBlockOf(pickedResident)),
      );
      const at = day !== undefined && day >= 0 ? day : -1;
      return [
        ...onLevel,
        {
          id: `resident:${pickedResident.id}`,
          label: pickedResident.name,
          spot:
            at >= 0
              ? { at: "day", level: 2, block: 0, floor: at }
              : { at: "directory" },
          pinned: true,
          card: residentDetail(pickedResident),
        },
      ];
    };
    const secondLevel = (): ApartmentsControl[] => {
      if (!olderBlock) return [];
      const directory = older.result?.directory;
      const name = apartmentBlockName(olderBlock.harness);
      const label = (day: string) => apartmentsDayLabel(day, today, yesterday);
      return [
        {
          id: "directory",
          label: `${name} directory`,
          spot: { at: "directory" },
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
                        driver?.stepTo(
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
            level: 2,
            block: 0,
            at,
            harness: olderBlock.harness,
            page,
            flats: upperFlats,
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
        .map((control) => [control.id.slice(5), control.spot]),
    );
    // A resident without a flat on screen wakes where its card is pinned,
    // on its block's ground floor if its block shows, else in the lobby
    // beside the concierge.
    const grounds = new Map(
      shownBlocks.map((block, index) => [
        apartmentsBlockKey(block.harness),
        index,
      ]),
    );
    wakes.current = (resident) => {
      const ground =
        level === 1
          ? grounds.get(apartmentsBlockKey(apartmentBlockOf(resident)))
          : undefined;
      return [
        onScreen.current.get(resident.id) ??
          second.find((c) => c.id === `resident:${resident.id}`)?.spot ??
          (ground !== undefined
            ? { at: "floor", level: 1, block: ground, floor: 0 }
            : { at: "concierge" }),
        level === 2 ? olderRevision : revision,
      ];
    };

    // The away line reads its own pages (ResumeAgents) while World
    // publishes away agents; in one host's section, that host's only, and
    // only while World allows that section to resume.
    const away = (counts?.away ?? 0) > 0 && (!section || section.resume);
    const chooser = phone || blocks.length > wide;
    return {
      name: "Apartments",
      lobby: { blocks: shownBlocks, start, floors: lobbyFloors },
      older: { block: olderBlock, index: olderIndex, floors: olderFloors },
      grown,
      controls: (at: TownInPlaceLevel) => (at === 2 ? second : first),
      steps: (at: TownInPlaceLevel, value: string | null) => {
        if (at === 1) return [];
        const next = apartmentsTarget(value);
        return next
          ? [
              {
                label: `${apartmentBlockName(next.h)} older ${oneFloor ? "days" : "floors"}`,
                level: 2 as const,
                target: value,
              },
            ]
          : [];
      },
      slot:
        section ||
        (world && away) ||
        (chooser && level === 1 && blocks.length) ||
        (level === 2 && target && blocks.length > 1) ? (
          <div className="town-apartments-slot">
            {section?.strip ?? null}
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
                value={apartmentsBlockKey(shownBlocks[0]?.harness ?? null)}
                onChange={(event) => setChosen(event.currentTarget.value)}
              >
                {blocks.map((block) => (
                  <option
                    key={apartmentsBlockKey(block.harness)}
                    value={apartmentsBlockKey(block.harness)}
                  >
                    {apartmentBlockName(block.harness)} ·{" "}
                    {block.count.toLocaleString("en-US")}
                  </option>
                ))}
              </select>
            ) : null}
            {/* A block's older floors name it in a chooser, as the lobby's
                does on a phone: another block's opens in its place. */}
            {level === 2 && target && blocks.length > 1 ? (
              <select
                className="town-apartments-chooser"
                aria-label="Block"
                value={apartmentsBlockKey(target.h ?? null)}
                onChange={(event) => {
                  const key = event.currentTarget.value;
                  const block = blocks.find(
                    (entry) => apartmentsBlockKey(entry.harness) === key,
                  );
                  if (!block) return;
                  setChosen(key);
                  driver?.stepTo(2, olderTarget({ h: block.harness }));
                }}
              >
                {blocks.map((block) => (
                  <option
                    key={apartmentsBlockKey(block.harness)}
                    value={apartmentsBlockKey(block.harness)}
                  >
                    {apartmentBlockName(block.harness)} ·{" "}
                    {block.count.toLocaleString("en-US")}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        ) : undefined,
    };
  }, [
    counts,
    lobby.result,
    older.result,
    chosen,
    gone,
    level,
    target?.h,
    phone,
    oneFloor,
    wide,
    world,
    driver,
    empty,
    stillReading,
    pick,
    pickedResident,
    walkOut,
    lobbyFlats,
    upperFlats,
    section,
    connections,
  ]);
  return useMemo(() => ({ ...place, shown }), [place, shown]);
}
