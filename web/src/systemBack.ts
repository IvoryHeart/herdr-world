import { clock } from "./clock";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useLayoutPreferences } from "./layoutPreferences";

/**
 * Phone Back ends what is held (a drag), then closes popups, then nested
 * navigation, then panels and terminal screens.
 * Equal levels close newest first.
 */
export type SystemBackLevel =
  "screen" | "panel" | "navigation" | "popup" | "held";
const LEVELS: Record<SystemBackLevel, number> = {
  screen: 0,
  panel: 1,
  navigation: 2,
  popup: 3,
  held: 4,
};

type Layer = { level: number; order: number; close: () => void };

/**
 * Lets the phone's Back gesture or button close an open mobile layer before
 * it leaves the page. With `desktop`, the browser's Back on a desktop closes
 * the layer too. While any layer is open, the current history entry is
 * one guard entry at the current URL. Back pops it and closes only the top
 * layer; the guard returns while layers remain. When the last layer closes
 * on screen, the guard is removed again, so the next Back leaves the page's
 * route in one press.
 */
export function useSystemBack(
  open: boolean,
  close: () => void,
  level: SystemBackLevel,
  options: { desktop?: DesktopBack } = {},
) {
  const { mobile } = useLayoutPreferences();
  const closeRef = useRef(close);
  closeRef.current = close;
  // A layer is a phone's unless it asks for the browser's Back on a desktop
  // too (an agent window and its inner views, #1636). Popups, and layers
  // that ask to stack, join the desktop's Back while such a layer holds it,
  // so a menu or Composer above an agent window still closes first.
  const desktop = options.desktop ?? (level === "popup" ? "stacked" : false);
  // Only an open stacked layer follows the desktop's Back: a closed popup
  // must not render again whenever an agent window opens or closes (#634).
  const followsDesktop = open && desktop === "stacked";
  const heldSnapshot = followsDesktop
    ? desktopBackHeld
    : desktopBackNotFollowed;
  const desktopHeld = useSyncExternalStore(
    subscribeDesktopBack,
    heldSnapshot,
    heldSnapshot,
  );
  const active =
    open && (mobile || desktop === true || (followsDesktop && desktopHeld));
  const holdsDesktop = active && desktop === true;
  useEffect(() => {
    if (!mobile) {
      closedOnScreen = true;
      scheduleReconcile();
    }
  }, [mobile]);
  // Declared first so its cleanup runs first: unmounting the app is not the
  // user closing a layer, and must not move history on its own.
  const unmounting = useRef(false);
  useEffect(() => {
    unmounting.current = false;
    return () => {
      unmounting.current = true;
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const layer: Layer = {
      level: LEVELS[level],
      order: ++openings,
      close: () => closeRef.current(),
    };
    layers.add(layer);
    if (holdsDesktop) holdDesktopBack(1);
    scheduleReconcile();
    return () => {
      layers.delete(layer);
      if (holdsDesktop) holdDesktopBack(-1);
      if (!unmounting.current) closedOnScreen = true;
      scheduleReconcile();
    };
  }, [active, level, holdsDesktop]);
}

/**
 * Whether a layer takes the browser's Back on a desktop: `true` always,
 * `"stacked"` only while a `true` layer is open (it sits above one), `false`
 * never. Popups default to `"stacked"`, every other level to `false`.
 */
export type DesktopBack = boolean | "stacked";

// Open layers that take the desktop's Back on their own; while any is open,
// stacked layers join it.
let desktopHolders = 0;
const desktopListeners = new Set<() => void>();
function desktopBackHeld() {
  return desktopHolders > 0;
}
function desktopBackNotFollowed() {
  return false;
}
function subscribeDesktopBack(listener: () => void) {
  desktopListeners.add(listener);
  return () => {
    desktopListeners.delete(listener);
  };
}
function holdDesktopBack(delta: number) {
  const held = desktopBackHeld();
  desktopHolders += delta;
  if (desktopBackHeld() !== held)
    for (const listener of [...desktopListeners]) listener();
}

const GUARD = "herdrBack";
// Pairs guards with the page entry below them, so a leftover guard reached by
// Forward can continue Forward instead of returning to that page.
const BASE = "herdrBackBase";
const layers = new Set<Layer>();
let openings = 0;
let bases = 0;
let previousState: unknown;
// Set while continuing Forward past a leftover guard; if Forward could not
// move, the next Back also skips the paired page entry, which looks the same.
let forwardBase: string | undefined;
// Whether a layer closed since the last reconcile other than by unmounting.
let closedOnScreen = false;
let leaving = false;
let reconcileScheduled = false;
// history.back() is asynchronous; until our own Back lands, the current entry
// is stale and a popstate is ours, not the user's.
let backPending = false;
// A route pushed while our Back is in flight; the traversal would undo it, so
// it is pushed when the traversal lands.
let deferredRoute: { state: Record<string, unknown>; url: URL } | null = null;

let ownBackTimer: ReturnType<typeof clock.setTimeout> | undefined;
// A traversal that cannot move fires no popstate; stop waiting for it after
// this long, so later routes and guards are not held back forever.
const OWN_BACK_TIMEOUT_MS = 1_000;

// Where our own Back was heading when we stopped waiting for it. A slow
// traversal still lands after that: routes no longer wait for it, but the
// current entry stays stale until it lands, so guards are not reconciled
// from it (a second Back would traverse twice), and its popstate is ours,
// not the user's Back closing a layer opened meanwhile.
let lateOwnBack: { base: string; depth: number } | null = null;

/**
 * How many entries of World's origin lie below the current one, where the
 * browser tells (the Navigation API lists only those). At its 50-entry cap
 * Chrome prunes the oldest entries a page pushed without a gesture first,
 * guards a deep link opened included, so a guard's depth can count entries
 * that are gone: a reload then went Back off World onto the page before it.
 */
function entriesBelow(): number {
  const navigation = (
    window as { navigation?: { currentEntry?: { index?: unknown } | null } }
  ).navigation;
  const index = navigation?.currentEntry?.index;
  return typeof index === "number" && index >= 0
    ? index
    : Number.POSITIVE_INFINITY;
}

/**
 * Our own Back across `-requested` entries. It reaches at most `beyond`
 * entries past World's origin: none when removing guards, one when it means
 * to leave the page.
 */
function goOwnBack(requested: number, beyond = 0) {
  const delta = -Math.min(-requested, entriesBelow() + beyond);
  if (delta === 0) {
    // Nothing of ours is left below: this entry becomes the page's own.
    const page = { ...(window.history.state as Record<string, unknown>) };
    delete page[GUARD];
    window.history.replaceState(page, "");
    previousState = window.history.state;
    scheduleReconcile();
    return;
  }
  const from: unknown = window.history.state;
  const base = baseId(from);
  const depth = guardDepth(from) + delta;
  const target = base !== undefined && depth >= 0 ? { base, depth } : null;
  backPending = true;
  lateOwnBack = null;
  clock.clearTimeout(ownBackTimer);
  ownBackTimer = clock.setTimeout(() => {
    if (!backPending) return;
    lateOwnBack = target;
    landOwnBack();
  }, OWN_BACK_TIMEOUT_MS);
  window.history.go(delta);
}

/** Our traversal landed (or never will): push a deferred route, reconcile. */
function landOwnBack() {
  clock.clearTimeout(ownBackTimer);
  backPending = false;
  const route = deferredRoute;
  deferredRoute = null;
  // The page may have returned to where it is since the route was chosen.
  if (route && route.url.pathname !== window.location.pathname)
    pushRoute(route.state, route.url);
  previousState = window.history.state;
  reconcile();
}

/** Whether a Back of our own is still traversing history. */
export function isBackPending() {
  return backPending;
}

function isGuard(state: unknown) {
  return typeof state === "object" && state !== null && GUARD in state;
}

/**
 * How many guard entries sit above the page's own entry. Each open layer has
 * one, pushed when it opens, so the user's Back consumes one guard per layer
 * and never has to push another: browsers skip history entries a page adds
 * without a user gesture (Chrome's back-button intervention), and a guard
 * re-pushed while handling Back would make the next Back skip the page.
 */
function baseId(state: unknown): string | undefined {
  if (typeof state !== "object" || state === null || !(BASE in state)) return;
  const value = (state as Record<string, unknown>)[BASE];
  return typeof value === "string" ? value : undefined;
}

function guardDepth(state: unknown) {
  if (!isGuard(state)) return 0;
  const depth = (state as Record<string, unknown>)[GUARD];
  return typeof depth === "number" && depth > 0 ? depth : 1;
}

// Effects of one React commit run together; reconcile once after all of them,
// so layers that open and close in the same commit settle as one change.
function scheduleReconcile() {
  if (reconcileScheduled) return;
  reconcileScheduled = true;
  queueMicrotask(reconcile);
}

function reconcile() {
  reconcileScheduled = false;
  if (backPending || lateOwnBack || leaving) return;
  const depth = guardDepth(window.history.state);
  if (layers.size > 0) forwardBase = undefined;
  if (layers.size > depth) {
    const state: unknown = window.history.state;
    let base: Record<string, unknown>;
    if (depth === 0) {
      base = {
        ...(typeof state === "object" && state ? state : {}),
        [BASE]: `${clock.now()}:${++bases}`,
      };
      window.history.replaceState(base, "");
    } else base = { ...(state as Record<string, unknown>) };
    for (let next = depth + 1; next <= layers.size; next += 1)
      window.history.pushState({ ...base, [GUARD]: next }, "");
    previousState = window.history.state;
  } else if (layers.size < depth && closedOnScreen) {
    // Layers closed on screen take their guards with them.
    goOwnBack(layers.size - depth);
  }
  closedOnScreen = false;
}

if (typeof window !== "undefined") {
  previousState = window.history.state;
  if (isGuard(previousState)) {
    closedOnScreen = true;
    scheduleReconcile();
  }
  window.addEventListener("pagehide", () => {
    leaving = true;
  });
  window.addEventListener("pageshow", () => {
    leaving = false;
    // Back from another page: a late Back of ours no longer lands here.
    lateOwnBack = null;
    closedOnScreen = true;
    scheduleReconcile();
  });
  window.addEventListener("popstate", (event) => {
    const from = previousState;
    previousState = event.state;
    if (backPending) {
      // Pushed before other popstate listeners read the location.
      landOwnBack();
      return;
    }
    // Only the first popstate after we stopped waiting can be our own Back.
    const late = lateOwnBack;
    lateOwnBack = null;
    if (
      late &&
      baseId(event.state) === late.base &&
      guardDepth(event.state) === late.depth
    ) {
      // Our own Back landed late: guards follow the layers open now.
      reconcile();
      return;
    }
    // Direction within one guard run: a higher guard of the same pair means
    // Forward; anything else (a lower entry, or arriving from a route above
    // the run) means Back.
    const id = baseId(event.state);
    const depth = guardDepth(event.state);
    const samePair = id !== undefined && baseId(from) === id;
    const forward = samePair && depth > guardDepth(from);
    if (forwardBase !== id) forwardBase = undefined;
    if (layers.size === 0) {
      if (forward && depth > 0) {
        // Continue Forward past the leftover guards, toward any route above.
        forwardBase = id;
        window.history.forward();
        return;
      }
      if (forwardBase !== undefined && samePair) {
        // Forward ended inside the run and the user went Back: skip the rest
        // of the run and its page, which all look alike, in one press.
        forwardBase = undefined;
        goOwnBack(-(depth + 1), 1);
        return;
      }
      forwardBase = undefined;
      // A leftover guard reached going Back returns to its page.
      if (depth > 0) {
        goOwnBack(-depth);
      }
      return;
    }
    forwardBase = undefined;
    if (layers.size <= depth) {
      // Forward onto a guard: nothing to close.
      scheduleReconcile();
      return;
    }
    // The user's Back consumed guards: close as many top layers.
    while (layers.size > depth) {
      let top: Layer | undefined;
      for (const layer of layers)
        if (
          !top ||
          layer.level > top.level ||
          (layer.level === top.level && layer.order > top.order)
        )
          top = layer;
      layers.delete(top!);
      top!.close();
    }
    scheduleReconcile();
  });
}

/**
 * Takes the same step as the phone's Back while layers are open: closes the
 * topmost one through history. Returns false when there is nothing to close.
 */
export function stepBack(): boolean {
  if (
    layers.size === 0 ||
    backPending ||
    guardDepth(window.history.state) === 0
  )
    return false;
  window.history.back();
  return true;
}

/**
 * Adds a route entry. A guard left by a layer is replaced rather than kept
 * below the route, so Back from the route reaches the page before it.
 */
export function pushRoute(state: Record<string, unknown>, url: URL) {
  if (backPending) {
    deferredRoute = { state, url };
    return;
  }
  if (isGuard(window.history.state))
    window.history.replaceState(state, "", url);
  else window.history.pushState(state, "", url);
  // A late Back of our own can no longer land where it was heading.
  lateOwnBack = null;
  previousState = window.history.state;
  // A route replaces any leftover guard the user had moved Forward onto.
  forwardBase = undefined;
  scheduleReconcile();
}
