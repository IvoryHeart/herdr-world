import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
} from "three";
import { MathUtils } from "three";
import { ISLES_FOV } from "./islesCamera";
import { part } from "./islesParts";

/**
 * The prototype's building helpers (`box`, `cyl`, `mesh`, `grp` and
 * `gableGeo` in docs/design/world-view/prototype.html), so its buildings
 * port line for line: a scratch scene graph in the prototype's units,
 * baked into this view's merged, vertex-coloured parts at half scale
 * (`ISLES_PROTOTYPE_SCALE`). A paint is a colour, or glass that glows at
 * night (the prototype's `nightMat`): baked into `glow` (islesGlow.ts).
 * Nothing here draws by itself: the parts join their island's or place's
 * meshes, so a building adds no draw call.
 */

/** The prototype's units to this view's metres. */
const ISLES_PROTOTYPE_SCALE = 0.5;

export type IslesPaint = {
  colour: string | number;
  glow?: boolean;
  /** Its own colour day and night, unlit (the prototype's `basic`). */
  flat?: boolean;
};

/** A lit colour (the prototype's `M`). */
export const lit = (colour: string | number): IslesPaint => ({ colour });
/** Glass that glows at night (the prototype's `nightMat`). */
export const glass = (colour: string | number): IslesPaint => ({
  colour,
  glow: true,
});

/**
 * An unlit colour (the prototype's `basic`): the sky chart's stars, shown
 * in their own colour by day and night. It joins the glow parts, which
 * show it as it is (islesGlow.ts, a flat part's colours are stored
 * negated).
 */
export const flat = (colour: string | number): IslesPaint => ({
  colour,
  glow: true,
  flat: true,
});

export type IslesKitParts = { lit: BufferGeometry[]; glow: BufferGeometry[] };

/** No material is ever drawn: a mesh carries its paint in `userData`. */
const UNDRAWN = new MeshBasicMaterial();

/** The prototype's `gableGeo`: a triangular prism `w` long (along x), `d` across, `rh` high. */
export function gableGeo(w: number, d: number, rh: number) {
  const s = new Shape();
  s.moveTo(-d / 2, 0);
  s.lineTo(d / 2, 0);
  s.lineTo(0, rh);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

export class IslesKit {
  readonly root = new Group();

  /** A group at (x, y, z), turned `ry` (the prototype's `grp`). */
  grp(x = 0, y = 0, z = 0, parent: Object3D = this.root, ry = 0) {
    const g = new Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    return g;
  }

  mesh(
    geometry: BufferGeometry,
    paint: IslesPaint,
    x = 0,
    y = 0,
    z = 0,
    parent: Object3D = this.root,
  ) {
    const m = new Mesh(geometry, UNDRAWN);
    m.userData.paint = paint;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  box(
    w: number,
    h: number,
    d: number,
    paint: IslesPaint,
    x: number,
    y: number,
    z: number,
    parent?: Object3D,
  ) {
    return this.mesh(new BoxGeometry(w, h, d), paint, x, y, z, parent);
  }

  /**
   * A plank floor (the prototype's plank texture, as geometry): boards
   * running along x in two tones over a dark gap, its top at `y`.
   */
  planks(
    w: number,
    d: number,
    x: number,
    y: number,
    z: number,
    parent?: Object3D,
    tones: readonly [string, string] = ["#c08f5c", "#b07f4e"],
  ) {
    const n = Math.max(1, Math.round(d / 0.34));
    const board = d / n;
    this.box(w, 0.02, d, lit("#5a3d26"), x, y - 0.02, z, parent);
    for (let i = 0; i < n; i++)
      this.box(
        w,
        0.02,
        board - 0.018,
        lit(tones[i % 2]!),
        x,
        y - 0.01,
        z - d / 2 + board * (i + 0.5),
        parent,
      );
  }

  /**
   * A parquet floor (the prototype's parquet texture, as geometry): short
   * boards `length` long in rows, every other row offset by half a board,
   * each its own shade of the wood (`hue`, `sat` and `light` ranges, as the
   * prototype's hsl), over a dark joint, its top at `y`.
   */
  parquet(
    w: number,
    d: number,
    x: number,
    y: number,
    z: number,
    parent?: Object3D,
    {
      length = w / 10,
      hue = [26, 32],
      sat = [42, 52],
      light = [40, 49],
    }: {
      length?: number;
      hue?: readonly [number, number];
      sat?: readonly [number, number];
      light?: readonly [number, number];
    } = {},
  ) {
    const rows = Math.max(1, Math.round(d / 0.3));
    const row = d / rows;
    this.box(w, 0.02, d, lit("#4a3020"), x, y - 0.02, z, parent);
    for (let i = 0; i < rows; i++)
      for (
        let left = -w / 2 - (i % 2 ? length / 2 : 0), j = 0;
        left < w / 2;
        left += length, j++
      ) {
        const a = Math.max(left, -w / 2);
        const b = Math.min(left + length, w / 2);
        const span = (lo: number, hi: number, k: number) =>
          lo + (hi - lo) * shade(i, j, k);
        this.box(
          b - a - 0.016,
          0.02,
          row - 0.016,
          lit(
            new Color()
              .setHSL(
                span(hue[0], hue[1], 1) / 360,
                span(sat[0], sat[1], 2) / 100,
                span(light[0], light[1], 3) / 100,
                SRGBColorSpace,
              )
              .getHex(SRGBColorSpace),
          ),
          x + (a + b) / 2,
          y - 0.01,
          z - d / 2 + row * (i + 0.5),
          parent,
        );
      }
  }

  /**
   * A herringbone band (the prototype's floor band texture, as geometry):
   * slats leaning one way then the other along `w`, on a dark ground, its
   * top at `y`.
   */
  herringbone(
    w: number,
    d: number,
    x: number,
    y: number,
    z: number,
    parent?: Object3D,
  ) {
    this.box(w, 0.02, d, lit("#5a3a22"), x, y - 0.01, z, parent);
    const step = d * 0.25;
    const count = Math.floor(w / step);
    for (let n = 0; n < count; n++)
      this.box(
        d * 0.44,
        0.02,
        d * 0.16,
        lit(n % 2 ? "#a8743c" : "#c9935a"),
        x - w / 2 + step * (n + 0.5),
        y,
        z,
        parent,
      ).rotation.y = n % 2 ? 0.7 : -0.7;
  }

  /**
   * Brick courses on a wall's face (the prototype's brick texture, as
   * geometry): mortar lines across `w` every course and staggered joints,
   * on the face at `z` looking toward +z.
   */
  courses(
    w: number,
    h: number,
    x: number,
    y0: number,
    z: number,
    parent?: Object3D,
    mortar = "#d9c3a5",
    /** A course's height and a block's length: brick by default, or stone. */
    { course = 0.17, block = 0.4 }: { course?: number; block?: number } = {},
  ) {
    const rows = Math.floor(h / course);
    for (let r = 1; r < rows; r++)
      this.box(w, 0.018, 0.012, lit(mortar), x, y0 + r * course, z, parent);
    for (let r = 0; r < rows; r++)
      for (
        let jx = -w / 2 + (r % 2 ? block / 2 : block);
        jx < w / 2 - 0.05;
        jx += block
      )
        this.box(
          0.018,
          course - 0.018,
          0.012,
          lit(mortar),
          x + jx,
          y0 + (r + 0.5) * course,
          z,
          parent,
        );
  }

  cyl(
    rt: number,
    rb: number,
    h: number,
    segments: number,
    paint: IslesPaint,
    x: number,
    y: number,
    z: number,
    parent?: Object3D,
  ) {
    return this.mesh(
      new CylinderGeometry(rt, rb, h, Math.min(segments, 16)),
      paint,
      x,
      y,
      z,
      parent,
    );
  }

  sphere(
    r: number,
    paint: IslesPaint,
    x: number,
    y: number,
    z: number,
    parent?: Object3D,
  ) {
    return this.mesh(new SphereGeometry(r, 10, 7), paint, x, y, z, parent);
  }

  /**
   * Bakes everything shown into `out`, in metres: the prototype's units
   * scaled by `scale`, turned `turn` about y, placed at `at`. Grey parts
   * take the stale island's grey. Disposes the scratch graph.
   */
  bake(
    out: IslesKitParts,
    at: { x: number; y: number; z: number },
    options: { scale?: number; turn?: number; grey?: boolean } = {},
  ) {
    const { root } = this;
    root.position.set(at.x, at.y, at.z);
    root.scale.setScalar(options.scale ?? ISLES_PROTOTYPE_SCALE);
    root.rotation.y = options.turn ?? 0;
    root.updateMatrixWorld(true);
    const visit = (node: Object3D) => {
      if (!node.visible) return;
      if (node instanceof Mesh) {
        const paint = node.userData.paint as IslesPaint;
        const geometry = node.geometry.clone();
        geometry.applyMatrix4(node.matrixWorld);
        const baked = part(
          geometry,
          paint.colour,
          0,
          0,
          0,
          options.grey ?? false,
        );
        if (paint.flat) {
          const colours = baked.getAttribute("color");
          for (let i = 0; i < colours.array.length; i++)
            (colours.array as Float32Array)[i] = -colours.array[i]!;
        }
        (paint.glow ? out.glow : out.lit).push(baked);
      }
      for (const child of node.children) visit(child);
    };
    visit(root);
    root.traverse((node) => {
      if (node instanceof Mesh) node.geometry.dispose();
    });
    root.clear();
    return out;
  }
}

/**
 * The prototype's camera for a place's level (`viewFor`): aimed at (tx, ty,
 * tz) from `dist` away, in its units, as the rectangle the stage fits
 * (islesCamera.ts `islesPlacePose`, at the prototype's pitch). `rect` takes
 * the prototype's units to the place's world rectangle; `w` is a width it
 * must also fit (a hall's row of figures on a narrow screen).
 */
export function islesPrototypeFrame<R>(
  rect: (x: number, y: number, z: number, w: number, h: number) => R,
  tx: number,
  ty: number,
  tz: number,
  dist: number,
  phone: boolean,
  w = 0.04,
) {
  const tan = Math.tan(MathUtils.degToRad(ISLES_FOV / 2));
  // islesPlacePose's margins: a phone fits its width, a desktop its height.
  const margin = phone ? 1.12 : 1.45;
  return rect(tx, ty, tz, w, (2 * dist * tan) / margin);
}

/**
 * A place's rectangle maker: the prototype's units, from its plot's centre
 * on the ground (the building's centre `dz` in front of the plot's at
 * `at`), to a world rectangle of `w` by `h` facing the camera.
 */
export function islesPrototypeRect(
  at: { x: number; z: number },
  ground: number,
  dz: number,
) {
  const P = ISLES_PROTOTYPE_SCALE;
  return (x: number, y: number, z: number, w: number, h: number) => ({
    x: at.x + x * P,
    y: ground + y * P,
    z: at.z - dz + z * P,
    w: w * P,
    h: h * P,
  });
}

/** A board's steady shade, 0–1: the same board, the same shade, every draw. */
function shade(i: number, j: number, k: number) {
  const v = Math.sin(i * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453;
  return v - Math.floor(v);
}
