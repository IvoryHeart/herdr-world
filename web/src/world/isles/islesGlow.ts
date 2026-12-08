import { Color, MeshBasicMaterial } from "three";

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
  return {
    material,
    /** How far toward night the sky is (0–1, `TownSky.lights`). */
    night(lights: number) {
      const n = Math.min(1, Math.max(0, lights));
      material.color.copy(DAY).lerp(ISLES_GLOW_NIGHT, n);
    },
  };
}
