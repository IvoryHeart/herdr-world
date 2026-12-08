import { expect, test } from "bun:test";
import { Color, Vector3 } from "three";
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
