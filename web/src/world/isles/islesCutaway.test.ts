import { afterAll, expect, test } from "bun:test";
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Ray,
  Raycaster,
  Vector3,
} from "three";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import type { IslandLayout } from "../spatial/islands";
import { roomShift, roomShiftOn } from "../spatial/makeRoom";
import { islesCampusBase } from "./islesCampus";
import {
  applyIslesPose,
  type IslesCameraPose,
  islesCampusPose,
  islesPlacePose,
  turnIslesPose,
} from "./islesCamera";
import {
  IslesCutaway,
  islesCutaway,
  islesEye,
  islesPlotBox,
} from "./islesCutaway";
import {
  civicBuilding,
  type IslandDress,
  islandGeometry,
} from "./islesGeometry";
import { islesObservatoryPlace } from "./islesObservatory";
import type { IslesInPlaceDrawing } from "./islesInPlaceMeshes";
import { ISLES_FLOOR, islesBeaches } from "./islesPlaces";
import { PerspectiveCamera } from "three";

/*
 * The cutaway (world-view design D7): while a place is open, turning the
 * camera never lets another building cover it. Judged against the island's
 * real merged geometry, not the cutaway's own boxes: from every turn step
 * (π/8, the turn buttons' and Q/E's) round each civic place, no sight line
 * from the camera to the place's floor meets another building's wall or
 * roof. Without the cut, the same walk finds buildings in the way.
 */

const TURN = Math.PI / 8;
const ASPECT = 1440 / 900;

/** A town to open places in: its scene, its home island and beach. */
function townOf(name: string, rooms: string[][]) {
  const { scene, layout } = sceneOf([
    { name: "home", rooms },
    { name: "far", rooms: [["working"]] },
  ]);
  const home = layout.islands.find((island) => island.home)!;
  const beach = islesBeaches(layout, scene.bridges).get(home.key)!;
  return { name, scene, layout, home, beach };
}
type Town = ReturnType<typeof townOf>;
const small = townOf("small", [
  ["working"],
  ["idle", "blocked"],
  ["working"],
  ["idle"],
]);
const { layout, home } = small;
// Sixteen rooms, the one beside the Observatory an office of 14 desks, as on a
// busy host (port-69, X28).
const busy = townOf("busy", [
  ["working"],
  ["idle", "blocked"],
  ["working"],
  ["idle"],
  ...Array.from({ length: 12 }, (_, i) =>
    i === 7 ? Array.from({ length: 14 }, () => "working") : ["idle"],
  ),
]);

/** The drawing a civic place opens with: where useIslesPlaces stands it. */
function opened(key: string): IslesInPlaceDrawing {
  const plot = home.plots.find((one) => one.key === key)!;
  const b = civicBuilding(key);
  return {
    key,
    at: { x: home.x + plot.x, y: b.y, z: home.z + plot.z + b.dz },
    size: { w: b.w, h: b.h, d: b.d },
    rise: 0,
    walls: 0xffffff,
    facts: "",
    inside: [],
    upper: [],
  };
}

function poseFor(open: IslesInPlaceDrawing): IslesCameraPose {
  return islesPlacePose(
    { ...open.at, w: open.size.w, h: open.size.h },
    ASPECT,
    0,
  );
}

/** The ground `onBuilding` counts as a plot's building, on its island. */
const halfOf = (plot: IslandLayout["plots"][number]) => ({
  w: plot.kind === "civic" ? civicBuilding(plot.key).w / 2 : 1.45,
  d: 1.45,
});

/**
 * The triangles a hit could count on: those reaching over some plot's
 * building, above its floor. The rest (ground, roads, trees, beach) are most
 * of the island, and `onBuilding` drops every hit on them.
 */
function nearBuildings(town: Town, geometry: BufferGeometry) {
  const at = geometry.getAttribute("position");
  const order = geometry.getIndex();
  const count = order?.count ?? at.count;
  const kept: number[] = [];
  const plots = town.home.plots.map((plot) => ({
    ...plot,
    half: halfOf(plot),
  }));
  for (let n = 0; n < count; n += 3) {
    const corners = [n, n + 1, n + 2].map((k) => order?.getX(k) ?? k);
    const xs = corners.map((k) => at.getX(k));
    const zs = corners.map((k) => at.getZ(k));
    if (Math.max(...corners.map((k) => at.getY(k))) < ISLES_FLOOR + 0.5)
      continue;
    const [x0, x1, z0, z1] = [
      Math.min(...xs),
      Math.max(...xs),
      Math.min(...zs),
      Math.max(...zs),
    ];
    if (
      plots.some(
        ({ x, z, half }) =>
          x1 > x - half.w - 0.01 &&
          x0 < x + half.w + 0.01 &&
          z1 > z - half.d - 0.01 &&
          z0 < z + half.d + 0.01,
      )
    )
      for (const k of corners) kept.push(at.getX(k), at.getY(k), at.getZ(k));
  }
  return new BufferGeometry().setAttribute(
    "position",
    new Float32BufferAttribute(kept, 3),
  );
}

/**
 * The island and its roofs as drawn with `cut`, in world metres, built once
 * per open place and cut: most turn steps share a cut, and the geometry is
 * the same for the same inputs.
 */
const built = new Map<string, Mesh[]>();
function drawn(town: Town, open: string, cut: readonly string[]) {
  const island: IslandLayout = town.home;
  const key = `${town.name}|${open}|${cut.join(",")}`;
  const kept = built.get(key);
  if (kept) return kept;
  const dress: IslandDress = {
    looks: town.scene.plots,
    beach: town.beach,
    lounge: 0,
    grey: false,
    rooms: true,
    open,
    cut,
  };
  const material = new MeshBasicMaterial();
  const { lit, roof } = islandGeometry(island, dress);
  const meshes = [lit, roof].flatMap((geometry) => {
    if (!geometry) return [];
    const mesh = new Mesh(nearBuildings(town, geometry), material);
    geometry.dispose();
    mesh.position.set(island.x, 0, island.z);
    mesh.updateMatrixWorld();
    return [mesh];
  });
  built.set(key, meshes);
  return meshes;
}
afterAll(() => {
  for (const meshes of built.values())
    for (const mesh of meshes) mesh.geometry.dispose();
  built.clear();
});

/** Whether `point` is on another plot's building, above its floor. */
function onBuilding(town: Town, point: Vector3, open: string) {
  const home = town.home;
  if (point.y < ISLES_FLOOR + 0.5) return null;
  for (const plot of home.plots) {
    if (plot.key === open) continue;
    const { w, d } = halfOf(plot);
    if (
      Math.abs(point.x - home.x - plot.x) < w &&
      Math.abs(point.z - home.z - plot.z) < d
    )
      return plot.key;
  }
  return null;
}

/** The open place's floor, as sight lines end on it. */
function floorOf(open: IslesInPlaceDrawing) {
  return [-0.3, 0, 0.3].flatMap((fx) =>
    [-0.3, 0, 0.3].map(
      (fz) =>
        new Vector3(
          open.at.x + fx * open.size.w,
          open.at.y + 0.3,
          open.at.z + fz * open.size.d,
        ),
    ),
  );
}

/** The buildings that cover `points` (the open place's floor) from `pose`. */
function covering(
  open: IslesInPlaceDrawing,
  pose: IslesCameraPose,
  cut: readonly string[],
  points = floorOf(open),
  town: Town = small,
) {
  const meshes = drawn(town, open.key, cut);
  const camera = new PerspectiveCamera(50, ASPECT);
  applyIslesPose(camera, pose);
  const from = camera.position.clone();
  const found = new Set<string>();
  const ray = new Raycaster();
  for (const to of points) {
    const length = to.distanceTo(from);
    ray.set(from, to.clone().sub(from).normalize());
    ray.far = length - 0.3;
    for (const hit of ray.intersectObjects(meshes, false)) {
      const key = onBuilding(town, hit.point, open.key);
      if (key) found.add(key);
    }
  }
  return [...found].sort();
}

const civic = home.plots
  .filter((plot) => plot.kind === "civic")
  .map((plot) => plot.key);

test("the town has its civic places to walk round", () => {
  expect(civic.length).toBeGreaterThanOrEqual(6);
});

// A case each: the island is built anew for every place and what it cuts.
for (const key of civic)
  test(`from every turn step round the civic place ${key}, no other building covers its floor`, () => {
    const open = opened(key);
    for (let step = 0; step < 16; step++) {
      const pose = turnIslesPose(poseFor(open), step * TURN);
      const cut = islesCutaway(home, open, pose);
      expect(cut).not.toContain(key);
      expect({ key, step, covering: covering(open, pose, cut) }).toEqual({
        key,
        step,
        covering: [],
      });
    }
  });

test("without the cut, the same walk finds buildings in the way", () => {
  let covered = 0;
  for (const key of civic) {
    const open = opened(key);
    for (let step = 0; step < 16; step++) {
      const pose = turnIslesPose(poseFor(open), step * TURN);
      if (covering(open, pose, []).length) covered++;
    }
  }
  expect(covered).toBeGreaterThan(0);
});

test("the sky chart, opened on the ground, stays in sight across its day row and switches from its own frame and every turn: its neighbours made room (port-69, X28)", () => {
  const plot = busy.home.plots.find((one) => one.key === "observatory")!;
  const until = 1_800_000_000_000;
  const place = islesObservatoryPlace(
    {
      status: "ready",
      gauges: [],
      agents: new Map(),
      runs: [],
      window: { from: until - 7 * 86_400_000, until },
      tokens: null,
      atOnce: null,
      now: until,
    },
    islesCampusBase(busy.home, plot),
    false,
  );
  const { opening } = place.campus;
  const seen = place.labels!(2, null).filter((label) =>
    /^(day:|stars-board)/.test(label.id),
  );
  expect(seen.length).toBeGreaterThan(4);
  const row = seen.map(({ rect }) => {
    const by = roomShift(rect.x, rect.z, [opening]);
    return new Vector3(rect.x + by.x, rect.y, rect.z + by.z);
  });
  const at = place.ground(2, null);
  const frame = islesCampusPose(
    { ...at, x: opening.base.x + at.x, z: opening.base.z + at.z },
    { w: 1440, h: 900 },
  );
  // Every other building, where it stands once it made room.
  const boxes = busy.home.plots
    .filter((one) => one !== plot)
    .map((one) => {
      const by = roomShiftOn(
        busy.home,
        { x: busy.home.x + one.x, z: busy.home.z + one.z },
        [opening],
      );
      const box = islesPlotBox(busy.home, one);
      return box.translate(new Vector3(by.x, 0, by.z));
    });
  expect(boxes.length).toBeGreaterThan(16);
  const crossed = (step: number, moved: typeof boxes) => {
    const from = islesEye(turnIslesPose(frame, step * TURN));
    return row.some((to) => {
      const length = to.distanceTo(from);
      const ray = new Ray(from, to.clone().sub(from).normalize());
      return moved.some((box) => {
        const hit = ray.intersectBox(box, new Vector3());
        return hit !== null && hit.distanceTo(from) < length;
      });
    });
  };
  for (let step = 0; step < 16; step++)
    expect({ step, covered: crossed(step, boxes) }).toEqual({
      step,
      covered: false,
    });
  // Had they not made room, some would stand on it.
  const stayed = busy.home.plots
    .filter((one) => one !== plot)
    .map((one) => islesPlotBox(busy.home, one));
  expect(
    Array.from({ length: 16 }, (_, step) => crossed(step, stayed)),
  ).toContain(true);
});

test("the box a sight line is judged by holds the whole building, roof and chimneys", () => {
  for (const plot of busy.home.plots.filter((one) => one.kind !== "civic")) {
    const { max } = islesPlotBox(busy.home, plot);
    const alone: IslandLayout = { ...busy.home, plots: [plot] };
    const { lit, roof } = islandGeometry(alone, {
      looks: busy.scene.plots,
      beach: busy.beach,
      lounge: 0,
      grey: false,
      rooms: true,
      open: null,
      cut: [],
    });
    let top = 0;
    for (const geometry of [lit, roof]) {
      const at = geometry?.getAttribute("position");
      for (let i = 0; at && i < at.count; i++)
        if (
          Math.abs(at.getX(i) - plot.x) < 0.8 &&
          Math.abs(at.getZ(i) - plot.z) < 0.8
        )
          top = Math.max(top, at.getY(i));
      geometry?.dispose();
    }
    expect(top).toBeLessThanOrEqual(max.y + 0.05);
  }
});

test("the cut is only what covers: no place open cuts nothing, and the overview cuts little", () => {
  const open = opened("warehouse");
  expect(islesCutaway(home, null, poseFor(open))).toEqual([]);
  expect(islesCutaway(undefined, open, poseFor(open))).toEqual([]);
  // Straight down over the place, nothing stands between.
  const above = { ...poseFor(open), elevation: Math.PI / 2 - 0.01 };
  expect(islesCutaway(home, open, above)).toEqual([]);
});

test("the stage's cutaway reports a change only when the cut plots change", () => {
  const cutaway = new IslesCutaway();
  const open = opened("warehouse");
  const turned = Array.from({ length: 16 }, (_, step) =>
    turnIslesPose(poseFor(open), step * TURN),
  ).find((pose) => islesCutaway(home, open, pose).length > 0)!;
  expect(turned).toBeDefined();
  expect(cutaway.judge(layout, open, turned)).toBe(true);
  expect(cutaway.judge(layout, open, turned)).toBe(false);
  expect(cutaway.judge(layout, null, turned)).toBe(true);
  expect(cutaway.keys).toEqual([]);
});
