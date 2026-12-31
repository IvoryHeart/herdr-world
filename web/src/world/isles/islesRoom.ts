import {
  type BufferGeometry,
  Float32BufferAttribute,
  type Material,
  MeshDepthMaterial,
  RGBADepthPacking,
  Vector2,
  Vector4,
} from "three";
import {
  ROOM_OPENINGS,
  roomGrowth,
  type RoomOpening,
} from "../spatial/makeRoom";
import { islesGhostId } from "./islesOpen";
import { ISLES_GROUND } from "./islesPlaces";
import type { IslesRoad } from "./islesStreets";

/**
 * Making room on the graphics card (world-view design D7): the islands'
 * merged meshes slide apart for a building opened in place by the rule of
 * spatial/makeRoom.ts. Each vertex carries the point it moves as, its
 * anchor, in its island's own metres: a building the street before its door
 * (islesStreets.ts `islesStandings`), a tree its centre, a street its end,
 * the coast and the ground themselves (`islesAnchored`).
 * The openings are uniforms every such material shares, so a frame of the
 * movement writes a few numbers: no rebuild, no upload, no draw call.
 *
 * The opening building's own massing folds into the ground as it opens and
 * its campus (islesCampus.ts) takes its place: each building's parts carry
 * its id, and its opening's says how far it has folded.
 *
 * A mesh on the opening's island moves vertex by vertex; any other island's
 * moves as one, by its centre, which the shader reads from its mesh's
 * place, so an island's mesh stands at the island's centre and never turns.
 * A mesh without anchors, drawn with a material the islands share (an open
 * place's lamps, the bridges' halos), stays: what places it moves it.
 */
const ANCHOR = "isleAnchor";

/** Writes the anchor `at` gives each vertex, marked as one that moves, and its building's id. */
function anchor(
  geometry: BufferGeometry,
  at: (vertex: number) => readonly [number, number],
  building = 0,
) {
  const count = geometry.getAttribute("position").count;
  const values = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const [x, z] = at(i);
    values.set([x, z, 1, building], i * 4);
  }
  geometry.setAttribute(ANCHOR, new Float32BufferAttribute(values, 4));
  return geometry;
}

/** Anchors each part of an object, building `id`'s if any, at (x, z): it moves whole. */
export function islesAnchored<T extends BufferGeometry>(
  parts: readonly T[],
  x: number,
  z: number,
  id = 0,
) {
  for (const geometry of parts)
    if (!geometry.getAttribute(ANCHOR)) anchor(geometry, () => [x, z], id);
  return parts;
}

/**
 * Anchors a street at its two ends, so it stretches along its length and
 * keeps its width: each vertex moves as the end it is nearer, or as the
 * point that end `moves` as.
 */
export function islesAnchoredAlong(
  geometry: BufferGeometry,
  {
    ax,
    az,
    bx,
    bz,
    moves,
  }: Pick<IslesRoad, "ax" | "az" | "bx" | "bz" | "moves">,
) {
  const a = moves?.a ?? { x: ax, z: az };
  const b = moves?.b ?? { x: bx, z: bz };
  const position = geometry.getAttribute("position");
  const mx = (ax + bx) / 2;
  const mz = (az + bz) / 2;
  return anchor(geometry, (i) =>
    (position.getX(i) - mx) * (bx - ax) + (position.getZ(i) - mz) * (bz - az) >
    0
      ? [b.x, b.z]
      : [a.x, a.z],
  );
}

/** Gives every part without an anchor its own ground point: it stretches. */
export function withAnchors(parts: readonly BufferGeometry[]) {
  for (const geometry of parts) {
    if (geometry.getAttribute(ANCHOR)) continue;
    const position = geometry.getAttribute("position");
    anchor(geometry, (i) => [position.getX(i), position.getZ(i)]);
  }
  return parts;
}

/** A folded building lies under the grass. */
const FOLDED = ISLES_GROUND - 0.12;

/** How much sooner it has folded than its campus has unfolded. */
const FOLD = 2.5;

/** The openings as every moving material reads them. */
export function createIslesRoom() {
  const vectors = <T>(make: () => T) =>
    Array.from({ length: ROOM_OPENINGS }, make);
  const uniforms = {
    /** Each opening's closed footprint: its centre, and half its size. */
    uIslesRoomBase: { value: vectors(() => new Vector4(0, 0, 1, 1)) },
    /** How far each side of it moves out now. */
    uIslesRoomGrow: { value: vectors(() => new Vector2()) },
    /** Its island's centre, its building's id, and how far it has folded. */
    uIslesRoomIsland: { value: vectors(() => new Vector4(0, 0, 0, 0)) },
  };
  const VERTEX = `attribute vec4 ${ANCHOR};
uniform vec4 uIslesRoomBase[${ROOM_OPENINGS}];
uniform vec2 uIslesRoomGrow[${ROOM_OPENINGS}];
uniform vec4 uIslesRoomIsland[${ROOM_OPENINGS}];
vec2 islesRoom() {
  vec2 island = modelMatrix[3].xz;
  vec2 shift = vec2(0.0);
  for (int i = 0; i < ${ROOM_OPENINGS}; i++) {
    vec2 at = island;
    if (distance(island, uIslesRoomIsland[i].xy) < 0.01) {
      // The opening building itself stands still in its own cut.
      if (${ANCHOR}.w > 0.5 && abs(${ANCHOR}.w - uIslesRoomIsland[i].z) < 0.5) continue;
      at += ${ANCHOR}.xy;
    }
    shift += uIslesRoomGrow[i] * clamp((at - uIslesRoomBase[i].xy) / uIslesRoomBase[i].zw, -1.0, 1.0);
  }
  return shift * ${ANCHOR}.z;
}
float islesFold(float y) {
  for (int i = 0; i < ${ROOM_OPENINGS}; i++)
    if (${ANCHOR}.w > 0.5 && abs(${ANCHOR}.w - uIslesRoomIsland[i].z) < 0.5 && distance(modelMatrix[3].xz, uIslesRoomIsland[i].xy) < 0.01)
      y = mix(y, ${FOLDED.toFixed(3)}, uIslesRoomIsland[i].w);
  return y;
}
`;
  /**
   * Moves `material`'s geometry; chained after its own hooks. The ground's
   * texture stays where it lies on the map, so it is uncovered, not pulled.
   */
  const moving = <T extends Material>(material: T, ground = false): T => {
    const before = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader =
        VERTEX +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          "transformed.xz += islesRoom();\ntransformed.y = islesFold(transformed.y);\n#include <project_vertex>",
        );
      if (ground)
        shader.vertexShader = shader.vertexShader.replace(
          "#include <project_vertex>",
          "vMapUv += (mapTransform * vec3(islesRoom(), 0.0)).xy;\n#include <project_vertex>",
        );
      // The lamps' halos' own shader has no such stage (islesHalos.ts).
      shader.vertexShader = shader.vertexShader.replace(
        "vec4(position, 1.0)",
        "vec4(position + vec3(islesRoom(), 0.0).xzy, 1.0)",
      );
    };
    material.customProgramCacheKey = () => `${key()}|isles-room`;
    return material;
  };
  const depth = moving(
    new MeshDepthMaterial({ depthPacking: RGBADepthPacking }),
  );
  return {
    moving,
    /** The shadows' material for a moving mesh that opens no other way. */
    depth,
    /** Takes the openings now; true when a frame must be drawn for it. */
    set(openings: readonly RoomOpening[]) {
      let changed = false;
      for (let i = 0; i < ROOM_OPENINGS; i++) {
        const opening = openings[i];
        const grow = opening ? roomGrowth(opening) : { w: 0, d: 0 };
        const now = uniforms.uIslesRoomGrow.value[i]!;
        const its = uniforms.uIslesRoomIsland.value[i]!;
        const open = opening?.open ?? 0;
        if (
          now.x !== grow.w ||
          now.y !== grow.d ||
          its.w !== Math.min(1, open * FOLD)
        )
          changed = true;
        now.set(grow.w, grow.d);
        if (!opening || !open) {
          its.w = 0;
          continue;
        }
        const { base, island } = opening;
        const halves = [base.w / 2, base.d / 2] as const;
        const at = uniforms.uIslesRoomBase.value[i]!;
        if (at.x !== base.x || at.y !== base.z) changed = true;
        at.set(base.x, base.z, ...halves);
        // Down before its campus is half out, so its roof never hides it.
        its.set(
          island.x,
          island.z,
          islesGhostId(opening.key),
          Math.min(1, open * FOLD),
        );
      }
      return changed;
    },
    /** How far anything may stand from where it was, for what culls by bounds. */
    get reach() {
      return uniforms.uIslesRoomGrow.value.reduce(
        (sum, grow) => sum + Math.hypot(grow.x, grow.y),
        0,
      );
    },
    dispose() {
      depth.dispose();
    },
  };
}

export type IslesRoom = ReturnType<typeof createIslesRoom>;
