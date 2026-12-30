import type { PublishedNetworkAccess } from "../../../shared/networkAccess";

/**
 * "Let devices on my network connect" in this browser (world-easy-sign-in).
 * The browser keeps no copy of it: World publishes the switch in
 * `world.snapshot` (`network_access`, shared/networkAccess.ts) and every view
 * reads that one value from the replica. A change is a World command
 * (`world.command`, entity `setting`), which World records in its change
 * history; the switch follows once World publishes it.
 *
 * Settings loads apart from the World views and does not import the replica,
 * so the World app hands over a reader and its command
 * (world/worldCommands.ts `installNetworkAccessControl`), as it does for
 * "Group runtimes".
 */
type NetworkAccessControl = {
  get(): PublishedNetworkAccess | null;
  /** Whether this page still reaches World (its bridge is connected). */
  connected(): boolean;
  /** Called when the published switch or the connection changes. */
  subscribe(listener: () => void): () => void;
  /** Resolves with why World did not store it, or null once it did. */
  set(on: boolean): Promise<string | null>;
};

let control: NetworkAccessControl | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/** The World app's reader and command; installed once per page. */
export function provideNetworkAccessControl(next: NetworkAccessControl) {
  if (control) return;
  control = next;
  next.subscribe(notify);
  notify();
}

/** What the switch shows and does. */
export const networkAccessControl = {
  /** The published switch; null before World publishes one. */
  get: (): PublishedNetworkAccess | null => control?.get() ?? null,
  connected: (): boolean => control?.connected() ?? false,
  set: (on: boolean): Promise<string | null> =>
    control?.set(on) ?? Promise.resolve("World is not connected yet."),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
