import {
  type GestureConfig,
  type GestureEffect,
  type GestureState,
  initialGesture,
  type Point,
  stepGesture,
  waitsForHold,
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
 * primary button pans, the secondary button turns, two fingers pinch
 * (zooming and panning with their middle), and a short press is a tap. A
 * second finger joins the first as a pinch and never replaces its drag; when
 * one lifts, the other pans on from where it is. The stage carries out the
 * moves (islesStage.ts); an open place stays open however far it zooms out,
 * as for the wheel (#1665).
 *
 * Hands (DIRECTION 2.4): a drag that starts on a figure carries it, once the
 * figure is big enough to mean it (ISLES_GRAB_PX) or is selected; on touch it
 * is held first, so a swipe across it still pans. Shift and a drag draws a
 * box, as does one finger while Select is on. The secondary button pressed
 * without moving gives an order. `cancel` (Escape) ends what is under way.
 */
type IslesPoseMove =
  | { type: "stop" }
  | { type: "pan"; dx: number; dy: number }
  | { type: "turn"; dx: number }
  /** Distance times `factor`, and a pan by the fingers' middle. */
  | { type: "zoom"; factor: number; dx: number; dy: number };

/** What the hands do, in page pixels: never the camera's. */
export type IslesHandMove =
  /** `add`: Shift, or Select is on; `same`: every agent like it (Cmd, Ctrl elsewhere). */
  | { type: "tap"; at: Point; add?: true; same?: true }
  /** The secondary button, pressed and let go in place. */
  | { type: "order"; at: Point }
  /** A figure (its agent's key) leaves the ground; `held` by touch. */
  | { type: "lift"; key: string; at: Point; held: boolean }
  | { type: "carry"; at: Point }
  | { type: "drop"; at: Point }
  /** The carry ended without a drop: a second finger, a lost pointer, Escape. */
  | { type: "settle" }
  | { type: "box"; from: Point; to: Point }
  | { type: "boxDrop"; from: Point; to: Point }
  | { type: "boxCancel" };

/** Everything a gesture asks for; the camera leaves the hands' moves alone. */
export type IslesCameraMove = IslesPoseMove | IslesHandMove;

/** A figure under a press: its agent, how tall it is drawn, and whether it is selected. */
export type IslesGrab = { key: string; height: number; selected: boolean };

/** A press that moved less than this, in CSS pixels, is a tap. */
const TAP_SLOP = 5;
/**
 * A figure drawn smaller than this, in CSS pixels, is not picked up unless it
 * is selected: zoomed out, a drag across a crowd means the map.
 *
 * @internal
 */
export const ISLES_GRAB_PX = 24;
/** How long a finger rests on a figure before it lifts, as in Town. */
export const ISLES_HOLD_MS = 350;

const CONFIG: GestureConfig<IslesGrab | null> = {
  role: (grab) =>
    grab && (grab.selected || grab.height >= ISLES_GRAB_PX) ? "drag" : "plain",
  key: (grab) => grab?.key ?? "",
  holdMs: ISLES_HOLD_MS,
  dragThreshold: TAP_SLOP,
  doubleTap: { ms: 0, distance: 0, mouse: false, on: () => false },
};

export type IslesPress = {
  button: number;
  shift: boolean;
  primary: boolean;
  pointerType: string;
  ctrl?: boolean;
  meta?: boolean;
  /** The figure under it, if one is. */
  grab?: IslesGrab | null;
};

/** What the gesture's first press was for. */
type Purpose = "map" | "turn" | "box";

export class IslesGestures {
  private state: GestureState<IslesGrab | null> = initialGesture();
  private purpose: Purpose = "map";
  private add = false;
  private same = false;
  /** Where the box began, and whether it has been drawn yet. */
  private box: { from: Point; to: Point; drawn: boolean } | null = null;
  /** The pinch's scale and middle as last applied. */
  private pinch: { scale: number; mid: Point } | null = null;
  /** Select is on: one finger draws a box, and a tap adds or removes. */
  selecting = false;

  /** `mac`: Ctrl and a click is the secondary button there, and Cmd the "same" key. */
  constructor(private readonly mac = false) {}

  down(id: number, at: Point, time: number, press: IslesPress) {
    const first = this.state.pointers.size === 0 || press.primary;
    if (first) {
      this.box = null;
      const secondary =
        press.button === 2 || (this.mac && press.button === 0 && !!press.ctrl);
      this.same = !secondary && !!(this.mac ? press.meta : press.ctrl);
      this.add = press.shift || this.selecting;
      this.purpose = secondary
        ? "turn"
        : press.shift || (this.selecting && press.pointerType !== "mouse")
          ? "box"
          : "map";
    }
    const moves = this.step({
      type: "down",
      id,
      at,
      time,
      // Only a plain press picks a figure up.
      target: this.purpose === "map" ? (press.grab ?? null) : null,
      primary: press.primary,
      pointerType: press.pointerType,
    });
    if (first && this.purpose === "box")
      this.box = { from: at, to: at, drawn: false };
    return moves;
  }

  move(id: number, at: Point, time: number) {
    if (this.box && this.state.pointers.has(id)) this.box.to = at;
    return this.step({ type: "move", id, at, time });
  }

  /** A pointer lifted (`at`) or taken away by the browser (null). */
  up(id: number, at: Point | null, time: number) {
    const moves = this.step(
      at ? { type: "up", id, at, time } : { type: "cancel", id },
    );
    const box = this.box;
    if (box && this.state.pointers.size === 0) {
      this.box = null;
      if (box.drawn)
        moves.push(
          at
            ? { type: "boxDrop", from: box.from, to: at }
            : { type: "boxCancel" },
        );
    }
    return moves;
  }

  /** The finger `id` rested ISLES_HOLD_MS where it was put down. */
  hold(id: number, time: number) {
    return this.step({ type: "hold", id, time });
  }

  /** Whether a press on `grab` waits to be held before it lifts. */
  waits(press: IslesPress) {
    return (
      this.purpose === "map" &&
      waitsForHold(CONFIG, press.grab ?? null, press.pointerType)
    );
  }

  /** Escape: ends a carry or a box and nothing else; no moves when neither was under way. */
  cancel(): IslesCameraMove[] {
    const busy = this.state.mode.name === "card" || this.box?.drawn;
    if (!busy) return [];
    return [...this.state.pointers.keys()].flatMap((id) =>
      this.up(id, null, 0),
    );
  }

  private step(event: Parameters<typeof stepGesture<IslesGrab | null>>[1]) {
    const { state, effects } = stepGesture(this.state, event, CONFIG);
    this.state = state;
    return effects.flatMap((effect) => this.moves(effect));
  }

  private moves(effect: GestureEffect<IslesGrab | null>): IslesCameraMove[] {
    switch (effect.type) {
      case "stopCamera":
        return [{ type: "stop" }];
      case "panBy": {
        const box = this.box;
        if (box) {
          box.drawn = true;
          return [{ type: "box", from: box.from, to: box.to }];
        }
        return [
          this.purpose === "turn"
            ? { type: "turn", dx: effect.dx }
            : { type: "pan", dx: effect.dx, dy: effect.dy },
        ];
      }
      case "pinchStart": {
        // Two fingers always move the map, whatever the first one was doing.
        const drawn = this.box?.drawn;
        this.purpose = "map";
        this.box = null;
        this.pinch = { scale: 1, mid: effect.mid };
        return drawn ? [{ type: "boxCancel" }] : [];
      }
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
        return this.purpose === "turn"
          ? [{ type: "order", at: effect.at }]
          : [
              {
                type: "tap",
                at: effect.at,
                ...(this.add ? { add: true as const } : {}),
                ...(this.same ? { same: true as const } : {}),
              },
            ];
      case "liftCard":
        return [
          { type: "lift", key: effect.key, at: effect.at, held: effect.held },
        ];
      case "moveCard":
        return [{ type: "carry", at: effect.at }];
      case "dropCard":
        return [{ type: "drop", at: effect.at }];
      case "settleCard":
        return [{ type: "settle" }];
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

/** The camera after one of the gestures' moves (not a stop); the hands' leave it. */
export function movedIslesPose(
  pose: IslesCameraPose,
  move: Exclude<IslesCameraMove, { type: "stop" }>,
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
  if (move.type !== "zoom") return pose;
  return panIslesPose(
    zoomIslesPose(pose, move.factor, stage.extent, stage.nearest),
    move.dx,
    move.dy,
    stage.height,
  );
}
