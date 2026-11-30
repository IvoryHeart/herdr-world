// Legacy M1 data and checkout metadata (storage/core-topology.ts). Shared
// placement now comes from herdr-app (app-layout.ts), then working folders.

/**
 * Retained legacy import input. The read path ignores these tabs and labels;
 * app_migration acknowledges committed IDs and carries checkout/provenance
 * metadata. Shared membership and names come only from herdr-app. Legacy
 * records are retained without automatic trimming.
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
  /** Schema 2: acknowledged import and provenance only, never placement authority. */
  app_migration?: {
    schema: 2;
    terminals: string[];
    rooms: Record<string, string>;
    tabs: Record<string, string>;
    created_spaces: string[];
    created_tabs: string[];
  };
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

/** Qualified presentation references follow acknowledged shared app IDs. */
export type CoreLayoutRemap = {
  kind: "workspace" | "tab";
  from: string;
  to: string;
};
