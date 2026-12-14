import { expect, test } from "bun:test";
import {
  Color,
  type InstancedMesh,
  Matrix4,
  type Mesh,
  MeshBasicMaterial,
  Vector3,
} from "three";
import { townBusTimeline } from "../spatial/busDrive";
import { townLookFor } from "../spatial/look";
import { islandBridges, layoutIslands } from "../spatial/islands";
import { islesBusRoute, islesStopSign, islesStopSpot, toBus } from "./islesBus";
import { IslesBusMeshes } from "./islesBusMeshes";
import { ISLES_GROUND, islesBeaches } from "./islesPlaces";
import { clock as worldClock } from "../../clock";
import { installAdvanceableClock } from "../../testing/advanceableClock";

/*
 * The bin bus as drawn (task 5.3): parked at the Bus depot while home, out on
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

function drawn(elapsed: number | null, parkedHidden = false) {
  const meshes = new IslesBusMeshes(new MeshBasicMaterial());
  meshes.set({
    parkedHidden,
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
        look: townLookFor("riding"),
        boards: halt,
        walk: null,
        alight: null,
      },
      {
        key: "waiting",
        at: { ...islesStopSpot(far, 1), face: 0 },
        look: townLookFor("waiting"),
        boards: null,
        walk: null,
        alight: null,
      },
    ],
  });
  const driving = meshes.frame();
  const bus = meshes.group.children.find(
    (child) => child.name === "isles-bus",
  )!;
  return { meshes, driving, bus };
}

test("home, the bus is parked at the Bus depot and everyone waits", () => {
  const { meshes, driving, bus } = drawn(null);
  expect(driving).toBe(false);
  expect(bus.visible).toBe(true);
  expect(bus.position.x).toBeCloseTo(route.terminus!.x);
  expect(bus.position.z).toBeCloseTo(route.terminus!.z);
  expect(meshes.waiting).toBe(2);
  meshes.dispose();
});

test("while Apartments stands open the bus parked at its door is not drawn before the lobby; out on a trip it is", () => {
  const parked = drawn(null, true);
  expect(parked.bus.visible).toBe(false);
  // Those waiting still wait at their stops.
  expect(parked.meshes.waiting).toBe(2);
  const out = drawn((halt - 1) * 1000, true);
  expect(out.bus.visible).toBe(true);
  parked.meshes.dispose();
  out.meshes.dispose();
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

test("riders are beans in their agents' looks, never culled by a stale bounding sphere (owner try 6, item 12)", () => {
  const { meshes } = drawn(null);
  const riders = meshes.group.getObjectByName("isles-bus-riders")!;
  const parts = riders.children as InstancedMesh[];
  // Body, legs, arms, head, hair and eyes.
  expect(parts.map((part) => part.name)).toEqual(
    ["body", "legs", "arms", "head", "hair", "eyes"].map(
      (name) => `isles-bus-riders-${name}`,
    ),
  );
  for (const part of parts) expect(part.frustumCulled).toBe(false);
  // Each wears its own look: its shirt on its body, its skin on its head.
  const colour = (mesh: InstancedMesh, index: number) =>
    `#${new Color().fromArray(mesh.instanceColor!.array, index * 3).getHexString()}`;
  const head = parts[3]!;
  expect(head.count).toBe(2);
  expect(colour(head, 0)).toBe(townLookFor("riding").skin.toLowerCase());
  expect(colour(head, 1)).toBe(townLookFor("waiting").skin.toLowerCase());
  expect(colour(parts[0]!, 0)).not.toBe(colour(parts[0]!, 1));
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
  const riders = meshes.group.getObjectByName("isles-bus-riders")!;
  expect(riders.visible).toBe(false);
  for (const part of riders.children) expect(part.visible).toBe(false);
  const shown = drawn(null).meshes.group.getObjectByName("isles-bus-riders")!;
  expect(shown.visible).toBe(true);
  for (const part of shown.children) expect(part.visible).toBe(true);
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

/** Where the riders' mesh draws each one now, in world metres. */
/** Where each rider stands: its bean's feet, under its body (0.54 up, islesBean.ts). */
function ridersAt(meshes: IslesBusMeshes) {
  const mesh = meshes.group.getObjectByName(
    "isles-bus-riders-body",
  ) as InstancedMesh;
  return Array.from({ length: mesh.count }, (_, n) => {
    const matrix = new Matrix4();
    mesh.getMatrixAt(n, matrix);
    return new Vector3(0, -0.54, 0).applyMatrix4(matrix);
  });
}

test("one put in the bin walks from its room's door to its stop, then waits there (owner try 6, item 5)", () => {
  const clock = installAdvanceableClock();
  try {
    const at = { ...islesStopSpot(far, 0), face: 0 };
    const door = { x: at.x - 4, y: ISLES_GROUND, z: at.z };
    const meshes = new IslesBusMeshes(new MeshBasicMaterial());
    const draw = (walkFrom: number) =>
      meshes.set({
        layout,
        terminus: route.terminus,
        timeline,
        elapsed: () => null,
        running: false,
        stops: [],
        riders: [
          {
            key: "new",
            at,
            look: townLookFor("riding"),
            boards: null,
            walk: {
              path: [door, { ...at, y: ISLES_GROUND }],
              begin: walkFrom,
              end: walkFrom + 2000,
            },
            alight: null,
          },
        ],
      });
    const start = worldClock.monotonic();
    draw(start);
    // At its door as it sets off; the stage keeps drawing while it walks.
    expect(meshes.frame()).toBe(true);
    expect(ridersAt(meshes)[0]!.x).toBeCloseTo(door.x, 5);
    clock.advance(1000);
    expect(meshes.frame()).toBe(true);
    expect(ridersAt(meshes)[0]!.x).toBeCloseTo(door.x + 2, 5);
    clock.advance(1500);
    // There, it waits at its stop, and the bus at home draws no more.
    expect(meshes.frame()).toBe(false);
    expect(ridersAt(meshes)[0]!.x).toBeCloseTo(at.x, 5);
    expect(ridersAt(meshes)[0]!.z).toBeCloseTo(at.z, 5);
    meshes.dispose();
  } finally {
    clock.restore();
  }
});

test("back at the depot those riding step off in turn and walk into Apartments (owner try 6, item 7)", () => {
  const door = { x: route.terminus!.x + 3, z: route.terminus!.z + 4 };
  const path = [
    { ...route.terminus!, y: ISLES_GROUND },
    { ...door, y: ISLES_GROUND },
  ];
  const off = timeline.arrive.open;
  const meshes = new IslesBusMeshes(new MeshBasicMaterial());
  let elapsed = 0;
  meshes.set({
    layout,
    terminus: route.terminus,
    timeline,
    elapsed: () => elapsed,
    running: true,
    stops: [],
    riders: [
      {
        key: "riding",
        at: { ...islesStopSpot(far, 0), face: 0 },
        look: townLookFor("riding"),
        boards: halt,
        walk: null,
        alight: { path, off, seconds: 2 },
      },
    ],
  });
  // Aboard on the way home.
  elapsed = (off - 0.1) * 1000;
  meshes.frame();
  expect(meshes.waiting).toBe(0);
  // Off the bus and halfway to the door.
  elapsed = (off + 1) * 1000;
  expect(meshes.frame()).toBe(true);
  const [at] = ridersAt(meshes);
  expect(at!.x).toBeCloseTo((route.terminus!.x + door.x) / 2, 5);
  expect(at!.z).toBeCloseTo((route.terminus!.z + door.z) / 2, 5);
  // In at the door.
  elapsed = (off + 2.5) * 1000;
  meshes.frame();
  expect(meshes.waiting).toBe(0);
  meshes.dispose();
});

test("a new schedule mid-trip eases the bus onto its new way, with no jump (owner try 6, item 14)", () => {
  const clock = installAdvanceableClock();
  try {
    const home = route.stops.get("local")!;
    const other = townBusTimeline(
      route.graph,
      toBus(route.terminus!),
      [
        { key: "local", at: toBus(home.halt) },
        { key: "far", at: toBus(far.halt) },
      ],
      1,
      1,
      60_000,
    );
    const meshes = new IslesBusMeshes(new MeshBasicMaterial());
    const elapsed = (halt - 3) * 1000;
    const draw = (shown: typeof timeline) => {
      meshes.set({
        layout,
        terminus: route.terminus,
        timeline: shown,
        elapsed: () => elapsed,
        running: true,
        stops: [],
        riders: [],
      });
      meshes.frame();
      const bus = meshes.group.children.find(
        (child) => child.name === "isles-bus",
      )!;
      return { x: bus.position.x, z: bus.position.z };
    };
    const before = draw(timeline);
    clock.advance(16);
    // The same moment on the new schedule is elsewhere on the road.
    const target = draw(other);
    expect(Math.hypot(target.x - before.x, target.z - before.z)).toBeLessThan(
      0.01,
    );
    // It gets there over a fraction of a second, not at once.
    const steps: number[] = [];
    let last = target;
    for (let k = 0; k < 400; k++) {
      clock.advance(16);
      const now = draw(other);
      steps.push(Math.hypot(now.x - last.x, now.z - last.z));
      last = now;
    }
    const fresh = new IslesBusMeshes(new MeshBasicMaterial());
    fresh.set({
      layout,
      terminus: route.terminus,
      timeline: other,
      elapsed: () => elapsed,
      running: true,
      stops: [],
      riders: [],
    });
    fresh.frame();
    const truth = fresh.group.children.find(
      (child) => child.name === "isles-bus",
    )!.position;
    expect(Math.hypot(truth.x - before.x, truth.z - before.z)).toBeGreaterThan(
      0.5,
    );
    expect(Math.hypot(last.x - truth.x, last.z - truth.z)).toBeLessThan(0.01);
    // No frame takes more than a twentieth of the way, and each takes less
    // than the one before: it eases in.
    const way = Math.hypot(truth.x - before.x, truth.z - before.z);
    expect(Math.max(...steps)).toBeLessThan(way / 20);
    for (let k = 1; k < 30; k++)
      expect(steps[k]!).toBeLessThanOrEqual(steps[k - 1]! + 1e-9);
    meshes.dispose();
    fresh.dispose();
  } finally {
    clock.restore();
  }
});
