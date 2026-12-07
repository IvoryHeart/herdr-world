import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  PULL_REQUEST_BAY_LABELS,
  PULL_REQUEST_BAYS,
  type WorldSourcesSnapshot,
} from "../../../../shared/worldSources";
import { useMediaQuery } from "../deskMediaQuery";
import { PullRequestCard } from "../PullRequestCard";
import {
  TownInPlaceContext,
  useTownInPlace,
  type TownInPlaceControl,
  type TownInPlaceLabel,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import type { TownInPlaceLevel } from "./townInPlace";
import type { TownLayout } from "./townLayout";
import {
  paintTownWarehouseFloors,
  paintTownWarehouseUpper,
  TOWN_WAREHOUSE_DAYS,
  townWarehouseBoard,
  townWarehouseDay,
  townWarehouseDayMore,
  townWarehouseDayRow,
  townWarehouseDayRows,
  townWarehouseDock,
  townWarehouseDown,
  townWarehouseFilterButton,
  townWarehouseFloorNote,
  townWarehouseFloorPager,
  townWarehouseInside,
  townWarehouseLaneHeads,
  townWarehouseRepoColor,
  townWarehouseStoreyBoxes,
  townWarehouseStoreysAtOnce,
  townWarehouseUp,
  townWarehouseUpperTitle,
  type TownWarehouseStoreyArt,
} from "./townWarehouseRoom";
import {
  TOWN_WAREHOUSE_NO_FILTER,
  TOWN_WAREHOUSE_YOU,
  townWarehouseBayCount,
  townWarehouseChoices,
  townWarehouseFiltered,
  townWarehouseFloor,
  townWarehouseLabel,
  townWarehouseLot,
  townWarehouseMatches,
  townWarehouseMerged,
  townWarehouseName,
  townWarehousePage,
  townWarehouseStoreys,
  type TownWarehouse as Office,
  type TownWarehouseFilter,
  type TownWarehouseParcel,
} from "./townWarehouseModel";
import "./townWarehouseInside.css";

/**
 * The warehouse inside (town-warehouse-inside), opened in place
 * (TownInPlaceLayer.tsx): the loading floor grouped by project, the six
 * bays' heads along the top once and under them a storey per repository with
 * its labelled crates in each bay's swimlane (a phone stacks one storey's
 * lanes under their own heads), the filter board and the docked pull request
 * card; upstairs, what was merged in GitHub's window, by day.
 *
 * Every fact here is World's as published (the bay, its reason, the unknown
 * mark, the author, the checks, the repository): this file only lays them
 * out. The filter, the docked pull request, the open day and the floor and
 * lane pages are this page's presentation, kept in memory and never stored
 * (design D4).
 */

const PHONE = "(max-width: 640px)";
const DOCK = "dock";
const FILTER = "filter";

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
 * The warehouse opening in place. Returns how a yard crate, "+N" or the sign
 * opens it (`key`: that pull request docked), or null outside Town or while
 * GitHub is off, signed out or not yet answered.
 */
export function useTownWarehouseInside({
  layout,
  snapshot,
  office,
  now,
}: {
  layout: TownLayout;
  snapshot: WorldSourcesSnapshot;
  office: Office;
  now: number;
}) {
  const controller = useContext(TownInPlaceContext);
  const phone = useMediaQuery(PHONE);
  const [filter, setFilter] = useState<TownWarehouseFilter>(
    TOWN_WAREHOUSE_NO_FILTER,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const [day, setDay] = useState(0);
  const [pages, setPages] = useState<Record<string, number>>({});
  const level = useSyncExternalStore(
    controller?.state.subscribe ?? noSubscribe,
    () => {
      const open = controller?.state.open;
      return open?.place.key === "warehouse" ? open.level : 0;
    },
  );
  const lot = townWarehouseLot(layout);
  const inside = useMemo(
    () => townWarehouseInside(lot, phone),
    [lot.x, lot.y, lot.w, lot.yardY, phone],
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
  const atOnce = townWarehouseStoreysAtOnce(inside);
  const merged = townWarehouseMerged(snapshot);
  const repos = [...order].sort((a, b) => a.localeCompare(b));
  const stripe = (repo: string) => {
    const index = repos.indexOf(repo);
    return index < 0 ? "#6b7a8f" : townWarehouseRepoColor(index);
  };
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
    if (!controller) return;
    if (level === 0 && was !== 0) setChosen(null);
    if (level === 1 && was === 0) {
      const repo = parcels.find((entry) => entry.key === dockedKey)?.repo;
      const index = storeys.findIndex((storey) => storey.repo === repo);
      setPages((all) => ({
        ...all,
        floors: index < 0 ? 0 : Math.floor(index / atOnce),
      }));
      if (docked) controller.showCard(DOCK);
    }
  }, [controller, level, docked]);

  const page = (key: string) => pages[key] ?? 0;
  const turn = (key: string, count: number, size: number) =>
    setPages((all) => ({
      ...all,
      [key]: townWarehousePage(page(key) + 1, count, size),
    }));
  const show = (key: string) => {
    setChosen(key);
    controller?.showCard(DOCK);
  };

  const place = useMemo<TownInPlacePlace | null>(() => {
    if (office.status !== "open") return null;
    const filtered = townWarehouseFiltered(filter);
    // The storeys on show: a page of them, the docked one's on arrival.
    const floorPages = Math.max(1, Math.ceil(storeys.length / atOnce));
    const floorPage = townWarehousePage(page("floors"), storeys.length, atOnce);
    const onShow = storeys.slice(floorPage * atOnce, (floorPage + 1) * atOnce);
    const boxes = townWarehouseStoreyBoxes(
      inside,
      onShow.map((storey) => storey.lanes.map((lane) => lane.matching.length)),
    );
    const laneKey = (repo: string, bay: string) => `${repo}|${bay}`;
    const storeyViews = onShow.map((storey, index) => {
      const box = boxes[index]!;
      const lanes = box.lanes.map((lanebox) => {
        const lane = storey.lanes.find((entry) => entry.bay === lanebox.bay)!;
        const key = laneKey(storey.repo, lane.bay);
        const start =
          townWarehousePage(page(key), lane.matching.length, box.room) *
          box.room;
        const rows = lane.matching.slice(start, start + box.room);
        return {
          lane,
          box: lanebox,
          key,
          rows,
          rest: lane.matching.length - start - rows.length,
        };
      });
      return { storey, box, lanes };
    });
    // Every day in the source's merged window is reachable: past a week's
    // boards, the last slot pages to older days.
    const perPage =
      merged.length > TOWN_WAREHOUSE_DAYS
        ? TOWN_WAREHOUSE_DAYS - 1
        : TOWN_WAREHOUSE_DAYS;
    const dayPages = Math.max(1, Math.ceil(merged.length / perPage));
    const firstDay = (page("days") % dayPages) * perPage;
    const days = merged.slice(firstDay, firstDay + perPage);
    const openIndex = Math.min(day, Math.max(0, merged.length - 1));
    const openDay = merged[openIndex];
    const dayRows = townWarehouseDayRows(inside);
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

    const dockControl = (level: TownInPlaceLevel): TownInPlaceControl[] => {
      const name = docked
        ? `${docked.number == null ? "" : `#${docked.number} `}${docked.title}`
        : "";
      return docked
        ? [
            {
              id: DOCK,
              label: `Pull request ${name}`,
              box: townWarehouseDock(inside, level),
              look: "dock",
              card: {
                title: name,
                body: (
                  <div className="town-warehouse-docked">
                    {/* Keyed by the pull request: a confirmation, comment
                        or refusal never carries over to another one, even
                        on the same head. */}
                    <PullRequestCard key={docked.key} item={docked} />
                  </div>
                ),
              },
            },
          ]
        : [];
    };
    const board = (
      <TownWarehouseFilterBoard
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
    const filterControl: TownInPlaceControl[] = phone
      ? [
          {
            id: FILTER,
            label: filtered
              ? `Filter: showing ${floor.shown} of ${floor.total}`
              : "Filter",
            box: townWarehouseFilterButton(inside),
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

    const level1 = (): TownInPlaceControl[] => {
      const crates = storeyViews.flatMap(({ storey, box, lanes }) =>
        lanes.flatMap(({ lane, box: lanebox, key, rows, rest }) => {
          const controls: TownInPlaceControl[] = rows.map((parcel, row) => ({
            id: `row:${parcel.key}`,
            label: `${townWarehouseLabel(parcel)}. Show pull request`,
            box: lanebox.rows[row]!,
            look: "row",
            content: crateText(parcel),
            run: () => show(parcel.key),
          }));
          if (lanebox.more)
            controls.push({
              id: `more:${storey.repo}:${lane.bay}`,
              label:
                rest > 0
                  ? `${rest} more in ${shortRepo(storey.repo)} ${lane.label}`
                  : `First in ${shortRepo(storey.repo)} ${lane.label}`,
              box: lanebox.more,
              look: "more",
              content: (
                <span className="town-warehouse-in town-warehouse-in-more">
                  {rest > 0 ? `+${rest} more` : "Back to first"}
                </span>
              ),
              run: () => turn(key, lane.matching.length, box.room),
            });
          return controls;
        }),
      );
      const first = floorPage * atOnce + 1;
      const last = floorPage * atOnce + onShow.length;
      const pagerText = phone
        ? `Floor ${first} of ${storeys.length} ›`
        : `Floors ${first}–${last} of ${storeys.length} ›`;
      const pager: TownInPlaceControl[] =
        floorPages > 1
          ? [
              {
                id: "floors",
                label: `${pagerText.slice(0, -2)}. Next floors`,
                box: townWarehouseFloorPager(inside),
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
          label: `${windowName}: ${mergedCount}. Go up`,
          box: townWarehouseUp(inside),
          look: "up",
          content: (
            <span className="town-warehouse-in town-warehouse-in-up">
              {windowName}: {mergedCount} ↑
            </span>
          ),
          up: { target: null },
        },
        ...dockControl(1),
      ];
    };

    const level2 = (): TownInPlaceControl[] => {
      const controls: TownInPlaceControl[] = [];
      days.forEach((entry, index) => {
        controls.push({
          id: `day:${entry.day}`,
          label: `${DAY.format(entry.day)}: ${entry.items.length} merged`,
          box: townWarehouseDay(inside, index),
          look: firstDay + index === openIndex ? "day-open" : "day",
          content: (
            <span className="town-warehouse-in town-warehouse-in-day">
              <b>{(phone ? SHORT_DAY : DAY).format(entry.day)}</b>
              <span>{entry.items.length} merged</span>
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
          box: townWarehouseDay(inside, perPage),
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
            box: townWarehouseDayRow(inside, index),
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
            box: townWarehouseDayMore(inside),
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
        label: "Down to the loading floor",
        box: townWarehouseDown(inside),
        look: "up",
        content: (
          <span className="town-warehouse-in town-warehouse-in-up">
            Loading floor ↓
          </span>
        ),
        run: () => controller?.stepTo(1),
      });
      return [...controls, ...dockControl(2)];
    };

    // The lane heads and the storeys' signs, at both levels: the loading
    // floor stays in view under the second. A desktop's heads stand once
    // along the top, counting the whole floor; a phone's head each lane of
    // the one storey on show.
    const heads = townWarehouseLaneHeads(inside).map(
      ({ bay, head }): TownInPlaceLabel => {
        const lane = floor.bays.find((entry) => entry.bay === bay)!;
        return {
          id: `lane:${bay}`,
          box: head,
          look: "head",
          content: (
            <span className="town-warehouse-in town-warehouse-in-head">
              {lane.label} · {townWarehouseBayCount(lane)}
            </span>
          ),
        };
      },
    );
    const floorLabels = (): TownInPlaceLabel[] => [
      ...heads,
      ...storeyViews.flatMap(({ storey, box, lanes }): TownInPlaceLabel[] => [
        {
          id: `storey:${storey.repo}`,
          box: box.sign,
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
        ...lanes.flatMap(({ lane, box: lanebox }): TownInPlaceLabel[] =>
          lanebox.head
            ? [
                {
                  id: `lane:${storey.repo}:${lane.bay}`,
                  box: lanebox.head,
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
    const level1Labels = (): TownInPlaceLabel[] => [
      ...(phone
        ? []
        : [
            {
              id: "board",
              box: townWarehouseBoard(inside),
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
              box: townWarehouseFloorNote(inside),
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
    const level2Labels = (): TownInPlaceLabel[] => [
      ...floorLabels(),
      ...storeyViews.flatMap(({ lanes }) =>
        lanes.flatMap(({ box: lanebox, rows }) =>
          rows.map(
            (parcel, row): TownInPlaceLabel => ({
              id: `crate:${parcel.key}`,
              box: lanebox.rows[row]!,
              look: "row",
              content: crateText(parcel),
            }),
          ),
        ),
      ),
      {
        id: "title:merged",
        box: townWarehouseUpperTitle(inside),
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

    const floorArt: TownWarehouseStoreyArt[] = storeyViews.map(
      ({ storey, box, lanes }) => ({
        box,
        stripe: stripe(storey.repo),
        crates: lanes.flatMap(({ box: lanebox, rows }) =>
          rows.map((parcel, row) => ({
            box: lanebox.rows[row]!,
            look: parcel.state,
          })),
        ),
      }),
    );
    const dayCounts = days.map((entry) => entry.items.length);
    return {
      key: "warehouse",
      name: "Warehouse",
      shape: inside.shape,
      layers: [
        {
          id: "floors",
          level: 1,
          box: inside.floors,
          facts: JSON.stringify(
            floorArt.map((storey) => [
              storey.box.box,
              storey.stripe,
              storey.box.lanes.map((lane) => [lane.bay, lane.rack]),
              storey.crates,
            ]),
          ),
          paint: (context) =>
            paintTownWarehouseFloors(context, inside, floorArt),
        },
        {
          id: "upper",
          level: 2,
          box: inside.upper,
          facts: JSON.stringify(dayCounts),
          paint: (context) =>
            paintTownWarehouseUpper(context, inside, dayCounts),
        },
      ],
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
    inside,
    pages,
    day,
    dockedKey,
    docked,
    now,
  ]);

  const open = useTownInPlace(place);
  return useMemo(
    () =>
      open
        ? (key?: string) => {
            setChosen(key ?? null);
            open({ from: key ? "building" : "sign" });
          }
        : null,
    [open],
  );
}

/** The filter board: selects among the facts World publishes, nothing more. */
function TownWarehouseFilterBoard({
  parcels,
  filter,
  onChange,
  shown,
  total,
}: {
  parcels: readonly TownWarehouseParcel[];
  filter: TownWarehouseFilter;
  onChange(filter: TownWarehouseFilter): void;
  shown: number;
  total: number;
}) {
  const { repos, authors } = townWarehouseChoices(parcels);
  const set = <K extends keyof TownWarehouseFilter>(
    key: K,
    value: TownWarehouseFilter[K],
  ) => onChange({ ...filter, [key]: value });
  return (
    <form
      className="town-warehouse-filter"
      aria-label="Filter pull requests"
      onSubmit={(event) => event.preventDefault()}
    >
      <label>
        Repository
        <select
          value={filter.repo ?? ""}
          onChange={(event) => set("repo", event.currentTarget.value || null)}
        >
          <option value="">All</option>
          {repos.map((repo) => (
            <option key={repo} value={repo}>
              {repo}
            </option>
          ))}
        </select>
      </label>
      <label>
        Your role
        <select
          value={filter.role}
          onChange={(event) =>
            set(
              "role",
              event.currentTarget.value as TownWarehouseFilter["role"],
            )
          }
        >
          <option value="any">Any</option>
          <option value="author">Author</option>
          <option value="reviewer">Reviewer</option>
          <option value="assignee">Assignee</option>
        </select>
      </label>
      <label>
        State
        <select
          value={filter.bay ?? ""}
          onChange={(event) =>
            set(
              "bay",
              (event.currentTarget.value || null) as TownWarehouseFilter["bay"],
            )
          }
        >
          <option value="">Any</option>
          {PULL_REQUEST_BAYS.map((bay) => (
            <option key={bay} value={bay}>
              {PULL_REQUEST_BAY_LABELS[bay]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Checks
        <select
          value={filter.checks}
          onChange={(event) =>
            set(
              "checks",
              event.currentTarget.value as TownWarehouseFilter["checks"],
            )
          }
        >
          <option value="any">Any</option>
          <option value="pass">Passing</option>
          <option value="fail">Failing</option>
          <option value="pending">Running</option>
          <option value="none">None</option>
        </select>
      </label>
      <label>
        Author
        <select
          value={filter.author ?? ""}
          onChange={(event) => set("author", event.currentTarget.value || null)}
        >
          <option value="">Anyone</option>
          <option value={TOWN_WAREHOUSE_YOU}>You</option>
          {authors.map((author) => (
            <option key={author} value={author}>
              {author}
            </option>
          ))}
        </select>
      </label>
      <label>
        Search
        <input
          type="search"
          value={filter.search}
          placeholder="#412, words or repository"
          onChange={(event) => set("search", event.currentTarget.value)}
        />
      </label>
      <label>
        Sort
        <select
          value={filter.sort}
          onChange={(event) =>
            set(
              "sort",
              event.currentTarget.value as TownWarehouseFilter["sort"],
            )
          }
        >
          <option value="updated">Recently updated</option>
          <option value="oldest">Oldest first</option>
          <option value="number">Number</option>
        </select>
      </label>
      <output className="town-warehouse-filter-shown" aria-live="polite">
        Showing {shown} of {total}
      </output>
      {townWarehouseFiltered(filter) ? (
        <button
          type="button"
          onClick={() =>
            onChange({ ...TOWN_WAREHOUSE_NO_FILTER, sort: filter.sort })
          }
        >
          Clear
        </button>
      ) : null}
    </form>
  );
}
