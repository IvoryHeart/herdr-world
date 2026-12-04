import {
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RedFormat,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { IslandLayout } from "../spatial/islands";
import { ISLES_SHALLOWS_REACH, islesShallowsField } from "./islesShallows";

/** How far out the shallows fade into the deep, in metres. */
const SHALLOWS_WIDTH = 7;

/**
 * The prototype's water (docs/design/world-view/prototype.html, "water",
 * at a third of its scale): the shallows' colour at each shore fading into
 * the deep across a wide pale halo, a gentle shimmer, the sky's colour at a
 * grazing angle, bands of foam rolling in to a foam line at the shore, and
 * the odd glint near the camera. The distance to the nearest shore comes
 * from the texture the stage builds once per layout (islesShallows.ts), so
 * the sea is one draw call and nothing per island.
 */
const WATER = `
vec2 islesUv = (vIslesWorld.xz - uIslesShallowBox.xy) * uIslesShallowBox.z;
float islesD = ${ISLES_SHALLOWS_REACH.toFixed(1)};
if (uIslesShallowBox.w > 0.5 && all(greaterThanEqual(islesUv, vec2(0.0)))
  && all(lessThanEqual(islesUv, vec2(1.0))))
  islesD = texture2D(uIslesShallowMap, islesUv).r * ${ISLES_SHALLOWS_REACH.toFixed(1)};
vec2 islesP = vIslesWorld.xz * 3.0;
float islesT = uIslesTime;
vec3 islesCol = mix(uIslesShallow, uIslesDeep,
  smoothstep(0.0, ${SHALLOWS_WIDTH.toFixed(1)}, islesD));
float islesSw = islesNoise(islesP * 0.16 + vec2(islesT * 0.04, islesT * 0.025)) * 0.6
  + islesNoise(islesP * 0.45 - vec2(islesT * 0.07, 0.0)) * 0.4;
islesCol *= 0.94 + islesSw * 0.12;
vec3 islesV = normalize(cameraPosition - vIslesWorld);
float islesFr = pow(1.0 - clamp(islesV.y, 0.0, 1.0), 4.0);
islesCol = mix(islesCol, uIslesSky, islesFr * 0.45);
float islesWob = (islesNoise(islesP * 0.5 + islesT * 0.2) - 0.5) * 1.6;
float islesBand = sin(islesD * 6.3 - islesT * 1.3 + islesWob);
float islesFoam = smoothstep(0.82, 1.0, islesBand)
  * (1.0 - smoothstep(0.2, 1.7, islesD)) * 0.5;
islesFoam += (1.0 - smoothstep(0.0, 0.3,
  islesD + (islesNoise(islesP * 1.7 + islesT * 0.35) - 0.5) * 0.23)) * 0.9;
islesCol = mix(islesCol, uIslesFoam, clamp(islesFoam, 0.0, 1.0));
vec2 islesGp = islesP * 1.1 + vec2(islesT * 0.05, 0.0);
vec2 islesCell = floor(islesGp);
float islesG = islesHash(islesCell);
float islesTw = 0.5 + 0.5 * sin(islesT * (2.0 + islesG * 3.0) + islesG * 60.0);
float islesDot = smoothstep(0.16, 0.02, length(fract(islesGp) - 0.5
  - (vec2(islesHash(islesCell + 3.7), islesHash(islesCell + 9.1)) - 0.5) * 0.5));
float islesGlint = step(0.985, islesG) * islesDot * islesTw
  * smoothstep(0.7, 2.7, islesD)
  * (1.0 - smoothstep(17.0, 53.0, length(cameraPosition - vIslesWorld)));
islesCol += islesGlint * mix(uIslesSun * 0.6, vec3(0.9, 0.95, 1.0), uIslesNight);
diffuseColor.rgb = islesCol;
`;

const NOISE = `
float islesHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float islesNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(islesHash(i), islesHash(i + vec2(1.0, 0.0)), f.x),
    mix(islesHash(i + vec2(0.0, 1.0)), islesHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

/**
 * The prototype's water colours (its sky keys' deep, shallow and foam) at
 * day, at the dusk the sky menu holds, and at night, by how far the sky's
 * lights have come on (spatial/daylight.ts `lights`).
 */
const SEA_KEYS = [
  { lights: 0, deep: 0x3a86a6, shallow: 0x7ccbcf, foam: 0xf6f9f6 },
  { lights: 0.575, deep: 0x376789, shallow: 0x85aab2, foam: 0xfbe3d6 },
  { lights: 1, deep: 0x10263b, shallow: 0x1f4a5e, foam: 0x7f9bbd },
] as const;

/** A field's texture: its distances, filtered between texels. */
function fieldTexture(data: Uint8Array, side: number) {
  const texture = new DataTexture(data, side, side, RedFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const lerpKey = (
  out: Color,
  key: "deep" | "shallow" | "foam",
  lights: number,
) => {
  const n = Math.min(1, Math.max(0, lights));
  const [a, b] = n <= SEA_KEYS[1].lights ? [0, 1] : [1, 2];
  const from = SEA_KEYS[a]!;
  const to = SEA_KEYS[b]!;
  const t = (n - from.lights) / (to.lights - from.lights);
  return out.setHex(from[key]).lerp(new Color(to[key]), t);
};

/**
 * The stylised sea (design D8): one unlit plane drawn as the prototype's
 * water. It moves only on ambient frames (D10); under calm, reduced motion
 * or Low quality it holds still.
 */
export function createIslesSea(size: number) {
  const time = { value: 0 };
  // No field yet: open water everywhere (w = 0).
  const map = { value: fieldTexture(new Uint8Array([255]), 1) };
  const box = { value: new Vector4(0, 0, 0, 0) };
  const deep = { value: lerpKey(new Color(), "deep", 0) };
  const shallow = { value: lerpKey(new Color(), "shallow", 0) };
  const foam = { value: lerpKey(new Color(), "foam", 0) };
  const sky = { value: new Color(0xd9eaf1) };
  const sun = { value: new Color(0xfff6e8) };
  const night = { value: 0 };
  let seconds = 0;
  let swell = 1;
  const material = new MeshBasicMaterial({ color: 0xffffff });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, {
      uIslesTime: time,
      uIslesShallowMap: map,
      uIslesShallowBox: box,
      uIslesDeep: deep,
      uIslesShallow: shallow,
      uIslesFoam: foam,
      uIslesSky: sky,
      uIslesSun: sun,
      uIslesNight: night,
    });
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uIslesTime;
uniform float uIslesNight;
uniform sampler2D uIslesShallowMap;
uniform vec4 uIslesShallowBox;
uniform vec3 uIslesDeep;
uniform vec3 uIslesShallow;
uniform vec3 uIslesFoam;
uniform vec3 uIslesSky;
uniform vec3 uIslesSun;
varying vec3 vIslesWorld;${NOISE}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>${WATER}`,
      );
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vIslesWorld;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vIslesWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
  };
  const mesh = new Mesh(new PlaneGeometry(size, size), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0;
  mesh.name = "isles-sea";
  return {
    mesh,
    /** Seconds of ambient time: the shimmer's, foam's and glints' phase. */
    set time(value: number) {
      seconds = value;
      time.value = seconds * swell;
    },
    /** How much the water moves: 0 for a still sea. */
    set swell(amount: number) {
      swell = amount;
      time.value = seconds * swell;
    },
    /**
     * The water's colours for the sky: the prototype's by how far its
     * lights have come on, its grazing reflection the dome's horizon.
     */
    light(lights: number, horizon: Color, sunColor: Color) {
      lerpKey(deep.value, "deep", lights);
      lerpKey(shallow.value, "shallow", lights);
      lerpKey(foam.value, "foam", lights);
      sky.value.copy(horizon);
      sun.value.copy(sunColor);
      night.value = Math.min(1, Math.max(0, lights));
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
      mesh.geometry = new PlaneGeometry(next, next);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      map.value.dispose();
    },
  };
}
