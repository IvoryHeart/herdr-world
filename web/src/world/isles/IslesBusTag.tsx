import { Bus } from "lucide-react";
import { useEffect, useRef } from "react";
import { clock } from "../../clock";
import { useWorldBin } from "../bin/useWorldBin";
import type { IslesStageHandle } from "./islesStage";
import { islesPressBus } from "./useIslesBus";

/** Over the bus's roof, in metres: its tag stands just above it. */
/** Over the double-decker's roof (islesBusMeshes.ts). */
const TAG_Y = 1.6;

/**
 * The bin bus's tag while it is out (port-62), as Town's bus reads: its
 * speed, or stopped, over the bus, following it every frame, so the bus is
 * found and pressed from the overview. Pressed, it does as the bus does:
 * stops it on its trip and opens the bin.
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
    const place = () => {
      const at = bus();
      const spot = at && stage.project(at.x, TAG_Y, at.z);
      element.hidden = !spot?.front;
      if (spot?.front)
        element.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px) translate(-50%, -100%)`;
      frame = clock.requestAnimationFrame(place);
    };
    place();
    return () => {
      clock.cancelAnimationFrame(frame);
      element.hidden = true;
    };
  }, [stage, bus, out, hidden]);
  if (!out) return null;
  const { stopped, speed_kmh: speed } = bin.bus;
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
          : `The bus, ${speed} km/h, ${aboard} aboard: stop it`
      }
      onClick={() => islesPressBus()}
    >
      <Bus className="isles-label-icon" aria-hidden="true" />
      <span className="isles-label-text">
        {stopped ? "Bus · stopped" : `Bus · ${speed} km/h`}
      </span>
    </button>
  );
}
