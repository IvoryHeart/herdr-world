import { ConnectionManager } from "../../connections/manager";
import type { LegacyConnectionRuntime } from "../../connections/runtime";
import { createWorldMoves } from "../../service/world-moves";
import type { BoardStore } from "../../world/board-store";
import { WorldCommands } from "../../world/commands";
import type { coreWorld } from "./core-world";

/** Real command/adapter composition over an isolated synthetic core. */
export async function corePlacementFixture(
  core: Awaited<ReturnType<typeof coreWorld>>,
  board: BoardStore,
) {
  const rows = await core.rows();
  const tui = new ConnectionManager<LegacyConnectionRuntime>("tui");
  const placement = createWorldMoves({
    connectionManager: tui,
    core: () =>
      ({ manager: core.core.manager, topology: core.topology }) as never,
    snapshots: {
      topology: () => ({
        rooms: rows.workspaces,
        tabs: rows.tabs,
        panes: rows.panes,
      }),
    } as never,
    moves: { queues: new Map(), board: () => board },
    publishBoard() {},
    log() {},
  });
  const history: string[] = [];
  const commands = new WorldCommands({
    now: () => 1,
    runtime: (id) => (core.core.manager.has(id) ? "herdr-core" : null),
    rooms: () => rows.workspaces,
    placed: placement.placed,
    send: placement.send,
    acknowledged: () => 1,
    publish() {},
    record: async (command) => {
      history.push(command.state);
    },
    after: () => () => {},
  });
  return { commands, history, tui };
}
