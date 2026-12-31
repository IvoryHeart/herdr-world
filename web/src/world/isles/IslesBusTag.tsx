import { Bus } from "lucide-react";
import { useEffect, useRef } from "react";
import { clock } from "../../clock";
import { useWorldBin } from "../bin/useWorldBin";
import type { IslesStageHandle } from "./islesStage";
import { islesPressBus } from "./useIslesBus";

/** Just over the double-decker's roof (islesBusMeshes.ts), so the card touches it. */
const TAG_Y = 1.35;
/** The bus's middle over the road, in metres, and how near the pointer is on it at least, in pixels. */
const BUS_MIDDLE = 0.3;
const BUS_REACH = 12;
/** The card stays this long after the pointer leaves the bus, in ms, to be reached. */
const LINGER_MS = 400;

/** Where the pointer is over a stage, whether it is on the bus's card, and when it was last on either. */
type BusHover = {
  pointer: { x: number; y: number } | null;
  onCard: boolean;
  seen: number;
};
const hovers = new WeakMap<IslesStageHandle, BusHover>();
const hoverOf = (stage: IslesStageHandle) => {
  let state = hovers.get(stage);
  if (!state) {
    state = { pointer: null, onCard: false, seen: Number.NEGATIVE_INFINITY };
    hovers.set(stage, state);
  }
  return state;
};

/** Whether (x, y) on the stage, in CSS pixels, is on the bus out at `at`: within its length on screen, at least a finger's width. */
export function islesOverBus(
  stage: IslesStageHandle,
  at: { x: number; z: number } | null,
  x: number,
  y: number,
) {
  const spot = at && stage.project(at.x, BUS_MIDDLE, at.z);
  const end = at && stage.project(at.x + 0.6, BUS_MIDDLE, at.z);
  const reach = Math.max(
    BUS_REACH,
    spot && end ? Math.hypot(end.x - spot.x, end.y - spot.y) : 0,
  );
  return !!spot?.front && Math.hypot(spot.x - x, spot.y - y) < reach;
}

/**
 * The bin bus's card while it is out (port-62): no label or speed stands
 * over it (owner try 6, item 14); with the pointer on the bus its card
 * shows over it, following it every frame, and a press on the card stops
 * the bus on its trip and opens the bin, as a press on the bus does.
 */
export function IslesBusTag({
  stage,
  bus,
  aboard,
  hidden,
}: {
  stage: IslesStageHandle | null;
  /** Where the bus is now while it is out; null at home. */
  bus: () => { x: number; z: number } | null;
  /** How many are aboard. */
  aboard: number;
  /** A place is open: the world around it is inert. */
  hidden: boolean;
}) {
  const bin = useWorldBin();
  const tag = useRef<HTMLButtonElement>(null);
  const out = bin.bus.elapsed_ms !== null;
  useEffect(() => {
    const element = tag.current;
    if (!stage || !element || !out || hidden) return;
    let frame = 0;
    const state = hoverOf(stage);
    // Where the card stands and whether it shows: on each frame, and as
    // the pointer moves.
    const show = () => {
      const at = bus();
      const now = clock.monotonic();
      const { pointer } = state;
      if (
        state.onCard ||
        (pointer && islesOverBus(stage, at, pointer.x, pointer.y))
      )
        state.seen = now;
      const spot = at && stage.project(at.x, TAG_Y, at.z);
      element.hidden = !spot?.front || now - state.seen > LINGER_MS;
      if (spot?.front)
        element.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px) translate(-50%, -100%)`;
    };
    const offHover = stage.onHover((at) => {
      state.pointer = at;
      show();
    });
    const enter = () => {
      state.onCard = true;
      show();
    };
    const leave = () => {
      state.onCard = false;
      state.seen = clock.monotonic();
    };
    element.addEventListener("pointerenter", enter);
    element.addEventListener("pointerleave", leave);
    const place = () => {
      show();
      frame = clock.requestAnimationFrame(place);
    };
    place();
    return () => {
      clock.cancelAnimationFrame(frame);
      offHover();
      element.removeEventListener("pointerenter", enter);
      element.removeEventListener("pointerleave", leave);
      element.hidden = true;
    };
  }, [stage, bus, out, hidden]);
  if (!out) return null;
  const { stopped } = bin.bus;
  return (
    <button
      ref={tag}
      type="button"
      className="isles-label isles-bus-tag"
      hidden
      data-stopped={stopped || undefined}
      aria-label={
        stopped
          ? `The bus, stopped, ${aboard} aboard: open the bin`
          : `The bus, ${aboard} aboard: stop it`
      }
      onClick={() => islesPressBus()}
    >
      <Bus className="isles-label-icon" aria-hidden="true" />
      <span className="isles-label-text">
        {stopped ? "Bus · stopped" : `Bus · ${aboard} aboard · Stop`}
      </span>
    </button>
  );
}
