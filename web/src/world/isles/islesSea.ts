import {
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { ISLES_PALETTE } from "./islesPalette";

/**
 * The stylised sea (design D8): one faceted plane whose gentle swell moves
 * only on ambient frames (D10); under calm, reduced motion or Low quality
 * it holds still. Flat shading lights each facet from its own slope, which
 * gives the glints.
 */
export function createIslesSea(size: number) {
  const time = { value: 0 };
  const swell = { value: 1 };
  const material = new MeshStandardMaterial({
    color: ISLES_PALETTE.sea,
    roughness: 0.32,
    metalness: 0.08,
    flatShading: true,
  });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uIslesTime = time;
    shader.uniforms.uIslesSwell = swell;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uIslesTime;\nuniform float uIslesSwell;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
transformed.z += uIslesSwell * (0.14 * sin(position.x * 0.31 + uIslesTime * 0.7)
  + 0.1 * sin(position.y * 0.47 - uIslesTime * 0.55)
  + 0.05 * sin((position.x + position.y) * 0.9 + uIslesTime * 1.3));`,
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
