import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLayoutPreferences } from "../layoutPreferences";
import { lazyWithReload } from "../lazyWithReload";
import { useTownStartupReady } from "./townStartup";
import { useOwnerPresence } from "./presence";
import {
  GREETING_CARD_ESTIMATE,
  greetingStep,
  lastHere,
  sharedGreeting,
  useGreeting,
  watchGreetingCover,
} from "./townMasterGreeting";
import type { WorldObject } from "./worldObject";

const TownMasterGreetingLayer = lazyWithReload("town-master-greeting", () =>
  import("./deferredShell").then((module) => ({ default: module.Greeting })),
);

/**
 * The Town Master's greeting in Town, Board and Desk. On wide screens it
 * opens at the view's anchor (Town's figure beside the board, Board's hub,
 * Desk's summary); on phones it is a sheet with Back. `held` holds every
 * greeting back (the welcome that asks for a first connection), as does
 * Town's setup card while it is on screen (`useGreetingHold`);
 * `windowsOpen` is any open window or sheet. On a phone those cover the
 * whole screen; on a wide screen only one over the anchor or the card's
 * place covers it. The card never opens over one, and steps aside (to open
 * again once uncovered) if one opens over it.
 */
export function TownMasterGreetingHost({
  world,
  held,
  windowsOpen,
}: {
  world: Pick<WorldObject, "leaves" | "nodeById">;
  held: boolean;
  windowsOpen: boolean;
}) {
  const startupReady = useTownStartupReady();
  const greeting = sharedGreeting();
  const state = useGreeting(greeting);
  const presence = useOwnerPresence();
  const { mobile } = useLayoutPreferences();
  const here = lastHere(state.visit, presence.away);
  const placed = mobile || Boolean(state.anchor?.isConnected);
  const overlapped = useWindowOverWide(
    !mobile && windowsOpen ? state.anchor : null,
  );
  const covered =
    !startupReady ||
    held ||
    state.holds > 0 ||
    (mobile ? windowsOpen : overlapped);
  const step = greetingStep(state, { covered, placed });
  useEffect(() => {
    if (step === "show") greeting.show();
    else if (step === "step-aside") greeting.stepAside();
  }, [greeting, step]);
  if (!state.open || covered || !placed) return null;
  return (
    <Suspense fallback={null}>
      <TownMasterGreetingLayer
        world={world}
        here={here}
        mobile={mobile}
        anchor={mobile ? null : state.anchor}
      />
    </Suspense>
  );
}

/**
 * Whether an open window or sheet lies over the greeting's place on a wide
 * screen, measured when a window, the anchor, the card or the screen changes
 * (`watchGreetingCover`), not after every render.
 */
function useWindowOverWide(anchor: HTMLElement | null) {
  const [over, setOver] = useState(false);
  const card = useRef(GREETING_CARD_ESTIMATE);
  useLayoutEffect(() => {
    if (anchor) return watchGreetingCover(anchor, card, setOver);
    setOver(false);
  }, [anchor]);
  return over;
}
