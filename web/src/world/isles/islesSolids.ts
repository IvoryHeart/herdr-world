import { type Box3, type BufferGeometry, Ray, Triangle, Vector3 } from "three";
import { ISLES_BUS_DEPOT, type IslandPlot } from "../spatial/islands";
import { islesCivicArt, islesTownScenery } from "./islesCivicArt";
import type { IslesDressing } from "./islesDressing";
import { civicBuilding } from "./islesGeometry";

/**
 * A civic building as it is drawn, for a press to land on: the Observatory's
 * box is as wide as its hall and as tall as its dome, and the air beside the
 * dome is no part of it. Judged against the very parts the building is drawn
 * from (islesCivicArt.ts), so the two never disagree. The box stays the first
 * and cheap test (islesSight.ts); a building's parts are made once, when a
 * press or hover first meets its box.
 */

/** Its parts about its own middle on the ground plan, at their drawn height. */
type Solid = readonly { geometry: BufferGeometry; box: Box3 }[];

/**
 * Where a building's box stands from what its parts are drawn about; null
 * for one judged by its box. The Apartments are: how many blocks they have
 * is World's to say, and their box fits their flat roofs.
 */
function drawing(key: string): {
  draw(out: IslesDressing): void;
  /** The box's middle, in the parts' own frame. */
  middle: { x: number; z: number };
} | null {
  if (key === "bus-depot")
    return {
      draw: (out) => void islesTownScenery(out, false, ["town-hall"]),
      middle: ISLES_BUS_DEPOT,
    };
  if (key === "apartments") return null;
  return {
    draw: (out) =>
      void islesCivicArt({ key, kind: "civic", x: 0, z: 0 } as IslandPlot, out),
    middle: { x: 0, z: civicBuilding(key).dz },
  };
}

type Known = { parts: Solid; middle: { x: number; z: number } };
const solids = new Map<string, Known | null>();

function solidOf(key: string): Known | null {
  const made = solids.get(key);
  if (made !== undefined) return made;
  const one = drawing(key);
  const out: IslesDressing = { lit: [], glow: [] };
  one?.draw(out);
  const parts = [...out.lit, ...out.glow].map((geometry) => {
    geometry.computeBoundingBox();
    return { geometry, box: geometry.boundingBox! };
  });
  const known = one && parts.length ? { parts, middle: one.middle } : null;
  solids.set(key, known);
  return known;
}

const scratch = new Vector3();
const triangle = new Triangle();

/**
 * Where `ray` first and last meets the building `key`, whose box stands at
 * `box`, in metres along it: null when it passes the building by, undefined
 * when the building is judged by its box.
 */
export function islesSolidSpan(
  key: string,
  box: Box3,
  ray: Ray,
): { near: number; far: number } | null | undefined {
  const solid = solidOf(key);
  if (!solid) return undefined;
  const local = new Ray(
    new Vector3(
      ray.origin.x - (box.min.x + box.max.x) / 2 + solid.middle.x,
      ray.origin.y,
      ray.origin.z - (box.min.z + box.max.z) / 2 + solid.middle.z,
    ),
    ray.direction,
  );
  let near = Number.POSITIVE_INFINITY;
  let far = Number.NEGATIVE_INFINITY;
  for (const { geometry, box: bounds } of solid.parts) {
    if (!local.intersectsBox(bounds)) continue;
    const at = geometry.getAttribute("position");
    const index = geometry.index;
    const corners = index ? index.count : at.count;
    for (let n = 0; n < corners; n += 3) {
      const corner = (k: number) => (index ? index.getX(n + k) : n + k);
      triangle.a.fromBufferAttribute(at, corner(0));
      triangle.b.fromBufferAttribute(at, corner(1));
      triangle.c.fromBufferAttribute(at, corner(2));
      const hit = local.intersectTriangle(
        triangle.a,
        triangle.b,
        triangle.c,
        false,
        scratch,
      );
      if (!hit) continue;
      const along = hit.distanceTo(local.origin);
      near = Math.min(near, along);
      far = Math.max(far, along);
    }
  }
  return far < near ? null : { near, far };
}
