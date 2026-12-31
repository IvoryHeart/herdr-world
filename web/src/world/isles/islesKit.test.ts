import { expect, test } from "bun:test";
import { Color, SRGBColorSpace } from "three";
import { type IslesKitParts, IslesKit } from "./islesKit";

/*
 * The prototype kit's floors (islesKit.ts): the prototype's parquet and
 * herringbone band textures, as geometry.
 */

function baked(draw: (k: IslesKit) => void) {
  const k = new IslesKit();
  draw(k);
  const out: IslesKitParts = { lit: [], glow: [] };
  k.bake(out, { x: 0, y: 0, z: 0 }, { scale: 1 });
  return out.lit.map((part) => {
    part.computeBoundingBox();
    const box = part.boundingBox!;
    const at = part.getAttribute("color");
    const colour = new Color().setRGB(at.getX(0), at.getY(0), at.getZ(0));
    const hsl = { h: 0, s: 0, l: 0 };
    colour.getHSL(hsl, SRGBColorSpace);
    const size = { x: box.max.x - box.min.x, z: box.max.z - box.min.z };
    const centre = {
      x: (box.max.x + box.min.x) / 2,
      z: (box.max.z + box.min.z) / 2,
    };
    part.dispose();
    return { hsl, size, centre };
  });
}

test("a parquet floor is short boards in rows offset by half a board, each its own shade of the prototype's wood", () => {
  const boards = baked((k) => k.parquet(6, 1.2, 0, 0, 0)).slice(1);
  const rows = [...new Set(boards.map((b) => b.centre.z.toFixed(3)))];
  expect(rows.length).toBe(4);
  // Whole boards are a tenth of the floor long, less the joint.
  const whole = boards.filter((b) => b.size.x > 0.5);
  for (const board of whole) expect(board.size.x).toBeCloseTo(0.6 - 0.016, 3);
  // The second row's joints fall half a board from the first's.
  const joints = (row: string) =>
    boards
      .filter((b) => b.centre.z.toFixed(3) === row)
      .map((b) => b.centre.x - b.size.x / 2)
      .filter((x) => x > -2.99);
  const first = joints(rows[0]!);
  const second = joints(rows[1]!);
  expect(first.some((x) => second.some((y) => Math.abs(x - y) < 0.01))).toBe(
    false,
  );
  // Shades within the prototype's hsl ranges, and not all one.
  for (const { hsl } of boards) {
    expect(hsl.h * 360).toBeGreaterThan(25.5);
    expect(hsl.h * 360).toBeLessThan(32.5);
    expect(hsl.l * 100).toBeGreaterThan(39.5);
    expect(hsl.l * 100).toBeLessThan(49.5);
  }
  expect(new Set(boards.map((b) => b.hsl.l.toFixed(3))).size).toBeGreaterThan(
    boards.length / 2,
  );
});

test("a herringbone band's slats lean one way then the other along it", () => {
  const [ground, ...slats] = baked((k) => k.herringbone(4, 0.5, 0, 0, 0));
  expect(ground!.size.x).toBeCloseTo(4, 3);
  expect(slats.length).toBe(Math.floor(4 / (0.5 * 0.25)));
  // A leaning slat's footprint is wider across the band than a square one.
  for (const slat of slats) expect(slat.size.z).toBeGreaterThan(0.5 * 0.2);
  const tones = slats.map((s) => s.hsl.l.toFixed(3));
  expect(new Set(tones).size).toBe(2);
  expect(tones[0]).not.toBe(tones[1]);
});

test("a flat paint joins the glow parts with its colour stored negated, which the glow shader shows as it is, brighter at night", async () => {
  const { flat, lit } = await import("./islesKit");
  const { createIslesGlow } = await import("./islesGlow");
  const k = new IslesKit();
  k.box(1, 1, 1, flat("#f0c35a"), 0, 0, 0);
  k.box(1, 1, 1, lit("#f0c35a"), 2, 0, 0);
  const out: IslesKitParts = { lit: [], glow: [] };
  k.bake(out, { x: 0, y: 0, z: 0 }, { scale: 1 });
  expect(out.lit).toHaveLength(1);
  expect(out.glow).toHaveLength(1);
  const gold = new Color("#f0c35a");
  const stored = out.glow[0]!.getAttribute("color");
  expect(stored.getX(0)).toBeCloseTo(-gold.r, 6);
  expect(stored.getZ(0)).toBeCloseTo(-gold.b, 6);
  expect(out.lit[0]!.getAttribute("color").getX(0)).toBeCloseTo(gold.r, 6);
  // The shader shows a negated part as its own colour, times its gain: 1
  // by day, more at night so the night's tone mapping leaves it as bright.
  const glow = createIslesGlow();
  const shader = {
    uniforms: {} as Record<string, { value: number }>,
    vertexShader: "#include <begin_vertex>",
    fragmentShader: "#include <color_fragment>",
  };
  glow.material.onBeforeCompile(shader as never, null as never);
  expect(shader.fragmentShader).toContain(
    "if (vColor.r < 0.0) diffuseColor.rgb = -vColor.rgb * uIslesFlat;",
  );
  glow.night(0);
  expect(shader.uniforms.uIslesFlat!.value).toBe(1);
  glow.night(1);
  expect(shader.uniforms.uIslesFlat!.value).toBeGreaterThan(1);
  glow.dispose();
  for (const part of [...out.lit, ...out.glow]) part.dispose();
});
