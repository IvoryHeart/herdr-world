import assert from "node:assert/strict";

/** The five independent host orders retain their original exhaustive bounds. */
export const spaceAdmissionOrders = [
  [0, 1, 2, 5, 3, 4],
  [3, 4, 0, 1, 2, 5],
  [3, 4, 5, 0, 1, 2],
  [5, 0, 1, 2, 3, 4],
  [5, 3, 4, 0, 1, 2],
];

/** Local acceptance stays unfiltered; CI requires all three disjoint parts. */
export function spaceAdmissionPart(part: string) {
  assert(
    ["full", "replay", "orders-1", "orders-2"].includes(part),
    "Unknown space-admission part",
  );
  return {
    replay: part === "full" || part === "replay",
    orders:
      part === "full"
        ? [0, 1, 2, 3, 4]
        : part === "orders-1"
          ? [0, 1, 2]
          : part === "orders-2"
            ? [3, 4]
            : [],
  };
}
