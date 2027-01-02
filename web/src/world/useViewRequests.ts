import { useEffect, useRef } from "react";
import { onCodeOpenRequest } from "./code/codeOpenRequest";
import { WORLD_SHOW_TOWN_EVENT } from "./town/townPlaceRequest";
import type { WorldView } from "./worldViewRouting";

/**
 * Another view asks for a view that then takes the request itself
 * (WorldFoundationApp.tsx): a Town place (Board's Apartments opening the
 * observatory, requestTownPlace) shows Town first, and Open in Code from any
 * view (#1942, codeOpenRequest.ts) shows Code.
 */
export function useViewRequests(
  view: WorldView,
  setView: (view: WorldView) => void,
) {
  const show = useRef<(next: WorldView) => void>(() => {});
  show.current = (next) => {
    if (view !== next) setView(next);
  };
  useEffect(() => {
    const town = () => show.current("town");
    window.addEventListener(WORLD_SHOW_TOWN_EVENT, town);
    const stopCode = onCodeOpenRequest(() => show.current("code"));
    return () => {
      window.removeEventListener(WORLD_SHOW_TOWN_EVENT, town);
      stopCode();
    };
  }, []);
}
