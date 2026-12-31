import { projectColor } from "../../shipyard/shipyardLanes";
import {
  PULL_REQUEST_BAY_LABELS,
  PULL_REQUEST_BAYS,
  type PullRequestBay,
  type PullRequestBayFact,
  type WorkChecks,
  type WorkItem,
  type WorkRole,
  type WorldSourcesSnapshot,
} from "../../../../../shared/worldSources";

/**
 * Town's warehouse (#1028; the post office's pull requests until then,
 * #760): a projection of the GitHub source's open pull requests, yours and
 * those waiting on your review, as crates in its yard on the harbour shore
 * and, inside (town-warehouse-inside), on its loading floor. It reads only
 * the snapshot every other view reads (useWorldSources) and World's bay for
 * each pull request (pullRequestBay in shared/worldSources.ts, published on
 * the work item), so the yard, the sign and the floor never disagree:
 *
 * - Ready means every merge rule holds on fresh detail; World moves a pull
 *   request out of Ready once its detail expires.
 * - A source that is off, signed out or never answered shows no parcels and
 *   no counts, only how to connect it.
 * - A source whose last refresh failed keeps its last list, and World waits
 *   every parcel in it with the unknown mark: "GitHub out of date".
 *
 * The filter (TownWarehouseFilter) only selects among those published facts:
 * it is this page's presentation, kept in memory, never stored.
 *
 * Pure: the read model, shared by every view that shows the warehouse
 * (world-view design D6); Town's yard geometry is townWarehouseYard.ts.
 */

/** How a crate looks: its bay's colour, grey under World's unknown mark. */
export type TownWarehouseState =
  "ready" | "failing" | "waiting" | "unknown" | "draft";

/** The sign's order: ready to merge first, drafts last. */
export const TOWN_WAREHOUSE_STATES: readonly TownWarehouseState[] = [
  "ready",
  "failing",
  "waiting",
  "unknown",
  "draft",
];

export type TownWarehouseParcel = {
  /** The work item's key. */
  key: string;
  number: number | null;
  title: string;
  repo: string;
  /** World's bay for it. */
  bay: PullRequestBay;
  /** World's reason in words: "ready to merge", "waiting for CI". */
  why: string;
  /** World's unknown mark: stale, partial or unread detail. */
  unknown: boolean;
  /** Its crate's look, from the bay and the unknown mark. */
  state: TownWarehouseState;
  /** The author's login; null when GitHub did not say. */
  author: string | null;
  roles: readonly WorkRole[];
  checks: WorkChecks;
  updatedAt: number;
  createdAt: number | null;
};

export type TownWarehouseCounts = Record<TownWarehouseState, number>;

export type TownWarehouse =
  /** No source has answered yet: nothing to say. */
  | { status: "loading" }
  /** The GitHub source is switched off in Integrations. */
  | { status: "off" }
  /** Signed out, not installed or never reached; `detail` says what to do. */
  | { status: "closed"; detail: string }
  | {
      status: "open";
      parcels: TownWarehouseParcel[];
      counts: TownWarehouseCounts;
      /** The last refresh failed: the list is the last good one. */
      stale: boolean;
    };

/**
 * The crates on the Warehouse's shelves for `repo`: its open pull requests,
 * none while the Warehouse is not open. The Shipyard's crates station counts
 * them so in every view (useShipyardInPlace).
 */
export function warehouseRepoCrates(warehouse: TownWarehouse, repo: string) {
  return warehouse.status === "open"
    ? warehouse.parcels.filter((parcel) => parcel.repo === repo).length
    : 0;
}

/**
 * An open pull request World's GitHub source publishes: yours and everyone
 * else's in the repositories World follows (the filter's role and author
 * narrow them).
 */
export function townWarehouseItem(item: WorkItem) {
  return (
    item.source === "github" &&
    item.kind === "pull_request" &&
    item.lane !== "merged"
  );
}

/** An item from a service that publishes no bay waits, unknown. */
const UNSORTED: PullRequestBayFact = {
  name: "waiting",
  why: "not sorted by World",
  unknown: true,
};

/** A crate's look for World's bay: the bay's colour, grey when unknown. */
function townWarehouseLook(bay: PullRequestBayFact): TownWarehouseState {
  if (bay.unknown) return "unknown";
  if (bay.name === "ready" || bay.name === "failing" || bay.name === "draft")
    return bay.name;
  return "waiting";
}

const emptyCounts = (): TownWarehouseCounts => ({
  ready: 0,
  failing: 0,
  waiting: 0,
  unknown: 0,
  draft: 0,
});

function parcel(item: WorkItem): TownWarehouseParcel {
  const bay = item.bay ?? UNSORTED;
  return {
    key: item.key,
    number: item.number ?? null,
    title: item.title,
    repo: item.repo ?? item.ref,
    bay: bay.name,
    why: bay.why,
    unknown: bay.unknown,
    state: townWarehouseLook(bay),
    author: item.author ?? null,
    roles: item.roles,
    checks: item.checks ?? "none",
    updatedAt: item.updatedAt,
    createdAt: item.createdAt ?? null,
  };
}

/** The floor's order: by bay, the unknown last in theirs, newest first. */
const byBay = (a: TownWarehouseParcel, b: TownWarehouseParcel) =>
  PULL_REQUEST_BAYS.indexOf(a.bay) - PULL_REQUEST_BAYS.indexOf(b.bay) ||
  Number(a.unknown) - Number(b.unknown) ||
  b.updatedAt - a.updatedAt ||
  a.key.localeCompare(b.key);

/** The warehouse as the GitHub source has it now. */
export function townWarehouse(snapshot: WorldSourcesSnapshot): TownWarehouse {
  const github = snapshot.sources.find((source) => source.id === "github");
  if (!github)
    return snapshot.sources.length
      ? { status: "closed", detail: "World has no GitHub source." }
      : { status: "loading" };
  if (!github.enabled || github.state === "disabled") return { status: "off" };
  if (
    github.state === "not_connected" ||
    (github.state === "error" && github.lastSuccessAt === null)
  )
    return { status: "closed", detail: github.detail };
  const parcels = snapshot.items.filter(townWarehouseItem).map(parcel);
  parcels.sort(byBay);
  const counts = emptyCounts();
  for (const entry of parcels) counts[entry.state] += 1;
  return {
    status: "open",
    parcels,
    counts,
    stale: github.state === "error",
  };
}

const COUNT_WORDS: Record<TownWarehouseState, string> = {
  ready: "ready",
  failing: "failing",
  waiting: "waiting",
  unknown: "unknown",
  draft: "draft",
};

/**
 * The sign's counts: ready, failing and waiting always (a zero there is
 * GitHub's answer; Your review and Changes count as waiting), unknown and
 * drafts when there are some.
 */
export function townWarehouseCountParts(counts: TownWarehouseCounts) {
  return TOWN_WAREHOUSE_STATES.filter(
    (state) =>
      state === "ready" ||
      state === "failing" ||
      state === "waiting" ||
      counts[state] > 0,
  ).map((state) => ({
    state,
    count: counts[state],
    text: `${counts[state]} ${COUNT_WORDS[state]}`,
  }));
}

/** "3 ready · 1 failing · 4 waiting", or what stands in for counts. */
export function townWarehouseSignText(office: TownWarehouse) {
  switch (office.status) {
    case "loading":
      return "Opening…";
    case "off":
      return "Closed · GitHub source is off";
    case "closed":
      return "Closed · connect GitHub in Integrations";
    case "open":
      return office.stale
        ? `GitHub out of date · ${office.parcels.length} unknown`
        : townWarehouseCountParts(office.counts)
            .map((part) => part.text)
            .join(" · ");
  }
}

/**
 * The sign short enough for a label: "2 ready · 2 failing · 6 waiting",
 * without the other counts; otherwise the whole sign.
 */
export function townWarehouseShortSign(office: TownWarehouse) {
  if (office.status !== "open" || office.stale)
    return townWarehouseSignText(office);
  return townWarehouseCountParts(office.counts)
    .filter(
      (part) =>
        part.state === "ready" ||
        part.state === "failing" ||
        part.state === "waiting",
    )
    .map((part) => part.text)
    .join(" · ");
}

/** "#123 Fix the login form": a parcel's name. */
export const townWarehouseName = (parcel: TownWarehouseParcel) =>
  `${parcel.number === null ? "" : `#${parcel.number} `}${parcel.title}`;

/** A parcel in words: its name, repository and World's reason. */
export const townWarehouseLabel = (parcel: TownWarehouseParcel) =>
  `${townWarehouseName(parcel)}, ${parcel.repo}, ${parcel.why}`;

/* ---------- the filter board (in memory, this page only) ---------- */

type TownWarehouseRole = "any" | "author" | "reviewer" | "assignee";
type TownWarehouseChecks = "any" | "pass" | "fail" | "pending" | "none";
type TownWarehouseSort = "updated" | "oldest" | "number";

/**
 * The filter board's choices (town-warehouse-inside D4). Presentation for
 * this page: it selects among published facts and is never stored.
 */
export type TownWarehouseFilter = {
  /** A repository, or null for all. */
  repo: string | null;
  role: TownWarehouseRole;
  /** A bay, or null for any. */
  bay: PullRequestBay | null;
  checks: TownWarehouseChecks;
  /** null: anyone; "you": your own; else an author's login. */
  author: string | null;
  search: string;
  sort: TownWarehouseSort;
};

export const TOWN_WAREHOUSE_NO_FILTER: TownWarehouseFilter = {
  repo: null,
  role: "any",
  bay: null,
  checks: "any",
  author: null,
  search: "",
  sort: "updated",
};

export const TOWN_WAREHOUSE_YOU = "you";

/** Whether the filter narrows anything (Clear is offered then). */
export const townWarehouseFiltered = (filter: TownWarehouseFilter) =>
  (Object.keys(TOWN_WAREHOUSE_NO_FILTER) as (keyof TownWarehouseFilter)[])
    .filter((key) => key !== "sort")
    .some((key) => filter[key] !== TOWN_WAREHOUSE_NO_FILTER[key]);

/** Whether a parcel passes the filter. */
export function townWarehouseMatches(
  parcel: TownWarehouseParcel,
  filter: TownWarehouseFilter,
) {
  if (filter.repo !== null && parcel.repo !== filter.repo) return false;
  if (filter.role !== "any" && !parcel.roles.includes(filter.role))
    return false;
  if (filter.bay !== null && parcel.bay !== filter.bay) return false;
  if (filter.checks !== "any" && parcel.checks !== filter.checks) return false;
  if (filter.author === TOWN_WAREHOUSE_YOU) {
    if (!parcel.roles.includes("author")) return false;
  } else if (filter.author !== null && parcel.author !== filter.author)
    return false;
  const search = filter.search.trim().toLowerCase();
  if (!search) return true;
  const number = /^#?(\d+)$/u.exec(search);
  if (number) return parcel.number === Number(number[1]);
  const text = `${parcel.title} ${parcel.repo}`.toLowerCase();
  return search.split(/\s+/u).every((word) => text.includes(word));
}

/** Recently updated: the newest pull request first inside a lane (#1803). */
const newestFirst = (a: TownWarehouseParcel, b: TownWarehouseParcel) =>
  b.updatedAt - a.updatedAt || a.key.localeCompare(b.key);

/** The chosen order, within each storey's lanes. */
function townWarehouseSorted(
  parcels: readonly TownWarehouseParcel[],
  sort: TownWarehouseSort,
) {
  const list = [...parcels];
  if (sort === "oldest")
    list.sort(
      (a, b) =>
        (a.createdAt ?? a.updatedAt) - (b.createdAt ?? b.updatedAt) ||
        a.key.localeCompare(b.key),
    );
  else if (sort === "number")
    list.sort(
      (a, b) =>
        (a.number ?? Infinity) - (b.number ?? Infinity) ||
        a.key.localeCompare(b.key),
    );
  else list.sort(newestFirst);
  return list;
}

/** What each filter offers: the repositories and other authors there are. */
export function townWarehouseChoices(parcels: readonly TownWarehouseParcel[]) {
  const repos = new Set<string>();
  const authors = new Set<string>();
  for (const entry of parcels) {
    repos.add(entry.repo);
    if (entry.author && !entry.roles.includes("author"))
      authors.add(entry.author);
  }
  return {
    repos: [...repos].sort((a, b) => a.localeCompare(b)),
    authors: [...authors].sort((a, b) => a.localeCompare(b)),
  };
}

export type TownWarehouseBayView = {
  bay: PullRequestBay;
  label: string;
  /** The bay's matching parcels, in the chosen order. */
  matching: TownWarehouseParcel[];
  /** Its parcels the filter leaves out: dimmed, at the back. */
  others: TownWarehouseParcel[];
};

export type TownWarehouseFloor = {
  bays: TownWarehouseBayView[];
  /** "Showing n of m". */
  shown: number;
  total: number;
  /** The first match in the first bay (a storey's is the panel's on arrival). */
  top: TownWarehouseParcel | null;
};

/** The loading floor: the six bays in the floor's order, filtered. */
export function townWarehouseFloor(
  parcels: readonly TownWarehouseParcel[],
  filter: TownWarehouseFilter,
): TownWarehouseFloor {
  const bays = PULL_REQUEST_BAYS.map((bay) => {
    const here = parcels.filter((entry) => entry.bay === bay);
    return {
      bay,
      label: PULL_REQUEST_BAY_LABELS[bay],
      matching: townWarehouseSorted(
        here.filter((entry) => townWarehouseMatches(entry, filter)),
        filter.sort,
      ),
      others: here.filter((entry) => !townWarehouseMatches(entry, filter)),
    };
  });
  const shown = bays.reduce((sum, bay) => sum + bay.matching.length, 0);
  return {
    bays,
    shown,
    total: parcels.length,
    top: bays.find((bay) => bay.matching.length)?.matching[0] ?? null,
  };
}

/** "2", or "1 of 2" while the filter leaves some out. */
export const townWarehouseBayCount = (bay: TownWarehouseBayView) =>
  bay.others.length
    ? `${bay.matching.length} of ${bay.matching.length + bay.others.length}`
    : String(bay.matching.length);

export type TownWarehouseStorey = {
  repo: string;
  /** Its swimlanes: the six bays in the floor's order, filtered. */
  lanes: TownWarehouseBayView[];
  /** "2 of 6" while the filter leaves some of its pull requests out. */
  shown: number;
  total: number;
  /** Its first match in its first bay: the panel's on arrival (#1803). */
  top: TownWarehouseParcel | null;
};

/**
 * The loading floor grouped by project: a storey per repository with open
 * pull requests, each holding the bays as its swimlanes, in World's order
 * (`order`, openPullRequestsByRepo in shared/worldSources.ts: the project
 * with the most recently updated pull request first, #1803). A repository
 * World's order does not name yet (an item from a service that publishes no
 * bay) follows, by name. No storey is ever empty: a repository with no open
 * pull request has none, and while the filter leaves a storey nothing, it
 * folds away, so the storeys left are the repositories that match, still in
 * World's order.
 */
export function townWarehouseStoreys(
  parcels: readonly TownWarehouseParcel[],
  filter: TownWarehouseFilter,
  order: readonly string[],
): TownWarehouseStorey[] {
  const held = new Set(townWarehouseChoices(parcels).repos);
  const repos = [
    ...order.filter((repo) => held.has(repo)),
    ...[...held].filter((repo) => !order.includes(repo)),
  ];
  const filtered = townWarehouseFiltered(filter);
  return repos
    .map((repo) => {
      const floor = townWarehouseFloor(
        parcels.filter((entry) => entry.repo === repo),
        filter,
      );
      return {
        repo,
        lanes: floor.bays,
        shown: floor.shown,
        total: floor.total,
        top: floor.top,
      };
    })
    .filter((storey) => !filtered || storey.shown > 0);
}

export type TownWarehouseMergedDay = {
  /** Local midnight of the day. */
  day: number;
  items: { key: string; number: number | null; title: string; repo: string }[];
};

/**
 * The page a list shows: the one turned to, kept within the list's pages as
 * its length or a page's room changes. A page turned to while a lane held
 * more than fit, kept after the room grew (fewer storeys on show) or the lane
 * shrank, would otherwise slice past the end and show no rows and no "+N".
 */
export function townWarehousePage(turned: number, count: number, size: number) {
  return turned % Math.max(1, Math.ceil(count / Math.max(1, size)));
}

/**
 * Merged this week: your pull requests GitHub lists as merged within the
 * source's merged window, by local day, newest first. The window, its bounds
 * and a shortened history are the source's (GitHub's mergedDays).
 */
export function townWarehouseMerged(
  snapshot: WorldSourcesSnapshot,
): TownWarehouseMergedDay[] {
  const days = new Map<number, TownWarehouseMergedDay>();
  const merged = snapshot.items
    .filter(
      (item) =>
        item.source === "github" &&
        item.kind === "pull_request" &&
        item.lane === "merged" &&
        typeof item.finishedAt === "number",
    )
    .sort((a, b) => b.finishedAt! - a.finishedAt!);
  for (const item of merged) {
    const at = new Date(item.finishedAt!);
    const day = new Date(
      at.getFullYear(),
      at.getMonth(),
      at.getDate(),
    ).getTime();
    const entry = days.get(day) ?? { day, items: [] };
    entry.items.push({
      key: item.key,
      number: item.number ?? null,
      title: item.title,
      repo: item.repo ?? item.ref,
    });
    days.set(day, entry);
  }
  return [...days.values()];
}

/** Each bay's colour (Town's boards and stripes, the World view's lanes). */
export const WAREHOUSE_BAY_COLORS: Record<PullRequestBay, string> = {
  ready: "#3fae5c",
  your_review: "#3d7fd0",
  failing: "#d4252b",
  waiting: "#e3aa3a",
  changes: "#e07a28",
  draft: "#9aa0a8",
};

/** A repository with no open pull request: the palette's quiet slate. */
const NO_REPO_COLOR = "#6b7a8f";

/**
 * Each repository's colour in the warehouse, for every view (Town's floor
 * stripes, the World view's trucks): the Shipyard's palette by its place
 * among the repositories with open pull requests, in name order.
 */
export function warehouseRepoColors(
  snapshot: WorldSourcesSnapshot,
): (repo: string) => string {
  const repos = (snapshot.pullRequestProjects ?? [])
    .map((project) => project.repo)
    .sort((a, b) => a.localeCompare(b));
  return (repo) => {
    const index = repos.indexOf(repo);
    return index < 0 ? NO_REPO_COLOR : projectColor(index);
  };
}
