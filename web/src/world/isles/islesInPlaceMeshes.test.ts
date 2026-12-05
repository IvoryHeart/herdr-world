import { expect, test } from "bun:test";
import { MeshBasicMaterial, MeshStandardMaterial, PointLight } from "three";
import {
  type IslesInPlaceDrawing,
  IslesInPlaceMeshes,
  islesFacingWalls,
} from "./islesInPlaceMeshes";

/*
 * The open place's warm light (world-view design D7) stays in the scene from
 * the start, dark while no place is open: three.js leaves a hidden light out
 * of every lit shader's light count, so a light that came and went would
 * compile every lit shader again the first time a place opened.
 */

const drawing: IslesInPlaceDrawing = {
  key: "apartments",
  at: { x: 0, y: 1, z: 0 },
  size: { w: 3, h: 2, d: 3 },
  rise: 2,
  walls: 0xffffff,
  facts: "",
  inside: [],
  upper: [],
};

test("the room light is always in the scene, lit only while a place is open", () => {
  const meshes = new IslesInPlaceMeshes(
    new MeshStandardMaterial(),
    new MeshBasicMaterial(),
  );
  const light = meshes.group.children.find(
    (child): child is PointLight => child instanceof PointLight,
  )!;
  const seen: [boolean, number][] = [];
  const look = () => seen.push([light.visible, light.intensity]);
  look();
  meshes.set(drawing);
  meshes.frame(0, 0, 0);
  look();
  meshes.frame(1, 0, 1);
  look();
  meshes.frame(0, 0, 1);
  look();
  meshes.set(null);
  meshes.frame(0, 0, 1);
  look();
  expect(seen.map(([visible]) => visible)).toEqual([
    true,
    true,
    true,
    true,
    true,
  ]);
  expect(seen.map(([, intensity]) => intensity > 0)).toEqual([
    false,
    false,
    true,
    false,
    false,
  ]);
  // Brighter at night.
  meshes.set(drawing);
  meshes.frame(1, 0, 0);
  const day = light.intensity;
  meshes.frame(1, 0, 1);
  expect(light.intensity).toBeGreaterThan(day);
  meshes.dispose();
});

/*
 * Turning round an open place (the cutaway, design D7): a wall of its own
 * that faces the camera comes down, so no turn puts it over the floor; the
 * walls stand again when the place closes.
 */

const shellOf = (meshes: IslesInPlaceMeshes) =>
  meshes.group.children.find(
    (child) => child.name === "isles-in-place-shell",
  ) as unknown as {
    geometry: { getAttribute(name: string): { count: number } };
  };

test("a wall of the open place that faces the camera comes down; closed, every wall stands", () => {
  expect(islesFacingWalls(0)).toEqual([]);
  expect(islesFacingWalls(Math.PI)).toEqual(["back"]);
  expect(islesFacingWalls(Math.PI / 2)).toEqual(["right"]);
  expect(islesFacingWalls(-Math.PI / 2)).toEqual(["left"]);
  expect(islesFacingWalls((3 * Math.PI) / 4)).toEqual(["back", "right"]);
  // A place turned to face +x sees the camera at +x square on.
  expect(islesFacingWalls(Math.PI / 2, Math.PI / 2)).toEqual([]);

  const meshes = new IslesInPlaceMeshes(
    new MeshStandardMaterial(),
    new MeshBasicMaterial(),
  );
  meshes.set(drawing);
  const vertices = () =>
    shellOf(meshes).geometry.getAttribute("position").count;
  meshes.frame(1, 0, 0, 0);
  const whole = vertices();
  meshes.frame(1, 0, 0, Math.PI);
  expect(vertices()).toBe((whole * 3) / 4);
  meshes.frame(1, 0, 0, (3 * Math.PI) / 4);
  expect(vertices()).toBe(whole / 2);
  // Closed (open 0), every wall stands from any side.
  meshes.frame(0, 0, 0, Math.PI);
  expect(vertices()).toBe(whole);
  meshes.dispose();
});
