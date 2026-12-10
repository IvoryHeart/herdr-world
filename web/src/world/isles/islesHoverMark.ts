import {
  BoxGeometry,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
} from "three";
import type { IslesShape } from "./islesTargets";

/** The hover mark's colour: the label ring's light (isles.css). */
const MARK = 0xfff3c4;

/**
 * The outline round the figure or desk a mouse is over (world-view design
 * D11): what its label's ring says, on the stage itself, drawn over the
 * walls so it shows in any light.
 */
export class IslesHoverMark {
  private readonly geometry: EdgesGeometry;
  private readonly material = new LineBasicMaterial({
    color: MARK,
    depthTest: false,
    transparent: true,
  });
  readonly lines: LineSegments;
  private shown = "";

  constructor() {
    const box = new BoxGeometry(1, 1, 1);
    this.geometry = new EdgesGeometry(box);
    box.dispose();
    this.lines = new LineSegments(this.geometry, this.material);
    this.lines.visible = false;
    this.lines.renderOrder = 10;
  }

  /** Outlines `shape`, or nothing; whether that changed what is drawn. */
  set(shape: IslesShape | null): boolean {
    const key = shape ? JSON.stringify(shape) : "";
    if (key === this.shown) return false;
    this.shown = key;
    this.lines.visible = !!shape;
    if (shape) {
      this.lines.scale.set(
        shape.x1 - shape.x0,
        shape.y1 - shape.y0,
        shape.z1 - shape.z0,
      );
      this.lines.position.set(
        (shape.x0 + shape.x1) / 2,
        (shape.y0 + shape.y1) / 2,
        (shape.z0 + shape.z1) / 2,
      );
    }
    return true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
