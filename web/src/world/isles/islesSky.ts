import {
  BackSide,
  Color,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import type { IslesAtmosphere } from "./islesAtmosphere";

/**
 * The prototype's sky dome (docs/design/world-view/prototype.html, "sky
 * dome"): a gradient from the horizon to the zenith, the sun's disc and glow
 * by day, and stars that twinkle and the moon at night. It follows the
 * camera and draws behind everything, outside the haze.
 */
export function createIslesSky(radius: number) {
  const uniforms = {
    uTop: { value: new Color(0x79b2e2) },
    uHor: { value: new Color(0xd9eaf1) },
    uSunC: { value: new Color(0xfff6e8) },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uMoonDir: { value: new Vector3(-0.4, 0.5, -0.75).normalize() },
    uNight: { value: 0 },
    uT: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    side: BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vDir;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vDir = normalize(w.xyz - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * w;
  gl_Position.z = gl_Position.w * 0.9999;
}`,
    fragmentShader: `uniform vec3 uTop, uHor, uSunC, uSunDir, uMoonDir;
uniform float uNight, uT;
varying vec3 vDir;
float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col = mix(uHor, uTop, smoothstep(-0.02, 0.5, y));
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  float day = 1.0 - uNight;
  col += uSunC * (pow(sd, 900.0) * 3.0 * day * step(0.0, uSunDir.y)
    + pow(sd, 10.0) * 0.22 * day + pow(sd, 3.0) * 0.08);
  vec3 c = floor(d * 260.0);
  float s = h(c);
  float tw = 0.6 + 0.4 * sin(uT * (1.5 + s * 3.0) + s * 40.0);
  col += vec3(0.85, 0.9, 1.0) * step(0.9975, s) * tw * uNight * smoothstep(0.04, 0.3, y) * 1.6;
  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.95, 0.93, 0.85) * (smoothstep(0.99955, 0.9997, md) * 1.4 + pow(md, 60.0) * 0.12) * uNight;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new Mesh(new SphereGeometry(radius, 48, 24), material);
  mesh.name = "isles-sky";
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return {
    mesh,
    /** The horizon's colour: the haze's and the sea's grazing reflection. */
    horizon: uniforms.uHor.value,
    apply(look: IslesAtmosphere, seconds: number) {
      uniforms.uTop.value.copy(look.top);
      uniforms.uHor.value.copy(look.horizon);
      uniforms.uSunC.value.copy(look.sun);
      uniforms.uSunDir.value.set(...look.sunDisc);
      uniforms.uNight.value = look.night;
      uniforms.uT.value = seconds;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
