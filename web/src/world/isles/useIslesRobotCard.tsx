import { type ReactNode, useEffect, useState } from "react";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { PullRequestCard } from "../PullRequestCard";
import { IslesCard } from "./IslesCard";
import type { IslesAnchor } from "./IslesOverlay";
import type { IslesTarget } from "./islesTargets";
import { IslesTickCard } from "./IslesTickCard";
import type { useIslesDelivery } from "./useIslesDelivery";

/** A robot's target: `robot:<id>`. */
export const isRobotTarget = (target: IslesTarget) =>
  target.key.startsWith("robot:");

/**
 * The card a pressed robot opens: a checker's pull request, as its truck's
 * card shows it, or a tick's state and last run. The view flies to the robot,
 * sets the card here with where it stands, clears it as another thing is
 * pressed or on Escape, and draws `panel`.
 */
export function useIslesRobotCard(
  { sources, ticks }: ReturnType<typeof useIslesDelivery>,
  office: HerdrOfficeProjection,
): {
  card: { target: IslesTarget; anchor: IslesAnchor } | null;
  setCard: (card: { target: IslesTarget; anchor: IslesAnchor } | null) => void;
  panel: ReactNode;
} {
  const [card, setCard] = useState<{
    target: IslesTarget;
    anchor: IslesAnchor;
  } | null>(null);
  const id = card?.target.item;
  const tick = ticks.find(({ machine }) => machine.id === id);
  const item = sources.items.find(({ key }) => key === id);
  const shown = !!(tick || item);
  // A robot that is gone takes its card with it.
  useEffect(() => {
    if (card && !shown) setCard(null);
  }, [card, shown]);

  const panel =
    card && shown ? (
      <div className="town-view-shell isles-peek-layer">
        <IslesCard
          title={tick ? tick.machine.name : card.target.text}
          detail={tick ? undefined : card.target.detail}
          label={card.target.name}
          anchor={card.anchor}
          onClose={() => setCard(null)}
          fallback={() => document.querySelector<HTMLElement>(".isles-overlay")}
        >
          {tick ? (
            <IslesTickCard
              tick={tick}
              handler={
                office.roster.find(
                  ({ agent }) => agent.key === tick.machine.handler,
                )?.agent.displayLabel ?? null
              }
            />
          ) : null}
          {item ? <PullRequestCard item={item} compact /> : null}
        </IslesCard>
      </div>
    ) : null;
  return { card, setCard, panel };
}
