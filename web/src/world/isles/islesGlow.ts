import { Color, MeshBasicMaterial } from "three";

/** What the glow parts' light becomes by day: blue-grey glass. */
const DAY = new Color(0.42, 0.5, 0.66);
/**
 * Their light at night: past white, so the High profile's bloom (threshold
 * 0.75 at night, islesBloom.ts) spreads a warm halo round every lamp and
 * lit window, as the prototype's do; without bloom it reads as full light.
 */
const NIGHT = new Color(2.4, 2.4, 2.4);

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
      material.color.copy(DAY).lerp(NIGHT, n);
    },
  };
}
