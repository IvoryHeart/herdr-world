import { clock } from "../../clock";

/**
 * Dropping an agent on the bin: the bin chip and every bus stop carry
 * `data-bin-drop`. A drag in any view asks what is under its pointer, and
 * the target under it is marked (`data-bin-over`) while it is. A drop there
 * counts only once the carry has rested on it for `BIN_DROP_HOLD_MS`
 * (owner try 6, item 15: a drag that merely ends on a stop binned an agent
 * the owner was talking to): the target fills as it is held and is then
 * marked armed (`data-bin-armed`). Let go before that, nothing is binned.
 */

/**
 * How long a carry rests on a stop or the bin before a drop there counts
 * (bin.css's `bin-drop-arm` fill runs as long).
 * @internal Exported for the views' tests.
 */
export const BIN_DROP_HOLD_MS = 600;

let marked: Element | null = null;
let arming: number | null = null;
let armed: (() => void) | undefined;

/** The bin drop target under client point (x, y), or null. */
export function binDropAt(x: number, y: number): Element | null {
  if (typeof document.elementsFromPoint !== "function") return null;
  for (const element of document.elementsFromPoint(x, y)) {
    const target = element.closest("[data-bin-drop]");
    if (target) return target;
  }
  return null;
}

/**
 * Mark the drop target a drag is over (null: none). A new target starts
 * its hold; once it is armed, `onArmed` (the latest aim's) is told, so the
 * view can say a drop will put the agent in the bin.
 */
export function markBinDrop(target: Element | null, onArmed?: () => void) {
  armed = onArmed;
  if (target === marked) return;
  if (arming !== null) clock.clearTimeout(arming);
  arming = null;
  marked?.removeAttribute("data-bin-over");
  marked?.removeAttribute("data-bin-armed");
  target?.setAttribute("data-bin-over", "");
  marked = target;
  if (!target) return;
  arming = clock.setTimeout(() => {
    arming = null;
    if (marked !== target) return;
    target.setAttribute("data-bin-armed", "");
    armed?.();
  }, BIN_DROP_HOLD_MS);
}

/** Whether the target a drag is over has been held long enough for a drop. */
export function binDropArmed() {
  return marked?.hasAttribute("data-bin-armed") === true;
}

/**
 * Whether a drag at client point (x, y) is over the bin; marks it so. While
 * a drag aims (null: it ended), the page carries `data-bin-carry`, so the
 * bin shows itself as a place to drop.
 */
export function aimAtBin(
  at: { x: number; y: number } | null,
  onArmed?: () => void,
) {
  return aimAtBinTarget(at, onArmed) !== null;
}

/** As aimAtBin, but the drop target the drag is over, or null. */
export function aimAtBinTarget(
  at: { x: number; y: number } | null,
  onArmed?: () => void,
) {
  document.documentElement.toggleAttribute("data-bin-carry", at !== null);
  const target = at ? binDropAt(at.x, at.y) : null;
  markBinDrop(target, onArmed);
  return target;
}
