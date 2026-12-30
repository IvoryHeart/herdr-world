import type { IslesRoom } from "./islesRoom";
import {
  type BufferGeometry,
  Float32BufferAttribute,
  type Material,
  MeshDepthMaterial,
  RGBADepthPacking,
} from "three";

/**
 * Houses opening close up, as the prototype's do (docs/design/world-view/
 * prototype.html, `updateHouses`): when the roofs come off, a house's walls
 * drop to a fifth of their height and its facade (window frames and glass,
 * flower boxes, the door and its lamp) comes off, so the desks inside show;
 * an office keeps its roof and opens in place instead (islesOffice.ts). Each part carries how it opens and the floor it
 * opens to in an `isleOpen` attribute, and one uniform opens them all in
 * the vertex shader: no draw call, no rebuild.
 */
export type IslesOpening = "stays" | "lowers" | "hides";

/**
 * A building drawn see-through (world-view design D11): each building's
 * parts carry its id (`islesGhostId`) in an `isleGhost` attribute, and the
 * ids in the ghost uniform (islesSight.ts judges which) draw as a fine
 * screen door, a quarter of their pixels, in the fragment stage: no draw
 * call, no rebuild. An id negated there is not drawn at all: a building
 * before the room in focus drops out (port-58). Up to ISLES_GHOSTS
 * buildings at once.
 */
export const ISLES_GHOSTS = 8;
const GHOST = "isleGhost";
export type IslesGhostUniform = { value: number[] };

/**
 * A building's id for the ghost uniform, from its plot key ("town-hall"
 * and "bus-depot" for the town's scenery): a 20-bit hash, never 0, exact
 * in a shader's float.
 */
export function islesGhostId(key: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash >>> 0) % 0xfffff) + 1;
}

/** The ghost uniform's ids for `keys`, a `gone` one's negated: not drawn. */
export function islesGhostIds(
  keys: readonly string[],
  gone?: ReadonlySet<string>,
): number[] {
  return keys.map((key) => islesGhostId(key) * (gone?.has(key) ? -1 : 1));
}

/** Marks `geometry` (non-indexed, in place) as part of building `id`. */
export function islesGhostTag(geometry: BufferGeometry, id: number) {
  const count = geometry.getAttribute("position").count;
  geometry.setAttribute(
    GHOST,
    new Float32BufferAttribute(new Float32Array(count).fill(id), 1),
  );
}

const KIND: Record<IslesOpening, number> = { stays: 0, lowers: 1, hides: 2 };
const ATTRIBUTE = "isleOpen";
/** How far a lowered wall stays up, as the prototype's (0.2). */
const LOWERED = 0.2;

/** Marks `geometry` (non-indexed, in place) to open `how`, down to `floor`. */
export function islesOpens(
  geometry: BufferGeometry,
  how: IslesOpening,
  floor: number,
) {
  if (how === "stays") return;
  const count = geometry.getAttribute("position").count;
  const values = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    values[i * 2] = KIND[how];
    values[i * 2 + 1] = floor;
  }
  geometry.setAttribute(ATTRIBUTE, new Float32BufferAttribute(values, 2));
}

/**
 * Gives every part the attribute (a part without it stays), so the parts
 * merge and the opening shader always reads its own attribute.
 */
export function withOpenings(parts: readonly BufferGeometry[]) {
  for (const each of parts) {
    if (!each.getAttribute(GHOST))
      each.setAttribute(
        GHOST,
        new Float32BufferAttribute(
          new Float32Array(each.getAttribute("position").count),
          1,
        ),
      );
    if (!each.getAttribute(ATTRIBUTE))
      each.setAttribute(
        ATTRIBUTE,
        new Float32BufferAttribute(
          new Float32Array(each.getAttribute("position").count * 2),
          2,
        ),
      );
  }
}

/** How far the houses are open, 0–1: shared by every material that opens. */
export type IslesOpenUniform = { value: number };

/**
 * Draws `material`'s ghosted buildings as a screen door. Chained after its
 * own hooks.
 */
function ghosting<T extends Material>(material: T, ghost: IslesGhostUniform) {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uIslesGhost = ghost;
    shader.vertexShader = `attribute float ${GHOST};\nuniform float uIslesGhost[${ISLES_GHOSTS}];\nvarying float vIslesGhost;\n${shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vIslesGhost = 0.0;
      for (int i = 0; i < ${ISLES_GHOSTS}; i++)
        if (${GHOST} > 0.5 && abs(${GHOST} - abs(uIslesGhost[i])) < 0.5)
          vIslesGhost = uIslesGhost[i] < 0.0 ? 2.0 : 1.0;`,
    )}`;
    shader.fragmentShader = `varying float vIslesGhost;\n${shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
      if (vIslesGhost > 1.5 || (vIslesGhost > 0.5 && mod(floor(gl_FragCoord.x), 2.0) + mod(floor(gl_FragCoord.y), 2.0) > 0.5)) discard;`,
    )}`;
  };
  material.customProgramCacheKey = () => `${key()}|isles-ghost`;
  return material;
}

/** Opens `material`'s geometry by the uniform (its shader's vertex stage). */
function opening<T extends Material>(material: T, open: IslesOpenUniform) {
  // After the material's own hook (the glow's lamps, islesGlow.ts).
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uIslesOpen = open;
    shader.vertexShader = `attribute vec2 ${ATTRIBUTE};\nuniform float uIslesOpen;\n${shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      if (${ATTRIBUTE}.x > 1.5) {
        // Off: every vertex to one point, so nothing is drawn.
        if (uIslesOpen > 0.3) transformed = vec3(0.0, ${ATTRIBUTE}.y - 1.0, 0.0);
      } else if (${ATTRIBUTE}.x > 0.5) {
        transformed.y = ${ATTRIBUTE}.y + (transformed.y - ${ATTRIBUTE}.y) * mix(1.0, ${LOWERED.toFixed(2)}, uIslesOpen);
      }`,
    )}`;
  };
  material.customProgramCacheKey = () => `${key()}|isles-open`;
  return material;
}

/**
 * The islands' own materials that open: a copy of the lit material, the
 * glow material, and the shadows' depth material, so walls cast what they
 * show; the lit, glow and roof materials draw ghosted buildings see-through
 * (their shadows stay). Only the islands' meshes use them; each of their geometries has the
 * attribute (`withOpenings`).
 */
export function createIslesOpenMaterials<T extends Material>(
  lit: T,
  glow: Material,
  roof?: Material,
  /** Slides the buildings apart for one opened in place (islesRoom.ts). */
  room?: Pick<IslesRoom, "moving">,
) {
  const open: IslesOpenUniform = { value: 0 };
  const ghost: IslesGhostUniform = {
    value: new Array<number>(ISLES_GHOSTS).fill(0),
  };
  const opened = ghosting(opening(lit.clone() as T, open), ghost);
  ghosting(opening(glow, open), ghost);
  if (roof) ghosting(roof, ghost);
  const depth = opening(
    new MeshDepthMaterial({ depthPacking: RGBADepthPacking }),
    open,
  );
  if (room)
    for (const material of [opened, glow, depth, ...(roof ? [roof] : [])])
      room.moving(material);
  return {
    open,
    ghost,
    lit: opened,
    depth,
    dispose() {
      opened.dispose();
      depth.dispose();
    },
  };
}
