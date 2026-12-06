import { useEffect, useSyncExternalStore } from "react";
import { bridge } from "../api";
import {
  parseDeskState,
  type DeskState,
  type DeskIdentity,
} from "../../../shared/deskState";
import type { BridgeControlMsg, ConnectionStatus } from "../api";
import { townScaleRuntime } from "./town/townScaleRuntime";

type Client = {
  call(method: string, params?: Record<string, unknown>): Promise<unknown>;
  onControl(callback: (control: BridgeControlMsg) => void): () => void;
  onStatus(callback: (status: ConnectionStatus) => void): () => void;
};
export type DeskStoreState = DeskState & {
  verified: boolean;
  error: string | null;
};

/** A socket epoch and a service revision are separate admission boundaries. */
export class WorldDeskStore {
  private state: DeskStoreState = {
    revision: 0,
    records: [],
    verified: false,
    error: null,
  };
  private epoch = 0;
  /** The notified read in flight, and whether a newer notice waits on it. */
  private notifiedRead = false;
  private notifiedAgain = false;
  private listeners = new Set<() => void>();
  private unlisten: (() => void)[] = [];
  constructor(private readonly client: Client) {}
  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  start() {
    if (this.unlisten.length) return;
    this.unlisten = [
      this.client.onControl((control) => {
        if (control.type === "world_desk_changed") this.changed(control);
      }),
      this.client.onStatus((status) => {
        if (status === "disconnected" || status === "connected") {
          this.epoch++;
          // A reconnect keeps the records shown, unverified, until the new
          // read lands (#1669). Revision 0 admits a restarted service's
          // first answer; nothing writes until that answer verifies it.
          this.set(
            status === "connected"
              ? { ...this.state, revision: 0, verified: false, error: null }
              : { ...this.state, verified: false },
          );
        }
        if (status === "connected") void this.refresh();
      }),
    ];
    void this.refresh();
  }
  stop() {
    this.epoch++;
    for (const unlisten of this.unlisten) unlisten();
    this.unlisten = [];
  }
  /**
   * A change notice. One read answers every notice that arrives while it is
   * in flight, and a notice for a revision already held needs none, so a
   * burst of stops costs each page a read or two, not one per stop.
   */
  private changed(control: BridgeControlMsg) {
    const { revision } = control;
    if (
      this.state.verified &&
      revision !== undefined &&
      revision <= this.state.revision
    )
      return;
    if (this.notifiedRead) {
      this.notifiedAgain = true;
      return;
    }
    this.notifiedRead = true;
    void this.readNotified();
  }
  private async readNotified() {
    try {
      do {
        this.notifiedAgain = false;
        await this.refresh();
      } while (this.notifiedAgain && this.unlisten.length);
    } finally {
      // Same turn as the last check: no notice falls between them.
      this.notifiedRead = false;
    }
  }
  async refresh() {
    const epoch = this.epoch;
    try {
      const result = parseDeskState(await this.client.call("world.desk.get"));
      if (!result) throw new Error("Invalid Desk state response");
      if (epoch === this.epoch && result.revision >= this.state.revision)
        this.set({ ...result, verified: true, error: null });
    } catch (error) {
      if (epoch === this.epoch)
        this.set({ ...this.state, verified: false, error: String(error) });
    }
  }
  async mutate(
    method: "world.desk.review" | "world.desk.open",
    identity: DeskIdentity,
    extra: Record<string, unknown> = {},
  ) {
    if (!this.state.verified) return false;
    const epoch = this.epoch;
    try {
      const result = parseDeskState(
        await this.client.call(method, { ...identity, ...extra }),
      );
      if (!result) throw new Error("Invalid Desk state response");
      if (epoch !== this.epoch) return false;
      if (result.revision >= this.state.revision)
        this.set({ ...result, verified: true, error: null });
      return true;
    } catch (error) {
      if (epoch === this.epoch)
        this.set({ ...this.state, error: String(error) });
      return false;
    }
  }
  private set(state: DeskStoreState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

export function useWorldDeskState(store: WorldDeskStore) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

let shared: WorldDeskStore | null = null;
let users = 0;

/**
 * The one reviewed record (the service's Desk state) every view reads, so
 * marking work reviewed in Needs you, Town or Desk clears it everywhere.
 */
export function sharedDeskStore() {
  // The Town scale scene keeps its own record: its hosts are synthetic.
  return (shared ??= new WorldDeskStore(
    townScaleRuntime()?.deskClient ?? bridge,
  ));
}

/** Keep the shared store observing while any view uses it. */
export function useSharedDeskStore(store = sharedDeskStore()) {
  useEffect(() => {
    if (store !== shared) {
      store.start();
      return () => store.stop();
    }
    if (users++ === 0) store.start();
    return () => {
      if (--users === 0) store.stop();
    };
  }, [store]);
  return store;
}
