import { clock } from "../../clock";
import {
  type IslesCameraMove,
  IslesGestures,
  type IslesGrab,
  type IslesHandMove,
  ISLES_HOLD_MS,
  type IslesPress,
  pointerAt as at,
} from "./islesGesture";

type Point = { x: number; y: number };
type HoverListener = (at: Point | null) => void;

/** What the gestures ask of the camera; the rest is the hands'. */
export type IslesStageMove = Exclude<IslesCameraMove, IslesHandMove>;

const CAMERA = new Set<IslesCameraMove["type"]>([
  "stop",
  "pan",
  "turn",
  "zoom",
]);
const cameras = (move: IslesCameraMove): move is IslesStageMove =>
  CAMERA.has(move.type);

/**
 * The pointer on the stage's canvas (world-view design D11): pans, turns and
 * pinches go to the stage as camera moves, a plain short press to the tap
 * listeners, and a mouse with no button down to the hover listeners. What
 * the hands do (carry a figure, draw a box, give an order: islesGesture.ts)
 * goes to the hand listeners, in page pixels.
 */
export class IslesStageInput {
  private gestures: IslesGestures;
  private readonly taps = new Set<(x: number, y: number) => void>();
  private readonly hovers = new Set<HoverListener>();
  private readonly hands = new Set<(move: IslesHandMove) => void>();
  private grab: ((at: Point) => IslesGrab | null) | null = null;
  private holding: ReturnType<typeof clock.setTimeout> | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** Carries out one camera move. */
    private readonly move: (move: IslesStageMove) => void,
    signal: AbortSignal,
    /** Ctrl and a click is the secondary button there. */
    private readonly mac = false,
  ) {
    this.gestures = new IslesGestures(mac);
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

  /** Ends a gesture under way (the stage left its view). */
  reset() {
    this.cancel();
    const { selecting } = this.gestures;
    this.gestures = new IslesGestures(this.mac);
    this.gestures.selecting = selecting;
  }

  /** Calls `listener` for a plain press that did not drag, in CSS pixels. */
  onTap(listener: (x: number, y: number) => void) {
    this.taps.add(listener);
    return () => void this.taps.delete(listener);
  }

  /** Calls `listener` as a mouse moves with no button down, in CSS pixels; null as it leaves. */
  onHover(listener: HoverListener) {
    this.hovers.add(listener);
    return () => void this.hovers.delete(listener);
  }

  /** Calls `listener` for what the hands do; `grab` says which figure a press at a page point could pick up. */
  onHands(
    listener: (move: IslesHandMove) => void,
    grab: (at: Point) => IslesGrab | null,
  ) {
    this.hands.add(listener);
    this.grab = grab;
    return () => {
      this.hands.delete(listener);
      if (this.grab === grab) this.grab = null;
    };
  }

  /** The phone's Select: one finger draws a box, two move the map. */
  setSelecting(on: boolean) {
    this.gestures.selecting = on;
  }

  /** Escape: ends a carry or a box under way, and nothing else. */
  cancel() {
    this.letGo();
    this.apply(this.gestures.cancel());
  }

  /** Takes a press that landed on something over the canvas, and the rest of its gesture. */
  take(event: PointerEvent) {
    this.onDown(event);
  }

  private readonly onDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.button !== 2) return;
    this.canvas.setPointerCapture?.(event.pointerId);
    this.letGo();
    const press: IslesPress = {
      button: event.button,
      shift: event.shiftKey,
      ctrl: event.ctrlKey,
      meta: event.metaKey,
      primary: event.isPrimary,
      pointerType: event.pointerType,
      grab: event.isPrimary ? (this.grab?.(at(event)) ?? null) : null,
    };
    this.apply(
      this.gestures.down(event.pointerId, at(event), clock.monotonic(), press),
    );
    if (!this.gestures.waits(press)) return;
    const { pointerId } = event;
    this.holding = clock.setTimeout(() => {
      this.holding = null;
      this.apply(this.gestures.hold(pointerId, clock.monotonic()));
    }, ISLES_HOLD_MS);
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
    this.letGo();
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

  /** No figure waits to be held any longer. */
  private letGo() {
    if (this.holding !== null) clock.clearTimeout(this.holding);
    this.holding = null;
  }

  private apply(moves: readonly IslesCameraMove[]) {
    for (const move of moves) {
      if (cameras(move)) {
        this.move(move);
        continue;
      }
      if (move.type === "tap" && !move.add && !move.same) {
        const box = this.canvas.getBoundingClientRect();
        for (const listener of this.taps)
          listener(move.at.x - box.left, move.at.y - box.top);
        continue;
      }
      // What was hovered before a drag is not what is under it after.
      if (move.type === "lift" || move.type === "box") this.onLeave();
      for (const listener of this.hands) listener(move);
    }
  }
}
