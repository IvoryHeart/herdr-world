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
 * flower boxes, the door and its lamp) comes off, as does a tower's front,
 * so the desks inside show. Each part carries how it opens and the floor it
 * opens to in an `isleOpen` attribute, and one uniform opens them all in
 * the vertex shader: no draw call, no rebuild.
 */
export type IslesOpening = "stays" | "lowers" | "hides";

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
  for (const each of parts)
    if (!each.getAttribute(ATTRIBUTE))
      each.setAttribute(
        ATTRIBUTE,
        new Float32BufferAttribute(
          new Float32Array(each.getAttribute("position").count * 2),
          2,
        ),
      );
}

/** How far the houses are open, 0–1: shared by every material that opens. */
export type IslesOpenUniform = { value: number };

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
 * show. Only the islands' meshes use them; each of their geometries has the
 * attribute (`withOpenings`).
 */
export function createIslesOpenMaterials<T extends Material>(
  lit: T,
  glow: Material,
) {
  const open: IslesOpenUniform = { value: 0 };
  const opened = opening(lit.clone() as T, open);
  opening(glow, open);
  const depth = opening(
    new MeshDepthMaterial({ depthPacking: RGBADepthPacking }),
    open,
  );
  return {
    open,
    lit: opened,
    depth,
    dispose() {
      opened.dispose();
      depth.dispose();
    },
  };
}
