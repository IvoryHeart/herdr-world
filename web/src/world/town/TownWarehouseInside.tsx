import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  openPullRequestsByRepo,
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
  paintTownWarehouseFloor,
  paintTownWarehouseUpper,
  paintTownWarehouseYard,
  TOWN_WAREHOUSE_AISLE_ROWS,
  TOWN_WAREHOUSE_AISLES,
  TOWN_WAREHOUSE_BAY_COLORS,
  TOWN_WAREHOUSE_BAY_CRATES,
  TOWN_WAREHOUSE_DAY_ROWS,
  TOWN_WAREHOUSE_DAYS,
  TOWN_WAREHOUSE_LIST_ROWS,
  TOWN_WAREHOUSE_PHONE_ROWS,
  townWarehouseAisle,
  townWarehouseBayBoard,
  townWarehouseBoard,
  townWarehouseCrate,
  townWarehouseDay,
  townWarehouseDayRow,
  townWarehouseDock,
  townWarehouseDown,
  townWarehouseInside,
  townWarehouseLists,
  townWarehouseRepoColor,
  townWarehouseUp,
  townWarehouseUpperTitles,
  type TownWarehouseCrateArt,
} from "./townWarehouseRoom";
import {
  TOWN_WAREHOUSE_NO_FILTER,
  TOWN_WAREHOUSE_YOU,
  townWarehouseAisles,
  townWarehouseBayCount,
  townWarehouseChoices,
  townWarehouseFiltered,
  townWarehouseFloor,
  townWarehouseLabel,
  townWarehouseLot,
  townWarehouseMatches,
  townWarehouseMerged,
  townWarehouseName,
  type TownWarehouse as Office,
  type TownWarehouseFilter,
  type TownWarehouseParcel,
} from "./townWarehouseModel";
import "./townWarehouseInside.css";

/**
 * The warehouse inside (town-warehouse-inside), opened in place
 * (TownInPlaceLayer.tsx): the loading floor with six bays by what to do,
 * their readable lists, the filter board and the docked pull request card;
 * upstairs, Merged this week and an aisle per repository.
 *
 * Every fact here is World's as published (the bay, its reason, the unknown
 * mark, the author, the checks): this file only lays them out. The filter,
 * the docked pull request, the open day and the list pages are this page's
 * presentation, kept in memory and never stored (design D4).
 */

const PHONE = "(max-width: 640px)";
const DOCK = "dock";
const FILTER = "filter";

/** "acme/world" → "world": a row's short repository. */
const shortRepo = (repo: string) => repo.slice(repo.indexOf("/") + 1);

/** "3h", "2d": how long ago, for a list row. */
function age(at: number, now: number) {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

/** A row's second line: repository · author · age. */
const rowMeta = (parcel: TownWarehouseParcel, now: number) =>
  `${shortRepo(parcel.repo)} · ${parcel.author ?? "unknown"} · ${age(parcel.updatedAt, now)}`;

const DAY = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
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
  const floor = townWarehouseFloor(parcels, filter);
  const merged = townWarehouseMerged(snapshot);
  const repos = [...openPullRequestsByRepo(snapshot.items).keys()].sort(
    (a, b) => a.localeCompare(b),
  );
  const stripe = (repo: string) => {
    const index = repos.indexOf(repo);
    return index < 0 ? "#6b7a8f" : townWarehouseRepoColor(index);
  };
  // The docked card shows the pull request pressed last while GitHub still
  // lists it; else (and after the filter changes) the first that matches.
  const dockedKey =
    chosen && snapshot.items.some((item) => item.key === chosen)
      ? chosen
      : (floor.top?.key ?? null);
  const docked = dockedKey
    ? snapshot.items.find((item) => item.key === dockedKey)
    : undefined;

  // On arrival the top pull request (or the crate's) is already open.
  const before = useRef(0);
  useEffect(() => {
    const was = before.current;
    before.current = level;
    if (!controller) return;
    if (level === 0 && was !== 0) setChosen(null);
    if (level === 1 && was === 0 && docked) controller.showCard(DOCK);
  }, [controller, level, docked]);

  const page = (key: string) => pages[key] ?? 0;
  const turn = (key: string, count: number, size: number) =>
    setPages((all) => ({
      ...all,
      [key]: (page(key) + 1) % Math.max(1, Math.ceil(count / size)),
    }));
  const show = (key: string) => {
    setChosen(key);
    controller?.showCard(DOCK);
  };

  const place = useMemo<TownInPlacePlace | null>(() => {
    if (office.status !== "open") return null;
    const filtered = townWarehouseFiltered(filter);
    const rowSize = phone
      ? TOWN_WAREHOUSE_PHONE_ROWS
      : TOWN_WAREHOUSE_LIST_ROWS;
    const slices = floor.bays.map((bay) => {
      const start = page(bay.bay) * rowSize;
      const rows = bay.matching.slice(start, start + rowSize);
      return { ...bay, rows, rest: bay.matching.length - start - rows.length };
    });
    const lists = townWarehouseLists(
      inside,
      slices.map((bay) => bay.rows.length),
      slices.map((bay) => bay.matching.length > rowSize),
    );
    const crates: (TownWarehouseCrateArt & { parcel: TownWarehouseParcel })[] =
      [];
    slices.forEach((bay, index) => {
      [...bay.matching, ...bay.others]
        .slice(0, TOWN_WAREHOUSE_BAY_CRATES)
        .forEach((parcel, slot) =>
          crates.push({
            parcel,
            box: townWarehouseCrate(inside, index, slot),
            look: parcel.state,
            stripe: stripe(parcel.repo),
            dim: filtered && !townWarehouseMatches(parcel, filter),
          }),
        );
    });
    // A filter keeps only the aisles it matches before the bound, so a
    // repository chosen in Repository always has its aisle.
    const reachable = townWarehouseAisles(parcels, filter).filter(
      (aisle) => !filtered || aisle.matching.length > 0,
    );
    const aisles = reachable.slice(0, TOWN_WAREHOUSE_AISLES);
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
    const github = snapshot.sources.find((source) => source.id === "github");
    const mergedDays =
      github?.config.kind === "github" ? (github.config.mergedDays ?? 7) : 7;
    const historyNote = github?.state === "error" ? github.detail : null;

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
          // List pages start over; the merged days are not filtered.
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
            box: townWarehouseBoard(inside, 1),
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
    const boardLabel = (level: TownInPlaceLevel): TownInPlaceLabel[] =>
      phone
        ? []
        : [
            {
              id: "board",
              box: townWarehouseBoard(inside, level),
              look: "board",
              content: (
                <div className="town-warehouse-in town-warehouse-board">
                  {board}
                </div>
              ),
            },
          ];
    const rowControl = (
      parcel: TownWarehouseParcel,
      box: TownInPlaceControl["box"],
    ): TownInPlaceControl => ({
      id: `row:${parcel.key}`,
      label: `${townWarehouseLabel(parcel)}. Show pull request`,
      box,
      look: "row",
      content: (
        <span
          className="town-warehouse-in town-warehouse-in-row"
          data-state={parcel.state}
        >
          <b>{townWarehouseName(parcel)}</b>
          <span>{rowMeta(parcel, now)}</span>
        </span>
      ),
      run: () => show(parcel.key),
    });

    const level1 = (): TownInPlaceControl[] => {
      const rows = slices.flatMap((bay, index) => {
        const list = lists[index]!;
        const controls = bay.rows.map((parcel, row) =>
          rowControl(parcel, list.rows[row]!),
        );
        if (bay.matching.length > rowSize)
          controls.push({
            id: `more:${bay.bay}`,
            label:
              bay.rest > 0
                ? `${bay.rest} more in ${bay.label}`
                : `First ${rowSize} in ${bay.label}`,
            box: list.more,
            look: "more",
            content: (
              <span className="town-warehouse-in town-warehouse-in-more">
                {bay.rest > 0 ? `+${bay.rest} more` : "Back to first"}
              </span>
            ),
            run: () => turn(bay.bay, bay.matching.length, rowSize),
          });
        return controls;
      });
      const crateControls = crates.map(
        ({ parcel, box }): TownInPlaceControl => ({
          id: `crate:${parcel.key}`,
          label: `${townWarehouseLabel(parcel)}. Show pull request`,
          box,
          look: "crate",
          pointerOnly: true,
          content: (
            <span className="town-warehouse-in town-warehouse-in-crate">
              {parcel.number === null ? "" : `#${parcel.number}`}
            </span>
          ),
          run: () => show(parcel.key),
        }),
      );
      return [
        ...filterControl,
        ...rows,
        ...crateControls,
        {
          id: "up",
          label: "Up to the aisles",
          box: townWarehouseUp(inside),
          look: "up",
          content: (
            <span className="town-warehouse-in town-warehouse-in-up">
              Up to the aisles ↑
            </span>
          ),
          up: { target: null },
        },
        ...dockControl(1),
      ];
    };

    const level2 = (): TownInPlaceControl[] => {
      const controls: TownInPlaceControl[] = phone ? [...filterControl] : [];
      days.forEach((entry, index) => {
        controls.push({
          id: `day:${entry.day}`,
          label: `${DAY.format(entry.day)}: ${entry.items.length} merged`,
          box: townWarehouseDay(inside, index),
          look: firstDay + index === openIndex ? "day-open" : "day",
          content: (
            <span className="town-warehouse-in town-warehouse-in-day">
              {DAY.format(entry.day)} · {entry.items.length}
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
        const start = page("day") * TOWN_WAREHOUSE_DAY_ROWS;
        const rows = openDay.items.slice(
          start,
          start + TOWN_WAREHOUSE_DAY_ROWS,
        );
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
        if (openDay.items.length > TOWN_WAREHOUSE_DAY_ROWS) {
          const last = townWarehouseDayRow(inside, TOWN_WAREHOUSE_DAY_ROWS);
          controls.push({
            id: "more:day",
            label:
              rest > 0
                ? `${rest} more merged that day`
                : "First merged that day",
            box: { ...last, y1: last.y0 + 5 },
            look: "more",
            content: (
              <span className="town-warehouse-in town-warehouse-in-more">
                {rest > 0 ? `+${rest} more` : "Back to first"}
              </span>
            ),
            run: () =>
              turn("day", openDay.items.length, TOWN_WAREHOUSE_DAY_ROWS),
          });
        }
      }
      aisles.forEach((aisle, index) => {
        const box = townWarehouseAisle(inside, index);
        const start = page(`aisle:${aisle.repo}`) * TOWN_WAREHOUSE_AISLE_ROWS;
        const rows = aisle.matching.slice(
          start,
          start + TOWN_WAREHOUSE_AISLE_ROWS,
        );
        rows.forEach((parcel, row) =>
          controls.push({
            ...rowControl(parcel, box.rows[row]!),
            id: `aisle:${parcel.key}`,
          }),
        );
        const rest = aisle.matching.length - start - rows.length;
        if (aisle.matching.length > TOWN_WAREHOUSE_AISLE_ROWS)
          controls.push({
            id: `more:aisle:${aisle.repo}`,
            label:
              rest > 0
                ? `${rest} more in ${aisle.repo}`
                : `First in ${aisle.repo}`,
            box: box.more,
            look: "more",
            content: (
              <span className="town-warehouse-in town-warehouse-in-more">
                {rest > 0 ? `+${rest} more` : "Back to first"}
              </span>
            ),
            run: () =>
              turn(
                `aisle:${aisle.repo}`,
                aisle.matching.length,
                TOWN_WAREHOUSE_AISLE_ROWS,
              ),
          });
      });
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

    const level1Labels = (): TownInPlaceLabel[] => [
      ...boardLabel(1),
      ...slices.flatMap((bay, index): TownInPlaceLabel[] => {
        const list = lists[index]!;
        const count = townWarehouseBayCount(bay);
        const extra =
          bay.others.length + bay.matching.length - TOWN_WAREHOUSE_BAY_CRATES;
        return [
          {
            id: `bay:${bay.bay}`,
            box: townWarehouseBayBoard(inside, index),
            look: "bay",
            content: (
              <span className="town-warehouse-in town-warehouse-in-bay">
                {bay.label} <b>{count}</b>
              </span>
            ),
          },
          {
            id: `head:${bay.bay}`,
            box: list.head,
            look: "head",
            content: (
              <span
                className="town-warehouse-in town-warehouse-in-head"
                style={{ borderColor: TOWN_WAREHOUSE_BAY_COLORS[bay.bay] }}
              >
                {bay.label} · {count}
                {!bay.matching.length ? (
                  <i>{bay.others.length ? " · none match" : " · none"}</i>
                ) : null}
              </span>
            ),
          },
          ...(extra > 0
            ? [
                {
                  id: `pile:${bay.bay}`,
                  box: townWarehouseCrate(
                    inside,
                    index,
                    TOWN_WAREHOUSE_BAY_CRATES - 1,
                  ),
                  look: "pile",
                  content: (
                    <span className="town-warehouse-in town-warehouse-in-crate">
                      +{extra}
                    </span>
                  ),
                },
              ]
            : []),
        ];
      }),
    ];

    const level2Labels = (): TownInPlaceLabel[] => {
      const titles = townWarehouseUpperTitles(inside);
      const windowName =
        mergedDays === 7
          ? "Merged this week"
          : `Merged in the last ${mergedDays} days`;
      return [
        ...boardLabel(2),
        {
          id: "title:merged",
          box: titles.merged,
          look: "title",
          content: (
            <span className="town-warehouse-in town-warehouse-in-title">
              {windowName}
              {historyNote ? <i> · {historyNote}</i> : null}
              {!days.length ? <i> · nothing merged yet</i> : null}
            </span>
          ),
        },
        {
          id: "title:aisles",
          box: titles.aisles,
          look: "title",
          content: (
            <span className="town-warehouse-in town-warehouse-in-title">
              By repository
              {reachable.length > TOWN_WAREHOUSE_AISLES ? (
                <i>
                  {" "}
                  · {reachable.length - TOWN_WAREHOUSE_AISLES} more: choose one
                  in Repository
                </i>
              ) : null}
            </span>
          ),
        },
        ...aisles.map((aisle, index): TownInPlaceLabel => {
          const box = townWarehouseAisle(inside, index);
          return {
            id: `aisle-head:${aisle.repo}`,
            box: box.head,
            look: "head",
            content: (
              <span
                className="town-warehouse-in town-warehouse-in-head"
                style={{ borderColor: stripe(aisle.repo) }}
                title={aisle.repo}
              >
                {shortRepo(aisle.repo)} ·{" "}
                {aisle.matching.length === aisle.total
                  ? aisle.total
                  : `${aisle.matching.length} of ${aisle.total}`}
              </span>
            ),
          };
        }),
      ];
    };

    const floorFacts = JSON.stringify(
      crates.map((crate) => [
        crate.box.x0,
        crate.box.y0,
        crate.look,
        crate.stripe,
        crate.dim,
      ]),
    );
    const yardCards = slices.map((bay, index) => ({
      box: lists[index]!.card,
      bay: bay.bay,
    }));
    const upperFacts = JSON.stringify([
      days.map((entry) => entry.items.length),
      aisles.map((aisle) => [aisle.repo, aisle.matching.length]),
    ]);
    return {
      key: "warehouse",
      name: "Warehouse",
      shape: inside.shape,
      layers: [
        {
          id: "floor",
          level: 1,
          box: inside.wall,
          facts: floorFacts,
          paint: (context) => paintTownWarehouseFloor(context, inside, crates),
        },
        {
          id: "yard",
          level: 1,
          box: inside.yard,
          facts: JSON.stringify(yardCards.map((card) => [card.bay, card.box])),
          paint: (context) =>
            paintTownWarehouseYard(context, inside, yardCards),
        },
        {
          id: "upper",
          level: 2,
          box: inside.upper,
          facts: upperFacts,
          paint: (context) =>
            paintTownWarehouseUpper(
              context,
              inside,
              days.map((entry) => entry.items.length),
              aisles.map((aisle) => ({
                stripe: stripe(aisle.repo),
                crates: aisle.matching.length,
              })),
            ),
        },
      ],
      controls: (level) => (level === 1 ? level1() : level2()),
      labels: (level) => (level === 1 ? level1Labels() : level2Labels()),
      steps: (level) =>
        level === 1
          ? [{ label: "Loading floor", level: 1 }]
          : [
              { label: "Loading floor", level: 1 },
              { label: "Aisles", level: 2, target: null },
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
