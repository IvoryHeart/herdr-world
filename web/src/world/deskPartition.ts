import type { WorldLeafObject, WorldObject } from "./worldObject";
import type { WorldFinished } from "./worldFinished";
import type { WorldAsk } from "./worldAsks";
import {
  handoffId,
  IDLE_WINDOW_MS,
  isRecent,
  receiptEndedAt,
  receiptIdentity,
  type ReceiptState,
  type TurnReceipt,
} from "./handoffs";

/** Desk's lanes: what needs you, what to review, what is working. */
type Lane = "needs" | "review" | "working";
export type Item = {
  lane: Lane;
  leaf: WorldLeafObject;
  receipt: TurnReceipt | null;
  handoffId: string;
  handled: boolean;
  /** No receipt has been read for the agent's present state yet. */
  pending: boolean;
  since: number | null;
  question?: string;
};

export function partitionDesk(
  agents: WorldLeafObject[],
  receiptFor: (leaf: WorldLeafObject) => ReceiptState,
  handled: Set<string>,
  now: number,
  stops: Map<string, number> = new Map(),
  stopIds: ReadonlyMap<string, string> = new Map(),
  asks: ReadonlyMap<string, WorldAsk> = new Map(),
  pinned: (leaf: WorldLeafObject) => boolean = () => false,
) {
  const needs: Item[] = [];
  const review: Item[] = [];
  const working: Item[] = [];
  const quiet: WorldLeafObject[] = [];
  for (const leaf of agents) {
    // A receipt read for an earlier state may name an earlier stop, so marking
    // waits until the receipt matches the agent's present state.
    const { receipt, current } = receiptFor(leaf);
    const pending = !current;
    const stoppedAt = stops.get(receiptIdentity(leaf));
    const id = handoffId(leaf, stoppedAt, stopIds.get(receiptIdentity(leaf)));
    const since =
      receiptEndedAt(receipt) ?? stoppedAt ?? leaf.lastActivityAt ?? null;
    if (leaf.status === "blocked" || asks.has(leaf.id)) {
      needs.push({
        lane: "needs",
        question: asks.get(leaf.id)?.question,
        leaf,
        receipt,
        handoffId: id,
        pending,
        handled: false,
        since:
          leaf.status === "blocked" ? since : (asks.get(leaf.id)?.at ?? since),
      });
    } else if (leaf.status === "working") {
      const started = Date.parse(receipt?.started_at ?? "");
      working.push({
        lane: "working",
        leaf,
        receipt,
        handoffId: id,
        pending,
        handled: false,
        since: Number.isFinite(started) ? started : null,
      });
    } else if (
      leaf.status === "done" ||
      (leaf.status === "idle" && handled.has(id)) ||
      isRecent(receipt, now) ||
      (stoppedAt !== undefined && now - stoppedAt <= IDLE_WINDOW_MS)
    ) {
      review.push({
        lane: "review",
        leaf,
        receipt,
        handoffId: id,
        pending,
        handled: handled.has(id),
        since,
      });
    } else quiet.push(leaf);
  }
  const oldestFirst = (left: Item, right: Item) =>
    (left.since ?? Number.MAX_SAFE_INTEGER) -
    (right.since ?? Number.MAX_SAFE_INTEGER);
  needs.sort(oldestFirst);
  review.sort(
    (left, right) =>
      Number(left.handled) - Number(right.handled) || oldestFirst(left, right),
  );
  working.sort(oldestFirst);
  // Quiet agents have no order of their own: pinned ones come first.
  const pins = new Map(quiet.map((leaf) => [leaf.id, pinned(leaf)]));
  quiet.sort(
    (left, right) => Number(pins.get(right.id)) - Number(pins.get(left.id)),
  );
  return { needs, review, working, quiet };
}

/**
 * Desk's task runs (openspec project-tasks), from what World published: a
 * failed run in World's finished set joins To review in that order, a run
 * still going on a live host is In flight, and every other run (passed, or
 * on a host World lost contact with) is an ended run In flight folds away.
 * Terminals Desk already shows as agents are left out.
 */
export function partitionTaskRuns(
  world: Pick<WorldObject, "hosts" | "leaves">,
  finished: WorldFinished | undefined,
  skip: (leaf: WorldLeafObject) => boolean = () => false,
) {
  const runs = world.leaves.filter((leaf) => leaf.taskRun && !skip(leaf));
  if (!runs.length) return { review: runs, working: runs, ended: runs };
  const stale = new Set(
    world.hosts
      .filter((host) => host.connection.stale)
      .map((host) => host.connectionId),
  );
  const order = new Map(
    (finished?.entries ?? [])
      .filter((entry) => entry.task)
      .map((entry, index) => [
        `${entry.pane.connectionId}\u0000${entry.pane.paneId}`,
        index,
      ]),
  );
  const place = (leaf: WorldLeafObject) =>
    order.get(`${leaf.connectionId}\u0000${leaf.pane.pane_id}`);
  const review = runs
    .filter((leaf) => place(leaf) !== undefined)
    .sort((left, right) => place(left)! - place(right)!);
  const working: WorldLeafObject[] = [];
  const ended: WorldLeafObject[] = [];
  for (const leaf of runs) {
    if (place(leaf) !== undefined) continue;
    if (leaf.taskRun?.state === "running" && !stale.has(leaf.connectionId))
      working.push(leaf);
    else ended.push(leaf);
  }
  return { review, working, ended };
}
