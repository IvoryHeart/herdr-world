import { useEffect, useLayoutEffect, useRef } from "react";
import { useSystemBack } from "./systemBack";

/**
 * One LIFO stack for transient layers: menus, popovers, pickers and sheets.
 *
 * The dismissal rule (the owner's ruling on "I can't get back to the
 * terminal"):
 * - Escape and Back close ONLY the top layer, one per key or Back.
 * - A press outside ALL layers (the xterm canvas, the scene) closes EVERY
 *   open layer, so one tap returns to the terminal.
 * - A press inside a lower layer closes only the layers above it.
 * - A layer that `stays` (a place open in Town) is closed only by Escape,
 *   Back or its own controls: a press outside closes the layers above it and
 *   stops there, so the user can pan and zoom around it.
 * - A layer that is `held` (a drag) stays on top of any that opens while it
 *   lasts: Escape and Back end it before what opened under it.
 *
 * The
 * stack listens in the capture phase on window, before the terminal or any
 * component: xterm consumes keys in its textarea and the terminal cancels the
 * compatibility click after a touch, so per-menu listeners on document or the
 * click never fire over a terminal. A press outside also reaches its target,
 * so pressing the terminal closes the layers over it and focuses it.
 *
 * Closing by Escape, Back or by choosing an item returns focus to what had it
 * before the layer opened: the trigger when opened by keyboard, or the
 * terminal when the trigger was pressed while the terminal had focus.
 */
export type LayerCloseReason = "escape" | "outside" | "back";

type Layer = {
  element: () => Element | null;
  anchors: () => Iterable<Element | null>;
  close: (reason: LayerCloseReason) => void;
  /** A press outside does not close it, nor the layers below it. */
  stays: boolean;
  /**
   * Escape typed in a text field or a terminal closes it too. A view's
   * camera level says no: that Escape is the field's (owner try 5).
   */
  fromFields: boolean | "own";
  /** Above every layer that is not, whichever opened first. */
  held: boolean;
  restore: HTMLElement | null;
  /** Where focus goes if `restore` is gone, e.g. a menu item that closed. */
  fallback: HTMLElement | null;
  closedBy?: LayerCloseReason;
};

const stack: Layer[] = [];

// Focus as it was just before the latest press, so a layer opened by that
// press can return focus past its own trigger. A key leaves focus where it
// was, so a layer opened by a key reads it when it opens; a key therefore
// forgets the press. A press inside an open layer also keeps that layer's
// opener, for when the pressed item closes with it.
let inputFocus: {
  element: Element | null;
  fallback: HTMLElement | null;
  at: number;
} | null = null;
const INPUT_FOCUS_MS = 1_000;

// Modals outside the stack (most dialogs) own their keys and presses while
// they sit above the top layer.
const MODAL = '.modal-backdrop, [aria-modal="true"]';

// An on-screen Back closes the top layer itself (closeTopLayer), so pressing
// it is not a press outside.
const BACK_CONTROL = "[data-layer-back]";

// Event targets are checked by shape, not `instanceof Node`/`Element`, which
// test DOMs and other realms may not provide.
function isNode(target: EventTarget | null): target is Node {
  return typeof (target as Node | null)?.nodeType === "number";
}
function isElement(target: EventTarget | null): target is Element {
  return typeof (target as Element | null)?.closest === "function";
}

function contains(layer: Layer, target: Node) {
  if (layer.element()?.contains(target)) return true;
  if (isElement(target) && target.closest(BACK_CONTROL)) return true;
  for (const anchor of layer.anchors())
    if (anchor?.contains(target)) return true;
  return false;
}

function belowUnstackedModal(layer: Layer, target: EventTarget | null) {
  if (!isElement(target) || contains(layer, target)) return false;
  // A key with nothing focused, or a press on a dialog's bare area, targets
  // the body: an open modal still owns it.
  const modal =
    target === document.body || target === document.documentElement
      ? document.querySelector(MODAL)
      : target.closest(MODAL);
  if (!modal) return false;
  // The layer opened from inside this modal, so it is above the modal.
  if (layer.restore && modal.contains(layer.restore)) return false;
  for (const anchor of layer.anchors())
    if (anchor && modal.contains(anchor)) return false;
  return true;
}

// The top layer still open: a closed layer stays on the stack until React
// unmounts it, and a repeated key or tap must not close it twice.
function openTop() {
  for (let index = stack.length - 1; index >= 0; index--)
    if (!stack[index]!.closedBy) return stack[index];
  return undefined;
}

function closeTop(reason: LayerCloseReason) {
  const top = openTop();
  if (!top) return;
  top.closedBy = reason;
  top.close(reason);
}

// Whether the latest input was a press or a key: focus moved right after a
// press follows the press, a key after it (a quick Tab) moves it by keyboard.
// A page just loaded has had neither; a click with no press before it is a
// key's (Enter or Space on a button, or a script acting for one).
let lastInput: "none" | "press" | "key" = "none";

/** Whether focus is moving because of a press rather than a key. */
export function lastInputWasPress() {
  return lastInput === "press";
}

/**
 * Whether the page has had a press, click or key yet. Before any, as on a
 * page a link opened, focus moved by the page would show the keyboard's
 * ring though nobody used a keyboard.
 */
export function anyInputYet() {
  return lastInput !== "none";
}

/** @internal A test's page as just loaded, before any input. */
export function forgetInputForTest() {
  lastInput = "none";
}

function rememberInputFocus(target: EventTarget | null) {
  const holder = isNode(target)
    ? stack.find((layer) => layer.element()?.contains(target))
    : undefined;
  inputFocus = {
    element: document.activeElement,
    fallback: holder ? (holder.restore ?? holder.fallback) : null,
    at: performance.now(),
  };
}

// Installed from useLayer, so they exist before any trigger is pressed, once
// per window (tests swap windows).
const listening = new WeakSet<Window>();
function listen() {
  if (typeof window === "undefined" || listening.has(window)) return;
  listening.add(window);
  window.addEventListener(
    "pointerdown",
    (event) => {
      // The press rule (see the top of this file): close from the top every
      // layer the press is outside of and stop at the first layer that holds
      // it. Outside all layers, everything closes; inside a lower layer, only
      // the layers above it close. A layer that stays stops it as well.
      const target = event.target;
      if (isNode(target))
        for (let top = openTop(); top; top = openTop()) {
          if (
            top.stays ||
            contains(top, target) ||
            belowUnstackedModal(top, target)
          )
            break;
          closeTop("outside");
        }
      lastInput = "press";
      rememberInputFocus(event.target);
    },
    true,
  );
  window.addEventListener(
    "click",
    () => {
      if (lastInput === "none") lastInput = "key";
    },
    true,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      inputFocus = null;
      lastInput = "key";
      const top = openTop();
      const layer = top && escapeLayer(top, event.target);
      if (
        layer &&
        event.key === "Escape" &&
        !event.isComposing &&
        !belowUnstackedModal(layer, event.target)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        layer.closedBy = "escape";
        layer.close("escape");
      }
    },
    true,
  );
}

/**
 * The layer an Escape closes: the top one; but Escape typed in a field
 * that the top layer leaves to the field (a view's camera level) belongs
 * to the layer holding that field, as a search the camera flew from, if it
 * takes it (owner try 5, X14); else to none.
 */
function escapeLayer(top: Layer, target: EventTarget | null) {
  if (top.fromFields === true || !inField(target)) return top;
  if (!isNode(target)) return undefined;
  for (let index = stack.length - 1; index >= 0; index--) {
    const layer = stack[index]!;
    if (!layer.closedBy && contains(layer, target))
      return layer.fromFields ? layer : undefined;
  }
  return undefined;
}

/** A text field or a terminal, where Escape belongs to what is typed in. */
function inField(target: EventTarget | null) {
  return (
    isElement(target) &&
    target.closest("input, textarea, select, [contenteditable], .xterm") !==
      null
  );
}

// Checked by shape like the event targets above.
function focusTarget(element: Element | null): HTMLElement | null {
  if (
    !element ||
    element === document.body ||
    typeof (element as HTMLElement).focus !== "function"
  )
    return null;
  return element as HTMLElement;
}

/**
 * The on-screen Back's first step: closes the top layer, as the phone's Back
 * would, and returns whether there was one. Mark the control
 * `data-layer-back` so pressing it does not already close the layer.
 */
export function closeTopLayer(): boolean {
  if (!openTop()) return false;
  closeTop("back");
  return true;
}

/** Number of open layers; for tests and for code that defers to them. */
export function openLayerCount() {
  return stack.filter((layer) => !layer.closedBy).length;
}

/**
 * Keeps a transient layer on the stack while `open`. `element` is the layer's
 * content; presses inside it or on an anchor (its trigger) are not outside.
 * `close` must close the layer; the reason says why. A layer that `stays`
 * is not closed by a press outside (nor is any layer below it); Escape, Back
 * and the layer's own controls still close it. With `phoneBackOnly` it takes
 * a phone's Back but never joins the browser's Back on a desktop. A `held`
 * layer stays on top of those that open after it.
 */
export function useLayer(
  open: boolean,
  close: (reason: LayerCloseReason) => void,
  {
    element,
    anchors = () => [],
    stays = false,
    fromFields = true,
    phoneBackOnly = false,
    held = false,
  }: {
    element: () => Element | null;
    anchors?: () => Iterable<Element | null>;
    stays?: boolean;
    /** Escape typed in a field closes it; "own": in a field of its own. */
    fromFields?: boolean | "own";
    phoneBackOnly?: boolean;
    held?: boolean;
  },
) {
  listen();
  const latest = useRef({ close, element, anchors });
  latest.current = { close, element, anchors };
  const current = useRef<Layer | null>(null);
  // What had focus when the layer opened, read in a layout effect: the
  // layer's own effects (Radix's autofocus) move focus before ours run, and
  // every layout effect runs before them.
  const opener = useRef<{
    restore: HTMLElement | null;
    fallback: HTMLElement | null;
  }>({ restore: null, fallback: null });
  useLayoutEffect(() => {
    if (!open) return;
    const recent =
      inputFocus && performance.now() - inputFocus.at < INPUT_FOCUS_MS
        ? inputFocus
        : null;
    opener.current = {
      restore:
        (recent && focusTarget(recent.element)) ??
        focusTarget(document.activeElement),
      fallback: recent?.fallback ?? null,
    };
  }, [open]);
  useSystemBack(
    open,
    () => {
      const layer = current.current;
      if (!layer) return;
      layer.closedBy = "back";
      layer.close("back");
    },
    held ? "held" : "popup",
    { desktop: phoneBackOnly ? false : "stacked" },
  );
  useEffect(() => {
    if (!open) return;
    const layer: Layer = {
      element: () => latest.current.element(),
      anchors: () => latest.current.anchors(),
      close: (reason) => latest.current.close(reason),
      stays,
      fromFields,
      held,
      restore: opener.current.restore,
      fallback: opener.current.fallback,
    };
    const above = held ? -1 : stack.findIndex((other) => other.held);
    stack.splice(above < 0 ? stack.length : above, 0, layer);
    current.current = layer;
    return () => {
      if (current.current === layer) current.current = null;
      const index = stack.indexOf(layer);
      if (index >= 0) stack.splice(index, 1);
      // A press outside hands focus to what was pressed.
      if (layer.closedBy === "outside") return;
      const active = document.activeElement;
      const element = layer.element();
      const lost =
        !active ||
        active === document.body ||
        !active.isConnected ||
        Boolean(element?.contains(active));
      if (!lost) return;
      // Without an opener (nothing had focus), the trigger takes it.
      let target = layer.restore?.isConnected
        ? layer.restore
        : layer.fallback?.isConnected
          ? layer.fallback
          : null;
      if (!target)
        for (const anchor of layer.anchors())
          if (anchor?.isConnected && focusTarget(anchor)) {
            target = focusTarget(anchor);
            break;
          }
      target?.focus({ preventScroll: true });
    };
  }, [open]);
}
