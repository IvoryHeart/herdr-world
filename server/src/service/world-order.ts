/**
 * Room and tab order through World (openspec world-one-object 9.2): the
 * `order` field of a `world.command`. A host's value is the order of its
 * rooms, a room's the order of its tabs, each a whole order
 * (shared/worldOrder.ts). World checks the order the view showed against
 * the one it publishes, records the command, then reads the runtime's order
 * again on the entity's own connection and generation, refuses when it is
 * not the order the view showed, and moves what has to move there, one
 * order change per host at a time. Board's room steps ask for the rooms'
 * Town spots to follow the new order; World moves them in its Board store.
 * The first read after the moves settles the command with the order it
 * shows.
 *
 * herdr-core keeps no room or desk order of its own (its desks follow their
 * pins), so World refuses an order there.
 */

import type { ConnectionManager } from "../connections/manager";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import type { ObservedSnapshots } from "../rpc/context";
import type { BoardDocument, BoardOp } from "../world/board-types";
import {
  WorldCommandRefused,
  type OrderedEntity,
  type WorldCommandInput,
} from "../world/commands";
import {
  decodeOrder,
  encodeOrder,
  followedSpots,
  orderMoves,
  roomOrder,
  tabOrder,
} from "../../../shared/worldOrder";

const RECONNECTED = "The host reconnected; look again and retry.";
const UNSEEN =
  "The host reconnected or has not been seen yet; look again and retry.";
const CORE =
  "herdr-core keeps no room or desk order; pin desks to arrange them in Town.";
const TAB_MOVE_UNSUPPORTED =
  "This host's Herdr cannot reorder tabs. Herdr 0.7.2 or later can.";

export function createWorldOrder(deps: {
  connectionManager: ConnectionManager<LegacyConnectionRuntime>;
  snapshots: Pick<ObservedSnapshots, "topology">;
  board(): {
    get(): BoardDocument;
    patch(ops: BoardOp[]): BoardDocument | Promise<BoardDocument>;
  };
  publishBoard(revision: number): void;
}) {
  /** One order change per host at a time: each reads the order the last left. */
  const queues = new Map<string, Promise<unknown>>();

  /** The order World publishes now. */
  function ordered(entity: OrderedEntity) {
    const topology = deps.snapshots.topology(
      entity.connection_id,
      entity.generation,
    );
    if (!topology) return new WorldCommandRefused(UNSEEN);
    if (entity.kind === "host") return encodeOrder(roomOrder(topology.rooms));
    if (!topology.rooms.some((room) => room.workspace_id === entity.room_id))
      return undefined;
    return encodeOrder(tabOrder(topology.tabs, entity.room_id));
  }

  async function move(command: WorldCommandInput) {
    const entity = command.entity as OrderedEntity;
    const { connection_id: id, generation } = entity;
    if (!deps.connectionManager.has(id)) throw new WorldCommandRefused(CORE);
    const lease = deps.connectionManager.readyRuntimeLease(id);
    if (!lease || lease.generation !== generation || !lease.isCurrent())
      throw new WorldCommandRefused(RECONNECTED);
    const call = (method: string, params: Record<string, unknown>) =>
      lease.runtime.tui.call(method, params, 10_000);
    const target = decodeOrder(command.value)!;
    const noun = entity.kind === "host" ? "host's rooms" : "room's desks";
    // Herdr's order now; a failed read moved nothing, so World refuses.
    const listed = (await call(
      entity.kind === "host" ? "workspace.list" : "tab.list",
      {},
    ).catch((error: unknown) => {
      const message = `Herdr did not list the ${noun}: ${error instanceof Error ? error.message : String(error)}`;
      throw new WorldCommandRefused(message, {
        status: "refused",
        reason: "unavailable",
        message,
      });
    })) as
      | {
          workspaces?: Record<string, unknown>[];
          tabs?: Record<string, unknown>[];
          tab_move_supported?: boolean;
        }
      | undefined;
    if (entity.kind === "room" && listed?.tab_move_supported === false)
      throw new WorldCommandRefused(TAB_MOVE_UNSUPPORTED);
    const current =
      entity.kind === "host"
        ? roomOrder(listed?.workspaces ?? [])
        : tabOrder(listed?.tabs ?? [], entity.room_id);
    if (!lease.isCurrent()) throw new WorldCommandRefused(RECONNECTED);
    if (encodeOrder(current) !== command.expected)
      throw new WorldCommandRefused(
        `The ${noun} changed since you looked; look again and retry.`,
      );
    const moves = orderMoves(current, target)!;
    for (const step of moves)
      await call(
        entity.kind === "host" ? "workspace.move" : "tab.move",
        entity.kind === "host"
          ? { workspace_id: step.id, insert_index: step.insert_index }
          : { tab_id: step.id, insert_index: step.insert_index },
      );
    if (entity.kind === "host" && command.options?.spots_follow)
      await followSpots(id, current, target);
  }

  /** Town spots follow the host's new room order (Board's room steps). */
  async function followSpots(
    connectionId: string,
    current: readonly string[],
    target: readonly string[],
  ) {
    const prefix = `${connectionId}:`;
    const pins = deps.board().get().layout.room_pins;
    const moved = followedSpots(
      pins,
      (room) => `${prefix}${room}`,
      current,
      target,
    );
    if (!moved) return;
    // room.place replaces the host's spots: keep the ones that did not move.
    const spots = Object.fromEntries(
      Object.entries(pins).filter(([key]) => key.startsWith(prefix)),
    );
    const document = await deps.board().patch([
      {
        op: "room.place",
        connection_id: connectionId,
        spots: { ...spots, ...moved },
      },
    ]);
    deps.publishBoard(document.revision);
  }

  function send(command: WorldCommandInput): Promise<void> {
    const id = command.entity.connection_id;
    const next = (queues.get(id) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => move(command));
    queues.set(id, next);
    void next
      .catch(() => undefined)
      .finally(() => {
        if (queues.get(id) === next) queues.delete(id);
      });
    return next;
  }

  return { ordered, send };
}
