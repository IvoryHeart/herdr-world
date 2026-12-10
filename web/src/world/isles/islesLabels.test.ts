import { expect, test } from "bun:test";
import { PerspectiveCamera, Vector3 } from "three";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import { placeFigures } from "./islesActors";
import {
  applyIslesPose,
  ISLES_FOV,
  islesIslandPose,
  zoomIslesPose,
} from "./islesCamera";
import {
  type IslesLabelFit,
  type IslesLabelSpot,
  islesVisibleLabels,
} from "./islesLabels";
import { islesBeaches } from "./islesPlaces";
import { type IslesTarget, islesTargets } from "./islesTargets";

const WIDTH = 1440;
const HEIGHT = 900;

test("every room on a crowded island is named, its 14-tab tower too, from every turn once the houses read", () => {
  // Twenty rooms on this computer's island, the fourteenth a tower of 14
  // tabs: its tall plate stands where the island's name does from some turns.
  const rooms = Array.from({ length: 20 }, (_, n) =>
    n === 13
      ? new Array<string>(14).fill("working")
      : ["working", "idle"].slice(0, 1 + (n % 2)),
  );
  const { scene, office, layout } = sceneOf([{ name: "local", rooms }]);
  const home = layout.islands.find((island) => island.home)!;
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  const houses = targets.filter((target) => target.kind === "house");
  // Every room in the snapshot stands as a house with a label to press.
  expect(houses).toHaveLength(office.rooms.length);
  expect(houses).toHaveLength(20);
  expect(home.plots.some((plot) => plot.kind === "tower")).toBe(true);
  const island = targets.find((target) => target.kind === "island")!;
  const camera = new PerspectiveCamera(ISLES_FOV, WIDTH / HEIGHT, 0.5, 4000);
  for (let turn = 0; turn < 8; turn++) {
    // The island framed, then one step in: the rooms' plates read.
    const pose = zoomIslesPose(
      islesIslandPose(home, WIDTH / HEIGHT, (turn * Math.PI) / 4, HEIGHT),
      0.8,
      layout.extent,
    );
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const spots = new Map<string, IslesLabelSpot>();
    for (const target of targets) {
      const at = new Vector3(target.x, target.y, target.z).project(camera);
      spots.set(target.key, {
        key: target.key,
        x: ((at.x + 1) / 2) * WIDTH,
        y: ((1 - at.y) / 2) * HEIGHT,
        front: at.z > -1 && at.z < 1,
      });
    }
    const shown = islesVisibleLabels(targets, spots, {
      width: WIDTH,
      height: HEIGHT,
      distance: pose.distance,
    });
    const unnamed = houses
      .filter((house) => !shown.has(house.key))
      .map((house) => house.text);
    expect({ turn, unnamed }).toEqual({ turn, unnamed: [] });
    // The island keeps its name, beside the plates where they stand.
    expect({ turn, island: shown.has(island.key) }).toEqual({
      turn,
      island: true,
    });
  }
});

test("an island's name at the screen's edge steps back in and reads whole", () => {
  const island: IslesTarget = {
    key: "island:pi-lab",
    kind: "island",
    island: "pi-lab",
    name: "Pi-Lab",
    text: "PI-LAB",
    x: 0,
    y: 0,
    z: 0,
    radius: 10,
    priority: 1,
  };
  const fits = new Map<string, IslesLabelFit>();
  for (const [x, inside] of [
    [10, (box: { x0: number }) => box.x0 >= 4],
    [WIDTH - 10, (box: { x1: number }) => box.x1 <= WIDTH - 4],
  ] as const) {
    const spots = new Map<string, IslesLabelSpot>([
      [island.key, { key: island.key, x, y: 400, front: true }],
    ]);
    const shown = islesVisibleLabels(
      [island],
      spots,
      { width: WIDTH, height: HEIGHT, distance: 200 },
      null,
      undefined,
      fits,
    );
    expect(shown.has(island.key)).toBe(true);
    // Its name is about 13.5 px a letter wide (islesLabels.ts), centred
    // on its anchor and moved by its fit.
    const width = Math.max(island.text.length * 13.5, 60);
    const left = x + fits.get(island.key)!.dx - width / 2;
    expect(inside({ x0: left, x1: left + width } as never)).toBe(true);
  }
});
