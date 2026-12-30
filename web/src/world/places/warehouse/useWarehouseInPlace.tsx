import {
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Truck } from "lucide-react";
import {
  PULL_REQUEST_BAY_LABELS,
  PULL_REQUEST_BAYS,
  type PullRequestBay,
  type WorldSourcesSnapshot,
} from "../../../../../shared/worldSources";
import { PullRequestCard } from "../../PullRequestCard";
import type {
  InPlaceControl,
  InPlaceDriver,
  TownInPlaceLevel,
  TownInPlaceStep,
} from "../../spatial/inPlace";
import {
  TOWN_WAREHOUSE_NO_FILTER,
  townWarehouseBayCount,
  townWarehouseFiltered,
  townWarehouseFloor,
  townWarehouseLabel,
  townWarehouseMatches,
  townWarehouseMerged,
  townWarehouseName,
  townWarehousePage,
  townWarehouseStoreys,
  WAREHOUSE_BAY_COLORS,
  warehouseRepoColors,
  type TownWarehouse as Office,
  type TownWarehouseFilter,
  type TownWarehouseParcel,
} from "./model";
import { WarehouseFilterBoard } from "./WarehouseFilterBoard";
import "./warehouseInPlace.css";

/** A bay read on stale detail: the prototype's grey. */
const UNKNOWN_BAY = "#7b7f83";

/**
 * The warehouse inside (town-warehouse-inside), opened in place in Town or
 * the World view: the loading floor grouped by project, the six bays' heads
 * along the top once and under them a storey per repository with its
 * labelled crates in each bay's swimlane (a phone stacks one storey's lanes
 * under their own heads), the filter board and the docked pull request
 * card; upstairs, what was merged in GitHub's window, by day.
 *
 * This is the one model both views share (world-view design D6): every
 * control and label names its spot, never a box, and each view places the
 * spots on its own drawing (Town's townWarehouseRoom.ts, the World view's
 * islesWarehouse.ts). How much a storey holds is the view's to say
 * (`WarehouseFit`).
 *
 * Every fact here is World's as published (the bay, its reason, the unknown
 * mark, the author, the checks, the repository): this file only lays them
 * out. The filter, the docked pull request, the open day and the floor and
 * lane pages are this page's presentation, kept in memory and never stored
 * (design D4).
 */

/** Merged days a page of boards shows. */
export const WAREHOUSE_DAYS = 7;
const DOCK = "dock";
const FILTER = "filter";

/** Where a control or label stands; each view places it. */
export type WarehouseSpot =
  | { at: "dock"; level: TownInPlaceLevel }
  | { at: "filter" | "floors" | "up" | "dayMore" | "down" }
  | { at: "board" | "floorNote" | "upperTitle" }
  /** A crate, or (lane `more`) its lane's "+N more"; `storey` on the page. */
  | { at: "row"; storey: number; lane: number; row: number }
  | { at: "more"; storey: number; lane: number }
  | { at: "sign"; storey: number }
  /** A phone's head over one storey's lane. */
  | { at: "laneHead"; storey: number; lane: number }
  /** A desktop's head over a bay, once along the floor's top. */
  | { at: "head"; bay: number }
  | { at: "day" | "dayRow"; index: number };

export type WarehouseControl = InPlaceControl & { spot: WarehouseSpot };
export type WarehouseLabel = {
  id: string;
  look: string;
  content: ReactNode;
  spot: WarehouseSpot;
};

/** How one storey on show fits: crates a lane shows, and its lanes in order. */
type WarehouseStoreyFit = {
  room: number;
  lanes: readonly { bay: PullRequestBay; more: boolean; head: boolean }[];
};

/** How much the view's drawing holds. */
export type WarehouseFit = {
  /** Storeys a floor page shows. */
  atOnce: number;
  /** Rows the open day shows. */
  dayRows: number;
  /** Heads over the bays once along the floor's top (a desktop). */
  heads: boolean;
  /** The merged days stand on the same floor: no way up or down to say. */
  oneFloor?: boolean;
  /** The storeys on show, `counts[storey][bay]` in the floor's bay order. */
  storeys(counts: readonly (readonly number[])[]): WarehouseStoreyFit[];
};

/** What the view paints: each storey on show and its crates, the days. */
type WarehouseArt = {
  storeys: {
    repo: string;
    stripe: string;
    crates: { lane: number; row: number; look: TownWarehouseParcel["state"] }[];
  }[];
  dayCounts: number[];
};

export type WarehouseInPlace = {
  name: string;
  /** `counts[storey][bay]` of the storeys on show, as `fit.storeys` took. */
  counts: number[][];
  art: WarehouseArt;
  controls(level: TownInPlaceLevel): WarehouseControl[];
  labels(level: TownInPlaceLevel): WarehouseLabel[];
  steps(level: TownInPlaceLevel): TownInPlaceStep[];
};

/** "3h", "2d": how long ago, for a crate's label. */
function age(at: number, now: number) {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

/** A crate label's second line: author · age (its storey names the repository). */
const rowMeta = (parcel: TownWarehouseParcel, now: number) =>
  `${parcel.author ?? "unknown"} · ${age(parcel.updatedAt, now)}`;

/** "acme/world" → "world". */
const shortRepo = (repo: string) => repo.slice(repo.indexOf("/") + 1);

const DAY = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
});

/** A phone's day board: "Mon 30". */
const SHORT_DAY = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
});

const noSubscribe = () => () => {};

/**
 * The warehouse's shared model. `driver` is the view's open place (null
 * outside a spatial view). Returns the place (null while GitHub is off,
 * signed out or not yet answered) and `choose`, which docks a pull request
 * before an opener opens it.
 */
export function useWarehouseInPlace({
  driver,
  snapshot,
  office,
  now,
  phone,
  fit,
}: {
  driver: InPlaceDriver | null;
  snapshot: WorldSourcesSnapshot;
  office: Office;
  now: number;
  phone: boolean;
  fit: WarehouseFit;
}) {
  const [filter, setFilter] = useState<TownWarehouseFilter>(
    TOWN_WAREHOUSE_NO_FILTER,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const [day, setDay] = useState(0);
  const [pages, setPages] = useState<Record<string, number>>({});
  const level = useSyncExternalStore(
    driver?.state.subscribe ?? noSubscribe,
    () => {
      const open = driver?.state.open;
      return open?.place.key === "warehouse" ? open.level : 0;
    },
  );
  const parcels = office.status === "open" ? office.parcels : [];
  // World's published order of projects with open pull requests, newest
  // first; the stripe colours keep to names, so a project keeps its colour
  // as it moves.
  const order = (snapshot.pullRequestProjects ?? []).map(
    (project) => project.repo,
  );
  const floor = townWarehouseFloor(parcels, filter);
  const storeys = townWarehouseStoreys(parcels, filter, order);
  const { atOnce } = fit;
  const merged = townWarehouseMerged(snapshot);
  const stripe = warehouseRepoColors(snapshot);
  // The docked card shows the pull request pressed last while GitHub still
  // lists it; else (and after the filter changes) the top one of the first
  // storey, the newest project's (#1803).
  const dockedKey =
    chosen && snapshot.items.some((item) => item.key === chosen)
      ? chosen
      : (storeys[0]?.top?.key ?? null);
  const docked = dockedKey
    ? snapshot.items.find((item) => item.key === dockedKey)
    : undefined;

  // On arrival the top pull request (or the crate's) is already open, on the
  // floors that hold its storey: the first floors from the sign or the
  // building, the crate's own from a crate.
  const before = useRef(0);
  useEffect(() => {
    const was = before.current;
    before.current = level;
    if (!driver) return;
    if (level === 0 && was !== 0) setChosen(null);
    if (level === 1 && was === 0) {
      const repo = parcels.find((entry) => entry.key === dockedKey)?.repo;
      const index = storeys.findIndex((storey) => storey.repo === repo);
      setPages((all) => ({
        ...all,
        floors: index < 0 ? 0 : Math.floor(index / atOnce),
      }));
      if (docked) driver.showCard(DOCK);
    }
    // Up to the merged days, the docked pull request stays open beside
    // them, as the prototype keeps its card. A phone's card would lie over
    // the days of a yard on the same floor: it stays closed there.
    if (level === 2 && was === 1 && docked && !(phone && fit.oneFloor))
      driver.showCard(DOCK);
  }, [driver, level, docked]);

  const page = (key: string) => pages[key] ?? 0;
  const turn = (key: string, count: number, size: number) =>
    setPages((all) => ({
      ...all,
      [key]: townWarehousePage(page(key) + 1, count, size),
    }));
  const show = (key: string) => {
    setChosen(key);
    driver?.showCard(DOCK);
  };

  const place = useMemo<WarehouseInPlace | null>(() => {
    if (office.status !== "open") return null;
    const filtered = townWarehouseFiltered(filter);
    // The storeys on show: a page of them, the docked one's on arrival.
    const floorPages = Math.max(1, Math.ceil(storeys.length / atOnce));
    const floorPage = townWarehousePage(page("floors"), storeys.length, atOnce);
    const onShow = storeys.slice(floorPage * atOnce, (floorPage + 1) * atOnce);
    const counts = onShow.map((storey) =>
      storey.lanes.map((lane) => lane.matching.length),
    );
    const fits = fit.storeys(counts);
    const laneKey = (repo: string, bay: string) => `${repo}|${bay}`;
    const storeyViews = onShow.map((storey, index) => {
      const fitted = fits[index]!;
      const lanes = fitted.lanes.map((lanefit, at) => {
        const lane = storey.lanes.find((entry) => entry.bay === lanefit.bay)!;
        const key = laneKey(storey.repo, lane.bay);
        const start =
          townWarehousePage(page(key), lane.matching.length, fitted.room) *
          fitted.room;
        const rows = lane.matching.slice(start, start + fitted.room);
        return {
          lane,
          at,
          fit: lanefit,
          key,
          rows,
          rest: lane.matching.length - start - rows.length,
        };
      });
      return { storey, index, room: fitted.room, lanes };
    });
    // Every day in the source's merged window is reachable: past a week's
    // boards, the last slot pages to older days.
    const perPage =
      merged.length > WAREHOUSE_DAYS ? WAREHOUSE_DAYS - 1 : WAREHOUSE_DAYS;
    const dayPages = Math.max(1, Math.ceil(merged.length / perPage));
    const firstDay = (page("days") % dayPages) * perPage;
    const days = merged.slice(firstDay, firstDay + perPage);
    const openIndex = Math.min(day, Math.max(0, merged.length - 1));
    const openDay = merged[openIndex];
    const { dayRows } = fit;
    const github = snapshot.sources.find((source) => source.id === "github");
    const mergedDays =
      github?.config.kind === "github" ? (github.config.mergedDays ?? 7) : 7;
    const historyNote = github?.state === "error" ? github.detail : null;
    // The window in plain words, and how many were merged in it.
    const windowName =
      mergedDays === 1
        ? "Merged today"
        : mergedDays === 7
          ? "Merged this week"
          : `Merged in the past ${mergedDays} days`;
    const mergedCount = merged.reduce(
      (sum, entry) => sum + entry.items.length,
      0,
    );

    const dockControl = (level: TownInPlaceLevel): WarehouseControl[] => {
      const name = docked
        ? `${docked.number == null ? "" : `#${docked.number} `}${docked.title}`
        : "";
      const bay = docked?.bay;
      const tone = bay?.unknown
        ? UNKNOWN_BAY
        : WAREHOUSE_BAY_COLORS[bay?.name ?? "waiting"];
      return docked
        ? [
            {
              id: DOCK,
              label: `Pull request ${name}`,
              spot: { at: "dock", level },
              look: "dock",
              card: {
                title: name,
                // The World view docks it full height at the right, as the
                // prototype's panel; Town keeps it beside the dock.
                dock: "right",
                // As the prototype's: a truck tile in its bay's colour,
                // the bay under the title and World's words for it across.
                ...(bay
                  ? {
                      sub: `Warehouse · ${PULL_REQUEST_BAY_LABELS[bay.name]}`,
                      icon: <Truck size={22} />,
                      tone,
                    }
                  : {}),
                body: (
                  <div className="town-warehouse-docked">
                    {/* Keyed by the pull request: a confirmation, comment
                        or refusal never carries over to another one, even
                        on the same head. */}
                    <PullRequestCard
                      key={docked.key}
                      item={docked}
                      detailed
                      {...(bay
                        ? {
                            banner: {
                              text: `${bay.why.charAt(0).toUpperCase()}${bay.why.slice(1)}`,
                              colour: tone,
                            },
                          }
                        : {})}
                    />
                  </div>
                ),
              },
            },
          ]
        : [];
    };
    const board = (
      <WarehouseFilterBoard
        parcels={parcels}
        filter={filter}
        onChange={(next) => {
          setFilter(next);
          // Floor and lane pages start over; the merged days are not filtered.
          setPages(({ days = 0, day = 0 }) => ({ days, day }));
          // The docked pull request stays while it still matches (D5).
          setChosen((key) => {
            const parcel = parcels.find((entry) => entry.key === key);
            return parcel && !townWarehouseMatches(parcel, next) ? null : key;
          });
        }}
        shown={floor.shown}
        total={floor.total}
      />
    );
    const filterControl: WarehouseControl[] = phone
      ? [
          {
            id: FILTER,
            label: filtered
              ? `Filter: showing ${floor.shown} of ${floor.total}`
              : "Filter",
            spot: { at: "filter" },
            look: "filter",
            content: (
              <span className="town-warehouse-in town-warehouse-filter-button">
                Filter
                {filtered ? ` · ${floor.shown} of ${floor.total}` : ""}
              </span>
            ),
            card: { title: "Filter", body: board },
          },
        ]
      : [];
    const crateText = (parcel: TownWarehouseParcel) => (
      <span
        className="town-warehouse-in town-warehouse-in-row"
        data-state={parcel.state}
        title={townWarehouseName(parcel)}
      >
        <b>{townWarehouseName(parcel)}</b>
        <span>{rowMeta(parcel, now)}</span>
      </span>
    );

    const level1 = (): WarehouseControl[] => {
      const crates = storeyViews.flatMap(({ storey, index, room, lanes }) =>
        lanes.flatMap(({ lane, at, fit: lanefit, key, rows, rest }) => {
          const controls: WarehouseControl[] = rows.map((parcel, row) => ({
            id: `row:${parcel.key}`,
            label: `${townWarehouseLabel(parcel)}. Show pull request`,
            spot: { at: "row", storey: index, lane: at, row },
            look: "row",
            content: crateText(parcel),
            run: () => show(parcel.key),
          }));
          if (lanefit.more)
            controls.push({
              id: `more:${storey.repo}:${lane.bay}`,
              label:
                rest > 0
                  ? `${rest} more in ${shortRepo(storey.repo)} ${lane.label}`
                  : `First in ${shortRepo(storey.repo)} ${lane.label}`,
              spot: { at: "more", storey: index, lane: at },
              look: "more",
              content: (
                <span className="town-warehouse-in town-warehouse-in-more">
                  {rest > 0 ? `+${rest} more` : "Back to first"}
                </span>
              ),
              run: () => turn(key, lane.matching.length, room),
            });
          return controls;
        }),
      );
      const first = floorPage * atOnce + 1;
      const last = floorPage * atOnce + onShow.length;
      const pagerText =
        atOnce === 1
          ? `Floor ${first} of ${storeys.length} ›`
          : `Floors ${first}–${last} of ${storeys.length} ›`;
      const pager: WarehouseControl[] =
        floorPages > 1
          ? [
              {
                id: "floors",
                label: `${pagerText.slice(0, -2)}. Next floors`,
                spot: { at: "floors" },
                look: "up",
                content: (
                  <span className="town-warehouse-in town-warehouse-in-up">
                    {pagerText}
                  </span>
                ),
                run: () => turn("floors", storeys.length, atOnce),
              },
            ]
          : [];
      return [
        ...filterControl,
        ...crates,
        ...pager,
        {
          id: "up",
          label: `${windowName}: ${mergedCount}. ${fit.oneFloor ? "Show them" : "Go up"}`,
          spot: { at: "up" },
          look: "up",
          content: (
            <span className="town-warehouse-in town-warehouse-in-up">
              {windowName}: {mergedCount} {fit.oneFloor ? "›" : "↑"}
            </span>
          ),
          up: { target: null },
        },
        ...dockControl(1),
      ];
    };

    const level2 = (): WarehouseControl[] => {
      const controls: WarehouseControl[] = [];
      // A phone's week side by side: the title under it says merged.
      const narrow = phone && fit.oneFloor;
      days.forEach((entry, index) => {
        controls.push({
          id: `day:${entry.day}`,
          label: `${DAY.format(entry.day)}: ${entry.items.length} merged`,
          spot: { at: "day", index },
          look: firstDay + index === openIndex ? "day-open" : "day",
          content: (
            <span
              className="town-warehouse-in town-warehouse-in-day"
              data-narrow={narrow || undefined}
            >
              <b>{(phone ? SHORT_DAY : DAY).format(entry.day)}</b>
              <span>
                {entry.items.length}
                {narrow ? "" : " merged"}
              </span>
            </span>
          ),
          run: () => {
            setDay(firstDay + index);
            setPages((all) => ({ ...all, day: 0 }));
          },
        });
      });
      if (dayPages > 1) {
        const older = merged.length - firstDay - days.length;
        controls.push({
          id: "more:days",
          label: older > 0 ? `${older} older days` : "Newest days",
          spot: { at: "day", index: perPage },
          look: "more",
          content: (
            <span className="town-warehouse-in town-warehouse-in-more">
              {older > 0 ? `+${older} older` : "Newest"}
            </span>
          ),
          run: () => turn("days", merged.length, perPage),
        });
      }
      if (openDay) {
        const start =
          townWarehousePage(page("day"), openDay.items.length, dayRows) *
          dayRows;
        const rows = openDay.items.slice(start, start + dayRows);
        rows.forEach((item, index) =>
          controls.push({
            id: `merged:${item.key}`,
            label: `${item.number === null ? "" : `#${item.number} `}${item.title}, ${item.repo}, merged. Show pull request`,
            spot: { at: "dayRow", index },
            look: "row",
            content: (
              <span
                className="town-warehouse-in town-warehouse-in-row"
                data-state="merged"
              >
                <b>
                  {item.number === null ? "" : `#${item.number} `}
                  {item.title}
                </b>
                <span>{shortRepo(item.repo)}</span>
              </span>
            ),
            run: () => show(item.key),
          }),
        );
        const rest = openDay.items.length - start - rows.length;
        if (openDay.items.length > dayRows)
          controls.push({
            id: "more:day",
            label:
              rest > 0
                ? `${rest} more merged that day`
                : "First merged that day",
            spot: { at: "dayMore" },
            look: "more",
            content: (
              <span className="town-warehouse-in town-warehouse-in-more">
                {rest > 0 ? `+${rest} more` : "Back to first"}
              </span>
            ),
            run: () => turn("day", openDay.items.length, dayRows),
          });
      }
      controls.push({
        id: "down",
        label: fit.oneFloor
          ? "Back to the loading floor"
          : "Down to the loading floor",
        spot: { at: "down" },
        look: "up",
        content: (
          <span className="town-warehouse-in town-warehouse-in-up">
            {fit.oneFloor ? "‹ Loading floor" : "Loading floor ↓"}
          </span>
        ),
        run: () => driver?.stepTo(1),
      });
      return [...controls, ...dockControl(2)];
    };

    // The lane heads and the storeys' signs, at both levels: the loading
    // floor stays in view under the second. A desktop's heads stand once
    // along the top, counting the whole floor; a phone's head each lane of
    // the one storey on show.
    const heads = fit.heads
      ? PULL_REQUEST_BAYS.map((key, bay): WarehouseLabel => {
          const lane = floor.bays.find((entry) => entry.bay === key)!;
          return {
            id: `lane:${lane.bay}`,
            spot: { at: "head", bay },
            look: "head",
            content: (
              <span className="town-warehouse-in town-warehouse-in-head">
                {lane.label} · {townWarehouseBayCount(lane)}
              </span>
            ),
          };
        })
      : [];
    const floorLabels = (): WarehouseLabel[] => [
      ...heads,
      ...storeyViews.flatMap(({ storey, index, lanes }): WarehouseLabel[] => [
        {
          id: `storey:${storey.repo}`,
          spot: { at: "sign", storey: index },
          look: "sign",
          content: (
            <span
              className="town-warehouse-in town-warehouse-in-sign"
              title={storey.repo}
            >
              {storey.repo} ·{" "}
              {storey.shown === storey.total
                ? storey.total
                : `${storey.shown} of ${storey.total}`}
            </span>
          ),
        },
        ...lanes.flatMap(({ lane, at, fit: lanefit }): WarehouseLabel[] =>
          lanefit.head
            ? [
                {
                  id: `lane:${storey.repo}:${lane.bay}`,
                  spot: { at: "laneHead", storey: index, lane: at },
                  look: "head",
                  content: (
                    <span className="town-warehouse-in town-warehouse-in-head">
                      {lane.label} · {townWarehouseBayCount(lane)}
                      {!lane.matching.length ? (
                        <i>{lane.others.length ? " · none match" : ""}</i>
                      ) : null}
                    </span>
                  ),
                },
              ]
            : [],
        ),
      ]),
    ];
    const level1Labels = (): WarehouseLabel[] => [
      ...(phone
        ? []
        : [
            {
              id: "board",
              spot: { at: "board" } as const,
              look: "board",
              content: (
                <div className="town-warehouse-in town-warehouse-board">
                  {board}
                </div>
              ),
            },
          ]),
      ...floorLabels(),
      ...(storeys.length
        ? []
        : [
            {
              id: "floor:none",
              spot: { at: "floorNote" } as const,
              look: "sign",
              content: (
                <span className="town-warehouse-in town-warehouse-in-sign">
                  {filtered
                    ? "No pull request matches"
                    : "No open pull requests"}
                </span>
              ),
            },
          ]),
    ];
    const level2Labels = (): WarehouseLabel[] => [
      ...floorLabels(),
      ...storeyViews.flatMap(({ index, lanes }) =>
        lanes.flatMap(({ at, rows }) =>
          rows.map(
            (parcel, row): WarehouseLabel => ({
              id: `crate:${parcel.key}`,
              spot: { at: "row", storey: index, lane: at, row },
              look: "row",
              content: crateText(parcel),
            }),
          ),
        ),
      ),
      {
        id: "title:merged",
        spot: { at: "upperTitle" },
        look: "title",
        content: (
          <span className="town-warehouse-in town-warehouse-in-title">
            {windowName}
            {historyNote ? <i> · {historyNote}</i> : null}
            {!days.length ? <i> · nothing merged yet</i> : null}
          </span>
        ),
      },
    ];

    return {
      name: "Warehouse",
      counts,
      art: {
        storeys: storeyViews.map(({ storey, lanes }) => ({
          repo: storey.repo,
          stripe: stripe(storey.repo),
          crates: lanes.flatMap(({ at, rows }) =>
            rows.map((parcel, row) => ({ lane: at, row, look: parcel.state })),
          ),
        })),
        dayCounts: days.map((entry) => entry.items.length),
      },
      controls: (level) => (level === 1 ? level1() : level2()),
      labels: (level) => (level === 1 ? level1Labels() : level2Labels()),
      steps: (level) =>
        level === 1
          ? [{ label: "Loading floor", level: 1 }]
          : [
              { label: "Loading floor", level: 1 },
              { label: windowName, level: 2, target: null },
            ],
    };
    // Everything the place shows is read each render; it is cheap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    office,
    snapshot,
    filter,
    phone,
    fit,
    pages,
    day,
    dockedKey,
    docked,
    now,
  ]);

  return { place, choose: setChosen };
}
