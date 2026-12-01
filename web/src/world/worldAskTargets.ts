import { useMemo } from "react";
import { askClosed, type WorldAsk } from "./worldAsks";
import { useWorldNeedsYou } from "./useWorldNeedsYou";
import type { WorldLeafObject, WorldObject } from "./worldObject";
import { blockedLeaves, placedAsks, type WorldNeedsYou } from "./worldNeedsYou";

/**
 * Where open questions sit, as World placed them (`needs_you`,
 * shared/needsYou.ts): a question is attention for its original
 * occupant, never a replacement, and World alone decides which pane that is.
 * These read the published placement; none places a question itself.
 */
const NO_ASKS: ReadonlyMap<string, WorldAsk> = new Map();
const NO_KEYS: ReadonlySet<string> = new Set();
const NO_ASKS_BY_ID: ReadonlyMap<string, string> = new Map();

export function askingKeysForWorld(
  asks: readonly WorldAsk[],
  world: Pick<WorldObject, "leaves">,
  published: WorldNeedsYou,
) {
  return asks.length
    ? new Set(asksForWorld(asks, world, published).keys())
    : NO_KEYS;
}

/** Each open ask's own current leaf, by ask ID; unplaced asks are left out. */
export function askLeaves(
  asks: readonly WorldAsk[],
  world: Pick<WorldObject, "leaves">,
  published: WorldNeedsYou,
): ReadonlyMap<string, string> {
  if (!asks.length) return NO_ASKS_BY_ID;
  const placed = placedAsks(published, world);
  const result = new Map<string, string>();
  for (const ask of asks) {
    const leaf: WorldLeafObject | undefined = placed.get(ask.id);
    if (leaf && !askClosed(ask)) result.set(ask.id, leaf.id);
  }
  return result;
}

/**
 * Each asking leaf's first open ask: the one its marks stand for.
 * @internal Test seam; views read `useAsksForWorld`.
 */
export function asksForWorld(
  asks: readonly WorldAsk[],
  world: Pick<WorldObject, "leaves">,
  published: WorldNeedsYou,
) {
  if (!asks.length) return NO_ASKS;
  const leaves = askLeaves(asks, world, published);
  const result = new Map<string, WorldAsk>();
  for (const ask of asks) {
    const leaf = leaves.get(ask.id);
    if (leaf && !result.has(leaf)) result.set(leaf, ask);
  }
  return result;
}

/** asksForWorld over World's published needs-you set, for a view. */
export function useAsksForWorld(
  asks: readonly WorldAsk[],
  world: Pick<WorldObject, "leaves">,
) {
  const published = useWorldNeedsYou();
  return useMemo(
    () => asksForWorld(asks, world, published),
    [asks, world, published],
  );
}

/**
 * The leaves World says need you: each open question's leaf (from
 * asksForWorld) and every blocked agent World published. Board's Next walks
 * these; no view decides who needs you itself.
 * @internal Test seam; views read `useNeedsYouLeafIds`.
 */
export function needsYouLeafIds(
  asking: ReadonlyMap<string, WorldAsk>,
  world: Pick<WorldObject, "leaves">,
  published: WorldNeedsYou,
): ReadonlySet<string> {
  const blocked = blockedLeaves(published, world);
  if (!blocked.length) return asking.size ? new Set(asking.keys()) : NO_KEYS;
  return new Set([...asking.keys(), ...blocked.map((leaf) => leaf.id)]);
}

/** needsYouLeafIds over World's published needs-you set, for a view. */
export function useNeedsYouLeafIds(
  asking: ReadonlyMap<string, WorldAsk>,
  world: Pick<WorldObject, "leaves">,
) {
  const published = useWorldNeedsYou();
  return useMemo(
    () => needsYouLeafIds(asking, world, published),
    [asking, world, published],
  );
}
