import { expect, test } from "bun:test";
import { MeshStandardMaterial, PointLight } from "three";
import {
  type IslesInPlaceDrawing,
  IslesInPlaceMeshes,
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
  const meshes = new IslesInPlaceMeshes(new MeshStandardMaterial());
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
