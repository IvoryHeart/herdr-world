import { useSyncExternalStore } from "react";
import { pushRoute } from "../../systemBack";
import type { ArtefactRoute } from "./LibraryArtefacts";
import type { MemoryLibraryRequest } from "./memoryEvents";

/**
 * Where the Library opens next (town-library-inside D9): every entry point
 * (Town's sign, the town center ring, Board's hub, an agent window's
 * settings, Settings and the "Made" summaries) asks through
 * `openMemoryLibrary`; the Library's host (MemoryLibraryHost.tsx) switches
 * to Town and leaves the request here, and Town's library
 * (TownLibraryInPlace.tsx) takes it once it is on screen and opens in place
 * at its host and reader. Per-browser presentation: never stored.
 */

let pending: { request: MemoryLibraryRequest; seq: number } | null = null;
let seq = 0;
const listeners = new Set<() => void>();

/** Ask Town's library to open at `request`; Town takes it when it shows. */
export function requestLibrary(request: MemoryLibraryRequest) {
  seq += 1;
  pending = { request, seq };
  for (const listener of listeners) listener();
}

/** Take the waiting request, once. */
export function takeLibraryRequest(): MemoryLibraryRequest | null {
  const next = pending;
  pending = null;
  return next?.request ?? null;
}

/** Called when a request arrives; returns the undo. */
export function onLibraryRequest(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Town's address, WORLD_VIEW_PATHS.town (libraryRequest.test.ts holds them
 * equal): importing worldViewRouting here would close a loop through the
 * feature registry, which mounts the Library's host.
 * @internal
 */
export const TOWN_PATH = "/town";

/** Show Town, from whichever view is open (as settings/viewControls.ts). */
export function showTown() {
  if (typeof window === "undefined") return;
  const path = TOWN_PATH;
  if (window.location.pathname === path) return;
  const url = new URL(window.location.href);
  url.pathname = path;
  pushRoute({ herdrFrom: window.location.pathname }, url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/**
 * How a made file opens in an agent's Files (LibraryArtefacts.tsx), from
 * World's live agents: kept by the Library's host and read by Town's library.
 */
let route: ArtefactRoute | null = null;
const routeListeners = new Set<() => void>();

export function publishLibraryRoute(next: ArtefactRoute | null) {
  route = next;
  for (const listener of routeListeners) listener();
}

const routeNow = () => route;
const onRoute = (listener: () => void) => {
  routeListeners.add(listener);
  return () => {
    routeListeners.delete(listener);
  };
};

export function useLibraryRoute() {
  return useSyncExternalStore(onRoute, routeNow, routeNow);
}
