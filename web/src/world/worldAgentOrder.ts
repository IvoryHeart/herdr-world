/**
 * Spaces' manual agent order through World (openspec world-one-object 9.2).
 * The order is World's own setting (shared/worldAgentOrder.ts), published
 * with World's settings in `world.snapshot`; Spaces shows it and a drag asks
 * World for the whole new order with a setting `world.command`. Until World
 * publishes it, the order sent is this browser's pending value, shown by
 * every view in the browser. The order this browser kept before World held
 * it (`agentOrder.v1`, per connection) is uploaded once through World, then
 * removed.
 */

import { useMemo, useSyncExternalStore } from "react";
import {
  AGENT_ORDER_LIMITS,
  AGENT_ORDER_SETTING_KEY,
  agentOrderOf,
  parseAgentOrderSetting,
  withAgentOrder,
} from "../../../shared/worldAgentOrder";
import { AGENT_ORDER_STORAGE_KEY, parseAgentOrder } from "../agentOrder";
import { bridge } from "../api";
import { worldLocalStorage } from "../browserStorage";
import { connectionStorageKey } from "../connectionStorage";
import { store } from "../store";
import { worldRuntimeStore } from "./runtimeStore";
import { newId } from "./worldCommands";
import { publishesEverything } from "./worldPins";

/** The order sent and not yet published, and the settings revision it follows. */
let pending: { order: string[]; after: number | null } | null = null;
const listeners = new Set<() => void>();

const publishedSettings = () => worldRuntimeStore.get().uiSettings;
const published = () =>
  parseAgentOrderSetting(publishedSettings()?.ui[AGENT_ORDER_SETTING_KEY]);
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function setPending(next: typeof pending) {
  pending = next;
  for (const listener of listeners) listener();
}

/**
 * A pending order ends once World publishes it, or publishes its settings
 * under a newer revision than the one current when it was stored (another
 * change came after it).
 */
function settle() {
  if (!pending) return;
  const revision = publishedSettings()?.revision;
  if (
    same(published(), pending.order) ||
    (pending.after !== null &&
      revision !== undefined &&
      revision > pending.after)
  )
    setPending(null);
}

/** The whole order every view in this browser shows. */
function shownOrder(): string[] | null {
  return pending?.order ?? published();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const off = worldRuntimeStore.subscribe(() => {
    settle();
    listener();
  });
  return () => {
    listeners.delete(listener);
    void off();
  };
}

/** One connection's agent panes in the order World keeps, first to last. */
export function useWorldAgentOrder(connectionId: string): string[] {
  const shown = useSyncExternalStore(subscribe, () =>
    connectionId
      ? JSON.stringify(agentOrderOf(shownOrder(), connectionId))
      : "[]",
  );
  return useMemo(() => JSON.parse(shown) as string[], [shown]);
}

/**
 * Ask World for `order`, expecting the order shown now. Resolves with why
 * World did not store it, or null once it did.
 */
async function sendOrder(
  expected: string[] | null,
  order: string[],
): Promise<string | null> {
  const mine = { order, after: null };
  setPending(mine);
  let failure: string | null;
  try {
    const reply = (await bridge.call(
      "world.command",
      {
        id: newId(),
        entity: { kind: "setting", key: AGENT_ORDER_SETTING_KEY },
        field: "value",
        expected,
        value: order,
      },
      30_000,
    )) as { state?: unknown; detail?: unknown } | null;
    failure =
      reply?.state === "stored"
        ? null
        : typeof reply?.detail === "string"
          ? reply.detail
          : "World did not store the agent order.";
  } catch (cause) {
    failure = cause instanceof Error ? cause.message : String(cause);
  }
  if (pending === mine) {
    if (failure) setPending(null);
    else {
      setPending({ order, after: publishedSettings()?.revision ?? null });
      settle();
    }
  }
  return failure;
}

/**
 * Put one connection's agents in this order (a Spaces drag): every other
 * connection's order is kept as World holds it.
 */
export async function orderAgentsThroughWorld(
  connectionId: string,
  paneIds: readonly string[],
) {
  const expected = shownOrder();
  const order = withAgentOrder(expected, connectionId, paneIds);
  const failure = order
    ? await sendOrder(expected, order)
    : `World keeps the order of at most ${AGENT_ORDER_LIMITS.entries} agents.`;
  if (failure)
    store.notify({
      kind: "error",
      message: "The agents were not reordered",
      detail: failure,
    });
}

type OrderStorage = Pick<Storage, "getItem" | "removeItem">;

/**
 * Upload one connection's browser order through World, unless World already
 * keeps an order for that connection, then remove the browser's copy. An
 * order World did not store stays for the next load, and so does an order
 * naming a pane the bounded publication left out (`complete` false): its
 * place in the order is unknown until World publishes every pane.
 * @internal exported for tests
 */
export async function uploadConnectionAgentOrder(
  connectionId: string,
  paneIds: ReadonlySet<string>,
  complete: boolean,
  storage: OrderStorage,
) {
  const key = connectionStorageKey(connectionId, AGENT_ORDER_STORAGE_KEY);
  const raw = storage.getItem(key);
  if (raw === null) return;
  const all = parseAgentOrder(raw);
  const saved = all.filter((pane) => paneIds.has(pane));
  if (!complete && saved.length < all.length) return;
  const expected = shownOrder();
  if (saved.length && !agentOrderOf(expected, connectionId).length) {
    const order = withAgentOrder(expected, connectionId, saved);
    if (!order || (await sendOrder(expected, order))) return;
  }
  storage.removeItem(key);
}

/**
 * Upload each connection's browser order once World observes it live and
 * publishes its settings, once per connection and page load.
 */
export function uploadLegacyAgentOrder(
  storage: OrderStorage = worldLocalStorage,
) {
  const tried = new Set<string>();
  // One upload at a time: each expects the order the previous one left.
  let queue = Promise.resolve();
  const check = () => {
    const state = worldRuntimeStore.get();
    if (state.status !== "ready" || !state.uiSettings) return;
    for (const connection of state.connections)
      if (
        !tried.has(connection.connectionId) &&
        connection.actionable &&
        !connection.stale &&
        connection.snapshot
      ) {
        tried.add(connection.connectionId);
        const panes = new Set(
          connection.snapshot.panes.map((pane) => pane.pane_id),
        );
        queue = queue.then(() =>
          uploadConnectionAgentOrder(
            connection.connectionId,
            panes,
            publishesEverything(connection),
            storage,
          ),
        );
      }
  };
  check();
  const off = worldRuntimeStore.subscribe(check);
  return () => void off();
}
