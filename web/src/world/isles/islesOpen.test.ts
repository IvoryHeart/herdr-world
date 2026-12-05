import { expect, test } from "bun:test";
import { BoxGeometry, type BufferGeometry, MeshStandardMaterial } from "three";
import {
  createIslesOpenMaterials,
  islesOpens,
  withOpenings,
} from "./islesOpen";

test("parts carry how they open and the floor they open to; the rest stay", () => {
  const wall = new BoxGeometry(1, 2, 0.2).toNonIndexed();
  const glass = new BoxGeometry(0.5, 0.5, 0.1).toNonIndexed();
  const desk = new BoxGeometry(1, 0.1, 0.5).toNonIndexed();
  islesOpens(wall, "lowers", 0.3);
  islesOpens(glass, "hides", 0.3);
  islesOpens(desk, "stays", 0.3);
  expect(desk.getAttribute("isleOpen")).toBeUndefined();
  withOpenings([wall, glass, desk]);
  const first = (geometry: BufferGeometry) => {
    const values = geometry.getAttribute("isleOpen");
    return [values.getX(0), values.getY(0)];
  };
  expect(first(wall)[0]).toBe(1);
  expect(first(wall)[1]).toBeCloseTo(0.3, 6);
  expect(first(glass)[0]).toBe(2);
  expect(first(desk)).toEqual([0, 0]);
  // Every vertex carries it, so the parts merge.
  for (const each of [wall, glass, desk])
    expect(each.getAttribute("isleOpen").count).toBe(
      each.getAttribute("position").count,
    );
});

test("one uniform opens the islands' copy of the lit material, the glow and the shadows", () => {
  const lit = new MeshStandardMaterial();
  const glow = new MeshStandardMaterial();
  const opening = createIslesOpenMaterials(lit, glow);
  expect(opening.lit).not.toBe(lit);
  expect(lit.onBeforeCompile.toString()).not.toContain("uIslesOpen");
  for (const material of [opening.lit, glow, opening.depth]) {
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: "void main() {\n#include <begin_vertex>\n}",
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.uniforms.uIslesOpen).toBe(opening.open);
    expect(shader.vertexShader).toContain("attribute vec2 isleOpen;");
    expect(shader.vertexShader).toContain("mix(1.0, 0.20, uIslesOpen)");
  }
  opening.dispose();
});
