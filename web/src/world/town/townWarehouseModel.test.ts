import { expect, test } from "bun:test";
import {
  openPullRequestsByRepo,
  withPullRequestBays,
  type WorkItem,
  type WorldSourcesSnapshot,
  type WorldSourceStatus,
} from "../../../../shared/worldSources";
import { fixturePullRequest } from "../testing/pullRequestFixture";
import { TownSceneCamera, townViewport } from "./scene/townSceneCamera";
import { TownCamera } from "./townCamera";
import { townLandscape } from "./townLandscape";
import {
  layoutTown,
  TOWN_SHAPES,
  TOWN_TILE as T,
  TownGround,
  type TownInput,
  type TownShape,
} from "./townLayout";
import {
  TOWN_WAREHOUSE_SLOTS,
  TOWN_WAREHOUSE_YARD_ROWS,
  townWarehouseLot,
  townWarehouseSlot,
} from "./townWarehouseYard";
import {
  TOWN_WAREHOUSE_NO_FILTER,
  TOWN_WAREHOUSE_YOU,
  townWarehouseBayCount,
  townWarehouseChoices,
  townWarehouseFloor,
  townWarehouseMerged,
  townWarehousePage,
  townWarehouse,
  townWarehouseShortSign,
  townWarehouseSignText,
  townWarehouseStoreys,
  type TownWarehouseFilter,
  warehouseRepoCrates,
} from "../places/warehouse/model";
import { townHarbourLot } from "./townHarbour";
import {
  townWarehouseInside,
  townWarehouseStoreyBoxes,
} from "./townWarehouseRoom";
import { TOWN_HARBOUR_ROOM, townWarehouseReserve } from "./townHarbourLot";
import { townPostLotBeside, townPostReserve } from "./townPostLot";
import {
  TOWN_WAREHOUSE_FIXTURE_EXPIRE_MS,
  townWarehouseFixtureMerged,
  townWarehouseFixturePublished,
  townWarehouseFixtureSnapshot,
} from "../places/warehouse/fixture";

// A minute ahead: after every fixture read below, well inside its freshness.
const NOW = Date.now() + 60_000;

function github(fields: Partial<WorldSourceStatus> = {}): WorldSourceStatus {
  return {
    id: "github",
    label: "GitHub",
    enabled: true,
    state: "connected",
    detail: "Up to date",
    checkedAt: NOW,
    lastSuccessAt: NOW,
    itemCount: 0,
    config: { kind: "github", mergedDays: 7, repos: [] },
    ...fields,
  };
}

/** What the service publishes: the items with World's bays at NOW. */
function snapshot(
  items: WorkItem[],
  source: Partial<WorldSourceStatus> = {},
): WorldSourcesSnapshot {
  const status = github(source);
  const published = withPullRequestBays(items, NOW, status.state === "error");
  // As the service publishes it: the bays and World's project order.
  return {
    observedAt: NOW,
    refreshing: false,
    sources: [status],
    items: published,
    links: [],
    actions: [],
    pullRequestProjects: openPullRequestsByRepo(published),
  };
}

test("a parcel shows World's published bay and never sorts one itself", () => {
  const office = townWarehouse(
    snapshot([
      fixturePullRequest(1, {
        roles: ["reviewer"],
        author: "synthetic-colleague",
      }),
      fixturePullRequest(2, { review: "changes_requested" }),
    ]),
  );
  if (office.status !== "open") throw new Error("expected an open office");
  expect(
    office.parcels.map((parcel) => [
      parcel.bay,
      parcel.why,
      parcel.state,
      parcel.author,
    ]),
  ).toEqual([
    ["your_review", "your review requested", "waiting", "synthetic-colleague"],
    ["changes", "changes requested", "waiting", null],
  ]);
  // An item published without a bay waits, unknown: the view adds no rule.
  const unsorted = townWarehouse({
    ...snapshot([]),
    items: [fixturePullRequest(3)],
  });
  if (unsorted.status !== "open") throw new Error("expected an open office");
  expect(unsorted.parcels[0]).toMatchObject({
    bay: "waiting",
    unknown: true,
    state: "unknown",
  });
});

test("the yard holds every open pull request World lists, ready first, and counts them", () => {
  const office = townWarehouse(
    snapshot([
      fixturePullRequest(1, { checks: "pending", updatedAt: 5 }),
      fixturePullRequest(2, { updatedAt: 1 }),
      fixturePullRequest(3, { lane: "merged" }),
      fixturePullRequest(4, { checks: "fail", updatedAt: 3 }),
      fixturePullRequest(5, { draft: true, updatedAt: 9 }),
      // Someone else's, in a repository World follows: no role of yours.
      fixturePullRequest(6, { roles: [], updatedAt: 4 }),
      fixturePullRequest(7, { updatedAt: 2 }),
      { ...fixturePullRequest(8), kind: "issue" },
    ]),
  );
  if (office.status !== "open") throw new Error("expected an open office");
  expect(office.parcels.map((parcel) => parcel.number)).toEqual([
    7, 2, 4, 1, 6, 5,
  ]);
  // Never ready: no detail of someone else's is read.
  expect(office.parcels[4]).toMatchObject({ bay: "waiting", unknown: false });
  expect(office.counts).toEqual({
    ready: 2,
    failing: 1,
    waiting: 2,
    unknown: 0,
    draft: 1,
  });
  expect(townWarehouseSignText(office)).toBe(
    "2 ready · 1 failing · 2 waiting · 1 draft",
  );
  // A label's short sign keeps the three counts that matter.
  expect(townWarehouseShortSign(office)).toBe(
    "2 ready · 1 failing · 2 waiting",
  );
  // No pull requests is GitHub's answer: real zeros.
  expect(townWarehouseSignText(townWarehouse(snapshot([])))).toBe(
    "0 ready · 0 failing · 0 waiting",
  );
});

test("a source that is off, signed out or never answered shows no parcels or counts", () => {
  const items = [fixturePullRequest(1)];
  expect(townWarehouse({ ...snapshot(items), sources: [] })).toEqual({
    status: "loading",
  });
  expect(
    townWarehouse(snapshot(items, { enabled: false, state: "disabled" })),
  ).toEqual({ status: "off" });
  const signedOut = townWarehouse(
    snapshot([], {
      state: "not_connected",
      detail: "Sign in with gh auth login.",
      lastSuccessAt: null,
    }),
  );
  expect(signedOut).toEqual({
    status: "closed",
    detail: "Sign in with gh auth login.",
  });
  expect(townWarehouseSignText(signedOut)).not.toMatch(/\d/);
  expect(townWarehouseShortSign(signedOut)).toBe(
    townWarehouseSignText(signedOut),
  );
  expect(
    townWarehouse(snapshot(items, { state: "error", lastSuccessAt: null }))
      .status,
  ).toBe("closed");
  // A failed refresh keeps the last list, and none of it is current.
  const stale = townWarehouse(
    snapshot(items, { state: "error", detail: "Rate limited" }),
  );
  if (stale.status !== "open") throw new Error("expected the last list");
  expect(stale.stale).toBe(true);
  expect(stale.parcels.map((parcel) => parcel.state)).toEqual(["unknown"]);
  expect(stale.counts.ready).toBe(0);
  expect(townWarehouseSignText(stale)).toBe("GitHub out of date · 1 unknown");
});

const town = (spec: Record<string, number[]>): TownInput => ({
  hosts: Object.keys(spec).map((key, displayOrder) => ({ key, displayOrder })),
  rooms: Object.entries(spec).flatMap(([hostKey, rooms]) =>
    rooms.map((desks, order) => ({
      key: `${hostKey}/${order}`,
      hostKey,
      order,
      deskKeys: Array.from(
        { length: desks },
        (_, d) => `${hostKey}/${order}/${d}`,
      ),
    })),
  ),
});

const towns: [string, TownInput, TownShape][] = [
  ["empty", town({}), TOWN_SHAPES.wide],
  ["one building", town({ a: [1] }), TOWN_SHAPES.wide],
  ["one tall building", town({ a: [3, 3, 2, 2, 1, 1] }), TOWN_SHAPES.medium],
  ["two buildings", town({ a: [2], b: [1] }), TOWN_SHAPES.wide],
  [
    "two streets",
    town({ a: [2], b: [1], c: [1], d: [1], e: [1] }),
    TOWN_SHAPES.wide,
  ],
];

test.each(towns)(
  "the warehouse stands on the shore at the first street's end (%s), on clear land",
  (_, input, shape) => {
    const { layout } = layoutTown(input, shape);
    const lot = townWarehouseLot(layout)!;
    expect(lot).not.toBeNull();
    const harbour = townHarbourLot(layout)!;
    const area = townWarehouseReserve(lot);
    const { center } = layout;
    const firstStreet = Math.min(...layout.roads);
    // On the shore: right of every building and the center, the promenade
    // and the sea beyond it.
    expect(lot.x).toBe(harbour.x);
    expect(lot.x + lot.w).toBeLessThanOrEqual(harbour.streetEnd);
    expect(lot.x).toBeGreaterThanOrEqual(center.x + center.w);
    for (const b of layout.buildings)
      expect(lot.x).toBeGreaterThanOrEqual(b.x + b.w);
    expect(area.x1).toBeLessThanOrEqual(harbour.coast);
    // Clear of the post office beside the center.
    const post = townPostReserve(townPostLotBeside(center));
    expect(post.x1 <= area.x0 || area.x1 <= post.x0).toBe(true);
    // Its yard's front edge on the first street's pavement, as the center's
    // steps are, so it fronts the road.
    expect(lot.y).toBeGreaterThanOrEqual(0);
    expect(lot.yardY + TOWN_WAREHOUSE_YARD_ROWS).toBe(firstStreet);
    expect(layout.ground[firstStreet * layout.width + lot.x]).toBe(
      TownGround.walk,
    );
    // No street lamp stands in front of the yard.
    for (const lamp of layout.lamps)
      if (lamp.y === firstStreet)
        expect(lamp.x < area.x0 || lamp.x >= area.x1).toBe(true);
    // The house and the yard stand on grass.
    for (let y = lot.y; y < lot.yardY + TOWN_WAREHOUSE_YARD_ROWS; y += 1)
      for (let x = lot.x; x < lot.x + lot.w; x += 1)
        expect(layout.ground[y * layout.width + x]).toBe(TownGround.grass);
    // No tree, hedge or pond grows on its lot.
    const land = townLandscape(layout);
    for (let y = Math.max(0, area.y0); y < area.y1; y += 1)
      for (let x = area.x0; x < area.x1; x += 1) {
        expect(land.reserved(x, y)).toBe(0);
        expect(land.objectAt(x, y)).toBeNull();
      }
  },
);

test("making room for the harbour moves nothing as the town grows", () => {
  // Every wide town adds the harbour's columns at its right edge, so the
  // buildings stand where they would without it.
  const { layout } = layoutTown(town({ a: [1] }), TOWN_SHAPES.wide);
  const harbour = townHarbourLot(layout)!;
  expect(harbour.right).toBe(layout.width);
  expect(layout.width - harbour.x).toBe(TOWN_HARBOUR_ROOM);
  const b = layout.buildings[0]!;
  const grown = layoutTown(town({ a: [1], b: [1] }), TOWN_SHAPES.wide).layout;
  expect(grown.buildings[0]!.x).toBe(b.x);
  expect(grown.width - townHarbourLot(grown)!.x).toBe(TOWN_HARBOUR_ROOM);
});

test.each([
  ["laptop, one building", town({ a: [1] }), 1440, 900],
  ["small laptop, two buildings", town({ a: [2], b: [1] }), 1280, 720],
  [
    "laptop, two streets",
    town({ a: [2], b: [1], c: [1], d: [1], e: [1] }),
    1440,
    900,
  ],
] as const)(
  "the warehouse is in a laptop's home view (%s)",
  (_, input, width, height) => {
    const { layout } = layoutTown(input, TOWN_SHAPES.wide);
    const viewport = townViewport(width, height, { left: 0, right: 0 });
    const camera = new TownCamera();
    camera.viewport = viewport;
    new TownSceneCamera(new Map(), () => {}).attach(camera, layout, viewport);
    const lot = townWarehouseLot(layout)!;
    const topLeft = camera.toScreen(lot.x * T, lot.y * T);
    const bottomRight = camera.toScreen(
      (lot.x + lot.w) * T,
      (lot.yardY + TOWN_WAREHOUSE_YARD_ROWS) * T,
    );
    expect(topLeft.x).toBeGreaterThanOrEqual(viewport.inset.left);
    expect(topLeft.y).toBeGreaterThanOrEqual(viewport.inset.top);
    expect(bottomRight.x).toBeLessThanOrEqual(width - viewport.inset.right);
    expect(bottomRight.y).toBeLessThanOrEqual(height - viewport.inset.bottom);
  },
);

test("a narrow town keeps the warehouse on its shore, right of the buildings", () => {
  const { layout } = layoutTown(town({ a: [2] }), TOWN_SHAPES.phone);
  const lot = townWarehouseLot(layout);
  const first = layout.buildings[0]!;
  expect(lot.x).toBeGreaterThan(first.x + first.w);
  expect(lot.yardY + TOWN_WAREHOUSE_YARD_ROWS).toBe(layout.center.street);
});

test.each([
  ["one single-desk room", town({ a: [1] }), 390, 844],
  ["three single-desk rooms", town({ a: [1, 1, 1] }), 390, 844],
  ["three single-desk rooms, small phone", town({ a: [1, 1, 1] }), 360, 640],
  ["a tall building", town({ a: [6, 4, 3, 2] }), 390, 844],
] as const)(
  "a phone reaches the whole warehouse by panning at home zoom, tappable (%s)",
  (_, input, width, height) => {
    const { layout } = layoutTown(input, TOWN_SHAPES.phone);
    const viewport = townViewport(width, height, { left: 0, right: 0 });
    const camera = new TownCamera();
    camera.viewport = viewport;
    new TownSceneCamera(new Map(), () => {}).attach(camera, layout, viewport);
    const home = camera.z;
    // The building on its shore, not a sign on the town center (#1351).
    const lot = townWarehouseLot(layout);
    const bottom = (lot.yardY + TOWN_WAREHOUSE_YARD_ROWS) * T;
    camera.jumpTo((lot.x + lot.w / 2) * T, (lot.y * T + bottom) / 2, home);
    const topLeft = camera.toScreen(lot.x * T, lot.y * T);
    const bottomRight = camera.toScreen((lot.x + lot.w) * T, bottom);
    const { inset } = viewport;
    expect(topLeft.x).toBeGreaterThanOrEqual(inset.left);
    expect(topLeft.y).toBeGreaterThanOrEqual(inset.top);
    expect(bottomRight.x).toBeLessThanOrEqual(width - inset.right);
    expect(bottomRight.y).toBeLessThanOrEqual(height - inset.bottom);
    expect(bottomRight.x - topLeft.x).toBeGreaterThanOrEqual(44);
    expect(bottomRight.y - topLeft.y).toBeGreaterThanOrEqual(44);
  },
);

test("the yard's slots fit its planks, the trolley's end kept clear", () => {
  const last = townWarehouseSlot(TOWN_WAREHOUSE_SLOTS - 1);
  // The trolley's handle starts 36 pixels from the yard's right end; a
  // parcel's tag reaches 3 pixels past its box.
  expect(last.x + 16 + 3).toBeLessThanOrEqual(12 * T - 36);
  expect(last.y + 13).toBeLessThanOrEqual(TOWN_WAREHOUSE_YARD_ROWS * T - 6);
});

test("the testing fixture fills every bay, merges one and lets one expire", () => {
  const raw = townWarehouseFixtureSnapshot("pile", NOW);
  const fixture = townWarehouseFixturePublished(raw, NOW);
  const office = townWarehouse(fixture);
  if (office.status !== "open") throw new Error("expected an open office");
  const floor = townWarehouseFloor(office.parcels, TOWN_WAREHOUSE_NO_FILTER);
  expect(
    Object.fromEntries(floor.bays.map((bay) => [bay.bay, bay.matching.length])),
  ).toEqual({
    ready: 3,
    your_review: 1,
    failing: 2,
    waiting: 5,
    changes: 1,
    draft: 1,
  });
  expect(townWarehouseMerged(fixture).length).toBeGreaterThan(1);
  // Someone else's, in a repository World follows, waits for its review.
  expect(office.parcels.find((parcel) => parcel.number === 113)).toMatchObject({
    bay: "waiting",
    why: "waiting for review",
    author: "synthetic-crew",
  });
  expect(
    fixture.items.every((item) => item.url.startsWith("https://example.com/")),
  ).toBe(true);
  const merged = townWarehouse(
    townWarehouseFixturePublished(townWarehouseFixtureMerged(raw), NOW),
  );
  if (merged.status !== "open") throw new Error("expected an open office");
  expect(merged.counts.ready).toBe(2);
  // Its expiring pull request leaves Ready when World reads it again.
  const later = NOW + TOWN_WAREHOUSE_FIXTURE_EXPIRE_MS;
  expect(fixture.baysChangeAt).toBe(later);
  const expired = townWarehouse(townWarehouseFixturePublished(raw, later));
  if (expired.status !== "open") throw new Error("expected an open office");
  expect(expired.parcels.find((parcel) => parcel.number === 109)).toMatchObject(
    { bay: "waiting", why: "details out of date", state: "unknown" },
  );
  expect(
    townWarehouse(townWarehouseFixtureSnapshot("many", NOW)),
  ).toMatchObject({ status: "open" });
  expect(townWarehouse(townWarehouseFixtureSnapshot("off", NOW)).status).toBe(
    "closed",
  );
});

const filtered = (filter: Partial<TownWarehouseFilter>) => ({
  ...TOWN_WAREHOUSE_NO_FILTER,
  ...filter,
});

test("the filter selects among published facts; the floor counts n of m", () => {
  const published = snapshot([
    fixturePullRequest(1, {
      checks: "fail",
      repo: "example-org/web-app",
      updatedAt: 4,
    }),
    fixturePullRequest(2, {
      checks: "fail",
      repo: "example-org/service",
      key: "github:pr:example-org/service#2",
      updatedAt: 3,
    }),
    fixturePullRequest(3, {
      roles: ["reviewer"],
      author: "synthetic-colleague",
      title: "Synthetic search tweak",
    }),
    fixturePullRequest(4, { author: "synthetic-you", updatedAt: 9 }),
  ]);
  const office = townWarehouse(published);
  if (office.status !== "open") throw new Error("expected an open office");
  // World's published order of projects: the most recently updated pull
  // request first.
  const order = published.pullRequestProjects!.map((project) => project.repo);
  expect(order).toEqual(["example-org/web-app", "example-org/service"]);
  const all = townWarehouseFloor(office.parcels, TOWN_WAREHOUSE_NO_FILTER);
  expect([all.shown, all.total, all.top?.number]).toEqual([4, 4, 4]);
  // One repository and Failing: the bay says "1 of 2".
  const one = townWarehouseFloor(
    office.parcels,
    filtered({ repo: "example-org/web-app", bay: "failing" }),
  );
  const failing = one.bays.find((bay) => bay.bay === "failing")!;
  expect(townWarehouseBayCount(failing)).toBe("1 of 2");
  expect([one.shown, one.total, one.top?.number]).toEqual([1, 4, 1]);
  // The ready bay, filtered out, keeps its crates dimmed at the back.
  expect(one.bays[0]!.others.map((parcel) => parcel.number)).toEqual([4]);
  expect(
    townWarehouseFloor(office.parcels, filtered({ search: "#3" })).top?.number,
  ).toBe(3);
  expect(
    townWarehouseFloor(office.parcels, filtered({ search: "search tweak" }))
      .shown,
  ).toBe(1);
  expect(
    townWarehouseFloor(office.parcels, filtered({ role: "reviewer" })).shown,
  ).toBe(1);
  expect(
    townWarehouseFloor(office.parcels, filtered({ author: TOWN_WAREHOUSE_YOU }))
      .shown,
  ).toBe(3);
  expect(
    townWarehouseFloor(
      office.parcels,
      filtered({ author: "synthetic-colleague" }),
    ).shown,
  ).toBe(1);
  expect(
    townWarehouseFloor(office.parcels, filtered({ checks: "fail" })).shown,
  ).toBe(2);
  expect(townWarehouseChoices(office.parcels)).toEqual({
    repos: ["example-org/service", "example-org/web-app"],
    authors: ["synthetic-colleague"],
  });
  // Grouped by project: a storey per repository in World's order, the six
  // bays its lanes, filtered the same way; a storey the filter leaves
  // nothing folds away, and the matching ones keep World's order.
  const storeys = townWarehouseStoreys(
    office.parcels,
    TOWN_WAREHOUSE_NO_FILTER,
    order,
  );
  expect(storeys.map((storey) => [storey.repo, storey.total])).toEqual([
    ["example-org/web-app", 3],
    ["example-org/service", 1],
  ]);
  expect(storeys[1]!.lanes.map((lane) => lane.bay)).toEqual(
    one.bays.map((bay) => bay.bay),
  );
  expect(
    townWarehouseStoreys(
      office.parcels,
      filtered({ checks: "fail" }),
      order,
    ).map((storey) => [storey.repo, storey.shown, storey.total]),
  ).toEqual([
    ["example-org/web-app", 1, 3],
    ["example-org/service", 1, 1],
  ]);
  expect(
    townWarehouseStoreys(
      office.parcels,
      filtered({ repo: "example-org/service" }),
      order,
    ).map((storey) => storey.repo),
  ).toEqual(["example-org/service"]);
  // A repository World's order does not name yet follows, by name.
  expect(
    townWarehouseStoreys(office.parcels, TOWN_WAREHOUSE_NO_FILTER, [
      "example-org/service",
    ]).map((storey) => storey.repo),
  ).toEqual(["example-org/service", "example-org/web-app"]);
});

test("projects with pull requests come newest first, and so do their crates", () => {
  // docs' newest is the most recent; widgets has more but older ones; a
  // repository with only an issue and a merged pull request has no storey.
  const at = (hours: number) => NOW - hours * 3_600_000;
  const pull = (n: number, repo: string, hours: number, fields = {}) =>
    fixturePullRequest(n, {
      key: `github:pr:${repo}#${n}`,
      ref: `${repo}#${n}`,
      repo,
      url: `https://github.com/${repo}/pull/${n}`,
      updatedAt: at(hours),
      ...fields,
    });
  const published = snapshot([
    pull(1, "example-org/widgets", 30),
    pull(2, "example-org/widgets", 5),
    pull(3, "example-org/widgets", 50),
    pull(4, "example-org/docs", 1),
    pull(5, "example-org/archive", 2, {
      lane: "merged",
      status: "merged",
      finishedAt: at(2),
    }),
    {
      ...pull(6, "example-org/archive", 1),
      key: "github:issue:example-org/archive#6",
      kind: "issue",
      lane: "todo",
    },
    pull(7, "example-org/api", 9),
  ]);
  const order = published.pullRequestProjects!.map((project) => project.repo);
  expect(order).toEqual([
    "example-org/docs",
    "example-org/widgets",
    "example-org/api",
  ]);
  const office = townWarehouse(published);
  if (office.status !== "open") throw new Error("expected an open office");
  const storeys = townWarehouseStoreys(
    office.parcels,
    TOWN_WAREHOUSE_NO_FILTER,
    order,
  );
  expect(storeys.map((storey) => storey.repo)).toEqual(order);
  // No empty storey at all, so none ahead of a filled one.
  expect(storeys.every((storey) => storey.shown > 0)).toBe(true);
  // Inside a project, the newest first.
  const ready = storeys[1]!.lanes.find((lane) => lane.bay === "ready")!;
  expect(ready.matching.map((parcel) => parcel.number)).toEqual([2, 1, 3]);
  // Sort still orders the crates; the projects keep World's order.
  const byNumber = townWarehouseStoreys(
    office.parcels,
    filtered({ sort: "number" }),
    order,
  );
  expect(byNumber.map((storey) => storey.repo)).toEqual(order);
  expect(
    byNumber[1]!.lanes
      .find((lane) => lane.bay === "ready")!
      .matching.map((parcel) => parcel.number),
  ).toEqual([1, 2, 3]);
  // With a filter, the matching projects stay first, in World's order.
  expect(
    townWarehouseStoreys(
      office.parcels,
      filtered({ search: "Synthetic" }),
      order,
    ).map((storey) => storey.repo),
  ).toEqual(order);
  expect(
    townWarehouseStoreys(office.parcels, filtered({ search: "#7" }), order).map(
      (storey) => storey.repo,
    ),
  ).toEqual(["example-org/api"]);
});

test("Merged this week groups merged pull requests by day, newest first", () => {
  const day = (offset: number, hour: number) =>
    new Date(2026, 10, 20 - offset, hour).getTime();
  const merged = townWarehouseMerged(
    snapshot([
      fixturePullRequest(1, { lane: "merged", finishedAt: day(0, 9) }),
      fixturePullRequest(2, { lane: "merged", finishedAt: day(0, 15) }),
      fixturePullRequest(3, { lane: "merged", finishedAt: day(2, 11) }),
      fixturePullRequest(4),
    ]),
  );
  expect(
    merged.map((entry) => [entry.day, entry.items.map((item) => item.number)]),
  ).toEqual([
    [new Date(2026, 10, 20).getTime(), [2, 1]],
    [new Date(2026, 10, 18).getTime(), [3]],
  ]);
});

test("a lane turned past its first page still shows crates when its room grows", () => {
  // Three storeys share the floor; one lane holds five pull requests. Its
  // "+N more" turned to the second page; then the other storeys emptied, so
  // the one left has the whole height and every crate fits on one page.
  const { layout } = layoutTown(town({ a: [1] }), TOWN_SHAPES.wide);
  const inside = townWarehouseInside(townWarehouseLot(layout), false);
  const lanes = [5, 0, 0, 0, 0, 0];
  const tight = townWarehouseStoreyBoxes(inside, [lanes, [1], [1]])[0]!.room;
  const roomy = townWarehouseStoreyBoxes(inside, [lanes])[0]!.room;
  expect(tight).toBeLessThan(5);
  expect(roomy).toBeGreaterThanOrEqual(5);
  const turned = townWarehousePage(1, 5, tight);
  expect(turned).toBe(1);
  const shown = (page: number, room: number) =>
    [0, 1, 2, 3, 4].slice(page * room, page * room + room);
  expect(shown(turned, tight).length).toBeGreaterThan(0);
  // The page kept from before: never a slice past the end.
  expect(shown(townWarehousePage(turned, 5, roomy), roomy)).toEqual([
    0, 1, 2, 3, 4,
  ]);
  // A lane that shrank to fewer pages, and its next turn, stay in range.
  expect(townWarehousePage(2, 3, 2)).toBe(0);
  expect(townWarehousePage(2 + 1, 3, 2)).toBe(1);
  expect(townWarehousePage(0, 0, 2)).toBe(0);
});

test("a repository's crates are its open pull requests on the shelves; none while the Warehouse is shut", () => {
  const open = townWarehouse(
    snapshot([
      fixturePullRequest(1, { repo: "example-org/widgets" }),
      fixturePullRequest(2, { repo: "example-org/widgets", checks: "fail" }),
      fixturePullRequest(3, { repo: "example-org/service" }),
    ]),
  );
  expect(warehouseRepoCrates(open, "example-org/widgets")).toBe(2);
  expect(warehouseRepoCrates(open, "example-org/service")).toBe(1);
  expect(warehouseRepoCrates(open, "example-org/elsewhere")).toBe(0);
  for (const shut of [
    { status: "loading" },
    { status: "off" },
    { status: "closed", detail: "Sign in" },
  ] as const)
    expect(warehouseRepoCrates(shut, "example-org/widgets")).toBe(0);
});
