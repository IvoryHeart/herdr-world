import { clock } from "../../clock";
import {
  type IslesCameraMove,
  IslesGestures,
  pointerAt as at,
} from "./islesGesture";

type HoverListener = (at: { x: number; y: number } | null) => void;

/** What the gestures ask of the camera; a tap goes to the tap listeners. */
export type IslesStageMove = Exclude<IslesCameraMove, { type: "tap" }>;

/**
 * The pointer on the stage's canvas (world-view design D11): pans, turns and
 * pinches go to the stage as camera moves, a short press to the tap
 * listeners, and a mouse with no button down to the hover listeners.
 */
export class IslesStageInput {
  private gestures = new IslesGestures();
  private readonly taps = new Set<(x: number, y: number) => void>();
  private readonly hovers = new Set<HoverListener>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** Carries out one camera move. */
    private readonly move: (move: IslesStageMove) => void,
    signal: AbortSignal,
  ) {
    const on = { signal };
    canvas.addEventListener("pointerdown", this.onDown, on);
    canvas.addEventListener("pointermove", this.onMove, on);
    canvas.addEventListener("pointerup", this.onUp, on);
    canvas.addEventListener("pointercancel", this.onUp, on);
    canvas.addEventListener("pointerleave", this.onLeave, on);
    canvas.addEventListener(
      "contextmenu",
      (event) => event.preventDefault(),
      on,
    );
  }

  /** Forgets a gesture under way (the stage left its view). */
  reset() {
    this.gestures = new IslesGestures();
  }

  /** Calls `listener` for a press that did not drag, in CSS pixels. */
  onTap(listener: (x: number, y: number) => void) {
    this.taps.add(listener);
    return () => void this.taps.delete(listener);
  }

  /** Calls `listener` as a mouse moves with no button down, in CSS pixels; null as it leaves. */
  onHover(listener: HoverListener) {
    this.hovers.add(listener);
    return () => void this.hovers.delete(listener);
  }

  private readonly onDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.button !== 2) return;
    this.canvas.setPointerCapture?.(event.pointerId);
    this.apply(
      this.gestures.down(event.pointerId, at(event), clock.monotonic(), {
        button: event.button,
        shift: event.shiftKey,
        primary: event.isPrimary,
        pointerType: event.pointerType,
      }),
    );
  };

  private readonly onMove = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.buttons === 0) {
      const box = this.canvas.getBoundingClientRect();
      const point = { x: event.clientX - box.left, y: event.clientY - box.top };
      for (const listener of this.hovers) listener(point);
    }
    this.apply(
      this.gestures.move(event.pointerId, at(event), clock.monotonic()),
    );
  };

  private readonly onUp = (event: PointerEvent) => {
    this.apply(
      this.gestures.up(
        event.pointerId,
        event.type === "pointerup" ? at(event) : null,
        clock.monotonic(),
      ),
    );
  };

  private readonly onLeave = () => {
    for (const listener of this.hovers) listener(null);
  };

  private apply(moves: readonly IslesCameraMove[]) {
    for (const move of moves) {
      if (move.type !== "tap") {
        this.move(move);
        continue;
      }
      const box = this.canvas.getBoundingClientRect();
      for (const listener of this.taps)
        listener(move.at.x - box.left, move.at.y - box.top);
    }
  }
}
