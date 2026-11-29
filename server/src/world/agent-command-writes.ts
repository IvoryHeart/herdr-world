import type {
  AgentWriteOutcome,
  OperationOptions,
} from "../adapters/runtime-ports";
import type { CliActor } from "./world-ledger";
import type { AgentCommandLease } from "./agent-commands";
import { CliError, refused, usage } from "./world-cli-errors";

export type AgentCommandContext = {
  actor: CliActor;
  /** Persist before dispatch, then finish the same history entry, never replay it. */
  record(summary: string): Promise<(summary: string) => Promise<void>>;
  spawned(
    child: { pane_id: string; terminal_id: string },
    lease: AgentCommandLease,
  ): Promise<void>;
};

export function agentText(value: unknown, name: string): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 16000 ||
    value.includes("\0")
  )
    return usage(
      `${name} needs nonempty text, at most 16000 characters, without NUL`,
    );
  return value;
}

/** Each invocation admits at most one native effect; uncertain effects never replay. */
export async function agentWrite(
  command: string,
  target: string,
  lease: AgentCommandLease,
  current: () => void,
  context: AgentCommandContext | undefined,
  operation: (options: OperationOptions) => Promise<AgentWriteOutcome>,
) {
  if (!context?.actor.verified) refused("agent writes need a verified agent");
  const complete = await context!.record(
    `${command} ${target}: outcome pending; read before repeating`,
  );
  let submitted = false;
  let outcome: AgentWriteOutcome;
  try {
    current();
    outcome = await operation({
      timeoutMs: command === "agent start" ? 70000 : 30000,
      beforeSend: () => {
        current();
        submitted = true;
      },
    });
    // A retired reply cannot confirm a write to its replacement.
    current();
  } catch (error) {
    outcome = {
      status: submitted ? "uncertain" : "refused",
      message: (error as Error).message,
    };
  }
  if (
    command === "agent start" &&
    (outcome.status === "sent" || outcome.status === "started") &&
    (!outcome.pane_id || !outcome.terminal_id)
  )
    outcome = {
      ...outcome,
      status: "uncertain",
      message: "Runtime did not identify the new agent",
    };
  let qualified = target;
  if (command === "agent start" && outcome.pane_id) {
    qualified = `${encodeURIComponent(lease.connectionId)}/${encodeURIComponent(outcome.pane_id)}`;
    if (
      outcome.terminal_id &&
      (outcome.status === "sent" || outcome.status === "started")
    ) {
      try {
        current();
        await context!.spawned(
          { pane_id: outcome.pane_id, terminal_id: outcome.terminal_id },
          lease,
        );
        current();
      } catch (error) {
        outcome = {
          ...outcome,
          status: "uncertain",
          message: `Agent started; parent stamp could not be confirmed: ${(error as Error).message}`,
        };
      }
    }
  }
  try {
    await complete(
      `${command} ${qualified}: ${outcome.status}${outcome.message ? ` — ${outcome.message}` : ""}`,
    );
  } catch {
    throw new CliError(
      "uncertain",
      `${command} outcome ${outcome.status}; history completion failed. Read before repeating.`,
      {
        target: qualified,
        connection_id: lease.connectionId,
        generation: lease.generation,
        status: "uncertain",
      },
    );
  }
  if (outcome.status === "refused")
    throw new CliError("refused", outcome.message ?? `${command} refused`);
  if (outcome.status === "uncertain")
    throw new CliError(
      "uncertain",
      `uncertain: ${outcome.message ?? "runtime did not confirm the write"}. Read the target or list the room before sending or starting again; never retry automatically.`,
      {
        target: qualified,
        connection_id: lease.connectionId,
        generation: lease.generation,
        status: "uncertain",
      },
    );
  return {
    target: qualified,
    connection_id: lease.connectionId,
    generation: lease.generation,
    status: outcome.status,
  };
}
