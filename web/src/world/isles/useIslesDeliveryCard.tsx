import { useEffect, useState } from "react";
import { worldBinStore } from "../bin/useWorldBin";
import { PullRequestCard } from "../PullRequestCard";
import { IslesCard } from "./IslesCard";
import type { IslesAnchor } from "./IslesOverlay";
import type { IslesTarget } from "./islesTargets";
import type { useIslesBus } from "./useIslesBus";
import type { useIslesDelivery } from "./useIslesDelivery";

/** The card a pressed truck (its pull request) or bin rider opens. */
export function useIslesDeliveryCard(
  delivery: ReturnType<typeof useIslesDelivery>,
  bus: ReturnType<typeof useIslesBus>,
  show: (text: string) => void,
) {
  const [card, setCard] = useState<{
    target: IslesTarget;
    anchor: IslesAnchor;
  } | null>(null);
  const cardItem =
    card?.target.kind === "truck"
      ? delivery.sources.items.find((item) => item.key === card.target.item)
      : undefined;
  const cardRider =
    card?.target.kind === "rider"
      ? bus.riders.find((rider) => rider.entry.id === card.target.item)
      : undefined;
  // A card whose pull request, project or rider is gone closes.
  useEffect(() => {
    if (card && !cardItem && !cardRider) setCard(null);
  }, [card, cardItem, cardRider]);
  const putBack = (id: string) =>
    void worldBinStore()
      .restore(id)
      .then((failed) => show(failed ?? "Put back"));

  const panel =
    card && (cardItem || cardRider) ? (
      <div className="town-view-shell isles-peek-layer">
        <IslesCard
          title={card.target.text}
          detail={card.target.detail}
          label={card.target.name}
          anchor={card.anchor}
          onClose={() => setCard(null)}
          fallback={() => document.querySelector<HTMLElement>(".isles-overlay")}
        >
          {cardItem ? <PullRequestCard item={cardItem} compact /> : null}
          {cardRider ? (
            <div className="isles-card-actions">
              <button type="button" onClick={() => putBack(cardRider.entry.id)}>
                Put back
              </button>
            </div>
          ) : null}
        </IslesCard>
      </div>
    ) : null;
  return { card, setCard, panel };
}
