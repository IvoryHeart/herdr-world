import { clock } from "./clock";
import { pingParams } from "./latePing";

const HEARTBEAT_INTERVAL_MS = 10000;
/** A ping unanswered this long marks World busy; the socket stays. */
export const HEARTBEAT_TIMEOUT_MS = 6000;
/**
 * A ping unanswered on a silent socket this long (two probe intervals) is
 * a dead link. A stall of the service (6–10 s while it reads a large
 * transcript) is only busy: dropping every tab's socket then reloads
 * everything on a service that is already behind (#1669).
 */
export const HEARTBEAT_GRACE_MS = 2 * HEARTBEAT_INTERVAL_MS;
/**
 * When the service drops every page's socket at once (a restart), each page
 * reconnects after 1.5 s plus its own share of 2 s, so the tabs' catch-up
 * reads (World, Desk, Chat) reach the service spread out, not together.
 */
/** @internal The longest reconnect delay; tests wait it out. */
export const RECONNECT_DELAY_MAX_MS = 3500;
export const RECONNECT_DELAY_MS =
  1500 + Math.floor(Math.random() * (RECONNECT_DELAY_MAX_MS - 1500));

/** What the heartbeat needs from the bridge's current socket. */
export type HeartbeatLink = {
  connected(): boolean;
  /** When the socket last delivered anything, on the `now` scale. */
  lastInboundAt(): number;
  now(): number;
  /** `params` carry only the `?latePing` testing switch (latePing.ts). */
  ping(timeoutMs: number, params: Record<string, unknown>): Promise<unknown>;
  forceReconnect(reason: string): void;
};

/**
 * The bridge's liveness probe: one ping at a time. Late on an open socket
 * means World is busy (the page keeps its socket, pending reads and what it
 * shows); only a socket silent for the whole deadline is reconnected.
 */
export class BridgeHeartbeat {
  private inFlight = false;
  private timer: number | undefined;
  private busyValue = false;
  private readonly busyHandlers = new Set<(busy: boolean) => void>();

  constructor(
    private readonly link: HeartbeatLink,
    private readonly lateMs = HEARTBEAT_TIMEOUT_MS,
    private readonly deadMs = HEARTBEAT_GRACE_MS,
  ) {}

  get busy() {
    return this.busyValue;
  }

  onBusy(cb: (busy: boolean) => void): () => void {
    this.busyHandlers.add(cb);
    return () => this.busyHandlers.delete(cb);
  }

  setBusy(busy: boolean) {
    if (this.busyValue === busy) return;
    this.busyValue = busy;
    this.busyHandlers.forEach((h) => h(busy));
  }

  /** Runs `tick` every probe interval until `stop`. */
  start(tick: () => void) {
    clock.clearInterval(this.timer);
    this.timer = clock.setInterval(tick, HEARTBEAT_INTERVAL_MS);
  }

  /** The socket went away: a ping still waiting no longer blocks the next. */
  stop() {
    clock.clearInterval(this.timer);
    this.timer = undefined;
    this.inFlight = false;
  }

  /**
   * Pings once. The scheduled probe waits the long grace; a resume probe
   * (`quick`) keeps the short deadline, as after a freeze a silent socket
   * is likelier dead than World busy.
   */
  probe(quick = false) {
    if (this.inFlight) return;
    this.inFlight = true;
    const { link } = this;
    const sentAt = link.now();
    const late = clock.setTimeout(() => {
      if (link.connected() && link.lastInboundAt() <= sentAt)
        this.setBusy(true);
    }, this.lateMs);
    link.ping(quick ? this.lateMs : this.deadMs, pingParams()).then(
      () => {
        clock.clearTimeout(late);
        this.inFlight = false;
        this.setBusy(false);
      },
      () => {
        clock.clearTimeout(late);
        this.inFlight = false;
        // A slow link that still delivers is alive: the ping's reply waits
        // behind what the service sent before it (snapshots and frames
        // during an agent move). Closing it then drops the replies still on
        // their way, so only a socket silent for the whole wait is dead.
        if (link.lastInboundAt() > sentAt) {
          this.setBusy(false);
          return;
        }
        // A rejected ping can also arrive because the socket was already
        // torn down (rejectPending during handleDisconnect). Only a live
        // connection may be force-reconnected; otherwise the extra
        // handleDisconnect would advance the client generation a second
        // time without a status transition, silently desyncing every
        // generation-scoped client captured at the first transition.
        if (link.connected()) link.forceReconnect("bridge heartbeat timed out");
      },
    );
  }
}
