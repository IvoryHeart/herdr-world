import type { HelpPlace } from "./helpEntry";

/**
 * Opening the help panel, apart from the views' routing (helpEvents.ts), so
 * a view's frame can open Help without reaching every view's modules.
 */

/** A tab of the help panel: what is new, or what you can do in a place. */
export type HelpTab = "new" | HelpPlace;

/** Opens the help panel (HelpPanelHost.tsx) at a tab. */
export const OPEN_HELP_EVENT = "herdr-world:open-help";

export function openHelp(tab: HelpTab) {
  window.dispatchEvent(
    new CustomEvent<{ tab: HelpTab }>(OPEN_HELP_EVENT, { detail: { tab } }),
  );
}
