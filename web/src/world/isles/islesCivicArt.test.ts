import { expect, test } from "bun:test";
import { Color, Vector3 } from "three";
import { harnessColour } from "../../../../shared/harnessLabels";
import type { IslandPlot } from "../spatial/islands";
import { islesCivicArt } from "./islesCivicArt";
import type { IslesDressing } from "./islesDressing";

/*
 * The town centre's square (islesCivicArt.ts): the prototype's café stands
 * on its rear left, a kiosk under a teal roof with a striped awning.
 */

/** A part's colour, as the hex it was given. */
function colourOf(part: IslesDressing["lit"][number]) {
  const at = part.getAttribute("color");
  return `#${new Color().setRGB(at.getX(0), at.getY(0), at.getZ(0)).getHexString()}`;
}

function centreOf(part: IslesDressing["lit"][number]) {
  part.computeBoundingBox();
  return part.boundingBox!.getCenter(new Vector3());
}

test("the square has the prototype's café on its rear left: a teal roof over a striped awning", () => {
  const plot = { key: "town-centre", kind: "civic", x: 0, z: 0 } as IslandPlot;
  const out: IslesDressing = { lit: [], glow: [] };
  islesCivicArt(plot, out);
  const roof = out.lit.filter((part) => colourOf(part) === "#2f5d61");
  expect(roof.length).toBe(1);
  const at = centreOf(roof[0]!);
  // Rear left of the square: left of and behind its centre.
  expect(at.x).toBeLessThan(0);
  expect(at.z).toBeLessThan(0);
  // The awning's stripes, teal and cream in turn, under the roof's eave.
  const stripes = out.lit.filter((part) => {
    const colour = colourOf(part);
    if (colour !== "#2c6b70" && colour !== "#f4efe6") return false;
    const centre = centreOf(part);
    return (
      Math.hypot(centre.x - at.x, centre.z - at.z) < 1.5 &&
      centre.y < at.y &&
      centre.y > at.y * 0.6
    );
  });
  expect(stripes.length).toBe(7);
  for (const part of [...out.lit, ...out.glow]) part.dispose();
});

test("the Library is the prototype's stone with a shingled roof: block courses on its front, tile courses on both slopes", () => {
  const plot = { key: "library", kind: "civic", x: 0, z: 0 } as IslandPlot;
  const out: IslesDressing = { lit: [], glow: [] };
  islesCivicArt(plot, out);
  const of = (hex: string) => out.lit.filter((part) => colourOf(part) === hex);
  // Mortar: a line per course and a joint per block, staggered.
  expect(of("#cbbd9f").length).toBeGreaterThan(60);
  // Shingle courses in two tones, on the slope in front and the one behind.
  const courses = [...of("#2a6b6b"), ...of("#33797a")].map(centreOf);
  expect(courses.some((at) => at.z > 0)).toBe(true);
  expect(courses.some((at) => at.z < -0.5)).toBe(true);
  expect(of("#1f5a5c").length).toBeGreaterThan(courses.length * 4);
  for (const part of [...out.lit, ...out.glow]) part.dispose();
});

test("the Apartments' fronts are sandstone blocks, each block's pilasters its harness's pale tint", () => {
  const plot = { key: "apartments", kind: "civic", x: 0, z: 0 } as IslandPlot;
  const out: IslesDressing = { lit: [], glow: [] };
  islesCivicArt(plot, out, { harnesses: ["claude"] });
  const of = (hex: string) => out.lit.filter((part) => colourOf(part) === hex);
  expect(of("#cdb68c").length).toBeGreaterThan(60);
  const colour = new Color(harnessColour("claude"));
  const tint = `#${colour.clone().lerp(new Color("#f6efe2"), 0.7).getHexString()}`;
  // Two full-height pilasters in the tint; the full colour only on trim.
  const pilasters = of(tint).filter((part) => {
    part.computeBoundingBox();
    const box = part.boundingBox!;
    return box.max.y - box.min.y > 1;
  });
  expect(pilasters.length).toBe(2);
  const full = of(`#${colour.getHexString()}`).filter((part) => {
    part.computeBoundingBox();
    const box = part.boundingBox!;
    return box.max.y - box.min.y > 1;
  });
  expect(full.length).toBe(0);
  // Its colour is on its front alone: nothing in it stands on the roof.
  const eaves = Math.max(
    ...of("#8f8f94").map((part) => {
      part.computeBoundingBox();
      return part.boundingBox!.min.y;
    }),
  );
  const colours = of(`#${colour.getHexString()}`);
  expect(colours.length).toBeGreaterThan(0);
  for (const part of colours) expect(centreOf(part).y).toBeLessThan(eaves);
  for (const part of [...out.lit, ...out.glow]) part.dispose();
});

test("the Post office's gable carries the prototype's envelope clock: a cream disc, a brown rim and a red envelope", () => {
  const plot = { key: "post-office", kind: "civic", x: 0, z: 0 } as IslandPlot;
  const out: IslesDressing = { lit: [], glow: [] };
  islesCivicArt(plot, out);
  const disc = out.lit.filter((part) => colourOf(part) === "#f7f1e2");
  const rim = out.lit.filter((part) => colourOf(part) === "#6e4a30");
  const envelope = out.lit.filter((part) => colourOf(part) === "#7a2633");
  expect(disc.length).toBe(1);
  expect(rim.length).toBe(1);
  // Four sides and the flap's two strokes, all on the disc.
  expect(envelope.length).toBe(6);
  const at = centreOf(disc[0]!);
  for (const stroke of envelope) {
    const centre = centreOf(stroke);
    expect(Math.hypot(centre.x - at.x, centre.y - at.y)).toBeLessThan(0.35);
    expect(centre.z).toBeGreaterThan(at.z);
  }
});
