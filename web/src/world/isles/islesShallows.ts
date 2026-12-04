import type { IslandLayout } from "../spatial/islands";
import { shoreWobble } from "./islesPlaces";

/** How far out from a shore the shallows reach, in metres. */
export const ISLES_SHALLOWS_REACH = 6;
/** The field's finest texel, in metres, and its largest side, in texels. */
const TEXEL = 0.5;
const MAX_SIDE = 512;

/**
 * How far each point of the sea is from the nearest island's shore (design
 * D8: the shallows and foam): a square of `side` × `side` bytes over the
 * world from (`x0`, `z0`), `span` metres across, row by row along z, each
 * the distance from 0 (at or inside a shore) to 255 (`ISLES_SHALLOWS_REACH`
 * or further). Built once per layout from the same wobbled shore as each
 * beach (islesPlaces.ts `shoreWobble`), so the sea's shader reads one texel
 * a pixel however many islands there are.
 */
export type IslesShallowsField = {
  data: Uint8Array;
  side: number;
  x0: number;
  z0: number;
  span: number;
};

/** The field for these islands, or null with none. */
export function islesShallowsField(
  islands: readonly IslandLayout[],
): IslesShallowsField | null {
  if (!islands.length) return null;
  const pad = ISLES_SHALLOWS_REACH + 1;
  const x0 = Math.min(...islands.map((i) => i.x - i.radius)) - pad;
  const z0 = Math.min(...islands.map((i) => i.z - i.radius)) - pad;
  const x1 = Math.max(...islands.map((i) => i.x + i.radius)) + pad;
  const z1 = Math.max(...islands.map((i) => i.z + i.radius)) + pad;
  const span = Math.max(x1 - x0, z1 - z0);
  const side = Math.min(MAX_SIDE, Math.max(64, Math.ceil(span / TEXEL)));
  const step = span / side;
  const data = new Uint8Array(side * side).fill(255);
  for (const island of islands) {
    const shore = shoreWobble(island.key);
    const reach = island.radius + pad;
    const col0 = Math.max(0, Math.floor((island.x - reach - x0) / step));
    const col1 = Math.min(side - 1, Math.ceil((island.x + reach - x0) / step));
    const row0 = Math.max(0, Math.floor((island.z - reach - z0) / step));
    const row1 = Math.min(side - 1, Math.ceil((island.z + reach - z0) / step));
    for (let row = row0; row <= row1; row++) {
      const dz = z0 + (row + 0.5) * step - island.z;
      for (let col = col0; col <= col1; col++) {
        const dx = x0 + (col + 0.5) * step - island.x;
        const out =
          Math.hypot(dx, dz) - island.radius - shore(Math.atan2(dz, dx));
        const value = Math.round(
          (Math.min(ISLES_SHALLOWS_REACH, Math.max(0, out)) /
            ISLES_SHALLOWS_REACH) *
            255,
        );
        const at = row * side + col;
        if (value < data[at]!) data[at] = value;
      }
    }
  }
  return { data, side, x0, z0, span };
}
