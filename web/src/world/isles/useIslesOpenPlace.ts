import { useEffect, useRef, useState } from "react";
import type { ArchipelagoLayout } from "../spatial/islands";
import { useGreetingHold } from "../townMasterGreeting";
import type { WorldObject } from "../worldObject";
import { islesPreviewInside } from "./islesPreviewView";
import type { IslesStageHandle } from "./islesStage";
import type { useIslesDelivery } from "./useIslesDelivery";
import type { IslesRooms } from "./useIslesOffices";
import { useIslesPlaces } from "./useIslesPlaces";

/**
 * The buildings that open in place (useIslesPlaces.tsx) as the World view's
 * layer uses them: opening one, leaving it before the camera goes elsewhere,
 * and the Integrations window GitHub's closed places open.
 */
export function useIslesOpenPlace(
  stage: IslesStageHandle | null,
  layout: ArchipelagoLayout,
  world: WorldObject,
  delivery: ReturnType<typeof useIslesDelivery>,
  now: number,
  /** The rooms as the view draws them: each opens on its floor of desks. */
  rooms?: IslesRooms,
) {
  const [connecting, setConnecting] = useState(false);
  const places = useIslesPlaces(
    stage,
    layout,
    world,
    delivery,
    () => setConnecting(true),
    now,
    rooms,
  );
  /**
   * Before a flight to the world (a search result, Next): an open place
   * closes, so the camera never leaves one open behind it.
   */
  const leavePlace = () => {
    if (places.controller.state.open) places.controller.stepTo(0);
  };
  usePreviewInside(places);
  // An open place is a window over the world: the Town Master's greeting
  // waits until it closes, as it waits behind any window or sheet.
  useGreetingHold(!!places.controller.state.open);
  // The open place's world part: presses on it never close the place.
  useEffect(() => {
    places.controller.stage = document.querySelector(".isles-overlay");
  });
  return {
    places,
    leave: leavePlace,
    /** The Integrations window is open. */
    connecting,
    setConnecting,
  };
}

/**
 * The preview scene's open place (`&inside=<id>&level=<n>`,
 * islesPreviewView.ts), opened once it can open, so a parity screen is
 * taken inside it as the prototype's deep link does.
 */
function usePreviewInside(places: ReturnType<typeof useIslesPlaces>) {
  const done = useRef(false);
  const opened = useRef(false);
  useEffect(() => {
    if (done.current) return;
    const inside = islesPreviewInside(globalThis.location?.search ?? "");
    if (!inside) {
      done.current = true;
      return;
    }
    if (!opened.current) {
      if (!places.open(inside.place)) return;
      opened.current = true;
    }
    if (inside.level !== 2) {
      done.current = true;
      return;
    }
    // As the prototype's link does: up its first way up (Apartments' first
    // block), once the place shows one.
    const up = places.controller
      .place(inside.place)
      ?.controls(1, null)
      .find((control) => control.up)?.up;
    if (!up) return;
    done.current = true;
    places.controller.stepTo(2, up.target);
  });
}
