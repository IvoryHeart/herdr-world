import type { IslesGrab, IslesHandMove } from "./islesGesture";
import type { IslesStageHandle } from "./islesStage";

type Point = { x: number; y: number };

/** The hands and the hover of the World view, in page pixels. */
export type IslesPointing = {
  onHands(listener: (move: IslesHandMove) => void): () => void;
  onHover(listener: (at: Point | null) => void): () => void;
  /** Ends a box or a carry under way. */
  cancel(): void;
};

/** The label of the map at a page point, or null. */
export const islesLabelAt = (at: Point) =>
  document.elementFromPoint(at.x, at.y)?.closest(".isles-label") ?? null;

/**
 * The stage's hands (islesStageInput.ts), the labels' among them: they stand
 * over its canvas and take the pointer there, so a press on one with a key
 * held, with the secondary button or while a finger selects goes on to the
 * canvas and means what it would beside the label.
 */
export function islesPointing(
  stage: Pick<
    IslesStageHandle,
    "onHands" | "onHover" | "cancelHands" | "takePointer"
  >,
  root: HTMLElement,
  grab: (at: Point) => IslesGrab | null,
  /** Select is on: every finger is the box's. */
  selecting: () => boolean,
): IslesPointing {
  const label = (event: Event) =>
    (event.target as Element | null)?.closest?.(".isles-label");
  return {
    cancel: () => stage.cancelHands(),
    onHands(listener) {
      const off = stage.onHands(listener, grab);
      // The last press went on to the canvas, which answers it when it lifts.
      let given = false;
      const down = (event: PointerEvent) => {
        const plain =
          event.button === 0 &&
          !event.shiftKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !selecting();
        given = !plain && !!label(event);
        if (!given) return;
        event.stopPropagation();
        stage.takePointer(event);
      };
      // After a finger lifts the browser still clicks the label it went down
      // on: that click is the press the canvas took. One from the keyboard or
      // a script counts no presses (`detail`) and is the label's own.
      const click = (event: MouseEvent) => {
        if (!given || event.detail === 0 || !label(event)) return;
        given = false;
        event.stopPropagation();
      };
      const menu = (event: MouseEvent) => {
        if (label(event)) event.preventDefault();
      };
      root.addEventListener("pointerdown", down, true);
      root.addEventListener("click", click, true);
      root.addEventListener("contextmenu", menu);
      return () => {
        off();
        root.removeEventListener("pointerdown", down, true);
        root.removeEventListener("click", click, true);
        root.removeEventListener("contextmenu", menu);
      };
    },
    onHover(listener) {
      let onLabel = false;
      const off = stage.onHover((at) => {
        if (!at) return onLabel ? undefined : listener(null);
        onLabel = false;
        const box = root.getBoundingClientRect();
        listener({ x: box.left + at.x, y: box.top + at.y });
      });
      const move = (event: PointerEvent) => {
        if (event.pointerType !== "mouse" || event.buttons) return;
        const over = !!label(event);
        if (over) listener({ x: event.clientX, y: event.clientY });
        else if (onLabel) listener(null);
        onLabel = over;
      };
      root.addEventListener("pointermove", move);
      return () => {
        off();
        root.removeEventListener("pointermove", move);
      };
    },
  };
}
