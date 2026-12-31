// How far each building's floor is scrolled, kept in the window's memory so
// Herdr's own layout and back finds an open building where it was left. The
// app's scroll handle holds the place and has no setter, so the memory keeps
// the handle itself: a floor drawn again with the same handle is where it was.
import { ScrollHandle } from "gpui-base";
import { memory } from "./memory.js";

/** The floors of the buildings that open in the Town, by their element id. */
export const FLOORS = [
  "apartments-floor",
  "center-floor",
  "harbour",
  "loading-floor",
  "observatory-floor",
  "post-floor",
  "reading-room",
  "stacks",
  "university-floor",
];

/** The element id of an Office's floor, one per building. */
export const streetOf = (host) => (host ? `street-${host}` : "street");

/** A handle the app released throws when it is read. */
function alive(handle) {
  try {
    handle.offset();
    return true;
  } catch {
    return false;
  }
}

/**
 * Makes the handles these floors keep their place in. Only a view's own call
 * (`init`, its timer or an event handler) may make one, so the Town calls it
 * as it starts and again when World tells of an Office it had not seen; a
 * handle already kept and still alive is used again.
 */
export function keepScrolls(ids) {
  for (const id of ids) {
    const kept = memory.floors[id];
    if (!kept || !alive(kept)) memory.floors[id] = ScrollHandle.new();
  }
}

/** A scroll area with its kept handle, when a Town made one for it. */
export function scrolled(element, id) {
  const kept = memory.floors[id];
  return kept ? element.track_scroll(kept) : element;
}
