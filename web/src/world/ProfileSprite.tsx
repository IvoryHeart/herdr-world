import { useEffect, useRef } from "react";
import type { AgentLook } from "../../../shared/agentProfile";
import { townLookOf } from "./agentProfiles";
import { TOWN_CLOSEUP_ART, townCloseupFrame } from "./town/townCloseup";
import {
  townCharacter,
  type TownDirection,
  type TownLook,
  type TownPose,
} from "./town/townSprites";

/**
 * A profile's Town character, drawn with the same sprites as Town. With
 * `animate`, it walks on the spot, turns around and sits, as a live preview.
 * A Town look (an agent without a profile, see town/townAppearance.ts) draws
 * as it is. From `scale` 2 it shows the close-up Town draws at desk level
 * (town/townCloseup.ts), smoothed, never today's pixels enlarged.
 */
export function ProfileSprite({
  look,
  scale = 3,
  animate = false,
  label,
}: {
  look: AgentLook | TownLook;
  scale?: number;
  animate?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const closeup = scale >= 2;
  // The close-up drawn in whole screen pixels per art pixel where it can be,
  // shown smoothed at the asked size.
  const ratio =
    typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const art = closeup
    ? TOWN_CLOSEUP_ART *
      Math.max(1, Math.round((scale * ratio) / TOWN_CLOSEUP_ART))
    : scale;
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const town = "hair_style" in look ? townLookOf(look) : look;
    const draw = (dir: TownDirection, frame: number, pose: TownPose) => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingEnabled = false;
      context.drawImage(
        closeup
          ? townCloseupFrame(town, dir, frame, pose, false)
          : townCharacter(town, dir, frame, pose, false),
        0,
        0,
        canvas.width,
        canvas.height,
      );
    };
    const reduced =
      typeof matchMedia === "function" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate || reduced) {
      draw("down", 0, "stand");
      return;
    }
    const steps: [TownDirection, number, TownPose][] = [
      ...[0, 1, 2, 3, 0, 1, 2, 3].map(
        (frame): [TownDirection, number, TownPose] => ["down", frame, "stand"],
      ),
      ["right", 0, "stand"],
      ["up", 0, "stand"],
      ["left", 0, "stand"],
      ["down", 0, "sit"],
      ["down", 1, "sit"],
    ];
    let index = 0;
    draw(...steps[0]!);
    const timer = setInterval(() => {
      index = (index + 1) % steps.length;
      draw(...steps[index]!);
    }, 220);
    return () => clearInterval(timer);
  }, [look, animate, closeup]);
  return (
    <canvas
      ref={ref}
      className="profile-sprite"
      data-closeup={closeup || undefined}
      width={14 * art}
      height={20 * art}
      style={closeup ? { width: 14 * scale, height: 20 * scale } : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
