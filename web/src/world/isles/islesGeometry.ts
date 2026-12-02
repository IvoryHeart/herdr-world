import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { IslandLayout, IslandPlot } from "../spatial/islands";
import { ISLES_PALETTE } from "./islesPalette";

/**
 * One island's static geometry, merged into a single mesh with vertex
 * colours so it draws in one call with the shared island material (design
 * D2: merged per island per material). Low-poly and flat-shaded. Houses
 * and towers stand as plain massing blocks until they are drawn as houses.
 */

/** The grass top's height above the sea. */
const ISLES_GROUND = 0.9;
const SEGMENTS = 28;

/** A small deterministic hash of a string, 0–1. */
function islesHash(text: string, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

/** A gentle wobble of the shore by angle, the same for every layer. */
function shoreWobble(seed: string) {
  const a = islesHash(seed, 1) * Math.PI * 2;
  const b = islesHash(seed, 2) * Math.PI * 2;
  return (angle: number) =>
    0.35 * Math.sin(3 * angle + a) + 0.25 * Math.sin(5 * angle + b);
}

/** Pushes rim vertices out or in by the wobble, keeping the centre. */
function wobble(geometry: BufferGeometry, shore: (angle: number) => number) {
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.01) continue;
    const scale = (r + shore(Math.atan2(z, x))) / r;
    position.setXYZ(i, x * scale, position.getY(i), z * scale);
  }
  return geometry;
}

/** Non-indexed, one colour throughout, moved into place. */
function part(geometry: BufferGeometry, colour: number, x = 0, y = 0, z = 0) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute("uv");
  flat.translate(x, y, z);
  const c = new Color(colour);
  const colours = new Float32Array(flat.getAttribute("position").count * 3);
  for (let i = 0; i < colours.length; i += 3) {
    colours[i] = c.r;
    colours[i + 1] = c.g;
    colours[i + 2] = c.b;
  }
  flat.setAttribute("color", new Float32BufferAttribute(colours, 3));
  return flat;
}

function plotParts(plot: IslandPlot) {
  const civic = plot.kind === "civic";
  const parts = [
    part(
      new BoxGeometry(3.2, 0.12, 3.2),
      civic ? ISLES_PALETTE.civicPad : ISLES_PALETTE.pad,
      plot.x,
      ISLES_GROUND + 0.06,
      plot.z,
    ),
  ];
  const width = civic ? 2.8 : plot.kind === "tower" ? 2.4 : 2.2;
  const height = civic
    ? 2.2
    : plot.kind === "tower"
      ? 0.4 + plot.floors * 1.1
      : 1.6;
  parts.push(
    part(
      new BoxGeometry(width, height, width),
      civic ? ISLES_PALETTE.civicMassing : ISLES_PALETTE.massing,
      plot.x,
      ISLES_GROUND + 0.12 + height / 2,
      plot.z,
    ),
  );
  return parts;
}

/** The island's merged geometry, centred on its own origin. */
export function islandGeometry(island: IslandLayout): BufferGeometry {
  const r = island.radius;
  const shore = shoreWobble(island.key);
  const parts = [
    // Rock under the sea, narrowing downward.
    part(
      wobble(new CylinderGeometry(r * 1.02, r * 0.72, 3, SEGMENTS, 1), shore),
      ISLES_PALETTE.rockDeep,
      0,
      -1.45,
    ),
    // The beach, just above the sea.
    part(
      wobble(new CylinderGeometry(r, r * 1.02, 0.6, SEGMENTS, 1), shore),
      ISLES_PALETTE.sand,
      0,
      0.2,
    ),
    // The grass top, a step above the beach.
    part(
      wobble(new CylinderGeometry(r - 1.2, r - 0.9, 0.4, SEGMENTS, 1), shore),
      ISLES_PALETTE.grass,
      0,
      ISLES_GROUND - 0.2,
    ),
    ...island.plots.flatMap(plotParts),
  ];
  const merged = mergeGeometries(parts, false);
  for (const each of parts) each.dispose();
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/** What an island's geometry depends on: rebuilt only when this changes. */
export function islandSignature(island: IslandLayout) {
  return JSON.stringify([island.key, island.radius, island.plots]);
}
