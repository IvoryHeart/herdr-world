// Legacy M1 data and checkout metadata (storage/core-topology.ts). Shared
// placement now comes from herdr-app (app-layout.ts), then working folders.

/**
 * Retained legacy membership for the later migration stage. The read path
 * ignores these tabs, labels and app-space hints; only folder/checkout
 * resource metadata still contributes to folder rooms. Nothing is trimmed
 * or adopted into herdr-app by the read stage.
 */
type CoreTopologyTab = {
  id: string;
  /** The name it was started with (the launch's label). */
  label: string;
  terminals: string[];
};
/**
 * A linked Git worktree World created or opened as a room (P4): the
 * checkout is the room's folder, so its Files, hooks and new terminals use
 * it. `source` is the repository it was made from.
 */
export type CoreRoomCheckout = {
  path: string;
  source: string;
  branch?: string;
};
export type CoreTopologyRoom = {
  id: string;
  label: string;
  app_space?: string;
  checkout?: CoreRoomCheckout;
  /**
   * The folder a plain room was created in: its Files and new terminals
   * use it, as a Herdr workspace's working directory (#1006). A worktree
   * room's folder is its checkout instead.
   */
  folder?: string;
  tabs: CoreTopologyTab[];
};
export type CoreTopologyDocument = {
  core_id: string;
  revision: number;
  rooms: CoreTopologyRoom[];
};

export const CORE_TOPOLOGY_LIMITS = Object.freeze({
  rooms: 256,
  tabs: 4_096,
  terminals: 4_096,
  label: 100,
  bytes: 512 * 1024,
});

export type CoreTopologyPort = {
  get(coreId: string): CoreTopologyDocument;
  /**
   * Applies `change` to the latest committed document of `coreId`, one
   * change per core at a time. `change` returns null to write nothing.
   */
  update(
    coreId: string,
    change: (current: CoreTopologyDocument) => CoreTopologyDocument | null,
  ): Promise<CoreTopologyDocument>;
  close(): void;
};
