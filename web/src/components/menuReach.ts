import { useSyncExternalStore } from "react";

/**
 * The Menu lives in the topbar (ConfigMenu.tsx). Zen, and a phone's open agent
 * window whose own bar replaces the topbar, park that topbar off screen, so an
 * agent window's bar offers the Menu itself (#1998): its button asks the Menu
 * to open here, and the topbar slides in while the Menu is open.
 */
export const OPEN_MENU_EVENT = "herdr-world:menu-open";

/** Asks the Menu to open, wherever the topbar is. */
export function openMenu() {
  window.dispatchEvent(new Event(OPEN_MENU_EVENT));
}

let parked = false;
const listeners = new Set<() => void>();

/** The topbar holding the Menu is parked off screen (Zen or a hidden bar). */
export function setMenuParked(value: boolean) {
  if (parked === value) return;
  parked = value;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** True while the Menu's topbar is off screen, so a window bar offers it. */
export function useMenuParked() {
  return useSyncExternalStore(
    subscribe,
    () => parked,
    () => false,
  );
}
