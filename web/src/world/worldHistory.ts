import { useEffect, useSyncExternalStore } from "react";
import type {
  HistoryClearDays,
  HistoryPage,
} from "../../../shared/worldHistory";
import type { AsksClient } from "./worldAsks";

/**
 * The History panel's reader (world-one-object 13.2): the entries
 * `herdr-world history` prints, read from World while the panel is open and
 * read again whenever World's history changes. Undo and clear go to World;
 * the page keeps no history of its own.
 */

export type HistoryClient = AsksClient;

export type HistoryState = {
  page: HistoryPage | null;
  /** Why the last read, undo or clear failed. */
  error: string | null;
  /** The entry whose undo is on its way. */
  undoing: string | null;
};

const EMPTY: HistoryState = { page: null, error: null, undoing: null };

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export class WorldHistoryStore {
  private state: HistoryState = EMPTY;
  private listeners = new Set<() => void>();
  private unlisten: (() => void)[] = [];
  private users = 0;
  /** Only the newest read lands: an older reply is dropped. */
  private sequence = 0;

  constructor(private readonly client: HistoryClient) {}

  get = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  start() {
    this.users += 1;
    if (this.unlisten.length) return;
    this.unlisten = [
      this.client.onControl((control) => {
        if (control.type === "world_ledger_changed") void this.refresh();
      }),
      this.client.onStatus((status) => {
        if (status === "connected") void this.refresh();
      }),
    ];
    void this.refresh();
  }

  stop() {
    this.users = Math.max(0, this.users - 1);
    if (this.users) return;
    this.sequence++;
    for (const off of this.unlisten) off();
    this.unlisten = [];
  }

  async refresh() {
    await this.land(() => this.client.call("world.history.get"));
  }

  /** Undo one entry through World; resolves with World's refusal, or null. */
  async undo(id: string) {
    this.set({ undoing: id, error: null });
    const error = await this.land(() =>
      this.client.call("world.history.undo", { id }),
    );
    this.set({ undoing: null });
    return error;
  }

  /** Clear what is older than `days` days (0: everything settled). */
  async clear(days: HistoryClearDays) {
    this.set({ error: null });
    return this.land(() =>
      this.client.call("world.history.clear", { older_than_days: days }),
    );
  }

  private async land(read: () => Promise<unknown>) {
    const current = ++this.sequence;
    try {
      const page = (await read()) as HistoryPage;
      if (current === this.sequence) this.set({ page, error: null });
      return null;
    } catch (error) {
      if (current === this.sequence) this.set({ error: message(error) });
      return message(error);
    }
  }

  private set(next: Partial<HistoryState>) {
    this.state = { ...this.state, ...next };
    for (const listener of this.listeners) listener();
  }
}

/** The panel's view of World's history while it is shown. */
export function useWorldHistory(store: WorldHistoryStore) {
  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
