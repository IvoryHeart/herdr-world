import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  Float32BufferAttribute,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ISLES_PALETTE } from "./islesPalette";

/**
 * The World view's low-poly parts (design D2, D8): each one non-indexed, in
 * one vertex colour, so a builder can merge an island's parts into one
 * geometry that draws in one call with the shared material.
 */

const GREY = new Color(ISLES_PALETTE.stale);

/** Non-indexed, one colour throughout, turned and moved into place. */
export function part(
  geometry: BufferGeometry,
  colour: number | string,
  x = 0,
  y = 0,
  z = 0,
  grey = false,
  turn = 0,
) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute("uv");
  if (turn) flat.rotateY(turn);
  flat.translate(x, y, z);
  const c = new Color(colour);
  if (grey) c.lerp(GREY, 0.75);
  const colours = new Float32Array(flat.getAttribute("position").count * 3);
  for (let i = 0; i < colours.length; i += 3) {
    colours[i] = c.r;
    colours[i + 1] = c.g;
    colours[i + 2] = c.b;
  }
  flat.setAttribute("color", new Float32BufferAttribute(colours, 3));
  return flat;
}

export const box = (w: number, h: number, d: number) =>
  new BoxGeometry(w, h, d);

export function merge(parts: BufferGeometry[]) {
  const merged = mergeGeometries(parts, false);
  for (const each of parts) each.dispose();
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}
