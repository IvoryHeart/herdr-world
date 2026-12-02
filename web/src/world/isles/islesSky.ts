import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from "three";
import type { TownSky } from "../spatial/daylight";
import { ISLES_PALETTE } from "./islesPalette";

/**
 * The sky dome (design D8): a gradient from the horizon to the zenith,
 * tinted by Town's sky (spatial/daylight.ts, spatial/weather.ts), so the
 * World view shows the same time of day and weather as Town. It follows the
 * camera, so it is always the backdrop.
 */
export function createIslesSky(radius: number) {
  const zenith = new Color();
  const horizon = new Color();
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: zenith },
      uHorizon: { value: horizon },
    },
    vertexShader: `varying vec3 vDirection;
void main() {
  vDirection = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `uniform vec3 uZenith;
uniform vec3 uHorizon;
varying vec3 vDirection;
void main() {
  float t = pow(clamp(vDirection.y, 0.0, 1.0), 0.55);
  gl_FragColor = vec4(mix(uHorizon, uZenith, t), 1.0);
  #include <colorspace_fragment>
}`,
  });
  const mesh = new Mesh(new SphereGeometry(radius, 24, 12), material);
  mesh.name = "isles-sky";
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  const day = {
    zenith: new Color(ISLES_PALETTE.skyZenith),
    horizon: new Color(ISLES_PALETTE.skyHorizon),
  };
  const night = {
    zenith: new Color(ISLES_PALETTE.skyZenithNight),
    horizon: new Color(ISLES_PALETTE.skyHorizonNight),
  };
  const grey = new Color(0x9aa3ab);
  return {
    mesh,
    /** The horizon colour, which the fog matches. */
    horizon,
    /** Tints the dome for a sky; `lights` is how far toward night it is. */
    apply(sky: TownSky) {
      const tint = new Color(sky.r, sky.g, sky.b);
      zenith.copy(day.zenith).lerp(night.zenith, sky.lights).multiply(tint);
      horizon.copy(day.horizon).lerp(night.horizon, sky.lights).multiply(tint);
      // Cloud cover and fog grey the sky toward its horizon.
      const overcast = Math.min(1, sky.fog + 0.6 * (sky.rain + sky.snow));
      zenith.lerp(grey.clone().multiply(tint), overcast * 0.6);
      horizon.lerp(grey.clone().multiply(tint), overcast * 0.4);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
