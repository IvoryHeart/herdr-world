import {
  type GestureConfig,
  type GestureEffect,
  type GestureState,
  initialGesture,
  type Point,
  stepGesture,
} from "../interaction/gesture";
import {
  type IslesCameraPose,
  panIslesPose,
  turnIslesPose,
  zoomIslesPose,
} from "./islesCamera";

/**
 * The World view's pointer gestures on World's shared gesture machine
 * (interaction/gesture.ts), the one Town's camera runs on: one finger or the
 * primary button pans, the secondary button or Shift turns, two fingers pinch
 * (zooming and panning with their middle), and a short press is a tap. A
 * second finger joins the first as a pinch and never replaces its drag; when
 * one lifts, the other pans on from where it is. The stage carries out the
 * moves (islesStage.ts); an open place stays open however far it zooms out,
 * as for the wheel (#1665).
 */
export type IslesCameraMove =
  | { type: "stop" }
  | { type: "pan"; dx: number; dy: number }
  | { type: "turn"; dx: number }
  /** Distance times `factor`, and a pan by the fingers' middle. */
  | { type: "zoom"; factor: number; dx: number; dy: number }
  | { type: "tap"; at: Point };

/** A press that moved less than this, in CSS pixels, is a tap. */
const TAP_SLOP = 5;

const CONFIG: GestureConfig<null> = {
  role: () => "plain",
  key: () => "",
  holdMs: null,
  dragThreshold: TAP_SLOP,
  doubleTap: { ms: 0, distance: 0, mouse: false, on: () => false },
};

export class IslesGestures {
  private state: GestureState<null> = initialGesture();
  /** The gesture's first press turns: the secondary button, or Shift. */
  private turning = false;
  /** The secondary button never taps. */
  private secondary = false;
  /** The pinch's scale and middle as last applied. */
  private pinch: { scale: number; mid: Point } | null = null;

  down(
    id: number,
    at: Point,
    time: number,
    press: {
      button: number;
      shift: boolean;
      primary: boolean;
      pointerType: string;
    },
  ) {
    if (this.state.pointers.size === 0 || press.primary) {
      this.turning = press.button === 2 || press.shift;
      this.secondary = press.button === 2;
    }
    return this.step({
      type: "down",
      id,
      at,
      time,
      target: null,
      primary: press.primary,
      pointerType: press.pointerType,
    });
  }

  move(id: number, at: Point, time: number) {
    return this.step({ type: "move", id, at, time });
  }

  /** A pointer lifted (`at`) or taken away by the browser (null). */
  up(id: number, at: Point | null, time: number) {
    return this.step(
      at ? { type: "up", id, at, time } : { type: "cancel", id },
    );
  }

  private step(event: Parameters<typeof stepGesture<null>>[1]) {
    const { state, effects } = stepGesture(this.state, event, CONFIG);
    this.state = state;
    return effects.flatMap((effect) => this.camera(effect));
  }

  private camera(effect: GestureEffect<null>): IslesCameraMove[] {
    switch (effect.type) {
      case "stopCamera":
        return [{ type: "stop" }];
      case "panBy":
        return [
          this.turning
            ? { type: "turn", dx: effect.dx }
            : { type: "pan", dx: effect.dx, dy: effect.dy },
        ];
      case "pinchStart":
        this.turning = false;
        this.pinch = { scale: 1, mid: effect.mid };
        return [];
      case "pinch": {
        const last = this.pinch;
        if (!last) return [];
        this.pinch = { scale: effect.scale, mid: effect.mid };
        return [
          {
            type: "zoom",
            // Fingers apart (scale up): closer.
            factor: last.scale / (effect.scale || 1),
            dx: effect.mid.x - last.mid.x,
            dy: effect.mid.y - last.mid.y,
          },
        ];
      }
      case "tap":
        return this.secondary ? [] : [{ type: "tap", at: effect.at }];
      default:
        return [];
    }
  }
}

/** A pointer event's point on the page. */
export const pointerAt = (event: PointerEvent) => ({
  x: event.clientX,
  y: event.clientY,
});

/** The camera after one of the gestures' moves (not a tap or a stop). */
export function movedIslesPose(
  pose: IslesCameraPose,
  move: Exclude<IslesCameraMove, { type: "tap" | "stop" }>,
  stage: {
    extent: number;
    /** The nearest the camera may come (closer while a place is open). */
    nearest: number | undefined;
    /** The stage's height in CSS pixels. */
    height: number;
  },
): IslesCameraPose {
  if (move.type === "turn") return turnIslesPose(pose, -move.dx * 0.006);
  if (move.type === "pan")
    return panIslesPose(pose, move.dx, move.dy, stage.height);
  return panIslesPose(
    zoomIslesPose(pose, move.factor, stage.extent, stage.nearest),
    move.dx,
    move.dy,
    stage.height,
  );
}
