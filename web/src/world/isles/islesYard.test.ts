import { expect, test } from "bun:test";
import type { PullRequestBay } from "../../../../shared/worldSources";
import type {
  TownWarehouse,
  TownWarehouseParcel,
} from "../places/warehouse/model";
import { layoutIslands } from "../spatial/islands";
import { ISLES_YARD_PER_LANE, islesTruckWords, islesYard } from "./islesYard";

const layout = layoutIslands([
  {
    key: "local",
    label: "Local",
    local: true,
    rooms: [{ key: "a", desks: 2 }],
  },
]);

let next = 1;
function parcel(
  bay: PullRequestBay,
  extra: Partial<TownWarehouseParcel> = {},
): TownWarehouseParcel {
  const number = next++;
  return {
    key: `github:example-org/widgets#${number}`,
    number,
    title: `Change ${number}`,
    repo: "example-org/widgets",
    bay,
    why: "waiting for CI",
    unknown: false,
    state: "waiting",
    author: null,
    roles: [],
    checks: null as never,
    updatedAt: 0,
    createdAt: null,
    ...extra,
  };
}

const open = (parcels: TownWarehouseParcel[]): TownWarehouse => ({
  status: "open",
  parcels,
  counts: { ready: 0, failing: 0, waiting: 0, unknown: 0, draft: 0 },
  stale: false,
});

const color = (repo: string) => (repo.endsWith("widgets") ? "#111" : "#222");

test("each truck stands in its published bay's lane, in its repository's colour", () => {
  const yard = islesYard(
    layout,
    open([
      parcel("draft"),
      parcel("ready", { repo: "example-org/gadgets" }),
      parcel("failing", { unknown: true }),
    ]),
    color,
  );
  const lane = (bay: PullRequestBay) =>
    yard.lanes.findIndex((entry) => entry.bay === bay);
  expect(yard.trucks.map((truck) => [truck.bay, truck.lane])).toEqual([
    ["ready", lane("ready")],
    ["failing", lane("failing")],
    ["draft", lane("draft")],
  ]);
  const [ready, failing, draft] = yard.trucks;
  expect(ready!.color).toBe("#222");
  expect(draft!.color).toBe("#111");
  // The unknown mark is grey, whatever the repository.
  expect(failing!.color).toBeNull();
  expect(islesTruckWords(failing!).detail).toBe(
    "Failing: waiting for CI, unknown",
  );
  // Lanes stand side by side; a lane's first slot is nearest the building.
  expect(ready!.x).not.toBe(draft!.x);
  expect(ready!.z).toBe(draft!.z);
});

test("a full lane folds into +N, and every truck is still listed", () => {
  const parcels = Array.from({ length: ISLES_YARD_PER_LANE + 2 }, () =>
    parcel("waiting"),
  );
  const yard = islesYard(layout, open(parcels), color);
  const waiting = yard.lanes.find((lane) => lane.bay === "waiting")!;
  expect(waiting.more).toBe(2);
  expect(yard.trucks).toHaveLength(parcels.length);
  expect(yard.trucks.filter((truck) => truck.slot === null)).toHaveLength(2);
  const slots = yard.trucks
    .filter((truck) => truck.slot !== null)
    .map((truck) => truck.z);
  expect(new Set(slots).size).toBe(ISLES_YARD_PER_LANE);
});

test("a closed warehouse parks no trucks", () => {
  for (const warehouse of [
    { status: "off" },
    { status: "closed", detail: "Sign in to GitHub" },
    { status: "loading" },
  ] as TownWarehouse[]) {
    const yard = islesYard(layout, warehouse, color);
    expect(yard.status).toBe(warehouse.status);
    expect(yard.trucks).toEqual([]);
  }
});

test("the same bays park the same trucks in the same places", () => {
  const parcels = [parcel("ready"), parcel("changes"), parcel("ready")];
  expect(islesYard(layout, open(parcels), color)).toEqual(
    islesYard(layout, open([...parcels]), color),
  );
});
