import { expect, test } from "bun:test";
import { BoxGeometry, type BufferGeometry, MeshStandardMaterial } from "three";
import {
  createIslesOpenMaterials,
  ISLES_GHOSTS,
  islesGhostId,
  islesGhostIds,
  islesGhostTag,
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
      fragmentShader: "void main() {\n#include <clipping_planes_fragment>\n}",
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.uniforms.uIslesOpen).toBe(opening.open);
    expect(shader.vertexShader).toContain("attribute vec2 isleOpen;");
    expect(shader.vertexShader).toContain("mix(1.0, 0.20, uIslesOpen)");
  }
  opening.dispose();
});

test("a building's parts carry its id, and one uniform draws the ghosted ones see-through in the lit, glow and roof materials, not the shadows", () => {
  // Ids are stable, never 0 (no building) and exact in a shader's float.
  for (const key of ["r1", "town-hall", "bus-depot", "observatory"]) {
    const id = islesGhostId(key);
    expect(id).toBe(islesGhostId(key));
    expect(id).toBeGreaterThan(0);
    expect(id).toBeLessThan(2 ** 20 + 1);
  }
  expect(islesGhostId("r1")).not.toBe(islesGhostId("r2"));
  const wall = new BoxGeometry(1, 2, 0.2).toNonIndexed();
  const grass = new BoxGeometry(1, 0.1, 1).toNonIndexed();
  islesGhostTag(wall, islesGhostId("r1"));
  withOpenings([wall, grass]);
  expect(wall.getAttribute("isleGhost").getX(5)).toBe(islesGhostId("r1"));
  // A part of no building merges with them, as 0.
  expect(grass.getAttribute("isleGhost").getX(0)).toBe(0);
  expect(grass.getAttribute("isleGhost").count).toBe(
    grass.getAttribute("position").count,
  );
  const glow = new MeshStandardMaterial();
  const roof = new MeshStandardMaterial();
  const opening = createIslesOpenMaterials(
    new MeshStandardMaterial(),
    glow,
    roof,
  );
  expect(opening.ghost.value).toEqual(new Array(ISLES_GHOSTS).fill(0));
  const compile = (material: { onBeforeCompile: (...a: never[]) => void }) => {
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: "void main() {\n#include <begin_vertex>\n}",
      fragmentShader: "void main() {\n#include <clipping_planes_fragment>\n}",
    };
    material.onBeforeCompile(shader as never, undefined as never);
    return shader;
  };
  for (const material of [opening.lit, glow, roof]) {
    const shader = compile(material);
    expect(shader.uniforms.uIslesGhost).toBe(opening.ghost);
    expect(shader.vertexShader).toContain("attribute float isleGhost;");
    expect(shader.vertexShader).toContain(
      `uniform float uIslesGhost[${ISLES_GHOSTS}];`,
    );
    // A quarter of a ghost's pixels stay: a fine screen door; none of a
    // gone one's, its id negated (port-58).
    expect(shader.fragmentShader).toContain("discard;");
    expect(shader.vertexShader).toContain("abs(uIslesGhost[i])");
    expect(shader.vertexShader).toContain("uIslesGhost[i] < 0.0 ? 2.0 : 1.0");
    expect(shader.fragmentShader).toContain("vIslesGhost > 1.5 ||");
  }
  expect(islesGhostIds(["a", "b"], new Set(["b"]))).toEqual([
    islesGhostId("a"),
    -islesGhostId("b"),
  ]);
  expect(compile(opening.depth).uniforms.uIslesGhost).toBeUndefined();
  opening.dispose();
});
