import {
  CircleGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
} from "three";
import { shownBox } from "../spatial/play/shownAt";
import { islesSized } from "./islesShapes";
import type { IslesShape } from "./islesTargets";

/** The hover mark's colour: the label ring's light (isles.css). */
const MARK = 0xfff3c4;
/** The selection's ring, as its label's (isles.css). */
export const ISLES_SELECTED = 0x2f7bff;
/** Its ring's widest reach, in metres: about a chair's or a desk's. */
const REACH = { x: 0.5, z: 0.55 };
/** How far above the floor it lies, so the floor never covers it. */
const LIFT = 0.025;

/**
 * The light ring round the figure or desk a mouse is over (world-view
 * design D11): what its label's ring says, on the floor under it, with a
 * soft glow inside, sized to the thing itself rather than the box a press
 * takes.
 */
export class IslesHoverMark {
  private readonly ringGeometry = new RingGeometry(0.8, 1, 48);
  private readonly glowGeometry = new CircleGeometry(0.8, 48);
  private readonly ringMaterial = new MeshBasicMaterial({
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  private readonly glowMaterial = new MeshBasicMaterial({
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  readonly group = new Group();
  private shown = "";

  constructor(color: number = MARK) {
    this.ringMaterial.color.setHex(color);
    this.glowMaterial.color.setHex(color);
    const flat = new Group();
    flat.rotation.x = -Math.PI / 2;
    flat.add(
      new Mesh(this.glowGeometry, this.glowMaterial),
      new Mesh(this.ringGeometry, this.ringMaterial),
    );
    this.group.add(flat);
    this.group.visible = false;
    this.group.renderOrder = 2;
  }

  /** Rings `shape`'s foot, or nothing; whether that changed what is drawn. */
  set(target: IslesShape | null): boolean {
    const shape = target && islesSized(target, shownBox(target));
    const key = shape ? JSON.stringify(shape) : "";
    if (key === this.shown) return false;
    this.shown = key;
    this.group.visible = !!shape;
    if (shape) {
      this.group.position.set(
        (shape.x0 + shape.x1) / 2,
        shape.y0 + LIFT,
        (shape.z0 + shape.z1) / 2,
      );
      this.group.scale.set(
        Math.min(REACH.x, (shape.x1 - shape.x0) / 2),
        1,
        Math.min(REACH.z, (shape.z1 - shape.z0) / 2),
      );
    }
    return true;
  }

  dispose() {
    this.ringGeometry.dispose();
    this.glowGeometry.dispose();
    this.ringMaterial.dispose();
    this.glowMaterial.dispose();
  }
}
