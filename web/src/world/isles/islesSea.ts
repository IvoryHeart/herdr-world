import {
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RedFormat,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { IslandLayout } from "../spatial/islands";
import { ISLES_PALETTE } from "./islesPalette";
import { ISLES_SHALLOWS_REACH, islesShallowsField } from "./islesShallows";

/**
 * Lighter shallows over the sand shelf around each island and a rim of foam
 * at its shore (D8), from the distance to the nearest shore the stage
 * computes once per layout (islesShallows.ts): one texel a pixel, so they
 * cost no draw call and nothing per island.
 */
const SHALLOWS = `
vec2 islesUv = (vIslesWorld.xz - uIslesShallowBox.xy) * uIslesShallowBox.z;
float islesShore = ${ISLES_SHALLOWS_REACH.toFixed(1)};
if (uIslesShallowBox.w > 0.5 && all(greaterThanEqual(islesUv, vec2(0.0)))
  && all(lessThanEqual(islesUv, vec2(1.0))))
  islesShore = texture2D(uIslesShallowMap, islesUv).r * ${ISLES_SHALLOWS_REACH.toFixed(1)};
float islesShallow = 1.0 - smoothstep(0.0, 4.5, islesShore);
diffuseColor.rgb = mix(diffuseColor.rgb, uIslesShallow, 0.55 * islesShallow);
float islesFoam = 1.0 - smoothstep(0.08, 0.6,
  abs(islesShore - 0.25 - 0.08 * sin(uIslesTime * 1.1 + islesShore * 6.0)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.98, 0.97), 0.7 * islesFoam);
`;

/** A field's texture: its distances, filtered between texels. */
function fieldTexture(data: Uint8Array, side: number) {
  const texture = new DataTexture(data, side, side, RedFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The stylised sea (design D8): one faceted plane whose gentle swell moves
 * only on ambient frames (D10); under calm, reduced motion or Low quality
 * it holds still. Flat shading lights each facet from its own slope, which
 * gives the glints; shallows and foam ring each island (SHALLOWS).
 */
export function createIslesSea(size: number) {
  const time = { value: 0 };
  const swell = { value: 1 };
  // No field yet: open water everywhere (w = 0).
  const map = { value: fieldTexture(new Uint8Array([255]), 1) };
  const box = { value: new Vector4(0, 0, 0, 0) };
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
    shader.uniforms.uIslesShallowMap = map;
    shader.uniforms.uIslesShallowBox = box;
    shader.uniforms.uIslesShallow = { value: shallow };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uIslesTime;
uniform sampler2D uIslesShallowMap;
uniform vec4 uIslesShallowBox;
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
      const field = islesShallowsField(islands);
      map.value.dispose();
      map.value = fieldTexture(
        field?.data ?? new Uint8Array([255]),
        field?.side ?? 1,
      );
      box.value.set(
        field?.x0 ?? 0,
        field?.z0 ?? 0,
        field ? 1 / field.span : 0,
        field ? 1 : 0,
      );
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
      map.value.dispose();
    },
  };
}
