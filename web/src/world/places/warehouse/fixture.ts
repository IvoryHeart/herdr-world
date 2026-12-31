import { clock } from "../../../clock";
import { useEffect, useState } from "react";
import { PULL_REQUEST_DETAIL_MAX_AGE_MS } from "../../../../../shared/pullRequestFreshness";
import {
  openPullRequestsByRepo,
  pullRequestBaysChangeAt,
  withPullRequestBays,
  type WorkItem,
  type WorldSourcesSnapshot,
  type WorldSourceStatus,
} from "../../../../../shared/worldSources";
import { useWorldSources } from "../../worldSources";

/**
 * A testing-only switch for the warehouse (#760): open World with
 * `?townWarehouseFixture` and Town's warehouse shows synthetic pull requests in
 * every bay instead of the GitHub source's, until the page reloads. The
 * page drops the parameter at once. Ten seconds after it loads, the first
 * ready parcel is merged, to show it leave; thirty seconds after, another
 * ready one's detail expires, to show it wait, "details out of date".
 * `?townWarehouseFixture=many` adds a pile beyond the yard;
 * `?townWarehouseFixture=off` shows a signed-out source.
 *
 * It stands in for what the service publishes: the bays come from World's
 * own rule (withPullRequestBays in shared/worldSources.ts), re-applied when
 * the service would (pullRequestBaysChangeAt), never a rule of its own.
 * Only the warehouse reads it; Board's Work lens and every other view keep
 * the real source. Its pull requests are on example.com repositories World
 * never has, so the service refuses any action on them.
 */

export type TownWarehouseFixtureMode = "pile" | "many" | "off";

const PARAM = "townWarehouseFixture";
let mode: TownWarehouseFixtureMode | null | undefined;
/** When the page first read the fixture; every reader shares it. */
let fixtureStart: number | null = null;

/** The switch, read once per page load; the parameter is removed. */
export function townWarehouseFixtureMode(): TownWarehouseFixtureMode | null {
  if (mode !== undefined) return mode;
  mode = null;
  if (typeof location === "undefined") return mode;
  const url = new URL(location.href);
  const value = url.searchParams.get(PARAM);
  if (value === null) return mode;
  mode = value === "many" || value === "off" ? value : "pile";
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, "", url);
  return mode;
}

/** For tests: forget the switch so the next read sees the URL again. */
export function resetTownWarehouseFixture() {
  mode = undefined;
  fixtureStart = null;
}

/**
 * The Shipyard fixture's first project (shipyardFixture.ts FIXTURE_REPO), so
 * with both switches on its pier's crates count the Warehouse's parcels.
 */
const REPO = "example-org/widgets";
/** The synthetic signed-in user, and someone else. */
const YOU = "synthetic-you";
const OTHER = "synthetic-colleague";
const DAY_MS = 24 * 60 * 60_000;

function pr(
  number: number,
  now: number,
  fields: Partial<WorkItem> & { fresh?: boolean },
): WorkItem {
  const headSha = (number % 16).toString(16).repeat(40);
  const { fresh = true, ...rest } = fields;
  const readAt = fresh ? now : now - 2 * PULL_REQUEST_DETAIL_MAX_AGE_MS;
  const repo = rest.repo ?? REPO;
  const author = (rest.roles ?? ["author"]).includes("author") ? YOU : OTHER;
  const result =
    rest.checks === "fail" || rest.checks === "pending" ? rest.checks : "pass";
  return {
    key: `github:pr:${repo}#${number}`,
    source: "github",
    kind: "pull_request",
    ref: `${repo}#${number}`,
    title: `Synthetic change ${number}`,
    url: `https://example.com/${repo}/pull/${number}`,
    lane: "ready",
    status: "open",
    roles: ["author"],
    author,
    updatedAt: now - number * 60_000,
    number,
    repo,
    base: "main",
    draft: false,
    checks: "pass",
    review: "approved",
    mergeable: "mergeable",
    headSha,
    pr: {
      baseRef: "main",
      behindBy: 0,
      // The list says what the result says, as GitHub's two do.
      checks: [{ name: "Unit tests", state: result, required: true }],
      checksTruncated: false,
      reviewers: [
        {
          reviewer: "rev-example",
          url: `https://example.com/${repo}/pull/${number}#review`,
          at: now - 60_000,
          outcome: "confirmed",
          line: "RESULT: all findings confirmed",
          commit: headSha,
          commitsSince: 0,
        },
      ],
      uiChange: false,
      images: 0,
    },
    prObservation: {
      source: "github",
      state: fresh ? "fresh" : "stale",
      headSha,
      readAt,
      expiresAt: readAt + PULL_REQUEST_DETAIL_MAX_AGE_MS,
    },
    ...rest,
  };
}

function github(
  now: number,
  state: WorldSourceStatus["state"],
  detail: string,
  itemCount: number,
): WorldSourceStatus {
  return {
    id: "github",
    label: "GitHub",
    enabled: true,
    state,
    detail,
    checkedAt: now,
    lastSuccessAt: state === "connected" ? now : null,
    itemCount,
    config: { kind: "github", mergedDays: 7, repos: [] },
  };
}

/** The synthetic snapshot for `mode` at `now`. */
export function townWarehouseFixtureSnapshot(
  fixture: TownWarehouseFixtureMode,
  now: number,
): WorldSourcesSnapshot {
  if (fixture === "off")
    return {
      observedAt: now,
      refreshing: false,
      sources: [
        github(
          now,
          "not_connected",
          "Sign in with gh auth login as the user that runs World, then refresh.",
          0,
        ),
      ],
      items: [],
      links: [],
      actions: [],
    };
  const items: WorkItem[] = [
    pr(101, now, { title: "Synthetic: tidy the settings form" }),
    pr(102, now, {
      title: "Synthetic: faster board refresh",
      repo: "example-org/service",
    }),
    pr(103, now, {
      title: "Synthetic: retry flaky upload",
      checks: "fail",
      lane: "fixing",
    }),
    pr(104, now, {
      title: "Synthetic: new empty state",
      checks: "pending",
      lane: "review",
    }),
    pr(105, now, {
      title: "Synthetic: review someone's docs change",
      roles: ["reviewer"],
      review: "review_required",
      lane: "green",
      repo: "example-org/docs",
    }),
    pr(106, now, {
      title: "Synthetic: cache the avatars",
      lane: "green",
      pr: {
        baseRef: "main",
        behindBy: 0,
        checks: [{ name: "Unit tests", state: "pass", required: true }],
        checksTruncated: false,
        reviewers: [
          {
            reviewer: "rev-example",
            url: `https://example.com/${REPO}/pull/106#review`,
            at: now - 60_000,
            outcome: "open",
            line: "RESULT: 1 finding open",
            commit: (106 % 16).toString(16).repeat(40),
            commitsSince: 0,
          },
        ],
        uiChange: false,
        images: 0,
      },
    }),
    pr(107, now, {
      title: "Synthetic: sketch of the new menu",
      draft: true,
      lane: "review",
    }),
    pr(108, now, {
      title: "Synthetic: rename the export button",
      fresh: false,
    }),
    expiring(
      pr(109, now, {
        title: "Synthetic: shorter release notes",
        repo: "example-org/docs",
      }),
      now,
    ),
    pr(110, now, {
      title: "Synthetic: fix the service health check",
      checks: "fail",
      lane: "fixing",
      repo: "example-org/service",
    }),
    pr(111, now, {
      title: "Synthetic: split the upload form",
      review: "changes_requested",
      lane: "review",
    }),
    pr(112, now, {
      title: "Synthetic: colleague's search tweak",
      roles: ["assignee"],
      lane: "review",
      repo: "example-org/service",
    }),
    // Someone else's, in a repository World follows: no role and no detail.
    pr(113, now, {
      title: "Synthetic: crew's lint cleanup",
      roles: [],
      author: "synthetic-crew",
      lane: "review",
      review: "review_required",
      repo: "example-org/docs",
      pr: undefined,
      prObservation: undefined,
    }),
    ...[1, 1, 2, 3, 5].map((days, index) =>
      pr(90 + index, now, {
        title: `Synthetic: merged change ${90 + index}`,
        lane: "merged",
        status: "merged",
        repo: index % 2 ? "example-org/service" : REPO,
        finishedAt: now - days * DAY_MS + index * 60_000,
      }),
    ),
  ];
  if (fixture === "many")
    for (let n = 120; n < 150; n += 1)
      items.push(
        pr(n, now, {
          title: `Synthetic: pile item ${n}`,
          checks: "pending",
          lane: "review",
        }),
      );
  return {
    observedAt: now,
    refreshing: false,
    sources: [github(now, "connected", "Up to date", items.length)],
    items,
    links: [],
    actions: [],
  };
}

/**
 * How long after loading the expiring pull request's detail is fresh.
 * @internal For the fixture's tests.
 */
export const TOWN_WAREHOUSE_FIXTURE_EXPIRE_MS = 30_000;

/** Its detail read long ago, fresh for TOWN_WAREHOUSE_FIXTURE_EXPIRE_MS more. */
function expiring(item: WorkItem, now: number): WorkItem {
  const expiresAt = now + TOWN_WAREHOUSE_FIXTURE_EXPIRE_MS;
  return {
    ...item,
    prObservation: {
      ...item.prObservation!,
      readAt: expiresAt - PULL_REQUEST_DETAIL_MAX_AGE_MS,
      expiresAt,
    },
  };
}

/** The fixture with its first ready pull request merged. */
export function townWarehouseFixtureMerged(
  snapshot: WorldSourcesSnapshot,
): WorldSourcesSnapshot {
  const first = snapshot.items.find(
    (item) => item.lane === "ready" && !item.draft && item.checks === "pass",
  );
  if (!first) return snapshot;
  return {
    ...snapshot,
    items: snapshot.items.map((item) =>
      item === first
        ? { ...item, lane: "merged", finishedAt: clock.now() }
        : item,
    ),
  };
}

/** How long after loading the fixture merges its first ready pull request. */
export const TOWN_WAREHOUSE_FIXTURE_MERGE_MS = 10_000;

/**
 * The page's one synthetic snapshot at `now`: the warehouse and the Work
 * lens it opens (#887) agree on it, merged or not.
 */
function townWarehouseFixtureAt(
  fixture: TownWarehouseFixtureMode,
  now: number,
) {
  fixtureStart ??= now;
  const start = townWarehouseFixtureSnapshot(fixture, fixtureStart);
  const snapshot =
    fixture !== "off" && now - fixtureStart >= TOWN_WAREHOUSE_FIXTURE_MERGE_MS
      ? townWarehouseFixtureMerged(start)
      : start;
  return townWarehouseFixturePublished(snapshot, now);
}

/**
 * The fixture as the service would publish it at `now`: with World's bays
 * and World's project order.
 * @internal For the fixture's tests; the fixture hook applies it itself.
 */
export function townWarehouseFixturePublished(
  snapshot: WorldSourcesSnapshot,
  now: number,
): WorldSourcesSnapshot {
  const items = withPullRequestBays(snapshot.items, now, false);
  return {
    ...snapshot,
    items,
    baysChangeAt: pullRequestBaysChangeAt(items, now),
    pullRequestProjects: openPullRequestsByRepo(items),
  };
}

/**
 * The snapshot the warehouse and its Work lens read: the GitHub source's,
 * or with the testing switch on, the synthetic one.
 */
export function useTownWarehouseSources(): WorldSourcesSnapshot {
  const live = useWorldSources();
  const [fixture] = useState(townWarehouseFixtureMode);
  const [synthetic, setSynthetic] = useState(() =>
    fixture ? townWarehouseFixtureAt(fixture, clock.now()) : null,
  );
  // Read again when it merges, and when a bay changes by time alone.
  useEffect(() => {
    if (!fixture || fixture === "off" || fixtureStart === null) return;
    const now = clock.now();
    const next = [
      fixtureStart + TOWN_WAREHOUSE_FIXTURE_MERGE_MS,
      synthetic?.baysChangeAt ?? Infinity,
    ].filter((at) => at > now);
    if (!next.length) return;
    const timer = clock.setTimeout(
      () => setSynthetic(townWarehouseFixtureAt(fixture, clock.now())),
      Math.min(...next) - now + 20,
    );
    return () => clock.clearTimeout(timer);
  }, [fixture, synthetic]);
  return synthetic ?? live;
}
