import { useEffect, useSyncExternalStore } from "react";
import { bridge, type BridgeControlMsg, type ConnectionStatus } from "../api";
import { townScaleRuntime } from "./scale/sceneRuntime";

/**
 * Questions agents ask the owner with `herdr-world ask` (the service's World
 * ledger, server/src/world/world-ledger.ts). Town's attention list shows the
 * open ones, fetched alone (`world.asks.get`) only when a change notice
 * carries a newer revision, and the owner's answer goes back through
 * `world.ask.answer`, or a dismissal without one through `world.ask.dismiss`.
 */

export type WorldAsk = {
  id: string;
  at: number;
  actor: {
    label: string;
    verified: boolean;
    connection_id?: string;
    pane_id?: string;
    tab_id?: string;
    terminal_id?: string;
    connection_generation?: number;
    workspace_id?: string;
    agent_session_id?: string;
    agent_session_fingerprint?: string;
    agent?: string;
    /** Herdr's name for the asking agent when it asked. */
    name?: string;
  };
  question: string;
  options: string[];
  owner_only: boolean;
  delivery?: {
    notification?: {
      state:
        | "pending"
        | "dispatching"
        | "delivered"
        | "uncertain"
        | "refused"
        | "cancelled";
      reason?: string;
    };
  };
  withdrawn?: { at: number };
  answer?: { text: string; at: number; by: string; occurrence?: string };
  dismissed?: { at: number; by: string };
  /**
   * Another World instance on the same runtime holds this question (#1152):
   * answering here closes it there. `url` is null when that World's address
   * is unknown.
   */
  home?: {
    name: string;
    url: string | null;
    port?: number;
    tls?: boolean;
    /** That World listens on every interface, so this page's host reaches it. */
    any?: boolean;
  };
  /** Only the alert reached this World: the question is answered in `home`. */
  alert_only?: true;
};

/**
 * A link to the World that holds a question: by this page's own host when
 * that World listens on every interface (a phone reaches it too), else its
 * loopback address.
 */
export function askHomeHref(
  home: NonNullable<WorldAsk["home"]>,
  location: Pick<Location, "hostname"> = window.location,
) {
  if (home.any && home.port) {
    // Browsers already bracket an IPv6 hostname ("[::1]"); bracket a bare one.
    const host =
      location.hostname.includes(":") && !location.hostname.startsWith("[")
        ? `[${location.hostname}]`
        : location.hostname;
    return `${home.tls ? "https" : "http"}://${host}:${home.port}/`;
  }
  return home.url;
}

/**
 * Who asked, without World's places: Herdr's agent name, else how the
 * service identified the caller, else the pane it claimed. Surfaces add
 * the unverified mark themselves.
 */
export function askerName(ask: WorldAsk) {
  const actor = ask.actor;
  return (
    actor.name ??
    (actor.verified ? actor.label : (actor.pane_id ?? actor.label))
  );
}

/** An answered, dismissed or withdrawn question is closed. */
/**
 * Why an owner alert may not have reached the owner; the question is saved.
 * Needs you and Town show it under the question (#1156: a refused alert
 * says plainly that the owner was not alerted).
 */
export function askDeliveryMessage(ask: WorldAsk) {
  const notification = ask.delivery?.notification;
  return notification?.state === "uncertain"
    ? "Owner alert delivery is uncertain. World will retry; your question is saved."
    : notification?.state === "refused"
      ? "World did not alert you about this question."
      : notification?.state === "pending" && notification.reason
        ? "Owner alert is waiting to retry. Your question is saved."
        : null;
}

export const askClosed = (ask: WorldAsk) =>
  Boolean(ask.answer || ask.dismissed || ask.withdrawn);

/** Open questions and attention evidence at a service query revision. */
type OpenAsks = { revision: number; asks: WorldAsk[] };

export type AsksClient = {
  call(method: string, params?: Record<string, unknown>): Promise<unknown>;
  onControl(callback: (control: BridgeControlMsg) => void): () => void;
  onStatus(callback: (status: ConnectionStatus) => void): () => void;
};

const NONE: readonly WorldAsk[] = [];

export class WorldAsksStore {
  private revision = -1;
  private open: readonly WorldAsk[] = NONE;
  private listeners = new Set<() => void>();
  private unlisten: (() => void)[] = [];
  private users = 0;
  private epoch = 0;
  private initialized = false;
  private seen = new Set<string>();

  constructor(
    private readonly client: AsksClient,
    private readonly announce: (ask: WorldAsk) => void = () => {},
  ) {}

  get = () => this.open;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  start() {
    this.users += 1;
    if (this.unlisten.length) return;
    this.unlisten = [
      this.client.onControl((control) => {
        // Most ledger changes are Board moves and results: fetch only
        // when a question was asked or answered.
        if (
          control.type === "world_ledger_changed" &&
          control.asks === true &&
          (control.revision ?? 0) > this.revision
        )
          void this.refresh();
      }),
      this.client.onStatus((status) => {
        // A restarted service may count revisions from the start again.
        if (status === "disconnected") {
          this.epoch++;
          this.open = NONE;
          for (const listener of this.listeners) listener();
        }
        if (status === "connected") {
          this.epoch++;
          this.revision = -1;
          void this.refresh();
        }
      }),
    ];
    void this.refresh();
  }

  stop() {
    this.users = Math.max(0, this.users - 1);
    if (this.users) return;
    this.epoch++;
    for (const off of this.unlisten) off();
    this.unlisten = [];
  }

  private take(asks: unknown) {
    const next = asks as OpenAsks | null;
    if (!next || !Array.isArray(next.asks) || next.revision < this.revision)
      return;
    this.revision = next.revision;
    this.open = next.asks.filter((ask) => !askClosed(ask));
    const newlyAsked = this.initialized
      ? this.open.filter((ask) => !this.seen.has(ask.id))
      : [];
    for (const ask of this.open) this.seen.add(ask.id);
    const live = new Set(this.open.map((ask) => ask.id));
    for (const id of this.seen) {
      if (this.seen.size <= 1000) break;
      if (!live.has(id)) this.seen.delete(id);
    }
    this.initialized = true;
    for (const ask of newlyAsked) this.announce(ask);
    for (const listener of this.listeners) listener();
  }

  async refresh() {
    const epoch = this.epoch;
    try {
      const result = await this.client.call("world.asks.get");
      if (epoch === this.epoch) this.take(result);
    } catch {
      // Questions come back with the next change or reconnect.
    }
  }

  /** Answer as the owner; resolves to an error message, or null. */
  answer(id: string, text: string): Promise<string | null> {
    return this.close("world.ask.answer", { id, answer: text });
  }

  /** Close a question as the owner without answering it. */
  dismiss(id: string): Promise<string | null> {
    return this.close("world.ask.dismiss", { id });
  }

  /** One owner action closes the verified terminal's backlog across restarts. */
  dismissAsker(id: string): Promise<string | null> {
    return this.close("world.ask.dismiss", { id, all_from_asker: true });
  }

  private async close(method: string, params: Record<string, unknown>) {
    const epoch = this.epoch;
    try {
      const result = await this.client.call(method, params);
      if (epoch === this.epoch) this.take(result);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
}

let shared: WorldAsksStore | null = null;
let announceSharedAsk: (ask: WorldAsk) => void = () => {};
/** The application supplies notification policy; this read model stays independent. */
export function sharedAsksStore(announce?: (ask: WorldAsk) => void) {
  if (announce) announceSharedAsk = announce;
  // A preview scene answers its own questions (scale/sceneRuntime.ts).
  shared ??= new WorldAsksStore(
    townScaleRuntime()?.asksClient ?? bridge,
    (ask) => announceSharedAsk(ask),
  );
  return shared;
}

/** Open questions for the owner, oldest first, while the caller is shown. */
export function useWorldAsks(store: WorldAsksStore = sharedAsksStore()) {
  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
