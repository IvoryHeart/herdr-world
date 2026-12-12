import { expect, test } from "bun:test";
import { Color, type Mesh, MeshBasicMaterial } from "three";
import { townBusTimeline } from "../spatial/busDrive";
import { islandBridges, layoutIslands } from "../spatial/islands";
import { islesBusRoute, islesStopSign, islesStopSpot, toBus } from "./islesBus";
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
    stops: [],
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
    stops: [],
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
    stops: [],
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

test("every shown island's stop has a sign at the head of its line, rebuilt only when the stops change (owner try 4, step 8)", () => {
  const meshes = new IslesBusMeshes(new MeshBasicMaterial());
  const signs = [...route.stops.values()].map(islesStopSign);
  const set = (stops: typeof signs) =>
    meshes.set({
      layout,
      terminus: route.terminus,
      timeline: null,
      elapsed: () => null,
      running: false,
      stops,
      riders: [],
    });
  set(signs);
  expect(meshes.signsShown).toBe(route.stops.size);
  const mesh = () =>
    meshes.group.children.find((child) => child.name === "isles-bus-stops");
  const first = mesh();
  expect(first).toBeDefined();
  // The sign stands beside the gate, before the first of those waiting.
  for (const stop of route.stops.values()) {
    const sign = islesStopSign(stop);
    const halt = Math.hypot(sign.x - stop.halt.x, sign.z - stop.halt.z);
    const first = islesStopSpot(stop, 0);
    expect(halt).toBeLessThan(
      Math.hypot(first.x - stop.halt.x, first.z - stop.halt.z),
    );
  }
  set(signs.map((sign) => ({ ...sign })));
  expect(mesh()).toBe(first);
  set(signs.slice(0, 1));
  expect(meshes.signsShown).toBe(1);
  expect(mesh()).not.toBe(first);
  set([]);
  expect(mesh()).toBeUndefined();
  meshes.dispose();
});

test("the bus is the prototype's red double-decker at half scale, its front ahead: two decks of windows down each side (owner try 5, item 10)", () => {
  const { bus } = drawn(null);
  const geometry = (bus as Mesh).geometry;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  // 4.4 by 1.5 metres at half scale, its roof as high as two decks.
  expect(box.max.x - box.min.x).toBeCloseTo(2.21, 1);
  expect(box.max.z - box.min.z).toBeCloseTo(0.77, 1);
  expect(box.max.y).toBeGreaterThan(1.2);
  // Town's bus red, and windows down each side on both decks.
  const colours = geometry.getAttribute("color")!;
  const positions = geometry.getAttribute("position")!;
  const red = new Color(0xd4252b);
  const glass = new Color(0x2e3d4a);
  const near = (index: number, colour: Color) =>
    Math.abs(colours.getX(index) - colour.r) < 0.02 &&
    Math.abs(colours.getY(index) - colour.g) < 0.02 &&
    Math.abs(colours.getZ(index) - colour.b) < 0.02;
  let reds = 0;
  const panes = new Set<string>();
  for (let index = 0; index < colours.count; index++) {
    if (near(index, red)) reds++;
    if (near(index, glass) && Math.abs(positions.getZ(index)) > 0.3)
      panes.add(
        `${Math.sign(positions.getZ(index))}:${positions.getY(index) > 0.75 ? "upper" : "lower"}`,
      );
  }
  expect(reds).toBeGreaterThan(0);
  expect([...panes].sort()).toEqual([
    "-1:lower",
    "-1:upper",
    "1:lower",
    "1:upper",
  ]);
  bus.parent?.removeFromParent();
});
