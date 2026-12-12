import { worldViewFromPath, type WorldView } from "../world/worldViewRouting";
import { HELP_VIEW_PLACES, type HelpPlace } from "./helpEntry";

import type { HelpTab } from "./openHelp";

export { type HelpTab, OPEN_HELP_EVENT, openHelp } from "./openHelp";
/** Try: show a help entry's control on screen (helpTry.ts). */
export const HELP_TRY_EVENT = "herdr-world:help-try";

export function tryHelp(id: string) {
  window.dispatchEvent(
    new CustomEvent<{ id: string }>(HELP_TRY_EVENT, { detail: { id } }),
  );
}

/**
 * The help tab for a World view: its own place when Help has one (Town,
 * Board, Code), else what works everywhere.
 */
export function helpTabForView(view: WorldView): HelpTab {
  return (HELP_VIEW_PLACES as readonly string[]).includes(view)
    ? (view as HelpPlace)
    : "world";
}

/** The view Try switches to before it spotlights, or null to stay. */
export function helpTryView(place: HelpPlace, current: WorldView) {
  return HELP_VIEW_PLACES.includes(place) && place !== current
    ? (place as WorldView)
    : null;
}

export function helpTabForPath(pathname: string) {
  return helpTabForView(worldViewFromPath(pathname));
}
