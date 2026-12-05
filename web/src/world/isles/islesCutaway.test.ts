import { afterAll, expect, test } from "bun:test";
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import type { IslandLayout } from "../spatial/islands";
import {
  applyIslesPose,
  type IslesCameraPose,
  islesPlacePose,
  turnIslesPose,
} from "./islesCamera";
import { IslesCutaway, islesCutaway } from "./islesCutaway";
import {
  civicBuilding,
  type IslandDress,
  islandGeometry,
} from "./islesGeometry";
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

const { scene, layout } = sceneOf([
  {
    name: "home",
    rooms: [["working"], ["idle", "blocked"], ["working"], ["idle"]],
  },
  { name: "far", rooms: [["working"]] },
]);
const home = layout.islands.find((island) => island.home)!;
const beach = islesBeaches(layout, scene.bridges).get(home.key)!;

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

/**
 * The island and its roofs as drawn with `cut`, in world metres, built once
 * per open place and cut: most turn steps share a cut, and the geometry is
 * the same for the same inputs.
 */
const built = new Map<string, Mesh[]>();
function drawn(island: IslandLayout, open: string, cut: readonly string[]) {
  const key = `${island.key}|${open}|${cut.join(",")}`;
  const kept = built.get(key);
  if (kept) return kept;
  const dress: IslandDress = {
    looks: scene.plots,
    beach,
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
    const mesh = new Mesh(geometry, material);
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
function onBuilding(point: Vector3, open: string) {
  if (point.y < ISLES_FLOOR + 0.5) return null;
  for (const plot of home.plots) {
    if (plot.key === open) continue;
    const w = plot.kind === "civic" ? civicBuilding(plot.key).w / 2 : 1.45;
    if (
      Math.abs(point.x - home.x - plot.x) < w &&
      Math.abs(point.z - home.z - plot.z) < 1.45
    )
      return plot.key;
  }
  return null;
}

/** The buildings that cover the open place's floor from `pose`. */
function covering(
  open: IslesInPlaceDrawing,
  pose: IslesCameraPose,
  cut: readonly string[],
) {
  const meshes = drawn(home, open.key, cut);
  const camera = new PerspectiveCamera(50, ASPECT);
  applyIslesPose(camera, pose);
  const from = camera.position.clone();
  const found = new Set<string>();
  const ray = new Raycaster();
  for (const fx of [-0.3, 0, 0.3])
    for (const fz of [-0.3, 0, 0.3]) {
      const to = new Vector3(
        open.at.x + fx * open.size.w,
        open.at.y + 0.3,
        open.at.z + fz * open.size.d,
      );
      const length = to.distanceTo(from);
      ray.set(from, to.clone().sub(from).normalize());
      ray.far = length - 0.3;
      for (const hit of ray.intersectObjects(meshes, false)) {
        const key = onBuilding(hit.point, open.key);
        if (key) found.add(key);
      }
    }
  return [...found].sort();
}

const civic = home.plots
  .filter((plot) => plot.kind === "civic")
  .map((plot) => plot.key);

test("from every turn step round every civic place, no other building covers its floor", () => {
  expect(civic.length).toBeGreaterThanOrEqual(6);
  for (const key of civic) {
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
