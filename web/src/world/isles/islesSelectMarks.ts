import {
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  RingGeometry,
} from "three";
import { ISLES_SELECTED } from "./islesHoverMark";
import { shownBox } from "../spatial/play/shownAt";
import { islesSized } from "./islesShapes";
import type { IslesShape } from "./islesTargets";

/** Its reach at most, in metres: just outside the hover's (islesHoverMark.ts). */
const REACH = { x: 0.62, z: 0.68 };
const LIFT = 0.03;

/** The rings on the floor under every selected agent: one draw, none at rest. */
export class IslesSelectMarks {
  readonly group = new Group();
  private readonly ring = new RingGeometry(0.82, 1, 48);
  private readonly material = new MeshBasicMaterial({
    color: ISLES_SELECTED,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  private mesh: InstancedMesh | null = null;

  constructor() {
    this.group.name = "isles-select-marks";
    this.ring.rotateX(-Math.PI / 2);
  }

  set(shapes: readonly IslesShape[]) {
    this.clear();
    if (!shapes.length) return;
    const mesh = new InstancedMesh(this.ring, this.material, shapes.length);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    const matrix = new Matrix4();
    shapes.forEach((shape, n) => {
      const at = islesSized(shape, shownBox(shape));
      matrix.makeScale(
        Math.min(REACH.x, (at.x1 - at.x0) / 2 + 0.12),
        1,
        Math.min(REACH.z, (at.z1 - at.z0) / 2 + 0.12),
      );
      matrix.setPosition(
        (at.x0 + at.x1) / 2,
        at.y0 + LIFT,
        (at.z0 + at.z1) / 2,
      );
      mesh.setMatrixAt(n, matrix);
    });
    this.mesh = mesh;
    this.group.add(mesh);
  }

  dispose() {
    this.clear();
    this.ring.dispose();
    this.material.dispose();
  }

  private clear() {
    if (!this.mesh) return;
    this.group.remove(this.mesh);
    this.mesh.dispose();
    this.mesh = null;
  }
}
