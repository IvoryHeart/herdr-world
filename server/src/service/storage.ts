import type { ProfileStorePort } from "../agent/profile-store";
import type { DataPaths } from "../config/data-paths";
import {
  createGuiSettingsStore,
  type GuiSettingsStore,
} from "../config/gui-settings";
import { ConnectionProfileStore } from "../connections/profiles";
import type { BoardStorePort } from "../world/board-store";
import type { LedgerStore } from "../world/world-ledger";
import { openShareWorldId, type ShareWorldId } from "../share/world-id";
import { openWorldLedger } from "../storage/world-storage";
import { isLiveGrant } from "../storage/share-store";
import type { AttentionOutbox } from "../storage/world-protocol";
import type { EffectStore } from "../effects/types";
import { join } from "node:path";
import type { Clock, Scheduler } from "./ports";

/**
 * World-owned state, by family. Secrets, the instance lock and Ranger's
 * folder stay plain files under DataPaths, outside this port.
 */
export type WorldStorage = {
  terminalMarks: import("../storage/terminal-marks").TerminalMarksPort;
  runtimeStatus: import("../storage/runtime-status").RuntimeStatusPort;
  /** World's layout of each herdr-core (M1); absent in older test doubles. */
  coreTopology?: import("../storage/core-topology").CoreTopologyPort;
  /** World's shares and grants; absent in older test doubles. */
  shares?: import("../storage/share-store").SharesPort;
  /** Who this World is in its shares; absent in older test doubles. */
  shareWorld?: ShareWorldId;
  /** Finished agents' resident records; absent in older test doubles. */
  apartments?: import("../storage/apartments-port").ApartmentsPort;
  /** World's agent records; absent in older test doubles. */
  agents?: import("../storage/agent-store").AgentsPort;
  bindings: import("../storage/world-bindings").WorldBindings;
  ids: import("../storage/world-ids").WorldIds;
  settings: GuiSettingsStore;
  connections: ConnectionProfileStore;
  /** Committed cache; the worker imports before the listener binds. */
  board(): BoardStorePort;
  /** Committed reads; SQLite is opened before the listener can bind. */
  ledger(): LedgerStore;
  attention(): AttentionOutbox;
  effects(): EffectStore;
  failed?: Promise<Error>;
  incarnation?: string;
  /** Committed profile cache; SQLite import finishes before the listener binds. */
  profiles(): ProfileStorePort;
  /**
   * Called last in stop: every family refuses later writes, unopened lazy
   * families stay closed, and queued writes settle.
   */
  close(): Promise<void>;
};

export type OpenStorage = (
  paths: DataPaths,
  ports: { clock: Clock; scheduler: Scheduler },
) => Promise<WorldStorage>;

/** Private JSON configuration and worker-owned SQLite domain families. */
export const openStorage: OpenStorage = async (paths, { clock, scheduler }) => {
  const connections = new ConnectionProfileStore({ path: paths.connections });
  let board: BoardStorePort | null = null;
  const world = await openWorldLedger(
    {
      database: join(paths.root, "world.sqlite"),
      ledger: paths.ledger,
      profiles: paths.agentProfiles,
      settings: paths.settings,
      board: paths.board,
    },
    { clock, scheduler },
  );
  const settings = createGuiSettingsStore(paths.settings, {
    runtimeStatusMigrated: true,
  });
  const shareWorld = await openShareWorldId(settings, () =>
    world.shares.list().some(isLiveGrant),
  );
  let profiles: ProfileStorePort | null = null;
  let closed = false;
  // Even construction can rename an unreadable JSON file: fence before it.
  const open = <T>(store: T | null, create: () => T): T => {
    if (store) return store;
    if (closed) throw new Error("World storage is closed");
    return create();
  };
  return {
    terminalMarks: world.terminalMarks,
    runtimeStatus: world.runtimeStatus,
    coreTopology: world.coreTopology,
    shares: world.shares,
    shareWorld,
    apartments: world.apartments,
    agents: world.agents,
    ids: world.ids,
    bindings: world.bindings,
    settings,
    connections,
    board: () => (board = open(board, () => world.board)),
    // Eager committed cache only: this accessor never opens/imports/migrates.
    ledger: () => world.ledger,
    attention: () => world.outbox,
    effects: () => world.effects,
    failed: world.failed,
    incarnation: world.incarnation,
    profiles: () => (profiles = open(profiles, () => world.profiles)),
    async close() {
      closed = true;
      board?.close();
      profiles?.close();
      // Fence every family now, including a write from a late request body.
      const worldClosing = world.close();
      try {
        await Promise.all([settings.close(), connections.close()]);
      } finally {
        await worldClosing;
      }
    },
  };
};
