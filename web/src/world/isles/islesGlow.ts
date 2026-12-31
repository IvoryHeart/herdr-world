import { Color, type Material, MeshBasicMaterial } from "three";
import { createIslesHalos } from "./islesHalos";
import { ISLES_PALETTE } from "./islesPalette";

/**
 * What the glow parts' light becomes by day: the windows (linear 1, 0.68,
 * 0.5) turn the prototype's blue-grey glass (about #959bb7).
 */
const DAY = new Color(0.3, 0.48, 0.95);
/**
 * Their light at night: warm, red past 1 and green and blue held back, so
 * the windows (linear 1, 0.69, 0.35) and lamps (1, 0.64, 0.19) become
 * amber (about 1.5, 0.69, 0.19), as the prototype's lamps (#ffc977 × 2.2)
 * are; ACES keeps that warm, where an even multiply bleaches it white.
 * Above the High profile's night threshold (islesBloom.ts), so each takes a
 * tight halo.
 */
const ISLES_GLOW_NIGHT = new Color(1.5, 1, 0.55);

/**
 * The street and door lamps (their own colour, `ISLES_PALETTE.lampLit`) by
 * day: the prototype's cream globe (#fff1d0, its `nightMat` lit by the sun),
 * where the windows' multiply would make them olive.
 */
const LAMP_DAY = new Color(0xfff1d0).multiplyScalar(0.92);
/** A lamp at night: its light under the night multiply, as before. */
const LAMP_NIGHT = new Color(ISLES_PALETTE.lampLit).multiply(ISLES_GLOW_NIGHT);

/** How much brighter a flat part is at night (a star on the sky chart). */
const FLAT_NIGHT = 0.35;

/**
 * The material of the islands' glow parts (world-view design D8): windows
 * and street lamps, drawn unlit in their light's colour and multiplied
 * toward blue-grey glass by day, so they light up as the sky darkens, as
 * the prototype's night windows do; bloom picks them up at night
 * (islesBloom.ts).
 */
export function createIslesGlow() {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  material.color.copy(DAY);
  const lamp = { value: new Color(LAMP_DAY) };
  // A flat part's gain: 1 by day; at night above 1, as the lamps are, so
  // the night's tone mapping (islesBloom.ts) leaves it as bright.
  const flat = { value: 1 };
  const key = new Color(ISLES_PALETTE.lampLit);
  // A part in the lamps' own colour takes the lamp's light, a flat part
  // (stored negated, islesKit.ts flat) its own colour, every other part
  // the multiply. Other hooks (islesOpen.ts) chain after this one.
  const light: Material["onBeforeCompile"] = (shader) => {
    shader.uniforms.uIslesLamp = lamp;
    shader.uniforms.uIslesFlat = flat;
    shader.fragmentShader = `uniform vec3 uIslesLamp;\nuniform float uIslesFlat;\n${shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      #ifdef USE_COLOR
      if (dot(abs(vColor.rgb - vec3(${key.r.toFixed(4)}, ${key.g.toFixed(4)}, ${key.b.toFixed(4)})), vec3(1.0)) < 0.01) diffuseColor.rgb = uIslesLamp;
      if (vColor.r < 0.0) diffuseColor.rgb = -vColor.rgb * uIslesFlat;
      #endif`,
    )}`;
  };
  const lit = (own: MeshBasicMaterial) => {
    own.onBeforeCompile = light;
    own.customProgramCacheKey = () => "isles-glow";
    return own;
  };
  lit(material);
  const halos = createIslesHalos();
  return {
    material,
    /**
     * Another material with the same light, day and night, and none of the
     * hooks the islands chain to `material`: for meshes that move another
     * way (islesCampus.ts).
     */
    another() {
      const own = lit(material.clone());
      own.color = material.color;
      return own;
    },
    /** The lamps' pools of light, following the same night. */
    halos,
    /** The lamps' colour now (for tests). */
    lamp: lamp.value,
    /** How far toward night the sky is (0–1, `TownSky.lights`). */
    night(lights: number) {
      const n = Math.min(1, Math.max(0, lights));
      material.color.copy(DAY).lerp(ISLES_GLOW_NIGHT, n);
      lamp.value.copy(LAMP_DAY).lerp(LAMP_NIGHT, n);
      flat.value = 1 + FLAT_NIGHT * n;
      halos.night(n);
    },
    dispose() {
      material.dispose();
      halos.material.dispose();
    },
  };
}
