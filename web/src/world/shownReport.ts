import { useCallback, useSyncExternalStore } from "react";
import { deskKey } from "../../../shared/deskState";
import { useConversationRead } from "./conversationRead";
import {
  sharedDeskStore,
  useSharedDeskStore,
  type DeskStoreState,
} from "./deskStateStore";
import { deskIdentity } from "./useDeskState";
import { publishedReview } from "./finishedReview";
import { reviewStop } from "./useReviewedWork";
import { useWorldFinished } from "./useWorldFinished";
import type { WorldFinished } from "./worldFinished";
import type { WorldLeafObject } from "./worldObject";

/**
 * The current stop of one agent, as the reviewed record names it, or null
 * while the shared record is unverified. A finish Desk has no stop for
 * (herdr-core) is named by the stop World published with it, so a newer
 * finish is a new stop whose report is read afresh.
 * @internal
 */
export function currentReviewStop(
  leaf: WorldLeafObject,
  finished: WorldFinished | undefined,
  state: Pick<DeskStoreState, "verified" | "records">,
) {
  const published = publishedReview(leaf, finished);
  if (published) return published.stop;
  if (!state.verified) return null;
  const key = deskKey(deskIdentity(leaf));
  return reviewStop(
    leaf,
    state.records.find((record) => deskKey(record) === key),
  );
}

/**
 * The agent's current stop (`currentReviewStop`), kept current. Only this
 * agent's record is read, so another agent's stop notice does not
 * re-render the caller.
 */
export function useReviewStop(
  leaf: WorldLeafObject | null,
  store = sharedDeskStore(),
) {
  useSharedDeskStore(store);
  const finished = useWorldFinished();
  const key = leaf ? deskKey(deskIdentity(leaf)) : null;
  const get = useCallback(
    () =>
      leaf && key !== null
        ? currentReviewStop(leaf, finished, store.get())
        : null,
    // The stop depends on the leaf's identity, its last activity and the
    // finish World published for its pane only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, key, leaf?.lastActivityAt, leaf?.pane.pane_id, finished],
  );
  return useSyncExternalStore(store.subscribe, get, get);
}

/**
 * An agent's latest report as Chat reads it, and whether it is the report
 * of the agent's current stop: Mark reviewed names the stop shown, so it
 * waits while a new stop's report is read and offers Retry when it fails.
 */
export function useShownReport(
  leaf: WorldLeafObject | null,
  active: boolean,
  reviewable: boolean,
  store = sharedDeskStore(),
) {
  const stop = useReviewStop(active && reviewable ? leaf : null, store);
  const read = useConversationRead(leaf, active, stop);
  const current = stop !== null && !!read.conversation && read.readFor === stop;
  const failed = read.failed && !current;
  return {
    conversation: read.conversation,
    stop: current ? stop : null,
    failed,
    retry: read.retry,
    /** For a Mark reviewed button: ready only for the shown stop's report. */
    review: { ready: current, failed, onRetry: read.retry },
    /** Marks the stop whose report is shown, and says whether it saved. */
    markShown: (
      mark: (leaf: WorldLeafObject, stop: string) => Promise<boolean>,
      label: string,
      toast: (kind: "ok" | "error", text: string) => void,
    ) =>
      leaf && current && stop !== null
        ? markShownReport(mark, leaf, stop, label, toast)
        : Promise.resolve(false),
  };
}

/**
 * Marks a shown report reviewed and says what happened: success only once
 * the service saved the mark, otherwise a failure to retry. Town's peek
 * calls it with the stop whose report it shows.
 */
export async function markShownReport(
  mark: (leaf: WorldLeafObject, stop: string) => Promise<boolean>,
  leaf: WorldLeafObject,
  stop: string,
  label: string,
  toast: (kind: "ok" | "error", text: string) => void,
) {
  const saved = await mark(leaf, stop).catch(() => false);
  toast(
    saved ? "ok" : "error",
    saved
      ? `${label}'s work reviewed`
      : `Could not save the review mark for ${label}. Try again when the connection is ready.`,
  );
  return saved;
}
