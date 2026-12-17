import { useSyncExternalStore } from "react";
import { worldLocalStorage } from "../../browserStorage";
import {
  readOfficePreferences,
  WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
} from "../officePreferences";

/*
 * Calm in the World view (design D10): Town's calm setting or the system's
 * reduced motion. Figures arrive without walking, the camera cuts, levels
 * appear without growing and nothing loops, CSS included (isles.css keys its
 * stop on `.isles-view[data-calm]` and on the media query).
 */

/** Town's calm setting, as this browser keeps it. */
export function islesCalmSetting() {
  return readOfficePreferences(worldLocalStorage).townCalm;
}

/** The system asks for reduced motion. */
function islesReducedMotion() {
  return (
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Whether the World view holds still: calm, or reduced motion. */
export function islesStill() {
  return islesCalmSetting() || islesReducedMotion();
}

function subscribe(listener: () => void) {
  window.addEventListener(WORLD_OFFICE_PREFERENCES_CHANGED_EVENT, listener);
  return () =>
    window.removeEventListener(
      WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
      listener,
    );
}

/** Town's calm setting, kept current. */
export function useIslesCalm() {
  return useSyncExternalStore(subscribe, islesCalmSetting, () => false);
}
