import { expect, test } from "bun:test";
import { type Mesh, MeshBasicMaterial } from "three";
import type { PullRequestBay } from "../../../../shared/worldSources";
import type {
  TownWarehouse,
  TownWarehouseParcel,
} from "../places/warehouse/model";
import { layoutIslands } from "../spatial/islands";
import { IslesDelivery } from "./islesDelivery";
import { islesHarbour } from "./islesHarbour";
import { shipyardLane } from "./islesHarbour.fixture";
import { islesYard } from "./islesYard";

/*
 * The yard's trucks move only for a reason (world-view design D6): a bay
 * change drives a truck to its new lane, a merge drives it to its pier, a
 * closed pull request fades, and calm moves nothing.
 */

const layout = layoutIslands([
  {
    key: "local",
    label: "Local",
    local: true,
    rooms: [{ key: "a", desks: 2 }],
  },
]);
const REPO = "example-org/project-1";

function parcel(
  number: number,
  bay: PullRequestBay,
  extra: Partial<TownWarehouseParcel> = {},
): TownWarehouseParcel {
  return {
    key: `github:${REPO}#${number}`,
    number,
    title: `Change ${number}`,
    repo: REPO,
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

const warehouse = (parcels: TownWarehouseParcel[]): TownWarehouse => ({
  status: "open",
  parcels,
  counts: { ready: 0, failing: 0, waiting: 0, unknown: 0, draft: 0 },
  stale: false,
});

/** The drawing for `parcels`, with project-1's pier holding `waiting` merged changes. */
function drawing(parcels: TownWarehouseParcel[], waiting = 0, beacon = "pass") {
  return {
    layout,
    yard: islesYard(layout, warehouse(parcels), () => "#4f7cc9"),
    harbour: islesHarbour(layout, [shipyardLane(1, beacon, waiting)]),
  };
}

const delivery = () =>
  new IslesDelivery(new MeshBasicMaterial(), new MeshBasicMaterial());
const KEY = `github:${REPO}#100`;
const slotOf = (parcels: TownWarehouseParcel[]) => {
  const truck = drawing(parcels).yard.trucks.find((one) => one.key === KEY)!;
  return { x: truck.x, z: truck.z };
};

test("a new truck parks in its lane at once", () => {
  const stage = delivery();
  const parcels = [parcel(100, "waiting")];
  stage.set(drawing(parcels), 0, false);
  expect(stage.frame(0, 0, true)).toBe(false);
  expect(stage.truckAt(KEY, 0)).toEqual(slotOf(parcels));
  expect(stage.truckCount).toBe(1);
});

test("a bay change drives the truck to its new lane; calm moves it at once", () => {
  for (const calm of [false, true]) {
    const stage = delivery();
    const before = [parcel(100, "waiting")];
    const after = [parcel(100, "ready")];
    stage.set(drawing(before), 0, false);
    stage.set(drawing(after), 1000, calm);
    const from = slotOf(before);
    const to = slotOf(after);
    expect(from).not.toEqual(to);
    if (calm) {
      expect(stage.frame(1000, 0, false)).toBe(false);
      expect(stage.truckAt(KEY, 1000)).toEqual(to);
      continue;
    }
    // Still where it was, then on the way, then there.
    expect(stage.truckAt(KEY, 1000)).toEqual(from);
    expect(stage.frame(1300, 0, true)).toBe(true);
    const mid = stage.truckAt(KEY, 1300)!;
    expect(mid).not.toEqual(from);
    expect(mid).not.toEqual(to);
    expect(stage.frame(5000, 0, true)).toBe(false);
    expect(stage.truckAt(KEY, 5000)).toEqual(to);
  }
});

test("an unchanged bay never moves a truck", () => {
  const stage = delivery();
  const parcels = [parcel(100, "waiting")];
  stage.set(drawing(parcels), 0, false);
  stage.set(drawing([...parcels]), 500, false);
  expect(stage.frame(600, 0, true)).toBe(false);
  expect(stage.truckAt(KEY, 600)).toEqual(slotOf(parcels));
});

test("activity in a lane moves no truck: only `updatedAt` changes", () => {
  const stage = delivery();
  const before = [100, 101, 102, 103, 104].map((n) =>
    parcel(n, "waiting", { updatedAt: n, createdAt: n }),
  );
  // #103, folded, gets a push: newest now, first on the Warehouse floor.
  // Both in the Warehouse floor's order, newest update first.
  const after = before
    .map((one) => (one.number === 103 ? { ...one, updatedAt: 999 } : one))
    .sort((x, y) => y.updatedAt - x.updatedAt);
  before.reverse();
  const slots = (parcels: TownWarehouseParcel[]) =>
    drawing(parcels)
      .yard.trucks.filter((truck) => truck.slot !== null)
      .map((truck) => [truck.key, truck.x, truck.z]);
  expect(slots(after)).toEqual(slots(before));
  stage.set(drawing(before), 0, false);
  stage.set(drawing(after), 500, false);
  expect(stage.frame(600, 0, true)).toBe(false);
  for (const truck of drawing(before).yard.trucks)
    expect(stage.truckAt(truck.key, 600)).toEqual(
      truck.slot === null ? null : { x: truck.x, z: truck.z },
    );
});

test("a truck folded into its lane's +N fades where it stands", () => {
  const stage = delivery();
  const older = (n: number) => parcel(n, "waiting", { createdAt: n });
  const three = [older(100), older(101), older(102)];
  stage.set(drawing(three), 0, false);
  const last = drawing(three).yard.trucks.find((truck) => truck.slot === 2)!;
  // An older one joins the lane: #102 is pushed past the third slot.
  stage.set(drawing([older(99), ...three]), 1000, false);
  expect(stage.frame(1200, 0, true)).toBe(true);
  expect(stage.truckAt(last.key, 1200)).toEqual({ x: last.x, z: last.z });
  expect(stage.frame(5000, 0, true)).toBe(false);
  expect(stage.truckAt(last.key, 5000)).toBeNull();
});

test("a merged truck drives to its pier and becomes a plank there", () => {
  const stage = delivery();
  const parcels = [parcel(100, "ready")];
  stage.set(drawing(parcels), 0, false);
  // Merged: gone from the yard, and #100 is the pier's waiting change.
  const merged = drawing([], 1);
  expect(merged.harbour!.piers[0]!.waiting).toEqual([`${REPO}#100`]);
  stage.set(merged, 1000, false);
  expect(stage.frame(2000, 0, true)).toBe(true);
  const driving = stage.truckAt(KEY, 2000)!;
  expect(driving).not.toEqual(slotOf(parcels));
  expect(stage.frame(60_000, 0, true)).toBe(false);
  expect(stage.truckAt(KEY, 60_000)).toBeNull();
  expect(stage.truckCount).toBe(0);
});

test("a closed pull request's truck fades where it stands; calm removes it at once", () => {
  for (const calm of [false, true]) {
    const stage = delivery();
    const parcels = [parcel(100, "waiting")];
    stage.set(drawing(parcels), 0, false);
    stage.set(drawing([]), 1000, calm);
    if (calm) {
      stage.frame(1000, 0, false);
      expect(stage.truckAt(KEY, 1000)).toBeNull();
      continue;
    }
    expect(stage.frame(1200, 0, true)).toBe(true);
    expect(stage.truckAt(KEY, 1200)).toEqual(slotOf(parcels));
    expect(stage.frame(5000, 0, true)).toBe(false);
    expect(stage.truckAt(KEY, 5000)).toBeNull();
  }
});

test("a folded truck (past its lane's slots) is not drawn", () => {
  const stage = delivery();
  const parcels = Array.from({ length: 5 }, (_, n) =>
    parcel(100 + n, "waiting"),
  );
  const yard = drawing(parcels).yard;
  stage.set(drawing(parcels), 0, false);
  const folded = yard.trucks.filter((truck) => truck.slot === null);
  expect(folded.length).toBeGreaterThan(0);
  expect(stage.truckCount).toBe(yard.trucks.length - folded.length);
  for (const truck of folded) expect(stage.truckAt(truck.key, 0)).toBeNull();
});

test("a failing lighthouse flashes while ambient motion runs and stays lit under calm", () => {
  const stage = delivery();
  stage.set(drawing([], 0, "fail"), 0, false);
  const flash = stage.group.getObjectByName("isles-delivery-flash")!;
  const seen = new Set<boolean>();
  for (let t = 0; t < 2; t += 0.25) {
    stage.frame(0, t, true);
    seen.add(flash.visible);
  }
  expect([...seen].sort()).toEqual([false, true]);
  for (let t = 0; t < 2; t += 0.25) {
    stage.frame(0, t, false);
    expect(flash.visible).toBe(true);
  }
  // A passing lighthouse has nothing to flash.
  const passing = delivery();
  passing.set(drawing([], 0, "pass"), 0, false);
  passing.frame(0, 0.1, true);
  expect(passing.group.getObjectByName("isles-delivery-flash")!.visible).toBe(
    false,
  );
});

test("trucks are never culled by a stale bounding sphere, however many there are", () => {
  const stage = delivery();
  stage.set(
    drawing(Array.from({ length: 40 }, (_, n) => parcel(200 + n, "waiting"))),
    0,
    false,
  );
  stage.frame(0, 0, true);
  const meshes = stage.group.children.filter(
    (child) =>
      child.name === "isles-trucks" || child.name === "isles-truck-cabs",
  );
  expect(meshes.length).toBe(2);
  for (const mesh of meshes) expect(mesh.frustumCulled).toBe(false);
});

test("with no trucks, their meshes are hidden, so no shader is built for them", () => {
  const stage = delivery();
  stage.set(drawing([]), 0, false);
  stage.frame(0, 0, true);
  const meshes = stage.group.children.filter(
    (child) =>
      child.name === "isles-trucks" || child.name === "isles-truck-cabs",
  );
  for (const mesh of meshes) expect(mesh.visible).toBe(false);
  stage.set(drawing([parcel(100, "waiting")]), 0, false);
  stage.frame(0, 0, true);
  for (const mesh of meshes) expect(mesh.visible).toBe(true);
});

test("a walked pier stands alone: its neighbours, their boats and lamps go until it is left", () => {
  const stage = delivery();
  const three = {
    layout,
    yard: islesYard(layout, warehouse([]), () => "#4f7cc9"),
    harbour: islesHarbour(layout, [
      shipyardLane(1, "pass", 0),
      shipyardLane(2, "pass", 0),
      shipyardLane(3, "pass", 0),
    ]),
  };
  const pier = three.harbour!.piers[1]!;
  const vertices = () =>
    (
      stage.group.children.find(
        (one) => one.name === "isles-delivery",
      ) as unknown as {
        geometry: { attributes: { position: { count: number } } };
      }
    ).geometry.attributes.position.count;
  const lamps = () =>
    (
      stage.group.getObjectByName("isles-delivery-lamps") as unknown as {
        geometry: { attributes: { position?: { count: number } } };
      }
    ).geometry.attributes.position?.count ?? 0;
  stage.set(three, 0, false);
  const all = { vertices: vertices(), lamps: lamps() };
  stage.walk(pier.repo);
  const alone = { vertices: vertices(), lamps: lamps() };
  expect(alone.vertices).toBeLessThan(all.vertices);
  expect(alone.lamps * 3).toBe(all.lamps);
  // A new drawing keeps the walked pier alone; leaving it brings all back.
  stage.set(three, 1, false);
  expect(vertices()).toBe(alone.vertices);
  stage.walk(null);
  expect({ vertices: vertices(), lamps: lamps() }).toEqual(all);
});

test("an open Warehouse hides the whole yard, its lanes with its trucks, and the harbour stays", () => {
  const stage = delivery();
  const open = drawing([parcel(100, "waiting")]);
  const vertices = () => {
    const mesh = stage.group.children.find(
      (one) => one.name === "isles-delivery",
    ) as Mesh;
    return mesh.geometry.getAttribute("position").count;
  };
  stage.set({ ...open, yard: { ...open.yard, lanes: [] } }, 0, false);
  const harbour = vertices();
  stage.set(open, 0, false);
  stage.frame(0, 0, true);
  const all = vertices();
  expect(harbour).toBeGreaterThan(0);
  expect(all).toBeGreaterThan(harbour);
  const trucks = stage.group.getObjectByName("isles-trucks")!;
  expect(trucks.visible).toBe(true);
  stage.showTrucks(false);
  stage.frame(1, 0, true);
  expect(vertices()).toBe(harbour);
  expect(trucks.visible).toBe(false);
  // A pull request that moves while it is open brings nothing back.
  stage.set(drawing([parcel(100, "ready")]), 2, false);
  stage.frame(3, 0, true);
  expect(vertices()).toBe(harbour);
  expect(trucks.visible).toBe(false);
  stage.showTrucks(true);
  stage.frame(4, 0, true);
  expect(vertices()).toBe(all);
  expect(trucks.visible).toBe(true);
});
