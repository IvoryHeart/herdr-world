import {
  Color,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { IslandLayout } from "../spatial/islands";
import { ISLES_PALETTE } from "./islesPalette";
import { shorePhases } from "./islesPlaces";

/** Islands whose shallows the sea draws; beyond this, open water. */
const SHORES = 40;

/**
 * Lighter shallows over the sand shelf around each island and a rim of foam
 * at its shore (D8), from the same wobbled shore as its beach
 * (islesPlaces.ts shoreWobble), so they cost no draw call.
 */
const SHALLOWS = `
float islesShore = 1e5;
for (int i = 0; i < ${SHORES}; i++) {
  if (i >= uIslesShores) break;
  vec4 island = uIslesShore[i];
  vec2 d = vIslesWorld.xz - island.xy;
  float angle = atan(d.y, d.x);
  vec2 phase = uIslesPhase[i].xy;
  float shore = island.z + 0.35 * sin(3.0 * angle + phase.x)
    + 0.25 * sin(5.0 * angle + phase.y);
  islesShore = min(islesShore, length(d) - shore);
}
float islesShallow = 1.0 - smoothstep(0.0, 4.5, islesShore);
diffuseColor.rgb = mix(diffuseColor.rgb, uIslesShallow, 0.55 * islesShallow);
float islesFoam = 1.0 - smoothstep(0.08, 0.6,
  abs(islesShore - 0.25 - 0.08 * sin(uIslesTime * 1.1 + islesShore * 6.0)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.98, 0.97), 0.7 * islesFoam);
`;

/**
 * The stylised sea (design D8): one faceted plane whose gentle swell moves
 * only on ambient frames (D10); under calm, reduced motion or Low quality
 * it holds still. Flat shading lights each facet from its own slope, which
 * gives the glints; shallows and foam ring each island (SHALLOWS).
 */
export function createIslesSea(size: number) {
  const time = { value: 0 };
  const swell = { value: 1 };
  const shores = { value: 0 };
  const shore = {
    value: Array.from({ length: SHORES }, () => new Vector4()),
  };
  const phase = {
    value: Array.from({ length: SHORES }, () => new Vector4()),
  };
  const shallow = new Color(0x7cc6c8);
  const material = new MeshStandardMaterial({
    color: ISLES_PALETTE.sea,
    roughness: 0.42,
    metalness: 0.08,
    flatShading: true,
  });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uIslesTime = time;
    shader.uniforms.uIslesSwell = swell;
    shader.uniforms.uIslesShores = shores;
    shader.uniforms.uIslesShore = shore;
    shader.uniforms.uIslesPhase = phase;
    shader.uniforms.uIslesShallow = { value: shallow };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uIslesTime;
uniform int uIslesShores;
uniform vec4 uIslesShore[${SHORES}];
uniform vec4 uIslesPhase[${SHORES}];
uniform vec3 uIslesShallow;
varying vec3 vIslesWorld;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>${SHALLOWS}`,
      );
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uIslesTime;\nuniform float uIslesSwell;\nvarying vec3 vIslesWorld;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
transformed.z += uIslesSwell * (0.14 * sin(position.x * 0.31 + uIslesTime * 0.7)
  + 0.1 * sin(position.y * 0.47 - uIslesTime * 0.55)
  + 0.05 * sin((position.x + position.y) * 0.9 + uIslesTime * 1.3));
vIslesWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
  };
  const geometry = new PlaneGeometry(size, size, 128, 128);
  const mesh = new Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0;
  mesh.receiveShadow = true;
  mesh.name = "isles-sea";
  return {
    mesh,
    /** Seconds of ambient time; the swell's phase. */
    set time(seconds: number) {
      time.value = seconds;
    },
    /** The swell's height: 0 for a still sea. */
    set swell(amount: number) {
      swell.value = amount;
    },
    /** The islands whose shallows and foam it draws. */
    setShores(islands: readonly IslandLayout[]) {
      shores.value = Math.min(SHORES, islands.length);
      islands.slice(0, SHORES).forEach((island, i) => {
        const [a, b] = shorePhases(island.key);
        shore.value[i]!.set(island.x, island.z, island.radius, 0);
        phase.value[i]!.set(a, b, 0, 0);
      });
    },
    resize(next: number) {
      const current = (mesh.geometry as PlaneGeometry).parameters.width;
      if (Math.abs(current - next) < 1) return;
      mesh.geometry.dispose();
      mesh.geometry = new PlaneGeometry(next, next, 128, 128);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
