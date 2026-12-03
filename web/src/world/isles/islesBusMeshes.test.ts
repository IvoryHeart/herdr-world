import { expect, test } from "bun:test";
import { MeshBasicMaterial } from "three";
import { townBusTimeline } from "../spatial/busDrive";
import { islandBridges, layoutIslands } from "../spatial/islands";
import { islesBusRoute, islesStopSpot, toBus } from "./islesBus";
import { IslesBusMeshes } from "./islesBusMeshes";
import { islesBeaches } from "./islesPlaces";

/*
 * The bin bus as drawn (task 5.3): parked by Apartments while home, out on
 * the published trip's timeline while it runs, and those riding leave their
 * stop when the bus halts there for them; those only waiting stay.
 */

const layout = layoutIslands([
  {
    key: "local",
    label: "Local",
    local: true,
    rooms: [{ key: "r0", desks: 2 }],
  },
  { key: "far", label: "Far", local: false, rooms: [{ key: "r1", desks: 2 }] },
]);
const bridges = islandBridges(layout);
const route = islesBusRoute(layout, bridges, islesBeaches(layout, bridges));
const far = route.stops.get("far")!;
const timeline = townBusTimeline(
  route.graph,
  toBus(route.terminus!),
  [{ key: "far", at: toBus(far.halt) }],
  1,
  1,
  60_000,
);
const halt = timeline.halts.get("far")!.at;

function drawn(elapsed: number | null) {
  const meshes = new IslesBusMeshes(new MeshBasicMaterial());
  meshes.set({
    layout,
    terminus: route.terminus,
    timeline,
    elapsed: () => elapsed,
    running: elapsed !== null,
    riders: [
      {
        key: "riding",
        at: { ...islesStopSpot(far, 0), face: 0 },
        color: "#c33",
        boards: halt,
      },
      {
        key: "waiting",
        at: { ...islesStopSpot(far, 1), face: 0 },
        color: "#33c",
        boards: null,
      },
    ],
  });
  const driving = meshes.frame();
  const bus = meshes.group.children.find(
    (child) => child.name === "isles-bus",
  )!;
  return { meshes, driving, bus };
}

test("home, the bus is parked by Apartments and everyone waits", () => {
  const { meshes, driving, bus } = drawn(null);
  expect(driving).toBe(false);
  expect(bus.visible).toBe(true);
  expect(bus.position.x).toBeCloseTo(route.terminus!.x);
  expect(bus.position.z).toBeCloseTo(route.terminus!.z);
  expect(meshes.waiting).toBe(2);
  meshes.dispose();
});

test("out on its trip it drives, and halts at the stop for those riding", () => {
  const before = drawn((halt - 1) * 1000);
  expect(before.driving).toBe(true);
  expect(before.meshes.waiting).toBe(2);
  const there = drawn((halt + 0.5) * 1000);
  expect(there.bus.position.x).toBeCloseTo(far.halt.x, 1);
  expect(there.bus.position.z).toBeCloseTo(far.halt.z, 1);
  // The rider has boarded; the one only waiting is still at the stop.
  expect(there.meshes.waiting).toBe(1);
  before.meshes.dispose();
  there.meshes.dispose();
});

test("with no home island there is no bus", () => {
  const meshes = new IslesBusMeshes(new MeshBasicMaterial());
  meshes.set({
    layout,
    terminus: null,
    timeline: null,
    elapsed: () => null,
    running: false,
    riders: [],
  });
  expect(meshes.frame()).toBe(false);
  expect(
    meshes.group.children.find((child) => child.name === "isles-bus")!.visible,
  ).toBe(false);
  meshes.dispose();
});

test("riders are never culled by a stale bounding sphere", () => {
  const { meshes } = drawn(null);
  const riders = meshes.group.children.find(
    (child) => child.name === "isles-bus-riders",
  )!;
  expect(riders.frustumCulled).toBe(false);
  meshes.dispose();
});

test("with no one waiting, the riders' mesh is hidden, so no shader is built for it", () => {
  const meshes = new IslesBusMeshes(new MeshBasicMaterial());
  meshes.set({
    layout,
    terminus: route.terminus,
    timeline: null,
    elapsed: () => null,
    running: false,
    riders: [],
  });
  meshes.frame();
  const riders = meshes.group.children.find(
    (child) => child.name === "isles-bus-riders",
  )!;
  expect(riders.visible).toBe(false);
  expect(
    drawn(null).meshes.group.children.find(
      (c) => c.name === "isles-bus-riders",
    )!.visible,
  ).toBe(true);
  meshes.dispose();
});
