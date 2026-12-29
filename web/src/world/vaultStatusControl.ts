import type { VaultStatus } from "../../../shared/worldVault";

/**
 * World's vault in this browser (openspec world-vault). The browser keeps no
 * copy of it: World publishes the status in `world.snapshot` (`vault`,
 * shared/worldVault.ts) and Settings › Integrations › Vault reads that one
 * value from the replica. Settings loads apart from the World views and does
 * not import the replica, so the World app hands over a reader
 * (world/worldCommands.ts `installVaultStatusControl`), as it does for the
 * network switch.
 */
type VaultStatusReader = {
  get(): VaultStatus | null;
  subscribe(listener: () => void): () => void;
};

let reader: VaultStatusReader | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/** The World app's reader; installed once per page. */
export function provideVaultStatus(next: VaultStatusReader) {
  if (reader) return;
  reader = next;
  next.subscribe(notify);
  notify();
}

/** What the Vault tab shows. */
export const vaultStatus = {
  /** The published status; null before World publishes one. */
  get: (): VaultStatus | null => reader?.get() ?? null,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
