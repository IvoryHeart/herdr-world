import { useEffect, useState, useSyncExternalStore } from "react";
import { bridge } from "../../api";
import { clock as webClock } from "../../clock";
import { townEconomyPreviewClient } from "./townEconomyPreview";
import {
  ServiceUsageRead,
  sharedUsageRead,
  type UsageRead,
} from "../usage/usageStore";
import type {
  UsageEntity,
  UsageRollup,
  WorldUsageSnapshot,
} from "../../../../shared/usage";
import type { OfficeQualifiedTarget } from "../officeProjectionTypes";

/**
 * Town's boards and place cards share the service's harness usage (`world.usage.get`, docs/usage.md),
 * read through the browser's one usage store (`../usage/usageStore.ts`):
 * today's tokens and estimated cost attributed to each Herdr workspace (a
 * room) and tab (a table), exactly as qualified by connection and generation.
 */
export type TownUsageState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "failed" }
  | {
      status: "ready";
      snapshot: WorldUsageSnapshot;
      /** When the read arrived, by the store's clock. */
      receivedAt: number;
    };

/**
 * A read as the boards and cards may show it now: a read too old for its
 * window is stale, never shown as current figures.
 */
export type TownCurrentUsage = TownUsageState | { status: "stale" };

export type TownPlaceEconomy =
  | {
      status:
        | "loading"
        | "unavailable"
        | "stale"
        | "none"
        | "no-data"
        | "limited";
    }
  | {
      status: "ready";
      /** Estimated from the operator's price table; null when unpriced. */
      costUsd: number | null;
      /** Why a null cost is null: no table at all, or models it lacks. */
      price: TownUsagePrice;
      tokens: number;
      /** Models used there, most tokens first. */
      models: string[];
      /** Some of the place's usage could not be read in full. */
      partial: boolean;
    };

/** `world.usage.get`'s windows: since UTC midnight, or the last 7 UTC days. */
export type TownUsageWindow = "today" | "7d";

/**
 * A total's estimate: priced, or null because the instance has no price
 * table, or because some of its models are not in the table. A null cost is
 * never shown as $0.
 */
export type TownUsagePrice = "priced" | "no-table" | "unpriced";

/** Entity states the service counts in current totals (totals.ts). */
export const townUsageCounted = (entity: UsageEntity) =>
  entity.state === "available" || entity.state === "partial";

/** Why a total's estimated cost is (or is not) null. */
export function townUsagePrice(
  cost: number | null,
  counted: readonly UsageEntity[],
  tableVersion?: string | null,
): TownUsagePrice {
  if (cost !== null) return "priced";
  return (
    tableVersion !== undefined
      ? tableVersion !== null
      : counted.some((entity) => entity.price_table_version !== null)
  )
    ? "unpriced"
    : "no-table";
}

/**
 * Whether any harness on a host could be read: available or partial. A host
 * with none (no source, or only missing, unavailable, stale or unsupported
 * ones) has no data, which is not zero usage.
 */
export function townHostHasData(
  snapshot: WorldUsageSnapshot,
  connectionId: string,
  generation: number,
) {
  return snapshot.sources.some(
    (source) =>
      source.connection_id === connectionId &&
      source.connection_generation === generation &&
      (source.state === "available" || source.state === "partial"),
  );
}

/**
 * How long a read may be shown when refreshes fail: a few refresh intervals.
 * Readers refresh every minute while shown.
 */
export const TOWN_USAGE_MAX_AGE_MS = 5 * 60_000;
const DAY_MS = 86_400_000;

/**
 * A read as it may be shown at `now` (the store's clock). Kept reads go
 * stale after `TOWN_USAGE_MAX_AGE_MS`, and at once when the service's UTC
 * day turns: both windows end at UTC midnight, so yesterday's "today" is
 * not today's. The service's day is its `observed_at` plus the time since
 * the read arrived, so the browser's clock offset does not matter.
 */
export function townUsageCurrent(
  state: TownUsageState,
  now: number,
): TownCurrentUsage {
  if (state.status !== "ready") return state;
  const age = Math.max(0, now - state.receivedAt);
  const observed = state.snapshot.observed_at;
  return age > TOWN_USAGE_MAX_AGE_MS ||
    Math.floor((observed + age) / DAY_MS) !== Math.floor(observed / DAY_MS)
    ? { status: "stale" }
    : state;
}

type UsageClient = {
  call(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

const isUsageSnapshot = (value: unknown): value is WorldUsageSnapshot =>
  (value as WorldUsageSnapshot | null)?.version === 1 &&
  Array.isArray((value as WorldUsageSnapshot).rollups);

/** The service's read of one window as places read it (a stable object). */
const placeReads = new WeakMap<object, TownUsageState>();
function placeRead(read: UsageRead<WorldUsageSnapshot>): TownUsageState {
  if (read.status !== "ready") return read;
  let state = placeReads.get(read);
  if (!state) {
    state = {
      status: "ready",
      snapshot: read.data,
      receivedAt: read.receivedAt,
    };
    placeReads.set(read, state);
  }
  return state;
}

/**
 * Town's view of one window of the service's usage. It keeps no read of its
 * own: the 7-day read is one `ServiceUsageRead` of the shared usage store, and
 * "today" is a stable projection of it.
 */
export class TownUsageStore {
  private readonly read?: ServiceUsageRead<WorldUsageSnapshot>;

  constructor(
    client: UsageClient | ServiceUsageRead<WorldUsageSnapshot>,
    readonly clock: () => number = () => webClock.now(),
    readonly window: TownUsageWindow = "today",
    private readonly source?: TownUsageStore,
  ) {
    if (!source)
      this.read =
        client instanceof ServiceUsageRead
          ? client
          : new ServiceUsageRead(
              client,
              "world.usage.get",
              { window },
              isUsageSnapshot,
              clock,
            );
  }

  subscribe = (listener: () => void): (() => void) =>
    this.source
      ? this.source.subscribe(listener)
      : this.read!.subscribe(listener);

  get = (): TownUsageState => {
    if (!this.source) return placeRead(this.read!.get());
    const state = this.source.get();
    if (state.status !== "ready") return state;
    let projected = todayReads.get(state);
    if (!projected) {
      const { snapshot } = state;
      if (!snapshot.today) {
        projected = { status: "failed" };
        todayReads.set(state, projected);
        return projected;
      }
      const from = Math.floor(snapshot.observed_at / DAY_MS) * DAY_MS;
      projected = {
        ...state,
        snapshot: {
          ...snapshot,
          ...snapshot.today,
          window: { ...snapshot.window, kind: "today", from },
          entities: snapshot.entities.filter((e) => Date.parse(e.day) >= from),
        },
      };
      todayReads.set(state, projected);
    }
    return projected;
  };

  /**
   * A card opened: read the window's usage, at most once per refresh interval.
   * A failed read keeps the last numbers it had, which readers stop showing
   * once they are too old (`townUsageCurrent`).
   */
  request(): void {
    if (this.source) return this.source.request();
    this.read!.request();
  }
}

const todayReads = new WeakMap<TownUsageState, TownUsageState>();
const shared = new Map<TownUsageWindow, TownUsageStore>();
/** One seven-day read, with a stable today projection shared by every board. */
export function townUsageStore(
  window: TownUsageWindow = "today",
): TownUsageStore {
  let store = shared.get(window);
  if (!store) {
    store =
      window === "7d"
        ? new TownUsageStore(
            sharedUsageRead("world.usage.get:7d", () => {
              const read: ServiceUsageRead<WorldUsageSnapshot> =
                new ServiceUsageRead(
                  townEconomyPreviewClient(bridge),
                  "world.usage.get",
                  { window: "7d" },
                  isUsageSnapshot,
                );
              return read;
            }),
            () => webClock.now(),
            "7d",
          )
        : new TownUsageStore(
            bridge,
            () => webClock.now(),
            "today",
            townUsageStore("7d"),
          );
    shared.set(window, store);
  }
  return store;
}

export function useTownUsage(store: TownUsageStore = townUsageStore()) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/** How often shown figures re-check whether their read is too old. */
const CURRENT_TICK_MS = 30_000;

/**
 * The store's read as it may be shown now, re-checked every 30 seconds so
 * a read kept through failed refreshes goes stale while it is on screen.
 */
export function useTownCurrentUsage(
  store: TownUsageStore = townUsageStore(),
): TownCurrentUsage {
  const state = useTownUsage(store);
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(
      () => setTick((tick) => tick + 1),
      CURRENT_TICK_MS,
    );
    return () => window.clearInterval(timer);
  }, [store]);
  return townUsageCurrent(state, store.clock());
}

/** Whether some harness on a host could be read only in part. */
export function townHostPartial(
  snapshot: WorldUsageSnapshot,
  connectionId: string,
  generation: number,
) {
  return snapshot.sources.some(
    (source) =>
      source.connection_id === connectionId &&
      source.connection_generation === generation &&
      source.state === "partial",
  );
}

/** A place's usage: a room is a Herdr workspace, a table a tab. */
export type TownUsagePlace = {
  kind: "room" | "desk";
  target: OfficeQualifiedTarget;
};

type PlaceUsage = { rollup: UsageRollup; entities: UsageEntity[] };
const indexes = new WeakMap<WorldUsageSnapshot, Map<string, PlaceUsage>>();

const placeKey = (
  level: "workspace" | "tab",
  connectionId: string,
  generation: number,
  nativeId: string | null,
) => JSON.stringify([level, connectionId, generation, nativeId]);

function index(snapshot: WorldUsageSnapshot) {
  let places = indexes.get(snapshot);
  if (places) return places;
  places = new Map();
  for (const rollup of snapshot.rollups) {
    if (rollup.level !== "workspace" && rollup.level !== "tab") continue;
    places.set(
      placeKey(
        rollup.level,
        rollup.connection_id,
        rollup.connection_generation,
        rollup.level === "workspace" ? rollup.workspace_id : rollup.tab_id,
      ),
      { rollup, entities: [] },
    );
  }
  for (const entity of snapshot.entities) {
    for (const [level, id] of [
      ["workspace", entity.workspace_id],
      ["tab", entity.tab_id],
    ] as const) {
      if (id === null) continue;
      places
        .get(
          placeKey(
            level,
            entity.connection_id,
            entity.connection_generation,
            id,
          ),
        )
        ?.entities.push(entity);
    }
  }
  indexes.set(snapshot, places);
  return places;
}

/** A room's or table's part of today's usage, for its card. */
export function townPlaceEconomy(
  state: TownCurrentUsage,
  place: TownUsagePlace,
): TownPlaceEconomy {
  if (state.status === "idle" || state.status === "loading")
    return { status: "loading" };
  if (state.status === "failed") return { status: "unavailable" };
  if (state.status === "stale") return { status: "stale" };
  const { target } = place;
  const usage = index(state.snapshot).get(
    placeKey(
      place.kind === "room" ? "workspace" : "tab",
      target.connectionId,
      target.generation,
      target.nativeId,
    ),
  );
  if (!usage && state.snapshot.details_truncated) return { status: "limited" };
  if (!usage || usage.rollup.records === 0)
    return townHostHasData(
      state.snapshot,
      target.connectionId,
      target.generation,
    )
      ? { status: "none" }
      : { status: "no-data" };
  const counted = usage.entities.filter(townUsageCounted);
  const byModel = new Map<string, number>();
  for (const entity of counted)
    byModel.set(
      entity.model,
      (byModel.get(entity.model) ?? 0) + entity.total_tokens,
    );
  return {
    status: "ready",
    costUsd: usage.rollup.estimated_cost_usd,
    price: townUsagePrice(
      usage.rollup.estimated_cost_usd,
      counted,
      state.snapshot.price_table_version,
    ),
    tokens: usage.rollup.total_tokens,
    models: [...byModel]
      .sort(([, left], [, right]) => right - left)
      .map(([model]) => model),
    partial:
      state.snapshot.truncated ||
      !!state.snapshot.details_truncated ||
      usage.entities.some((entity) => entity.state !== "available") ||
      townHostPartial(state.snapshot, target.connectionId, target.generation),
  };
}
