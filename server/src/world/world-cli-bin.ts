import { throughWorld } from "./world-cli-appearance";
import { usage } from "./world-cli-errors";
import type { WorldCliDeps } from "./world-cli";
import type { CliActor } from "./world-ledger";
import type { BinAdd } from "./bin";

/** Resolve only published targets; the World command rechecks before each effect. */
export async function runAgentBin(
  deps: WorldCliDeps,
  command: string,
  params: Record<string, unknown>,
  actor: CliActor,
  recheck: () => void,
) {
  if (
    !Array.isArray(params.targets) ||
    !params.targets.length ||
    params.targets.length > 64 ||
    params.targets.some((target) => typeof target !== "string")
  )
    usage("name one to 64 pane targets");
  const connectionId =
    typeof params.connection === "string"
      ? params.connection
      : (actor.connection_id ?? deps.defaultConnectionId());
  const agents = [];
  for (const target of params.targets as string[]) {
    try {
      recheck();
      const snapshot = await deps.snapshot();
      const connection = snapshot.connections.find(
        (connection) => connection.connection_id === connectionId,
      );
      if (
        !connection ||
        connection.stale ||
        !connection.actionable ||
        connection.state !== "ready" ||
        connection.snapshot_generation !== connection.generation ||
        !connection.snapshot
      )
        throw new Error(
          "That agent's host is unavailable or stale; look again.",
        );
      if (
        target === "me" &&
        (!actor.verified || connectionId !== actor.connection_id)
      )
        throw new Error("`me` needs a verified pane on your own connection.");
      const paneId =
        target === "me"
          ? actor.pane_id
          : target.startsWith("pane:")
            ? target.slice(5)
            : null;
      const pane = connection.snapshot.panes.find(
        (pane) => pane.pane_id === paneId,
      );
      if (
        !pane ||
        !paneId ||
        typeof pane.agent !== "string" ||
        !pane.agent.trim()
      )
        throw new Error(`Unknown agent ${target}; use pane:ID from ls --json.`);
      if (params.force !== true) {
        if (connectionId === actor.connection_id && paneId === actor.pane_id)
          throw new Error("This is your own pane; use --force to continue.");
        if (
          snapshot.needs_you?.entries.some(
            (entry) =>
              entry.kind === "ask" &&
              entry.connection_id === connectionId &&
              entry.pane_id === paneId,
          )
        )
          throw new Error(
            "This agent has an open question; use --force to continue.",
          );
      }
      if (!snapshot.bin)
        throw new Error("World's bin is unavailable; look again.");
      const binned =
        snapshot.bin?.entries.some(
          (entry) =>
            entry.connection_id === connectionId &&
            entry.connection_generation === connection.generation &&
            entry.pane_id === paneId,
        ) ?? false;
      const value = command === "agent bin";
      if (
        snapshot.bin?.closing.some(
          (entry) =>
            entry.connection_id === connectionId &&
            entry.connection_generation === connection.generation &&
            entry.pane_id === paneId,
        )
      )
        throw new Error("This agent is already closing; it cannot be changed.");
      if (binned === value) {
        agents.push({ target, done: true });
        continue;
      }
      const bin: BinAdd = {
        connection_id: connection.connection_id,
        connection_generation: connection.generation,
        pane_id: paneId,
        terminal_id: String(pane.terminal_id),
        workspace_id: String(pane.workspace_id),
        tab_id: String(pane.tab_id),
        label: typeof pane.name === "string" ? pane.name : "Agent",
        view: "other",
      };
      if (value && connection.runtime === "herdr-core") {
        if (!deps.binPlan)
          throw new Error("This runtime's close plan is unavailable.");
        const plan = await deps.binPlan(
          connection.connection_id,
          connection.generation,
          bin.terminal_id,
        );
        if (plan.descendants.length)
          throw new Error(
            "This agent has child terminals; use the web Bin to confirm everything that ends.",
          );
        bin.runtime = "herdr-core";
        bin.confirmation = { core_id: plan.core_id, terminals: plan.roots };
      }
      recheck();
      await throughWorld(
        deps,
        {
          entity: {
            kind: "pane",
            connection_id: connection.connection_id,
            generation: connection.generation,
            pane_id: paneId,
          },
          field: "binned",
          expected: String(binned),
          value: String(value),
          options: {
            bin: value
              ? bin
              : snapshot.bin.entries.find(
                  (entry) =>
                    entry.connection_id === connectionId &&
                    entry.connection_generation === connection.generation &&
                    entry.pane_id === paneId,
                ),
          },
        },
        actor,
      );
      agents.push({ target, done: true });
    } catch (error) {
      agents.push({
        target,
        done: false,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { agents };
}
