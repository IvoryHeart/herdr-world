import { deviceAddresses, isAnyHost } from "../config/server-config";
import type { PublishedNetworkAccess } from "../../../shared/networkAccess";

type Stoppable = { stop(closeActiveConnections?: boolean): unknown };

/**
 * "Let devices on my network connect" for a World started by hand: it
 * listens on 127.0.0.1 only, and turning network access on adds one
 * listener per network address of this computer on the same port. Off
 * stops them at once, with their open connections.
 */
export function createNetworkListeners<Listener extends Stoppable>(deps: {
  /** Only a World started by hand, without a host, offers the switch. */
  offered: boolean;
  open(address: string): Listener;
  addresses?: () => string[];
  log(message: string): void;
}) {
  const listening = new Map<string, Listener>();
  const addresses = deps.addresses ?? deviceAddresses;

  function close() {
    for (const [address, listener] of listening) {
      listening.delete(address);
      try {
        listener.stop(true);
      } catch (error) {
        deps.log(`network listener ${address} did not stop: ${error}`);
      }
    }
  }

  return {
    offered: deps.offered,
    /** The network addresses World listens on through this switch now. */
    addresses: () => [...listening.keys()],
    /**
     * Listen on this computer's network addresses (on) or stop (off). An
     * address that can't be bound is skipped; returns those listening.
     */
    set(on: boolean): string[] {
      if (!deps.offered || !on) {
        close();
        return [];
      }
      const wanted = new Set(addresses());
      for (const [address, listener] of listening)
        if (!wanted.has(address)) {
          listening.delete(address);
          listener.stop(true);
        }
      for (const address of wanted) {
        if (listening.has(address)) continue;
        try {
          listening.set(address, deps.open(address));
        } catch (error) {
          deps.log(`network listener ${address} not started: ${error}`);
        }
      }
      return [...listening.keys()];
    },
    stop: close,
  };
}

export type NetworkListeners = ReturnType<typeof createNetworkListeners>;

/**
 * Whether a configuration may offer the switch: listening on this computer
 * only, by default rather than by an explicit host.
 */
export function offersNetworkSwitch(config: {
  host: string;
  hostConfigured?: boolean;
}): boolean {
  if (config.hostConfigured || isAnyHost(config.host)) return false;
  return config.host === "127.0.0.1" || config.host === "localhost";
}

/**
 * The switch as a World setting (shared/networkAccess.ts): World publishes
 * `published()` in `world.snapshot`, and its setting command reads the
 * stored switch and writes it here, which also opens or closes the
 * listeners. Without the switch, `on` says whether the service settings let
 * other devices reach World, and a write is refused.
 */
export function createNetworkAccess(deps: {
  config: { host: string; hostConfigured?: boolean };
  signIns: { network(): boolean; setNetwork(on: boolean): void };
  /** The listeners once the main listener has made them. */
  listeners(): Pick<NetworkListeners, "set"> | null;
}) {
  const offered = offersNetworkSwitch(deps.config);
  return {
    published(): PublishedNetworkAccess {
      return {
        offered,
        on: offered ? deps.signIns.network() : isAnyHost(deps.config.host),
      };
    },
    read: () => deps.signIns.network(),
    write(on: boolean): { before: boolean; value: boolean } {
      if (!offered)
        throw new Error("World's service settings decide network access.");
      const before = deps.signIns.network();
      deps.signIns.setNetwork(on);
      deps.listeners()?.set(on);
      return { before, value: deps.signIns.network() };
    },
  };
}
