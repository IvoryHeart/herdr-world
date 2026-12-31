import { settlingMessage } from "../world/move-settle";
import { moveCore } from "../herdr-core/town-move";
import { followCoreDeskMove } from "../world/agent-move-sides";
import type { CoreRpcServices } from "../rpc/core";
import { createMoveQueue } from "../world/desk-move";
/**
 * Desk and agent-pane moves through World (openspec world-one-object 9.1):
 * the `placement` field of a `world.command`. A desk's place is its room, an
 * agent pane's its tab. The command is recorded in World's history before
 * the first step; the move's several pane moves then run on the entity's own
 * connection and runtime generation, one move per host at a time, with
 * rollback (desk-move.ts), and Board's facts follow it (town-move.ts). Every
 * view follows the command's published state, and the first read after the
 * move settles it with where the desk or pane is.
 *
 * herdr-core desks use their existing versioned app-layout move on this path.
 */

import type { ConnectionManager } from "../connections/manager";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import type { ObservedSnapshots } from "../rpc/context";
import type { BoardStorePort } from "../world/board-store";
import {
  WorldCommandRefused,
  type PlacedEntity,
  type PlacementSent,
  type WorldCommandInput,
} from "../world/commands";
import type { MoveSettle } from "../world/move-settle";
import { executeTownMove } from "../world/town-move";

const RECONNECTED = "The host reconnected; look again and retry.";
const UNSEEN =
  "The host reconnected or has not been seen yet; look again and retry.";

export type WorldMovePorts = {
  /** The service's per-host move queues, shared with group and agent moves. */
  queues: Map<string, ReturnType<typeof createMoveQueue>>;
  /** A moved desk refuses a runtime move until it settles (move-settle.ts). */
  settle?: MoveSettle;
  board(): Pick<
    BoardStorePort,
    | "get"
    | "patch"
    | "patchIf"
    | "captureColorChanges"
    | "captureAppearanceChanges"
  >;
};

export function createWorldMoves(deps: {
  connectionManager: ConnectionManager<LegacyConnectionRuntime>;
  snapshots: Pick<ObservedSnapshots, "topology">;
  moves?: WorldMovePorts;
  core?(): CoreRpcServices | undefined;
  publishBoard(revision: number): void;
  log(message: string): void;
}) {
  /** Where World shows the desk (its room) or agent pane (its tab) now. */
  function placed(entity: PlacedEntity) {
    const topology = deps.snapshots.topology(
      entity.connection_id,
      entity.generation,
    );
    if (!topology) return new WorldCommandRefused(UNSEEN);
    const row =
      entity.kind === "tab"
        ? topology.tabs.find((tab) => tab.tab_id === entity.tab_id)
        : topology.panes.find((pane) => pane.pane_id === entity.pane_id);
    const place = entity.kind === "tab" ? row?.workspace_id : row?.tab_id;
    return typeof place === "string" ? place : undefined;
  }

  async function send(command: WorldCommandInput): Promise<PlacementSent> {
    const entity = command.entity as PlacedEntity;
    const { connection_id: id, generation } = entity;
    const moves = deps.moves;
    const core = deps.core?.();
    if (
      !deps.connectionManager.has(id) &&
      core?.manager.has(id) &&
      moves &&
      entity.kind === "tab"
    ) {
      const lease = core.manager.readyRuntimeLease(id);
      if (!lease || lease.generation !== generation || !lease.isCurrent())
        throw new WorldCommandRefused(RECONNECTED);
      let queue = moves.queues.get(id);
      if (!queue) {
        queue = createMoveQueue();
        moves.queues.set(id, queue);
      }
      return queue(async () => {
        if (!lease.isCurrent()) throw new WorldCommandRefused(RECONNECTED);
        const waiting =
          moves.settle?.wait({ connection_id: id, tab_id: entity.tab_id }) ?? 0;
        if (waiting)
          throw new WorldCommandRefused(settlingMessage("This desk", waiting));
        const [{ workspaces = [] }, { panes = [] }] = await Promise.all([
          lease.runtime.operations.listWorkspaces(),
          lease.runtime.operations.listTerminals(),
        ]);
        const result = await moveCore(lease, {
          kind: "desk",
          tab_id: entity.tab_id,
          workspace_id: command.value,
          expected_source_workspace_id: command.expected,
          allow_close_room: command.options?.allow_close_room === true,
        });
        if (result.status === "refused")
          throw new WorldCommandRefused(result.message, { ...result });
        if (result.status === "moved") {
          moves.settle?.mark({ connection_id: id, tab_id: result.tab_id });
          await followCoreDeskMove(
            { board: moves.board, publishBoardChanged: deps.publishBoard },
            { connection_id: id, generation, tab_id: entity.tab_id },
            {
              workspaces: workspaces.map((w) => String(w.workspace_id)),
              panes,
            },
            result,
            (
              await lease.runtime.operations
                .listWorkspaces()
                .catch(() => ({ workspaces }))
            ).workspaces?.map((w) => String(w.workspace_id)) ?? [],
          ).catch((error) => deps.log(`Board did not follow a move: ${error}`));
          return { result: { ...result }, observe: result.tab_id };
        }
        return {
          result: { ...result },
          observe: entity.tab_id,
          failed: result.message,
        };
      });
    }
    if (!deps.connectionManager.has(id) || !moves) {
      const message = "This host moves its desks through its own runtime.";
      throw new WorldCommandRefused(message, {
        status: "refused",
        reason: "other_host",
        message,
      });
    }
    const lease = deps.connectionManager.readyRuntimeLease(id);
    if (!lease || lease.generation !== generation || !lease.isCurrent())
      throw new WorldCommandRefused(RECONNECTED, {
        status: "refused",
        reason: "stale",
        message: RECONNECTED,
      });
    const options = command.options ?? {};
    const board = moves.board;
    const result = await executeTownMove(
      {
        connectionId: id,
        generation,
        call: (method, params) =>
          lease.runtime.tui.call(method, params, 15_000),
        isCurrent: () => lease.isCurrent(),
        queues: moves.queues,
        board: {
          get: () => board().get(),
          patch: (ops) => board().patch(ops),
          patchIf: (revision, ops) => board().patchIf(revision, ops),
          captureColorChanges: () => board().captureColorChanges(),
          captureAppearanceChanges: () => board().captureAppearanceChanges(),
        },
        publishBoard: deps.publishBoard,
        onFollowError: (error) =>
          deps.log(`Board strings did not follow a move: ${error}`),
      },
      entity.kind === "tab"
        ? {
            kind: "desk",
            tab_id: entity.tab_id,
            // The runtime refuses a desk that left the room the view showed.
            expected_source_workspace_id: command.expected,
            workspace_id: command.value,
            allow_close_room: options.allow_close_room === true,
            inherited_color: options.inherited_color === true,
          }
        : {
            kind: "pane",
            pane_id: entity.pane_id,
            expected_source_tab_id: command.expected,
            tab_id: command.value,
            allow_close_room: options.allow_close_room === true,
          },
    );
    const outcome = result as unknown as Record<string, unknown>;
    if (result.status === "refused")
      throw new WorldCommandRefused(result.message, outcome);
    if (result.status === "moved") {
      // A desk that just moved refuses another move until it settles.
      moves.settle?.mark({ connection_id: id, tab_id: result.tab_id });
      return {
        result: outcome,
        observe:
          entity.kind === "tab"
            ? result.tab_id
            : (result.panes.find((pane) => pane.previous === entity.pane_id)
                ?.current ?? entity.pane_id),
      };
    }
    return {
      result: outcome,
      observe: entity.kind === "tab" ? entity.tab_id : entity.pane_id,
      failed: result.message,
    };
  }

  return { placed, send };
}
