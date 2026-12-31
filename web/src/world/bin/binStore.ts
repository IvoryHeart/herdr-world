import { clock } from "../../clock";
import { createRequestId } from "../../requestId";
import type { BridgeControlMsg, ConnectionStatus } from "../../api";
import {
  binStopField,
  EMPTY_BIN,
  type BinEntry,
  type BinOutcome,
  type BinState,
  type BinStop,
  type BinTarget,
  type BinView,
} from "../../../../shared/bin";
import type { WorldLeafObject } from "../worldObject";

/** The service's bin as this page last read it. */
export type WorldBin = BinState & {
  /** `performance.now()` when it was read: the bus's clock runs from here. */
  readAt: number;
  verified: boolean;
};

type Publication = {
  get(): { bin?: BinState; status: string };
  subscribe(listener: () => void): () => void;
  /** Lifecycle stays with the page, never the Bin subscriber. */
  start(): void;
  stop(): void;
  refresh(): Promise<unknown>;
  refreshAfterNow?(): Promise<unknown>;
};

type Client = {
  call(method: string, params?: Record<string, unknown>): Promise<unknown>;
  onControl(callback: (control: BridgeControlMsg) => void): () => void;
  onStatus(callback: (status: ConnectionStatus) => void): () => void;
};

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;
const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

function entryOf(value: unknown): BinEntry | null {
  if (!record(value)) return null;
  const { connection_generation: generation } = value;
  if (
    !text(value.id) ||
    !text(value.connection_id) ||
    !Number.isSafeInteger(generation) ||
    !text(value.workspace_id) ||
    !text(value.tab_id) ||
    !text(value.pane_id) ||
    !text(value.terminal_id)
  )
    return null;
  return {
    id: value.id,
    connection_id: value.connection_id,
    connection_generation: generation as number,
    workspace_id: value.workspace_id,
    tab_id: value.tab_id,
    pane_id: value.pane_id,
    terminal_id: value.terminal_id,
    label: typeof value.label === "string" ? value.label : "Agent",
    view: (["town", "board", "desk"].includes(value.view as string)
      ? value.view
      : "other") as BinView,
    riding: value.riding === true,
    preserve_tab: value.preserve_tab === true,
    ...(value.runtime === "herdr-core"
      ? {
          runtime: "herdr-core" as const,
          ...(record(value.confirmation)
            ? {
                confirmation:
                  value.confirmation as unknown as BinEntry["confirmation"],
              }
            : {}),
        }
      : {}),
    ...binStopField(value.stop),
  };
}

const RESULTS = new Set(["closed", "gone", "refused", "uncertain"]);

/** A service reply, or null when it is not a bin state. */
export function parseBinState(value: unknown): BinState | null {
  if (!record(value) || typeof value.epoch !== "string") return null;
  const bus = value.bus;
  if (
    !Number.isSafeInteger(value.revision) ||
    !Array.isArray(value.entries) ||
    !Array.isArray(value.closing) ||
    !record(bus) ||
    !count(bus.speed_kmh) ||
    !count(bus.route_m) ||
    !count(bus.trip_ms) ||
    !(bus.elapsed_ms === null || count(bus.elapsed_ms)) ||
    !(bus.next_ms === null || count(bus.next_ms)) ||
    !count(bus.next_route_m) ||
    !count(bus.next_trip_ms)
  )
    return null;
  const entries = (list: unknown[]) =>
    list.map(entryOf).filter((entry): entry is BinEntry => entry !== null);
  return {
    epoch: value.epoch,
    revision: value.revision as number,
    entries: entries(value.entries),
    closing: entries(value.closing),
    outcomes: (Array.isArray(value.outcomes) ? value.outcomes : []).filter(
      (outcome): outcome is BinOutcome =>
        record(outcome) &&
        text(outcome.id) &&
        typeof outcome.label === "string" &&
        RESULTS.has(outcome.result as string),
    ),
    bus: {
      speed_kmh: bus.speed_kmh,
      route_m: bus.route_m,
      trip_ms: bus.trip_ms,
      elapsed_ms: bus.elapsed_ms as number | null,
      stopped: bus.stopped === true && bus.elapsed_ms !== null,
      trip:
        bus.elapsed_ms !== null && Number.isSafeInteger(bus.trip)
          ? (bus.trip as number)
          : null,
      next_ms: bus.next_ms as number | null,
      next_route_m: bus.next_route_m,
      next_trip_ms: bus.next_trip_ms,
      next_measured: bus.next_measured === true,
    },
  };
}

/**
 * Where the bus is `now` (performance.now()), from the state as read. A
 * stopped bus stands where it was stopped.
 */
export function binBusClock(bin: WorldBin, now: number) {
  const since = Math.max(0, now - bin.readAt);
  const { trip_ms, next_ms, next_trip_ms, elapsed_ms, stopped } = bin.bus;
  const run = elapsed_ms === null ? null : elapsed_ms + (stopped ? 0 : since);
  const elapsed = run !== null && run < trip_ms ? run : null;
  const next = next_ms === null ? null : Math.max(0, next_ms - since);
  const riding = bin.entries.some((entry) => entry.riding);
  return {
    /** How far into its trip the bus on the map is, or null. */
    elapsed,
    /** Until the next bus sets off for those waiting, or null. */
    next,
    /**
     * Until the bus that takes those held is back at Apartments, which is
     * when they close: the bus out, while it has riders, else the next one
     * (its departure and its trip). Null when no bus is due.
     */
    closes:
      run !== null && riding
        ? Math.max(0, trip_ms - run)
        : next !== null
          ? next + next_trip_ms
          : null,
  };
}

/** "2:05" */
export const binClockLabel = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/**
 * The bus's countdown at `now`, as Town shows it everywhere: on each stop's
 * sign and on the bin. One value for every stop and every rider: the time
 * until the bus that takes them is back at Apartments ("1:45"), which the
 * service times from the bus's speed and its route (binBusTripMs), and
 * "stopped" while it stands. Riders who join while a trip is out wait for
 * the next one, which sets off once that trip is back. Null when the bin is
 * unavailable or no bus is due.
 */
export function binBusCountdown(bin: WorldBin, now: number) {
  if (!bin.verified) return null;
  if (bin.bus.stopped && bin.bus.elapsed_ms !== null) return "stopped";
  const { closes } = binBusClock(bin, now);
  return closes === null ? null : binClockLabel(closes);
}

/** Town's words for the bin's clock: its bus (binBusCountdown). */
export function binBusLabel(bin: WorldBin, now: number) {
  if (!bin.verified) return "bin unavailable";
  const countdown = binBusCountdown(bin, now);
  if (countdown === null) return "no bus due";
  return countdown === "stopped" ? "bus stopped" : `bus back in ${countdown}`;
}

/**
 * Every other view's words for the bin's clock: there is no bus there, only
 * when what it holds closes, which is when the bus that takes it is back at
 * Apartments (binBusClock's `closes`): the same time Town shows.
 */
export function binCloseLabel(bin: WorldBin, now: number) {
  if (!bin.verified) return "bin unavailable";
  const aboard = bin.entries.some((entry) => entry.riding);
  if (aboard && bin.bus.stopped && bin.bus.elapsed_ms !== null) return "paused";
  const { closes } = binBusClock(bin, now);
  return closes === null ? "nothing due" : `closes in ${binClockLabel(closes)}`;
}

export type BinAddRequest = BinTarget & {
  label: string;
  view: BinView;
  /** The Town bus stop it was dropped on, where it waits. */
  stop?: BinStop;
};

/**
 * The request to hold `leaf`. World decides from its own pin whether the
 * tab keeps its last pane (rpc/bin.ts). Dropped on a Town bus stop (`stop`),
 * it waits there; otherwise Town has it wait at the stop nearest its room.
 */
export function binAddRequest(
  leaf: WorldLeafObject,
  view: BinView,
  stop?: BinStop | null,
): BinAddRequest {
  return {
    connection_id: leaf.connectionId,
    connection_generation: leaf.generation,
    workspace_id: leaf.workspaceId,
    tab_id: leaf.tabId,
    pane_id: leaf.nativeId,
    terminal_id: leaf.terminalId,
    label: leaf.label,
    view,
    ...(stop ? { stop } : {}),
  };
}

/**
 * The bin as every view shows it: refreshed on the service's revision
 * notices and on reconnect. Actions return the service's error text, or null.
 */
export class WorldBinStore {
  private state: WorldBin = { ...EMPTY_BIN, readAt: 0, verified: false };
  private lastPublished?: BinState;
  private listeners = new Set<() => void>();
  private users = 0;
  private generation = 0;
  private unlisten: (() => void)[] = [];

  constructor(
    private readonly client: Client,
    private readonly now: () => number = () => clock.monotonic(),
    private readonly publication?: Publication,
  ) {}

  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Counted: the last user to stop ends the subscription. */
  start() {
    this.users += 1;
    if (this.users > 1) return;
    if (this.publication) {
      const read = () => {
        const { bin, status } = this.publication!.get();
        if (bin && status === "ready") {
          if (bin !== this.lastPublished || !this.state.verified)
            this.accept(bin);
          this.lastPublished = bin;
        } else this.set({ ...this.state, verified: false });
      };
      this.unlisten = [this.publication.subscribe(read)];
      read();
      return;
    }
    this.unlisten = [
      this.client.onControl((control) => {
        if (control.type === "world_bin_changed") void this.refresh();
      }),
      this.client.onStatus((status) => {
        if (status === "connected") void this.refresh();
        if (status === "disconnected")
          this.set({ ...this.state, verified: false });
      }),
    ];
    void this.refresh();
  }

  stop() {
    this.users = Math.max(0, this.users - 1);
    if (this.users) return;
    this.generation += 1;
    for (const unlisten of this.unlisten) unlisten();
    this.unlisten = [];
  }

  async refresh() {
    if (this.publication) {
      await (this.publication.refreshAfterNow?.() ??
        this.publication.refresh());
      return;
    }
    const generation = this.generation;
    try {
      const next = parseBinState(await this.client.call("world.bin.list"));
      if (next && generation === this.generation) this.accept(next);
    } catch {
      if (generation === this.generation)
        this.set({ ...this.state, verified: false });
    }
  }

  add(request: BinAddRequest) {
    return this.change(request, "false", "true");
  }
  restore(id: string) {
    const entry = this.state.entries.find((entry) => entry.id === id);
    return entry
      ? this.change(entry, "true", "false")
      : Promise.resolve("That agent is no longer in the bin.");
  }
  private async change(
    request: BinAddRequest,
    expected: string,
    value: string,
  ) {
    try {
      const result = (await this.client.call("world.command", {
        id: createRequestId(),
        entity: {
          kind: "pane",
          connection_id: request.connection_id,
          generation: request.connection_generation,
          pane_id: request.pane_id,
        },
        field: "binned",
        expected,
        value,
        options: { bin: request },
      })) as { state?: string; detail?: string };
      await this.refresh();
      return result.state === "stored"
        ? null
        : (result.detail ?? "World did not change the bin.");
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
  closeNow(ids: readonly string[]) {
    return this.act("world.bin.close_now", { ids: [...ids] });
  }
  /** Stop the bus on the map, so nothing closes while riders are put back. */
  stopBus() {
    return this.act("world.bin.pause", {});
  }
  /** Let a stopped bus drive on. */
  goBus() {
    return this.act("world.bin.resume", {});
  }
  /**
   * A Town's measure of the next trip: the bus's way past the stops of
   * exactly the waiting agents `ids` and back, and how many stops it makes.
   */
  route(report: { ids: readonly string[]; route_m: number; stops: number }) {
    return this.act("world.bin.route", { ...report, ids: [...report.ids] });
  }

  private async act(method: string, params: Record<string, unknown>) {
    try {
      const next = parseBinState(await this.client.call(method, params));
      if (next && !this.publication) this.accept(next);
      else await this.refresh();
      return null;
    } catch (error) {
      void this.refresh();
      return error instanceof Error ? error.message : String(error);
    }
  }

  /** A newer revision, or any revision of another service run. */
  private accept(next: BinState) {
    if (
      next.epoch === this.state.epoch &&
      this.state.verified &&
      next.revision < this.state.revision
    )
      return;
    this.set({ ...next, readAt: this.now(), verified: true });
  }

  private set(state: WorldBin) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
