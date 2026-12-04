import { type Camera, type Scene, Vector2, type WebGLRenderer } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

/**
 * The High profile's bloom (design D2, D8): the scene drawn through a bloom
 * pass that follows the night, as the prototype's does
 * (docs/design/world-view/prototype.html, strength 0.18 → 0.95 and
 * threshold 3.2 → 1.05): by day its threshold is above anything the sun
 * lights, so the sea's glints never bloom; toward night it falls below the
 * lamps and lit windows (islesGlow.ts), which glow.
 */
/**
 * The bloom `n` of the way to night (0–1): its threshold falls from above
 * anything the sun lights to just under the night glow's brightness, so
 * only the lamps and lit windows bloom, never moonlit walls; a modest
 * strength and a small radius keep each halo tight rather than veiling
 * the town.
 *
 * @internal exported for islesGlow.test.ts.
 */
export function islesBloomAt(n: number) {
  return {
    strength: 0.18 + 0.42 * n,
    threshold: 3 - 2.3 * n,
    radius: 0.4 - 0.1 * n,
  };
}

export class IslesBloom {
  readonly composer: EffectComposer;
  /**
   * The bloom adds something: from dusk on. By day its threshold is above
   * anything lit, so the stage draws straight to the screen and skips the
   * bloom's passes.
   */
  shown = false;
  private readonly pass = new UnrealBloomPass(
    new Vector2(256, 256),
    0.18,
    0.45,
    3,
  );

  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.pass);
    this.composer.addPass(new OutputPass());
  }

  /** How far toward night the sky is (0–1, `TownSky.lights`). */
  night(lights: number) {
    const n = Math.min(1, Math.max(0, lights));
    this.shown = n > 0.05;
    Object.assign(this.pass, islesBloomAt(n));
  }

  dispose() {
    this.composer.dispose();
    for (const pass of this.composer.passes) pass.dispose();
  }
}
