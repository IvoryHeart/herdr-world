import type { PublishedDeskColumn } from "../../../shared/deskPublication";
import type { WorldRuntimeConnection } from "./runtimeStore";

/** Side facts indexed independently of room topology and its preparation cache. */
export function deskColumnIndex(
  connections: readonly WorldRuntimeConnection[],
) {
  return Object.fromEntries(
    connections.flatMap((connection) =>
      Object.values(connection.deskColumns ?? {}).map((row) => [
        JSON.stringify([row.connection_id, "terminal", row.terminal_id]),
        row,
      ]),
    ),
  );
}

/** Index published columns; status, receipts and browser state never route a card. */
export function publishedDeskLeaves<
  L extends { id: string; generation: number },
>(
  leaves: readonly L[],
  columns: Readonly<Record<string, PublishedDeskColumn>> = {},
) {
  type Leaf = L & { desk: PublishedDeskColumn };
  const lanes = {
    needs: [] as Leaf[],
    review: [] as Leaf[],
    working: [] as Leaf[],
    quiet: [] as Leaf[],
  };
  for (const leaf of leaves) {
    const desk = columns[leaf.id];
    if (desk?.connection_generation === leaf.generation)
      lanes[desk.column].push({ ...leaf, desk });
  }
  for (const lane of Object.values(lanes))
    lane.sort((a, b) => a.desk!.order - b.desk!.order);
  return lanes;
}
