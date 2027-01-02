import {
  DESK_IDLE_WINDOW_MS as IDLE_WINDOW_MS,
  deskReviewStop,
} from "./deskState";
export type DeskLeaf = {
  id: string;
  connectionId: string;
  generation: number;
  agentSessionFingerprint?: string;
  status: string;
  lastActivityAt?: number;
};
export type DeskReceipt = {
  started_at: string | null;
  ended_at: string | null;
};
export type DeskItem<L, R> = {
  lane: "needs" | "review" | "working";
  leaf: L;
  receipt: R | null;
  handoffId: string;
  handled: boolean;
  pending: boolean;
  since: number | null;
  question?: string;
};
export const receiptIdentity = (leaf: DeskLeaf) =>
  JSON.stringify([
    leaf.connectionId,
    leaf.generation,
    leaf.id,
    leaf.agentSessionFingerprint ?? null,
  ]);
export const handoffId = (
  leaf: DeskLeaf,
  stoppedAt?: number,
  stopId?: string,
) =>
  JSON.stringify([
    receiptIdentity(leaf),
    deskReviewStop(stopId ?? stoppedAt, leaf.lastActivityAt),
  ]);
export function receiptEndedAt(receipt: DeskReceipt | null | undefined) {
  const at = Date.parse(receipt?.ended_at ?? "");
  return Number.isFinite(at) ? at : null;
}
const isRecent = (receipt: DeskReceipt | null, now: number) => {
  const at = receiptEndedAt(receipt);
  return at !== null && now - at <= IDLE_WINDOW_MS;
};

export function partitionDesk<L extends DeskLeaf, R extends DeskReceipt>(
  agents: L[],
  receiptFor: (leaf: L) => { receipt: R | null; current: boolean },
  handled: Set<string>,
  now: number,
  stops: Map<string, number> = new Map(),
  stopIds: ReadonlyMap<string, string> = new Map(),
  asks: ReadonlyMap<string, { at: number; question?: string }> = new Map(),
  pinned: (leaf: L) => boolean = () => false,
) {
  const needs: DeskItem<L, R>[] = [];
  const review: DeskItem<L, R>[] = [];
  const working: DeskItem<L, R>[] = [];
  const quiet: L[] = [];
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
  const oldestFirst = (left: DeskItem<L, R>, right: DeskItem<L, R>) =>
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
