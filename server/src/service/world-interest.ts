/**
 * An agent's interest through World (openspec world-one-object task 8.1):
 * Watching, Muted or Focused is the `interest` field of `world.command` on
 * the agent. World keeps it under the agent's seat (shared/interest.ts
 * `interestKey`, the Board document's `interest`), so the commit is its own
 * observation and the next publication shows it in every view; "" clears
 * the agent's own choice and its groups' intent applies again.
 */

import type { ObservedSnapshots } from "../rpc/context";
import type { AgentsPort } from "../storage/agent-store";
import type { BoardDocument, BoardOp } from "../world/board-store";
import {
  WorldCommandRefused,
  type WorldCommandEntity,
  type WorldCommandInput,
} from "../world/commands";
import { interestKey, type StoredInterest } from "../../../shared/interest";

const NOT_SEEN =
  "The host reconnected or has not been seen yet; look again and retry.";

export function createWorldInterest(deps: {
  snapshots: Pick<ObservedSnapshots, "topology">;
  board(): {
    get(): BoardDocument;
    patch(ops: BoardOp[]): BoardDocument | Promise<BoardDocument>;
  };
  publishBoard(revision: number): void;
  agents(): Pick<AgentsPort, "list"> | undefined;
}) {
  /** The agent's seat key, undefined when it is gone, or a refusal. */
  function seatOf(entity: WorldCommandEntity) {
    if (entity.kind !== "agent") return undefined;
    const topology = deps.snapshots.topology(
      entity.connection_id,
      entity.generation,
    );
    if (!topology) return new WorldCommandRefused(NOT_SEEN);
    const seat = deps
      .agents()
      ?.list()
      .find((agent) => agent.id === entity.agent_id)?.seat;
    return seat?.connection_id === entity.connection_id &&
      topology.panes.some((pane) => pane.terminal_id === seat.terminal_id)
      ? interestKey(seat.connection_id, seat.terminal_id)
      : undefined;
  }

  /** The agent's own interest now, "" when it has none (commands.ts `own`). */
  function own(entity: WorldCommandEntity) {
    const key = seatOf(entity);
    if (typeof key !== "string") return key;
    return deps.board().get().layout.interest[key] ?? "";
  }

  /** Keep the agent's interest; the commit settles it (commands.ts `send`). */
  async function send(command: WorldCommandInput): Promise<"stored"> {
    const key = seatOf(command.entity);
    if (key instanceof WorldCommandRefused) throw key;
    if (!key) throw new WorldCommandRefused("That agent is gone.");
    const interest = (command.value || null) as StoredInterest | null;
    const document = await deps
      .board()
      .patch([{ op: "interest.set", key, interest }]);
    deps.publishBoard(document.revision);
    return "stored";
  }

  return { own, send };
}
