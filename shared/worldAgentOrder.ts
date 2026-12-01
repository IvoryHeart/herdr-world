/**
 * Spaces' manual agent order as World keeps it (openspec world-one-object
 * 9.2). It is World's own fact: the `agentOrder` setting in World's settings
 * store, published in `world.snapshot` with the other settings and changed
 * only by a setting `world.command`, which World records in its change
 * history. Each entry is one agent pane on one connection
 * (`<connection>/<pane>`), first to last; a connection's agents not listed
 * follow in Herdr's order.
 */

export const AGENT_ORDER_SETTING_KEY = "agentOrder";

/** How many entries the order keeps and how long one may be. */
export const AGENT_ORDER_LIMITS = { entries: 400, ref: 160 };

/** One agent pane's entry. */
const refOf = (connectionId: string, paneId: string) =>
  `${connectionId}/${paneId}`;

/** The order a setting value holds, or null when it is not one. */
export function parseAgentOrderSetting(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > AGENT_ORDER_LIMITS.entries)
    return null;
  const refs = value.filter(
    (ref): ref is string =>
      typeof ref === "string" &&
      ref.length <= AGENT_ORDER_LIMITS.ref &&
      /^[^/]+\/.+$/.test(ref),
  );
  return refs.length === value.length && new Set(refs).size === refs.length
    ? refs
    : null;
}

/** A connection's agent panes in the order World keeps, first to last. */
export function agentOrderOf(
  order: readonly string[] | null | undefined,
  connectionId: string,
): string[] {
  const prefix = refOf(connectionId, "");
  return (order ?? []).flatMap((ref) =>
    ref.startsWith(prefix) ? [ref.slice(prefix.length)] : [],
  );
}

/**
 * `order` with one connection's agents replaced by `paneIds`, every other
 * connection's kept. Null when an entry would be too long or the order too
 * long: World never drops another connection's entries to make room.
 */
export function withAgentOrder(
  order: readonly string[] | null | undefined,
  connectionId: string,
  paneIds: readonly string[],
): string[] | null {
  const prefix = refOf(connectionId, "");
  const mine = [...new Set(paneIds)].map((pane) => refOf(connectionId, pane));
  if (mine.some((ref) => ref.length > AGENT_ORDER_LIMITS.ref)) return null;
  const others = (order ?? []).filter((ref) => !ref.startsWith(prefix));
  const next = [...others, ...mine];
  return next.length <= AGENT_ORDER_LIMITS.entries ? next : null;
}
