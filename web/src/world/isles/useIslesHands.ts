import { useEffect, useRef } from "react";
import type { ArchipelagoLayout } from "../spatial/islands";
import { islesOverBus } from "./IslesBusTag";
import type { IslesAnchor } from "./IslesOverlay";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";
import { islesPlaceTap, useIslesAim } from "./useIslesAim";
import { islesPressBus } from "./useIslesBus";
import { useIslesCarry } from "./useIslesCarry";
import type { useIslesPlaces } from "./useIslesPlaces";

type PickAt = ReturnType<typeof useIslesAim>["pickAt"];

/**
 * The pointer on the World view's map: what it is over (useIslesAim.ts),
 * what a press means, and a plate carried to a room or the bin
 * (useIslesCarry.ts). Returns the aim, and the carry for a figure's drag.
 */
export function useIslesHands({
  stage,
  layout,
  targets,
  focused,
  selectedRoom,
  places,
  leavePlace,
  busOut,
  root,
  carry,
  activate,
  onMiss,
  take,
}: {
  stage: IslesStageHandle | null;
  layout: ArchipelagoLayout;
  /** The targets as labelled. */
  targets: readonly IslesTarget[];
  focused: string | null;
  selectedRoom: string | null;
  places: ReturnType<typeof useIslesPlaces>;
  leavePlace(): void;
  /** Where the bus is while it is out on a trip. */
  busOut(): { x: number; z: number } | null;
  /** The overlay's element, whose plates are carried. */
  root: HTMLElement | null;
  carry(pickAt: PickAt): Parameters<typeof useIslesCarry>[1];
  /** Presses a target. */
  activate(target: IslesTarget, anchor: IslesAnchor): void;
  /** A press that landed on nothing. */
  onMiss(): void;
  /** Takes a press first: an order waiting for its place (useIslesCommand.tsx). */
  take(target: IslesTarget | null): boolean;
}) {
  // A press means the figure, desk or building it lands on, through any
  // drawn see-through, else the nearest label (useIslesAim.ts).
  const aim = useIslesAim({
    stage,
    layout,
    targets,
    focused,
    selectedRoom,
    openPlace: places.controller.state.open?.place.key ?? null,
  });
  const latest = useRef({ aim, busOut, activate, onMiss, take });
  latest.current = { aim, busOut, activate, onMiss, take };
  // A plate carried as Town carries a desk or agent; an agent's onto a
  // stop or the bin goes in the bin, as its window's Put in bin does.
  const hands = useIslesCarry(
    root,
    carry((x, y) => latest.current.aim.pickAt(x, y)),
  );
  // A building that opened under a carry: what it would land on is read again.
  useEffect(() => stage?.onView(hands.refresh), [stage, hands]);
  useEffect(() => {
    if (!stage) return;
    return stage.onTap((x, y) => {
      const { aim, busOut, activate, onMiss, take } = latest.current;
      const hit = aim.pickAt(x, y);
      if (take(hit)) return;
      // The bus out on a trip: pressed, it stops (Town's bus). Parked, the
      // Bus depot beside it opens the bin; its places take their presses.
      if (islesOverBus(stage, busOut(), x, y)) return islesPressBus();
      // Open ground lets go of the selection and never closes a building.
      if (!hit) return onMiss();
      const tap = islesPlaceTap(hit, places.controller.state.open);
      // An open building's own floor and the open ground beside it let go of
      // what is selected.
      if (tap === "place") return onMiss();
      if (tap === "leave") leavePlace();
      const box = document
        .querySelector(".isles-overlay")
        ?.getBoundingClientRect();
      activate(hit, { x: (box?.left ?? 0) + x, y: (box?.top ?? 0) + y });
    });
    // The controller and leaving it are the same for the view's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);
  return { ...aim, hands };
}
