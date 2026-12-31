import { afterEach, expect, test } from "bun:test";
import {
  BoxGeometry,
  Color,
  type Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Ray,
  Vector3,
} from "three";
import { setMakeRoom, shownAt, shownFloor } from "../spatial/play/shownAt";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import { placeFigures } from "./islesActors";
import { createIslesGlow } from "./islesGlow";
import { type IslesCampusDrawing, islesCampusSpot } from "./islesCampus";
import { civicBuilding } from "./islesGeometry";
import { islesOfficeDrawing } from "./islesOffice";
import { islesBeaches, islesOfficePlan, TOWER_DEPTH } from "./islesPlaces";
import { islesBuildings, islesShapePick } from "./islesSight";
import { IslesStageRoom } from "./islesStageRoom";
import { islesTargets } from "./islesTargets";

afterEach(() => setMakeRoom(null));

/** A town of three rooms, the middle one a big office. */
function town() {
  const { scene, office, layout } = sceneOf([
    {
      name: "local",
      rooms: [["working"], new Array<string>(14).fill("working"), ["working"]],
    },
  ]);
  const island = layout.islands[0]!;
  const beaches = islesBeaches(layout, scene.bridges);
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(
      scene.agents,
      new Map([[island.key, island]]),
      beaches,
      scene.plots,
    ),
    shown: () => true,
  });
  const plot = island.plots.find((one) => one.kind === "tower")!;
  const material = new MeshBasicMaterial();
  const room = new IslesStageRoom(material, createIslesGlow());
  const drawing = islesOfficeDrawing(island, plot, undefined);
  room.set([drawing]);
  const down = (at: { x: number; z: number }) =>
    islesShapePick(
      targets,
      islesBuildings(layout),
      new Ray(new Vector3(at.x, 60, at.z), new Vector3(0, -1, 0)),
      { ghosts: new Set(), open: true },
    );
  return { layout, island, plot, room, drawing, targets, down };
}

test("an open office is pressed on its floor, its agents where they are drawn, and the houses beside it where they moved to", () => {
  const { layout, island, plot, room, drawing, targets, down } = town();
  room.move([drawing.opening]);
  setMakeRoom(room.rules(layout, []).now);
  const agents = targets.filter(
    (target) => target.kind === "agent" && target.plot === plot.key,
  );
  expect(agents).toHaveLength(14);
  // Each agent takes the press on the spot it is drawn at.
  expect(agents.map((agent) => down(shownAt(agent))?.key)).toEqual(
    agents.map((agent) => agent.key),
  );
  // Its floor, out to its far corners, is the office's own.
  const floor = shownFloor({ x: island.x + plot.x, z: island.z + plot.z })!;
  expect(floor.x1 - floor.x0).toBeCloseTo(drawing.opening.grown.w, 5);
  for (const [x, z] of [
    [floor.x0 + 0.2, floor.z0 + 0.2],
    [floor.x1 - 0.2, floor.z1 - 0.2],
  ] as const)
    expect(down({ x, z })?.key).toBe(`house:${plot.key}`);
  // The houses beside it made room: pressed where they are drawn now.
  for (const house of island.plots.filter((one) => one.kind === "house")) {
    const at = { x: island.x + house.x, z: island.z + house.z };
    const drawn = shownAt(at);
    expect(Math.hypot(drawn.x - at.x, drawn.z - at.z)).toBeGreaterThan(1);
    expect(down(drawn)?.plot).toBe(house.key);
  }
});

test("while a building moves, a camera is sent to where things will be; closing, to where the layout has them", () => {
  const { layout, island, room, drawing } = town();
  const house = island.plots.find((one) => one.kind === "house")!;
  const at = { x: island.x + house.x, z: island.z + house.z };
  const { opening } = drawing;
  room.move([opening]);
  const whole = room.rules(layout, []).now!(at);
  room.move([{ ...opening, open: 0.25 }], [opening]);
  const half = room.rules(layout, []);
  expect(half.then!(at)).toEqual(whole);
  expect(half.now!(at)).not.toEqual(whole);
  // Closing: no rule once it is over.
  room.move([{ ...opening, open: 0.25 }], []);
  expect(room.rules(layout, []).then).toBeNull();
  // Closed, all stands where the layout has it.
  room.move([]);
  expect(room.rules(layout, [])).toEqual({ now: null, then: null });
});

test("a campus's lamps light at night as the town's do, and a lens that dims the town dims it too", () => {
  const { drawing } = town();
  const lit = new MeshStandardMaterial();
  const glow = createIslesGlow();
  const room = new IslesStageRoom(lit, glow);
  room.set([drawing]);
  const drawn = (name: string) => {
    const mesh = room.campuses.group.getObjectByName(name) as Mesh;
    return mesh.material as MeshStandardMaterial;
  };
  const lamps = drawn("isles-campus-glow");
  // Made by day, then night falls.
  glow.night(0);
  const day = lamps.color.clone();
  glow.night(1);
  expect(lamps.color).toEqual(new Color(1.5, 1, 0.55));
  expect(lamps.color).not.toEqual(day);
  // Its shader takes the lamps' own light and unfolds, and asks for nothing
  // the islands' meshes alone carry.
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: "#include <project_vertex>",
    fragmentShader: "#include <color_fragment>",
  };
  lamps.onBeforeCompile(shader as never, null as never);
  expect(shader.fragmentShader).toContain("diffuseColor.rgb = uIslesLamp");
  expect(shader.uniforms.uIslesLamp).toEqual({ value: glow.lamp });
  expect(shader.vertexShader).toContain("uIslesUnfold");
  expect(lamps.customProgramCacheKey()).toBe("isles-glow|isles-unfold");
  // A lens on, then off.
  lit.color.setScalar(0.4);
  expect(drawn("isles-campus").color).toEqual(new Color(0.4, 0.4, 0.4));
  lit.color.setScalar(1);
  expect(drawn("isles-campus").color).toEqual(new Color(1, 1, 1));
  room.dispose();
  glow.dispose();
});

test("with every roof off, a shut campus stands small inside its building's walls, and grows to its own size as it opens", () => {
  const { layout, island, room } = town();
  const plot = island.plots.find((one) => one.key === "university")!;
  const campus: IslesCampusDrawing = {
    opening: {
      key: plot.key,
      island: { key: island.key, x: island.x, z: island.z },
      base: { x: island.x + plot.x, z: island.z + plot.z, w: 6, d: 4 },
      grown: { w: 30, d: 20 },
      open: 1,
    },
    facts: "",
    draw: () => ({ lit: [new BoxGeometry(30, 1, 20)], glow: [] }),
  };
  const drawn = () => room.campuses.group.children.filter((one) => one.visible);
  room.set([], [campus]);
  expect(drawn()).toHaveLength(0);
  room.roofless(true);
  const [small] = drawn();
  const { w, d, dz } = civicBuilding("university");
  expect(30 * small!.scale.x).toBeLessThan(w);
  expect(20 * small!.scale.z).toBeLessThan(d);
  expect(small!.position.x).toBeCloseTo(island.x + plot.x, 9);
  expect(small!.position.z).toBeCloseTo(island.z + plot.z + dz, 9);
  // Opening, the same meshes grow; open, they are the campus itself.
  room.set([campus], [campus]);
  room.move([{ ...campus.opening, open: 0.5 }], [campus.opening]);
  expect(drawn()).toEqual([small!]);
  expect(small!.scale.x).toBeGreaterThan(0.5);
  expect(small!.scale.x).toBeLessThan(1);
  room.move([campus.opening]);
  expect(small!.scale.x).toBe(1);
  // Closed with the roofs back on, nothing of it is left.
  room.move([]);
  room.set([], [campus]);
  room.roofless(false);
  expect(drawn()).toHaveLength(0);
  expect(room.rules(layout, []).now).toBeNull();
});

test("with every roof off, a shut office's agents take their own presses, and its bare floor the office's", () => {
  const { layout, island, plot, targets } = town();
  const pick = (x: number, z: number, roofless: boolean) =>
    islesShapePick(
      targets,
      islesBuildings(layout),
      new Ray(new Vector3(x, 60, z), new Vector3(0, -1, 0)),
      { ghosts: new Set(), open: roofless, roofless },
    )?.key;
  const agents = targets.filter(
    (target) => target.kind === "agent" && target.plot === plot.key,
  );
  expect(agents).toHaveLength(14);
  expect(agents.map(({ x, z }) => pick(x, z, true))).toEqual(
    agents.map(({ key }) => key),
  );
  const house = `house:${plot.key}`;
  expect(agents.map(({ x, z }) => pick(x, z, false))).toEqual(
    agents.map(() => house),
  );
  const door = island.z + plot.z + TOWER_DEPTH / 2 - 0.25;
  expect(pick(island.x + plot.x + 1.7, door, true)).toBe(house);
});

test("an open office's name stays over its back wall, and never goes with the desk nearest to it", () => {
  const { layout, room, drawing } = town();
  room.move([drawing.opening]);
  const move = room.rules(layout, []).now!;
  const { base, grown } = drawing.opening;
  const { floor } = islesOfficePlan(town().plot);
  const name = islesCampusSpot(drawing.opening)(0, -floor.d / 2);
  const at = move({ ...name, plate: true });
  const middle = move({ x: base.x, z: base.z, plate: true });
  expect(at.x).toBeCloseTo(middle.x, 6);
  expect(middle.z - at.z).toBeCloseTo(floor.d / 2, 6);
  expect(grown.d).toBeGreaterThan(floor.d);
});
