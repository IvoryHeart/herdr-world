import { useEffect, useSyncExternalStore } from "react";
import { bridge } from "../../api";
import { clock as webClock } from "../../clock";
import type {
  UsageAnalyticsGroup,
  WorldUsageAnalytics,
} from "../../../../shared/usageAnalytics";
import { worldRuntimeStore } from "../runtimeStore";
import {
  type UsageFixturePane,
  usageFixtureClient,
} from "./usageFixtureSwitch";

/**
 * The browser's one store for the service's usage reads: every screen that
 * shows usage reads it through a `ServiceUsageRead` held here, whether
 * grouped analytics (`world.usage.analytics`: the observatory, the Usage
 * screens, agent cards) or each place's share (`world.usage.get`: Town's
 * boards and cards, `web/src/world/town/townPlaceUsage.ts`). The analysers
 * behind them (harness logs today) are the service's one source seam, so new
 * ones need no change here.
 */
export type UsageRead<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; data: T; receivedAt: number };
export type UsageReadState = UsageRead<WorldUsageAnalytics>;

/** The service refreshes usage at most every 30 seconds per runtime. */
export const USAGE_REFRESH_MS = 30_000;
/** A read kept through failed refreshes is not shown after this. */
export const USAGE_MAX_AGE_MS = 5 * 60_000;

type Client = {
  call(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

/** One service usage read, refreshed on request at most every 30 seconds. */
export class ServiceUsageRead<T> {
  private state: UsageRead<T> = { status: "idle" };
  private requestedAt = -Infinity;
  private pending = false;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly client: Client,
    private readonly method: string,
    private readonly params: Record<string, unknown>,
    /** Whether a reply is a read this store can show. */
    private readonly accept: (value: unknown) => value is T,
    readonly clock: () => number = () => webClock.now(),
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get = () => this.state;

  /**
   * Read again, at most once per refresh interval. A failed read keeps the
   * last numbers it had, which readers stop showing once they are too old.
   */
  request() {
    const now = this.clock();
    if (this.pending || now - this.requestedAt < USAGE_REFRESH_MS) return;
    this.requestedAt = now;
    this.pending = true;
    if (this.state.status !== "ready") this.set({ status: "loading" });
    void this.client.call(this.method, this.params).then(
      (result) => {
        this.pending = false;
        if (this.accept(result))
          this.set({ status: "ready", data: result, receivedAt: this.clock() });
        else if (this.state.status !== "ready") this.set({ status: "failed" });
      },
      () => {
        this.pending = false;
        if (this.state.status !== "ready") this.set({ status: "failed" });
      },
    );
  }

  private set(state: UsageRead<T>) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

const isAnalytics = (value: unknown): value is WorldUsageAnalytics =>
  (value as WorldUsageAnalytics | null)?.version === 1 &&
  Array.isArray((value as WorldUsageAnalytics).rows);

/** One grouping and window of `world.usage.analytics`. */
export class UsageAnalyticsStore extends ServiceUsageRead<WorldUsageAnalytics> {
  constructor(
    client: Client,
    readonly group: UsageAnalyticsGroup,
    readonly window: "today" | "7d",
    clock: () => number = () => webClock.now(),
    /** One host's connections (a Town section); null for every host. */
    connections: readonly string[] | null = null,
  ) {
    super(
      client,
      "world.usage.analytics",
      {
        window,
        group_by: group,
        ...(connections ? { connection_ids: [...connections] } : {}),
      },
      isAnalytics,
      clock,
    );
  }
}

const reads = new Map<string, ServiceUsageRead<unknown>>();
let client: Client | null = null;

/** The shared read under `key`, created once. */
export function sharedUsageRead<T, R extends ServiceUsageRead<T>>(
  key: string,
  create: () => R,
): R {
  let read = reads.get(key) as R | undefined;
  if (!read) {
    read = create();
    reads.set(key, read as ServiceUsageRead<unknown>);
  }
  return read;
}

/**
 * The shared store for one grouping and window; with `connections`, the
 * read of one host's connections only (a Town section, towns-per-host 3.2).
 */
export function usageAnalyticsStore(
  group: UsageAnalyticsGroup,
  window: "today" | "7d" = "7d",
  connections: readonly string[] | null = null,
) {
  const host = connections ? `:${connections.join(",")}` : "";
  return sharedUsageRead(
    `world.usage.analytics:${window}:${group}${host}`,
    () => {
      client ??= usageFixtureClient(bridge, () => webClock.now(), fixturePanes);
      return new UsageAnalyticsStore(
        client,
        group,
        window,
        () => webClock.now(),
        connections,
      );
    },
  );
}

/** The page's agent panes, for the testing-only usage fixture. */
function fixturePanes(): UsageFixturePane[] {
  return worldRuntimeStore.get().connections.flatMap((connection) =>
    (connection.snapshot?.panes ?? []).flatMap((pane) =>
      pane.agent
        ? [
            {
              connectionId: connection.connectionId,
              generation: connection.generation,
              paneId: pane.pane_id,
              harness: pane.agent,
            },
          ]
        : [],
    ),
  );
}

/** For tests: drop the shared reads and client. */
export function resetUsageStores() {
  reads.clear();
  client = null;
}

/**
 * A read as it may be shown now: one older than `USAGE_MAX_AGE_MS` reads as
 * failed, never as current numbers.
 */
export function usageCurrent(state: UsageReadState, now: number) {
  return state.status === "ready" && now - state.receivedAt > USAGE_MAX_AGE_MS
    ? ({ status: "failed" } as const)
    : state;
}

/** The read, refreshed on mount and every 30 seconds while `active`. */
export function useUsageAnalytics(
  group: UsageAnalyticsGroup,
  window: "today" | "7d" = "7d",
  active = true,
  store = usageAnalyticsStore(group, window),
): UsageReadState {
  useEffect(() => {
    if (!active) return;
    store.request();
    const timer = globalThis.setInterval(
      () => store.request(),
      USAGE_REFRESH_MS,
    );
    return () => globalThis.clearInterval(timer);
  }, [store, active]);
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  return usageCurrent(state, store.clock());
}
