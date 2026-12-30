import { type ReactNode, useState } from "react";
import type { IslesAnchor } from "./IslesOverlay";
import type { IslesTarget } from "./islesTargets";

/** A robot's target: `robot:<id>`. */
export const isRobotTarget = (target: IslesTarget) =>
  target.key.startsWith("robot:");

/**
 * The card a pressed robot opens. The view flies to the robot, sets the card
 * here with where it stands, clears it as another thing is pressed or on
 * Escape, and draws `panel`. No robot can be pressed yet, so no panel is drawn:
 * the robots' package fills it in.
 */
export function useIslesRobotCard(): {
  card: { target: IslesTarget; anchor: IslesAnchor } | null;
  setCard: (card: { target: IslesTarget; anchor: IslesAnchor } | null) => void;
  panel: ReactNode;
} {
  const [card, setCard] = useState<{
    target: IslesTarget;
    anchor: IslesAnchor;
  } | null>(null);
  return { card, setCard, panel: null };
}
