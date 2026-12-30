import { afterEach, expect, test } from "bun:test";
import {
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
import { islesOfficeDrawing } from "./islesOffice";
import { islesBeaches } from "./islesPlaces";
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
