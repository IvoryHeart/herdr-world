import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Points,
  ShaderMaterial,
  Vector2,
  type WebGLRenderer,
} from "three";

/**
 * The prototype's warm pools of lamplight (`glow()`, its additive sprites
 * on every street lamp and lit bridge lamp): a soft disc of the lamp's
 * light around its globe, faint by day and full at night. Drawn as one
 * additive point cloud per island and one for the bridges, so a hundred
 * lamps cost one draw call each.
 */
export type IslesHalo = {
  x: number;
  y: number;
  z: number;
  /** Across, in metres (the prototype's sprite scale at our half scale). */
  size: number;
  colour: number;
  /** How bright by day, and how much more at night (the prototype's). */
  day: number;
  night: number;
};

/** A street lamp's pool: the prototype's `glow('#ffc979', 2.6)`, halved. */
export const STREET_HALO = { size: 1.3, colour: 0xffc979, day: 0, night: 0.85 };
/** A lit bridge lamp's: `glow(RT_COL, 1.5)`, halved, faint even by day. */
export const BRIDGE_HALO = { size: 0.75, day: 0.15, night: 0.7 };

/** The halos as points: position, colour, size and day/night strength. */
export function islesHaloGeometry(halos: readonly IslesHalo[]) {
  if (!halos.length) return null;
  const position: number[] = [];
  const colour: number[] = [];
  const size: number[] = [];
  const strength: number[] = [];
  const c = new Color();
  for (const halo of halos) {
    position.push(halo.x, halo.y, halo.z);
    c.setHex(halo.colour);
    colour.push(c.r, c.g, c.b);
    size.push(halo.size);
    strength.push(halo.day, halo.night);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colour, 3));
  geometry.setAttribute("size", new Float32BufferAttribute(size, 1));
  geometry.setAttribute("strength", new Float32BufferAttribute(strength, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

/** The prototype's `smooth(a, b, x)`. */
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The halos' material: each point a disc `size` metres across wherever the
 * camera stands, falling off as the prototype's glow texture does (1 at
 * the centre, 0.55 a quarter out, 0.12 at 0.6, none at the edge).
 */
export function createIslesHalos() {
  const height = new Vector2();
  const material = new ShaderMaterial({
    uniforms: {
      uNight: { value: 0 },
      uHeight: { value: 900 },
    },
    vertexShader: `
      attribute float size;
      attribute vec2 strength;
      uniform float uNight;
      uniform float uHeight;
      varying vec3 vColour;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec4 centre = projectionMatrix * mv;
        vec4 edge = projectionMatrix * (mv + vec4(0.0, size * 0.5, 0.0, 0.0));
        gl_Position = centre;
        gl_PointSize = abs(edge.y / edge.w - centre.y / centre.w) * uHeight;
        vColour = color * (strength.x + strength.y * uNight);
      }`,
    fragmentShader: `
      varying vec3 vColour;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float a = d < 0.25 ? mix(1.0, 0.55, d / 0.25)
          : d < 0.6 ? mix(0.55, 0.12, (d - 0.25) / 0.35)
          : mix(0.12, 0.0, (d - 0.6) / 0.4);
        gl_FragColor = vec4(vColour * a, 1.0);
      }`,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  });
  return {
    material,
    /** How far toward night the sky is (0–1, `TownSky.lights`). */
    night(lights: number) {
      material.uniforms.uNight!.value = smooth(0.2, 0.9, lights);
    },
    /** A cloud of halos on this material, sized to the drawing buffer. */
    points(geometry: BufferGeometry | null, name: string) {
      const points = new Points(geometry ?? new BufferGeometry(), material);
      points.name = name;
      points.frustumCulled = geometry !== null;
      points.renderOrder = 5;
      points.onBeforeRender = (renderer: WebGLRenderer) => {
        material.uniforms.uHeight!.value =
          renderer.getDrawingBufferSize(height).y;
      };
      return points;
    },
  };
}

export type IslesHaloMaterial = ReturnType<typeof createIslesHalos>;
