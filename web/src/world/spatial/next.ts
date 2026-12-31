/**
 * Next, in every spatial view (Town, the World view): N moves the camera to
 * the next thing that needs you, in Needs you's order, and Shift+N goes
 * back, as strategy games step through their units. `,` `.` and B step
 * through finished work, quiet agents and busy ones the same way. The view
 * keeps the cursors and moves the camera.
 */

import { binEntryOf, type WorldBin } from "../bin/binStore";
import { needsYouItems } from "../needsYou";
import { awaitsReviewNow } from "../useReviewedWork";
import { publishedNeedsYou } from "../useWorldNeedsYou";
import type { WorldAsk } from "../worldAsks";
import { isLiveNode, type WorldObject } from "../worldObject";

/**
 * What Next steps through, in every spatial view: Needs you's items in its
 * order, from the World as presented, so the Hosts filter leaves out what
 * it hides in Town and the World view alike (#1638 checkpoint 4, SC5).
 */
export function spatialNextOrder(
  presented: WorldObject,
  asks: readonly WorldAsk[],
) {
  return needsYouItems(presented, asks, awaitsReviewNow(), publishedNeedsYou());
}

/** The four lists the find keys step through, each a count on screen. */
export type SpatialQueue = "needs" | "finished" | "quiet" | "busy";
type SpatialQueueItem = {
  /** Its Needs you item's key, else its agent's leaf ID. */
  key: string;
  /** The agent's leaf ID; null for a question whose agent isn't in World. */
  leafId: string | null;
};
export type SpatialQueues = Record<SpatialQueue, readonly SpatialQueueItem[]>;

/**
 * What each find key steps through, from the World as presented: N the
 * questions and blocked agents, `,` finished work to review, `.` the agents
 * published idle and B those published working, in published order. Those in
 * the bin are left out of the last two: they are leaving, and wait at a bus
 * stop or ride, not at a desk the camera could go to. What waits for the user
 * stays in the first two, in the bin or not. The counts beside the keys are
 * these lists' lengths, so a count and its key never disagree.
 */
export function spatialQueues(
  presented: WorldObject,
  asks: readonly WorldAsk[],
  bin: WorldBin,
): SpatialQueues {
  const waiting = spatialNextOrder(presented, asks);
  const item = ({ key, leaf }: (typeof waiting)[number]) => ({
    key,
    leafId: leaf?.id ?? null,
  });
  const withStatus = (status: string) =>
    presented.leaves
      .filter(
        (leaf) =>
          leaf.kind === "agent" &&
          isLiveNode(leaf) &&
          leaf.status === status &&
          !binEntryOf(bin, leaf),
      )
      .map(({ id }) => ({ key: id, leafId: id }));
  return {
    needs: waiting.filter(({ kind }) => kind !== "done").map(item),
    finished: waiting.filter(({ kind }) => kind === "done").map(item),
    quiet: withStatus("idle"),
    busy: withStatus("working"),
  };
}

/** The item Next showed last, and where it stood in the list then. */
export type TownNextCursor = { key: string; index: number } | null;

/**
 * The next (1) or previous (-1) item after the cursor, wrapping at the
 * ends; null when nothing waits. When the item shown last has left the list
 * (answered or reviewed), Next goes on from where it stood: the item that
 * followed it now stands at its place.
 */
export function townNextStep(
  keys: readonly string[],
  cursor: TownNextCursor,
  direction: 1 | -1,
): { key: string; index: number } | null {
  const n = keys.length;
  if (!n) return null;
  let index: number;
  if (!cursor) index = direction === 1 ? 0 : n - 1;
  else {
    const at = keys.indexOf(cursor.key);
    index =
      at >= 0
        ? at + direction
        : direction === 1
          ? cursor.index
          : cursor.index - 1;
  }
  index = ((index % n) + n) % n;
  return { key: keys[index]!, index };
}

export type TownAgentRef = {
  key: string;
  nodeId: string;
  hostKey: string;
  stale?: boolean;
};

/** The Town agent a Needs you item names by its leaf ID, if Town shows it. */
export function townNeedsYouAgentKey(
  agents: ReadonlyMap<string, TownAgentRef>,
  leafId: string | null,
) {
  if (leafId === null) return null;
  if (agents.has(leafId)) return leafId;
  for (const agent of agents.values())
    if (agent.nodeId === leafId) return agent.key;
  return null;
}

/** "2 of 7 · N next", or without the hint when Next has no key. */
export function townNextLabel(index: number, total: number, key: string) {
  return key
    ? `${index + 1} of ${total} · ${key} next`
    : `${index + 1} of ${total}`;
}

type KeyTarget = {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
};

/**
 * Where a spatial view's keys stay silent: typing in a field or the
 * composer, a terminal, or a menu or dialog that takes its own keys.
 */
export function townKeyIgnored(target: unknown) {
  if (!target || typeof target !== "object") return false;
  const element = target as KeyTarget;
  if (element.isContentEditable) return true;
  if (
    element.tagName &&
    ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName)
  )
    return true;
  return Boolean(
    element.closest?.(
      '.xterm, [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"]',
    ),
  );
}
