import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Shape,
  SphereGeometry,
} from "three";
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

export type IslesPaint = { colour: string | number; glow?: boolean };

/** A lit colour (the prototype's `M`). */
export const lit = (colour: string | number): IslesPaint => ({ colour });
/** Glass that glows at night (the prototype's `nightMat`). */
export const glass = (colour: string | number): IslesPaint => ({
  colour,
  glow: true,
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
        (paint.glow ? out.glow : out.lit).push(
          part(geometry, paint.colour, 0, 0, 0, options.grey ?? false),
        );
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
