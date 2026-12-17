import { describe, expect, test } from "bun:test";
import {
  Color,
  type InstancedMesh,
  MeshStandardMaterial,
  PerspectiveCamera,
} from "three";
import { AGENT_MARKS } from "../agentMarks";
import { AGENT_MARK_COLORS, TOWN_STATE_COLORS } from "../spatial/stateColors";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import { IslesActors, islesDeskLights } from "./islesActors";
import {
  applyIslesPose,
  ISLES_FOV,
  islesHousePose,
  islesPoseInBand,
} from "./islesCamera";
import type { IslesAgent } from "./islesModel";
import { islesSceneKey } from "./islesModel";
import { deskSpot, towerHeight } from "./islesPlaces";
import {
  ISLES_ENDED_FACE,
  ISLES_OFFLINE_FACE,
  ISLES_TERMINAL_FACE,
  islesScreenFace,
  islesScreenFaces,
  islesScreenKey,
} from "./islesScreens";

/*
 * Owner try 4: each desk's screen shows its agent's World status as Town
 * shows it (the shared mark's glyph and word in Town's colours) and its
 * task, from the scene World publishes; a desk no agent sits at shows its
 * terminal's prompt.
 */

const agent = (over: Partial<IslesAgent>) =>
  ({
    key: "a",
    plot: "p",
    desk: 0,
    unit: 0,
    seat: 0,
    status: "working",
    mark: null,
    grey: false,
    ...over,
  }) as IslesAgent;

describe("a desk's screen", () => {
  test("shows its agent's World status with Town's glyph, word and colour, and its task", () => {
    expect(islesScreenFace(agent({}), "Ship build 2.4")).toEqual({
      glyph: AGENT_MARKS.working.glyph,
      word: "Working",
      colour: TOWN_STATE_COLORS.working,
      task: "Ship build 2.4",
    });
    const face = (over: Partial<IslesAgent>) => {
      const { glyph, word, colour } = islesScreenFace(agent(over), null);
      return { glyph, word, colour };
    };
    expect(face({ status: "blocked", mark: "blocked" })).toEqual({
      glyph: "!",
      word: "Needs you",
      colour: AGENT_MARK_COLORS.blocked,
    });
    expect(face({ status: "idle", mark: "ask" })).toEqual({
      glyph: "?",
      word: "Asks you",
      colour: AGENT_MARK_COLORS.ask,
    });
    expect(face({ status: "done", mark: "done" })).toEqual({
      glyph: "✓",
      word: "Done",
      colour: AGENT_MARK_COLORS.done,
    });
    // Finished and checked: reviewed, quiet.
    expect(face({ status: "done", mark: null }).word).toBe("Reviewed");
    expect(face({ status: "idle" })).toEqual({
      glyph: AGENT_MARKS.idle.glyph,
      word: "Idle",
      colour: TOWN_STATE_COLORS.idle,
    });
    expect(face({ status: "working", grey: true }).word).toBe("Offline");
    expect(face({ status: "unknown" as never, mark: "unknown" }).word).toBe(
      "No signal",
    );
    expect(face({ status: "blocked", mark: "fuel" })).toEqual({
      glyph: "⛽︎",
      word: "Out of fuel",
      colour: AGENT_MARK_COLORS.fuel,
    });
    // No task, none shown.
    expect(islesScreenFace(agent({}), "").task).toBeNull();
  });

  test("a shared desk's screen is its first agent's; every agent's desk has one", () => {
    const faces = islesScreenFaces(
      [
        agent({ key: "b", desk: 1, unit: 1, seat: 1, status: "idle" }),
        agent({
          key: "a",
          desk: 1,
          unit: 1,
          seat: 0,
          status: "blocked",
          mark: "blocked",
        }),
        agent({ key: "c", plot: "q", desk: 0 }),
      ],
      (key) => (key === "c" ? "Grade the eval" : undefined),
    );
    expect(faces.get(islesScreenKey("p", 1))?.word).toBe("Needs you");
    expect(faces.get(islesScreenKey("q", 0))).toMatchObject({
      word: "Working",
      task: "Grade the eval",
    });
    expect(faces.size).toBe(2);
  });

  test("every shown desk carries its screen; a desk no agent sits at shows its terminal's prompt", () => {
    const { scene, layout } = sceneOf([
      { name: "studio", rooms: [["working", "shell"]] },
    ]);
    const screens = islesScreenFaces(scene.agents, () => "Add rate limits");
    const lights = islesDeskLights(layout, { ...scene, screens }, () => true);
    const faces = lights.map((light) => light.face);
    expect(faces).toContainEqual(
      expect.objectContaining({ word: "Working", task: "Add rate limits" }),
    );
    expect(faces).toContainEqual(ISLES_TERMINAL_FACE);
    expect(faces.every(Boolean)).toBe(true);
    // A change of a screen is a change of the scene the stage draws.
    expect(islesSceneKey({ ...scene, screens })).not.toBe(islesSceneKey(scene));
  });
  test("a room the cutaway cut shows no screen, so none draws over the open place (port-70, X28)", () => {
    const { scene, layout } = sceneOf([
      { name: "studio", rooms: [["working", "shell"], ["working"]] },
    ]);
    const screens = islesScreenFaces(scene.agents, () => undefined);
    const home = layout.islands.find((island) => island.home)!;
    const rooms = home.plots.filter((plot) => scene.plots.has(plot.key));
    const all = islesDeskLights(layout, { ...scene, screens }, () => true);
    const cut = islesDeskLights(layout, { ...scene, screens }, () => true, [
      rooms[0]!.key,
    ]);
    expect(all.length).toBe(3);
    expect(cut.length).toBe(
      all.length - scene.plots.get(rooms[0]!.key)!.units.length,
    );
  });
  test("a desk whose tab holds no terminal says so on its screen, by the rule its press reads (owner try 5)", () => {
    const { scene, layout } = sceneOf([
      { name: "studio", rooms: [["working", "empty", "shell"]] },
    ]);
    const screens = islesScreenFaces(scene.agents, () => undefined);
    const faces = islesDeskLights(
      layout,
      { ...scene, screens },
      () => true,
    ).map((light) => light.face);
    // Its tab is empty: never the live terminal's prompt.
    expect(faces).toEqual([
      expect.objectContaining({ word: "Working" }),
      ISLES_ENDED_FACE,
      ISLES_TERMINAL_FACE,
    ]);
  });
  test("an offline room's desks say so on their screens, its agents' too (port-54)", () => {
    const { scene, layout } = sceneOf([
      { name: "home", rooms: [["working"]] },
      { name: "gone", rooms: [["working", "shell"]], stale: true },
    ]);
    const screens = islesScreenFaces(scene.agents, () => undefined);
    const gone = layout.islands.find((island) => island.key.includes("gone"))!;
    const lights = islesDeskLights(
      layout,
      { ...scene, screens },
      (island) => island.key === gone.key,
    );
    expect(lights.length).toBe(2);
    expect(lights.every((light) => light.grey)).toBe(true);
    expect(lights.map((light) => light.face?.word)).toEqual([
      "Offline",
      "Offline",
    ]);
    expect(lights.map((light) => light.face)).toContainEqual(
      ISLES_OFFLINE_FACE,
    );
  });
});

describe("the screens close up", () => {
  const camera = () => {
    const c = new PerspectiveCamera(40, 1, 0.1, 100);
    c.position.set(0, 3, 4);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    return c;
  };
  const plot = {
    key: "room",
    kind: "tower" as const,
    floors: 1,
    desks: 3,
    x: 0,
    z: 0,
  };

  test("draw only while the buildings are open close up, one plane a near desk, each its own slot", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    const lights = [0, 1, 2].map((desk) => {
      const { seat, window } = deskSpot(plot, desk, 3);
      return {
        seat,
        window,
        light: "working" as const,
        grey: false,
        face: islesScreenFace(agent({}), `task ${desk}`),
      };
    });
    actors.setLights(lights);
    const screens = actors.group.getObjectByName(
      "isles-screens",
    ) as InstancedMesh;
    // Far off, none: hidden, so nothing draws, compiles or uploads.
    actors.openHouses(false);
    actors.frame(camera(), 900, 40);
    expect(screens.count).toBe(0);
    expect(screens.visible).toBe(false);
    actors.openHouses(true);
    actors.frame(camera(), 900, 40);
    expect(screens.count).toBe(3);
    expect(screens.visible).toBe(true);
    const slots = screens.geometry.getAttribute("screenSlot");
    const at = new Set(
      [0, 1, 2].map((index) => `${slots.getX(index)},${slots.getY(index)}`),
    );
    expect(at.size).toBe(3);
    actors.dispose();
  });

  test("a room's close-up shows every desk's screen, on a desktop and on a phone set back for its band (port-54)", () => {
    const tower = { ...plot, floors: 5, desks: 14 };
    for (const [width, height, band] of [
      [1440, 900, null],
      [390, 844, { top: 150, bottom: 640, right: 320 }],
    ] as const) {
      const actors = new IslesActors(new MeshStandardMaterial());
      actors.setLights(
        Array.from({ length: 14 }, (_, desk) => {
          const { seat, window } = deskSpot(tower, desk, 14);
          return {
            seat,
            window,
            light: "working" as const,
            grey: false,
            face: ISLES_TERMINAL_FACE,
          };
        }),
      );
      const c = new PerspectiveCamera(ISLES_FOV, width / height, 0.5, 4000);
      applyIslesPose(
        c,
        islesPoseInBand(
          islesHousePose(0, 0, towerHeight(tower), 0, width / height),
          width,
          height,
          band,
        ),
      );
      c.updateMatrixWorld();
      actors.openHouses(true);
      actors.frame(c, height, ISLES_FOV);
      const screens = actors.group.getObjectByName(
        "isles-screens",
      ) as InstancedMesh;
      expect({ width, drawn: screens.count }).toEqual({ width, drawn: 14 });
      actors.dispose();
    }
  });

  test("a desk's screen plate is lit in its agent's mark's colour, not only while working", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    const { seat, window } = deskSpot(plot, 0, 3);
    actors.setLights([{ seat, window, light: "blocked", grey: false }]);
    const lights = actors.group.getObjectByName(
      "isles-desk-lights",
    ) as InstancedMesh;
    const colour = new Color();
    lights.getColorAt(1, colour);
    expect(colour.getHexString()).toBe(
      new Color(AGENT_MARK_COLORS.blocked).getHexString(),
    );
    actors.dispose();
  });
});
