import { expect, test } from "bun:test";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import { islesLampAt } from "./islesRoomLightMeshes";
import {
  islesRoofSide,
  islesRoofSigns,
  islesRoofTop,
  islesRoomLights,
  islesSignLines,
} from "./islesRoofSigns";

/*
 * What the World view paints on its roofs and the lights over the rooms
 * that need you, from real projections of synthetic runtimes.
 */

const all = () => true;

test("each room's roof says its name and how many desks wait and work", () => {
  const { layout, scene, office } = sceneOf([
    { name: "home", rooms: [["working", "blocked", "idle"], ["idle"]] },
  ]);
  const names = new Map(
    office.rooms.map((room) => [room.key, room.displayLabel]),
  );
  const signs = islesRoofSigns({
    layout,
    scene,
    label: (key) => names.get(key)!,
    shown: all,
  });
  expect(signs.map(({ text }) => text).sort()).toEqual(
    [...names.values()].sort(),
  );
  expect(
    signs.map(({ waiting, busy, desks }) => ({ waiting, busy, desks })),
  ).toEqual([
    { waiting: 1, busy: 1, desks: 3 },
    { waiting: 0, busy: 0, desks: 1 },
  ]);
  // It lies under the roof's top, on the side the camera stands on.
  const plot = layout.islands[0]!.plots.find(
    ({ key }) => key === signs[0]!.key,
  )!;
  const [front, back] = signs[0]!.faces;
  expect(front.y).toBeLessThan(islesRoofTop(plot));
  expect(front.z).toBeGreaterThan(back.z);
  const side = (z: number, down: number | null = null) =>
    islesRoofSide(signs[0]!, { z, down });
  expect(side(front.z + 20)).toBe(0);
  expect(side(back.z - 20)).toBe(1);
  // Straight down, a room on either side of the screen's middle reads the
  // same way up: by the camera's turn, wherever it stands.
  for (const z of [front.z + 20, back.z - 20]) {
    expect(side(z, 0)).toBe(0);
    expect(side(z, 0.6)).toBe(0);
    expect(side(z, Math.PI)).toBe(1);
  }
  expect(
    islesRoofSigns({ layout, scene, label: String, shown: () => false }),
  ).toEqual([]);
});

test("a light stands over a room that needs you, and over no other", () => {
  const { layout, scene } = sceneOf([
    { name: "home", rooms: [["working"], ["blocked", "blocked"], ["done"]] },
  ]);
  const needing = scene.agents.filter(({ mark }) => mark === "blocked");
  const lights = islesRoomLights({ layout, scene, shown: all });
  expect(lights).toHaveLength(1);
  expect(lights[0]).toMatchObject({ key: needing[0]!.plot, mark: "blocked" });
  expect(lights[0]!.agents).toEqual(needing.map(({ key }) => key));
  // A stale agent's last state lights nothing.
  const stale = scene.agents.map((agent) => ({ ...agent, grey: true }));
  expect(
    islesRoomLights({ layout, scene: { agents: stale }, shown: all }),
  ).toEqual([]);
});

test("a long name breaks at its joints, on two lines at most", () => {
  const lines = (text: string) => islesSignLines(text, 10, (s) => s.length);
  expect(lines("api")).toEqual(["api"]);
  expect(lines("billing service")).toEqual(["billing", "service"]);
  expect(lines("herdr-world")).toEqual(["herdr-", "world"]);
  expect(lines("docs and a very long tail")).toEqual([
    "docs and a",
    "very long…",
  ]);
  expect(lines("incomprehensibilities")).toEqual(["incompreh…"]);
});

test("an office's name lies on its two slopes, and its lamp stays over the roof it keeps close up", () => {
  const { layout, scene } = sceneOf([
    {
      name: "home",
      rooms: [Array.from({ length: 12 }, () => "blocked"), ["blocked"]],
    },
  ]);
  const plots = layout.islands[0]!.plots;
  const office = plots.find(({ kind }) => kind === "tower")!;
  const signs = islesRoofSigns({
    layout,
    scene,
    label: String,
    shown: () => true,
  });
  const [front, back] = signs.find(({ key }) => key === office.key)!.faces;
  // Two slopes at one height, under the ridge.
  expect(front.y).toBeCloseTo(back.y);
  expect(front.z).toBeGreaterThan(back.z);
  expect(front.y).toBeLessThan(islesRoofTop(office));
  const lights = islesRoomLights({ layout, scene, shown: () => true });
  const lamp = (key: string, open: boolean) =>
    islesLampAt(lights.find((light) => light.key === key)!, open);
  expect(lamp(office.key, true)).toEqual(lamp(office.key, false));
  expect(lamp(office.key, true).y).toBeGreaterThan(islesRoofTop(office));
  const house = plots.find(({ kind }) => kind === "house")!;
  expect(lamp(house.key, true).y).toBeLessThan(lamp(house.key, false).y);
});
