import type { Evidence } from "../verbs/types";
import type { AgentCommandContext } from "./agent-command-writes";
import type { CliError } from "./world-cli-errors";
import type { WorldCliDeps } from "./world-cli";
import type { BoardOp } from "./board-store";
import type { CliActor, LedgerChange } from "./world-ledger";

/** Existing World history and spawn stores are the sources consumed by every view. */
export function agentCliContext(
  deps: WorldCliDeps,
  actor: CliActor,
  recheck: () => void,
  record: (summary: string) => Promise<LedgerChange>,
  completion: Pick<WorldCliDeps, "ledger" | "publishLedger">,
  now: () => number,
): AgentCommandContext {
  return {
    actor,
    record: async (summary) => {
      recheck();
      const entry = await record(summary);
      return async (summary) => {
        completion.publishLedger(
          await completion.ledger.update((document) => {
            const change = document.changes.find((row) => row.id === entry.id);
            if (change) change.summary = summary;
          }),
        );
      };
    },
    spawned: async (child, lease) => {
      recheck();
      if (!actor.connection_id || !actor.terminal_id)
        throw new Error("verified parent terminal is unavailable");
      const document = await deps.board.patch([
        {
          op: "spawn.record",
          claims: [
            {
              child: {
                connection_id: lease.connectionId,
                terminal_id: child.terminal_id,
              },
              parent: {
                connection_id: actor.connection_id,
                terminal_id: actor.terminal_id,
              },
              source: "world:agent-start",
              generation: lease.generation,
              observed_at: now(),
            },
          ],
        },
      ]);
      deps.publishBoard(document.revision);
    },
  };
}

export function agentSentEvidence(
  command: string,
  result: unknown,
): Evidence | undefined {
  if (
    (command === "agent send" || command === "agent start") &&
    result &&
    typeof result === "object" &&
    "connection_id" in result &&
    "generation" in result
  )
    return {
      stage: "sent",
      connection_id: String(result.connection_id),
      connection_generation: Number(result.generation),
    };
  return undefined;
}

export function cliFailureEvidence(error: CliError): Evidence {
  if (
    error.code === "uncertain" &&
    error.result &&
    typeof error.result === "object" &&
    "connection_id" in error.result &&
    "generation" in error.result
  )
    return {
      stage: "uncertain",
      connection_id: String(error.result.connection_id),
      connection_generation: Number(error.result.generation),
      reason: error.message,
    };
  return {
    stage:
      error.code === "unavailable" ||
      error.code === "uncertain" ||
      error.code === "timeout"
        ? "failed"
        : "refused",
  };
}

/** Outcome bookkeeping may finish an admitted effect; it grants no new effect. */
export async function recordCliChange(
  now: () => number,
  deps: Pick<WorldCliDeps, "ledger" | "publishLedger">,
  actor: CliActor,
  command: string,
  summary: string,
  undo: BoardOp[] | null,
  extra: Partial<LedgerChange> = {},
) {
  const id = await deps.ledger.nextId("c");
  const change: LedgerChange = {
    id,
    at: now(),
    actor,
    command,
    summary,
    undo,
    ...extra,
  };
  deps.publishLedger(
    await deps.ledger.update((document) => document.changes.push(change)),
  );
  return change;
}
