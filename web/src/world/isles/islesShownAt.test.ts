import { afterEach, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import {
  type InstancedMesh,
  Matrix4,
  type Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
} from "three";
import { shipyardLane } from "./islesHarbour.fixture";
import type { TownWarehouse } from "../places/warehouse/model";
import { setMakeRoom } from "../spatial/play/shownAt";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import { IslesActors, islesDeskLights, placeFigures } from "./islesActors";
import { IslesBridgeMeshes } from "./islesBridges";
import { IslesBusMeshes } from "./islesBusMeshes";
import { islesPlacePose, islesWorldPose, turnIslesPose } from "./islesCamera";
import { islesCutaway } from "./islesCutaway";
import { IslesDelivery } from "./islesDelivery";
import { civicBuilding } from "./islesGeometry";
import { createIslesHalos } from "./islesHalos";
import { islesHarbour } from "./islesHarbour";
import { IslesHoverMark } from "./islesHoverMark";
import { IslesInPlaceMeshes } from "./islesInPlaceMeshes";
import { IslesLensMeshes } from "./islesLens";
import { islesMinimap } from "./islesMinimapDrawing";
import { islesBeaches, islesRoads } from "./islesPlaces";
import { islesBuildings, islesShapePick } from "./islesSight";
import { IslesStageCamera } from "./islesStageCamera";
import { islesTargets } from "./islesTargets";
import { islesYard } from "./islesYard";

/*
 * Everything drawn or pressed asks spatial/play/shownAt.ts where its spot of
 * the layout is drawn, once: with a rule that moves the whole world, each
 * thing moves by exactly that. One that skipped it would stand still; one
 * that asked twice would move twice as far.
 */

const MOVE = { x: 100, z: 40 };
const moved = () =>
  setMakeRoom(({ x, z }) => ({ x: x + MOVE.x, z: z + MOVE.z }));

afterEach(() => setMakeRoom(null));

const { scene, office, layout } = sceneOf([
  { name: "local", rooms: [["working", "blocked"], ["idle"]] },
  { name: "far", rooms: [["working", "blocked"]] },
]);
const beaches = islesBeaches(layout, scene.bridges);
const figures = placeFigures(
  scene.agents,
  new Map(layout.islands.map((island) => [island.key, island])),
  beaches,
  scene.plots,
);
const targets = islesTargets({
  layout,
  scene,
  office,
  beaches,
  figures,
  shown: () => true,
});
const flat = () => new MeshBasicMaterial();

/** The middle of everything `object` draws, mesh by mesh, in world metres. */
function spots(object: Object3D) {
  object.updateMatrixWorld(true);
  const out: { name: string; x: number; z: number }[] = [];
  const at = new Vector3();
  const matrix = new Matrix4();
  object.traverseVisible((one) => {
    const mesh = one as Mesh & Partial<InstancedMesh>;
    const position = mesh.geometry?.getAttribute("position");
    if (!position?.count) return;
    if (mesh.isInstancedMesh) {
      for (let n = 0; n < mesh.count!; n++) {
        mesh.getMatrixAt!(n, matrix);
        at.setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);
        out.push({ name: `${mesh.name} ${n}`, x: at.x, z: at.z });
      }
      return;
    }
    mesh.geometry.computeBoundingBox();
    mesh.geometry.boundingBox!.getCenter(at).applyMatrix4(mesh.matrixWorld);
    out.push({ name: mesh.name, x: at.x, z: at.z });
  });
  return out;
}

/** Draws with the layout as it is, then moved: each spot by the move. */
function movesWhole(draw: () => Object3D) {
  const still = spots(draw());
  expect(still.length).toBeGreaterThan(0);
  moved();
  const after = spots(draw());
  expect(after.map(({ name }) => name)).toEqual(still.map(({ name }) => name));
  after.forEach((spot, n) => {
    const by = { x: spot.x - still[n]!.x, z: spot.z - still[n]!.z };
    expect({ name: spot.name, x: by.x.toFixed(2), z: by.z.toFixed(2) }).toEqual(
      { name: spot.name, x: MOVE.x.toFixed(2), z: MOVE.z.toFixed(2) },
    );
  });
}

test("figures, their lanterns, and the desks' screens and windows", () => {
  movesWhole(() => {
    const actors = new IslesActors(new MeshStandardMaterial());
    actors.setLights(islesDeskLights(layout, scene, () => true));
    actors.setFigures(figures);
    return actors.group;
  });
});

test("the bus, those waiting for it and the stops' signs", () => {
  const { x, z } = layout.islands[0]!;
  movesWhole(() => {
    const bus = new IslesBusMeshes(flat());
    bus.set({
      layout,
      terminus: { x, z: z + 3 },
      timeline: null,
      elapsed: () => null,
      running: false,
      stops: [
        { x: x + 2, z },
        { x: x - 2, z },
      ],
      riders: [
        {
          key: "waiting",
          at: { x: x + 2, z: z + 1, face: 0 },
          look: scene.agents[0]!.look,
          boards: null,
          walk: null,
          alight: null,
        },
      ],
    });
    bus.frame();
    return bus.group;
  });
});

test("the yard's trucks and lanes, and the harbour", () => {
  const warehouse = {
    status: "open",
    parcels: [
      {
        key: "github:example-org/project-1#1",
        number: 1,
        repo: "example-org/project-1",
        bay: "ready",
        why: "ready",
        unknown: false,
      },
    ],
    counts: { ready: 1, failing: 0, waiting: 0, unknown: 0, draft: 0 },
    stale: false,
  } as unknown as TownWarehouse;
  movesWhole(() => {
    const delivery = new IslesDelivery(flat(), flat());
    delivery.set(
      {
        layout,
        yard: islesYard(layout, warehouse, () => "#4f7cc9"),
        harbour: islesHarbour(layout, [shipyardLane(1, "pass", 0)]),
      },
      0,
      true,
    );
    return delivery.group;
  });
});

test("a bridge runs between where its ends are drawn", () => {
  movesWhole(() => {
    const bridges = new IslesBridgeMeshes(flat(), flat(), createIslesHalos());
    bridges.set(islesRoads(layout, scene.bridges, () => true));
    return bridges.structure;
  });
});

test("a lens's pillars and beacons", () => {
  movesWhole(() => {
    const lens = new IslesLensMeshes();
    lens.set(
      {
        dim: true,
        pillars: [{ x: 1, z: 2, base: 0, height: 3, swatch: 0 }],
        beacons: [{ x: 4, z: 5, radius: 2 }],
      } as unknown as Parameters<IslesLensMeshes["set"]>[0],
      { swatches: ["#ffffff"], noData: "#888888", beacon: "#ffcc00" },
    );
    return lens.group;
  });
});

test("the hover mark, and a building opened in place", () => {
  movesWhole(() => {
    const mark = new IslesHoverMark();
    mark.set({ x0: 1, x1: 2, y0: 0, y1: 1, z0: 3, z1: 4 });
    return mark.group;
  });
  setMakeRoom(null);
  const place = new IslesInPlaceMeshes(flat(), flat());
  place.set({
    key: "room",
    at: { x: 3, y: 1, z: 4 },
    size: { w: 2, d: 2, h: 1 },
    rise: 0,
    walls: "#ffffff",
    facts: "",
    inside: [],
  } as unknown as Parameters<IslesInPlaceMeshes["set"]>[0]);
  moved();
  // The same drawing again: it follows without being built again.
  place.set(place.open);
  expect([place.group.position.x, place.group.position.z]).toEqual([103, 44]);
});

test("the minimap's islands, buildings, bridges, dots and frame", () => {
  const map = () =>
    islesMinimap({
      layout,
      bridges: scene.bridges,
      shown: () => true,
      targets,
      trucks: [],
    })!;
  const still = map();
  moved();
  const after = map();
  const by = (a: { x: number; z: number }, b: { x: number; z: number }) => [
    Number((b.x - a.x).toFixed(3)),
    Number((b.z - a.z).toFixed(3)),
  ];
  const pairs = [
    [still.box, after.box],
    ...still.buildings.map((one, n) => [one, after.buildings[n]!]),
    ...still.islands.map((one, n) => [one.nameAt, after.islands[n]!.nameAt]),
    ...still.bridges.flatMap((one, n) => [
      [one.from, after.bridges[n]!.from],
      [one.to, after.bridges[n]!.to],
    ]),
    ...still.dots.map((one, n) => [one, after.dots[n]!]),
  ] as const;
  expect(still.dots.length).toBeGreaterThan(0);
  expect(still.buildings.length).toBeGreaterThan(0);
  expect(still.bridges.length).toBeGreaterThan(0);
  for (const [a, b] of pairs) expect(by(a!, b!)).toEqual([MOVE.x, MOVE.z]);
  expect(after.islands[0]!.path).not.toBe(still.islands[0]!.path);
});

test("the buildings cut away in front of an open place", () => {
  const home = layout.islands.find((island) => island.home)!;
  const plot = home.plots.find((one) => one.key === "warehouse")!;
  const { w, h, d, y, dz } = civicBuilding("warehouse");
  const open = {
    key: "warehouse",
    at: { x: home.x + plot.x, y, z: home.z + plot.z + dz },
    size: { w, h, d },
    rise: 0,
    walls: 0xffffff,
    facts: "",
    inside: [],
    upper: [],
  };
  // The camera looks at where the place is drawn, from all round it.
  const cuts = (by: { x: number; z: number }) =>
    Array.from({ length: 16 }, (_, step) => {
      const pose = islesPlacePose({ ...open.at, w, h }, 1.6, 0);
      return islesCutaway(
        home,
        open,
        turnIslesPose(
          { ...pose, x: pose.x + by.x, z: pose.z + by.z },
          (step * Math.PI) / 8,
        ),
      );
    });
  const still = cuts({ x: 0, z: 0 });
  expect(still.flat().length).toBeGreaterThan(0);
  moved();
  expect(cuts(MOVE)).toEqual(still);
});

/** The stage's camera with no renderer: it frames, projects and casts rays. */
class Camera extends IslesStageCamera {
  constructor() {
    super();
    this.layout = layout;
    this.container = this.canvas;
    this.camera.aspect = 1000 / 800;
    this.camera.updateProjectionMatrix();
    this.frame(
      islesWorldPose({ x: 0, z: 0, distance: 60, azimuth: 0, elevation: 1 }),
    );
  }
  protected still() {
    return true;
  }
  protected request() {}
  protected asked() {}
  protected wake() {
    this.aimCamera();
  }
}

test("the camera goes to where a target is drawn, its label stands there, and a press there lands on it", () => {
  // The camera asks the page only for its canvas's size.
  const page = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { createElement: () => ({ clientWidth: 1000, clientHeight: 800 }) },
  });
  const camera = new Camera();
  if (page) Object.defineProperty(globalThis, "document", page);
  else Reflect.deleteProperty(globalThis, "document");
  const buildings = islesBuildings(layout);
  const houses = targets.filter((one) => one.kind === "house");
  const people = targets.filter((one) => one.kind === "agent" && one.shape);
  expect(houses.length && people.length).toBeGreaterThan(0);
  const look = () =>
    [...houses, ...people].map((target) => {
      camera.focus(target.x, target.z, 4);
      const { x, z } = camera.view!;
      const label = camera.project(target.x, target.y, target.z);
      // Pressed in the middle of its body, or of its walls.
      const { shape } = target;
      const box = target.plot ? buildings.get(target.plot)! : null;
      const middle =
        target.kind === "agent" && shape
          ? {
              x: (shape.x0 + shape.x1) / 2,
              y: (shape.y0 + shape.y1) / 2,
              z: (shape.z0 + shape.z1) / 2,
            }
          : box!.getCenter(new Vector3());
      const spot = camera.project(middle.x, middle.y, middle.z);
      const hit = islesShapePick(
        targets,
        buildings,
        camera.rayAt(spot.x, spot.y),
        { ghosts: new Set(), open: true },
      );
      return { x, z, label, hit: hit?.key };
    });
  const still = look();
  expect(still.map(({ hit }) => hit)).toContain(houses[0]!.key);
  expect(still.map(({ hit }) => hit)).toContain(people[0]!.key);
  moved();
  const after = look();
  after.forEach((one, n) => {
    const was = still[n]!;
    expect(one.x - was.x).toBeCloseTo(MOVE.x, 4);
    expect(one.z - was.z).toBeCloseTo(MOVE.z, 4);
    expect(one.label.x).toBeCloseTo(was.label.x, 3);
    expect(one.label.y).toBeCloseTo(was.label.y, 3);
    expect(one.hit).toBe(was.hit);
  });
});

/** Modules that place things without asking, and why they need not. */
const PLACED_ELSEWHERE: Record<string, string> = {
  "islesBean.ts": "its owners (figures, riders) ask first",
  "islesScreens.ts": "its desks come from islesActors.ts, which asks",
  "islesKit.ts": "bakes a building's parts in its own metres",
  "islesCampus.ts": "a campus unfolds by the room it makes (islesRoomRule.ts)",
  "islesCamera.ts": "the camera's own mathematics",
  "islesStage.ts": "the sky follows the camera",
  "islesLighting.ts": "the sun follows the camera",
  "islesWeather.ts": "rain and snow follow the camera",
  "islesIslands.ts": "the islands themselves, which a rule moves as one",
};

test("a module that puts something on the stage asks where it is drawn", () => {
  const folder = new URL(".", import.meta.url).pathname;
  const places =
    /\.setMatrixAt\(|\.position\.(set|copy)\(|\.project\((this\.)?camera\)/;
  const placing = readdirSync(folder).filter(
    (name) =>
      /\.tsx?$/.test(name) &&
      !/\.(test|fixture|cases)\./.test(name) &&
      places.test(readFileSync(folder + name, "utf8")),
  );
  const skipping = placing.filter(
    (name) =>
      !/\bshown(At|Box)\(|\(shownAt\)/.test(
        readFileSync(folder + name, "utf8"),
      ),
  );
  expect(skipping.sort()).toEqual(Object.keys(PLACED_ELSEWHERE).sort());
});
