import type { SpatialWheel } from "../spatial/wheel";
import {
  type IslesCameraPose,
  panIslesPose,
  zoomIslesPose,
} from "./islesCamera";
import { ZOOM_EASE_S } from "./islesStageTuning";

/** What a camera move may reach, as islesGesture.ts's movedIslesPose. */
export type IslesPoseBounds = {
  extent: number;
  /** The nearest the camera may come (closer while a place is open). */
  nearest: number | undefined;
  /** The stage's height in CSS pixels. */
  height: number;
};

/**
 * A wheel or trackpad over the World view (spatial/wheel.ts reads it over
 * the view's overlays too, owner try 5): two fingers pan the map at once;
 * a pinch or a mouse notch zooms about the pointer, eased in over a few
 * frames so one tick moves a little and comes to rest within the limits.
 */
export class IslesWheelZoom {
  /**
   * The zoom still to go (natural log of the distance's factor), about the
   * pointer's offset from the stage's middle (`ox`, `oy`, CSS pixels).
   */
  private left: { log: number; ox: number; oy: number } | null = null;

  get active() {
    return this.left !== null;
  }

  /**
   * The pose a wheel over `canvas` gives now, the pointer at `client`
   * (viewport pixels); a zoom only starts, `frame` eases it in.
   */
  wheel(
    pose: IslesCameraPose,
    wheel: SpatialWheel,
    client: { x: number; y: number },
    canvas: HTMLElement,
  ): IslesCameraPose {
    if (wheel.kind === "pan") {
      this.left = null;
      return panIslesPose(pose, wheel.dx, wheel.dy, canvas.clientHeight);
    }
    const box = canvas.getBoundingClientRect();
    this.left = {
      log: (this.left?.log ?? 0) - Math.log(wheel.scale),
      ox: client.x - box.left - box.width / 2,
      oy: client.y - box.top - box.height / 2,
    };
    return pose;
  }

  /** One frame of the zoom left, `dt` seconds on; null when none is left. */
  frame(
    pose: IslesCameraPose | null,
    dt: number,
    bounds: IslesPoseBounds,
  ): IslesCameraPose | null {
    const left = this.left;
    if (!left || !pose) return null;
    // Most of a tick lands in about a tenth of a second, then it rests.
    const part =
      Math.abs(left.log) < 0.002 ? 1 : 1 - Math.exp(-dt / ZOOM_EASE_S);
    const step = left.log * part;
    left.log -= step;
    const zoomed = zoomIslesPose(
      pose,
      Math.exp(step),
      bounds.extent,
      bounds.nearest,
    );
    // The ground under the pointer stays under it: pan by its offset times
    // the share of the view the zoom took (the factor the limits allowed).
    const factor = zoomed.distance / pose.distance;
    if (part === 1 || factor === 1) this.left = null;
    return panIslesPose(
      zoomed,
      (left.ox * (factor - 1)) / factor,
      (left.oy * (factor - 1)) / factor,
      bounds.height,
    );
  }
}
