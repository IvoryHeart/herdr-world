import type { PublishedDeskColumn } from "../../../shared/deskPublication";

/** Index published columns; status, receipts and browser state never route a card. */
export function publishedDeskLeaves<L extends { desk?: PublishedDeskColumn }>(
  leaves: readonly L[],
) {
  const lanes = {
    needs: [] as L[],
    review: [] as L[],
    working: [] as L[],
    quiet: [] as L[],
  };
  for (const leaf of leaves) if (leaf.desk) lanes[leaf.desk.column].push(leaf);
  for (const lane of Object.values(lanes))
    lane.sort((a, b) => a.desk!.order - b.desk!.order);
  return lanes;
}
