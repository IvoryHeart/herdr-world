import { useNow } from "../../handoffs";
import { needsYouItems } from "../../needsYou";
import { useReviewedWork } from "../../useReviewedWork";
import { useWorldNeedsYou } from "../../useWorldNeedsYou";
import { useAnswerDeliveryCounts } from "../../worldAnswerDeliveries";
import { sharedAsksStore, useWorldAsks } from "../../worldAsks";
import type { WorldObject } from "../../worldObject";
import { type TownPostCounts, townPostCounts } from "./model";

/**
 * What the post office counts, in every view that shows it (Town's sign,
 * the World view's POST board): Needs you's items by kind, from the same
 * stores and clock as its list, and the Outbox's answers to check.
 */
export function usePostCounts(
  world: Pick<WorldObject, "leaves" | "nodeById">,
): TownPostCounts {
  const asks = useWorldAsks(sharedAsksStore());
  const work = useReviewedWork();
  const now = useNow(30_000);
  const outbox = useAnswerDeliveryCounts().checks;
  const published = useWorldNeedsYou();
  return townPostCounts(
    needsYouItems(world, asks, (leaf) => work.toReview(leaf, now), published),
    outbox,
  );
}
