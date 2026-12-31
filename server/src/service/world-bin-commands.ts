import { planCoreKill } from "../herdr-core/operations";
import { addToBin } from "../world/bin-admission";
import type { BinService } from "./bin-service";
import type { ObservedSnapshots } from "../rpc/context";
import {
  WorldCommandRefused,
  type WorldCommandEntity,
  type WorldCommandInput,
} from "../world/commands";

/** Reversible holding is owned by World; the existing bus owns eventual closing. */
export function createWorldBinCommands(deps: {
  snapshots: Pick<ObservedSnapshots, "topology">;
  bin?: () => BinService;
  runtime(connectionId: string): "herdr" | "herdr-core" | null;
}) {
  function current(entity: WorldCommandEntity) {
    if (entity.kind !== "pane") return undefined;
    const read = deps.snapshots.topology(
      entity.connection_id,
      entity.generation,
    );
    if (!read)
      return new WorldCommandRefused(
        "The host reconnected or is stale; look again.",
      );
    if (!read.panes.some((pane) => pane.pane_id === entity.pane_id))
      return undefined;
    const bin = deps.bin?.();
    if (!bin) return new WorldCommandRefused("World's bin is unavailable.");
    const lease =
      deps.runtime(entity.connection_id) === "herdr-core"
        ? bin.coreLease(entity.connection_id)
        : bin.lease(entity.connection_id);
    if (!lease || lease.generation !== entity.generation || !lease.isCurrent())
      return new WorldCommandRefused("That agent's host is unavailable");
    return String(
      bin.registry.holds({
        connection_id: entity.connection_id,
        connection_generation: entity.generation,
      })(entity.pane_id),
    );
  }
  async function send(command: WorldCommandInput): Promise<"stored"> {
    const { entity } = command;
    const bin = deps.bin?.();
    if (!bin || entity.kind !== "pane")
      throw new WorldCommandRefused("World's bin is unavailable.");
    const state = current(entity);
    if (state instanceof WorldCommandRefused) throw state;
    if (state === undefined || state !== command.expected)
      throw new WorldCommandRefused(
        "That agent or its bin state changed; look again.",
      );
    try {
      if (command.value === "false") {
        const entry = bin.registry
          .list()
          .entries.find(
            (entry) =>
              entry.connection_id === entity.connection_id &&
              entry.connection_generation === entity.generation &&
              entry.pane_id === entity.pane_id,
          );
        if (!entry)
          throw new Error(
            "That agent is already closing; it cannot be put back.",
          );
        bin.registry.restore(entry.id);
      } else {
        const target = command.options?.bin;
        if (
          !target ||
          target.connection_id !== entity.connection_id ||
          target.connection_generation !== entity.generation ||
          target.pane_id !== entity.pane_id
        )
          throw new Error("invalid bin target");
        const read = deps.snapshots.topology(
          entity.connection_id,
          entity.generation,
        );
        const pane = read?.panes.find(
          (pane) => pane.pane_id === entity.pane_id,
        );
        if (
          !pane ||
          pane.terminal_id !== target.terminal_id ||
          pane.tab_id !== target.tab_id ||
          pane.workspace_id !== target.workspace_id ||
          (target.runtime === "herdr-core") !==
            (deps.runtime(entity.connection_id) === "herdr-core")
        )
          throw new Error("That agent has already closed or moved");
        await addToBin(bin, target);
      }
    } catch (error) {
      throw new WorldCommandRefused(
        error instanceof Error ? error.message : String(error),
      );
    }
    return "stored";
  }
  return { current, send };
}

/** The CLI confirms a single root; a cascade still needs the web confirmation. */
export async function planBinClose(
  bin: BinService,
  connectionId: string,
  generation: number,
  terminal: string,
) {
  const lease = bin.coreLease(connectionId);
  if (!lease || lease.generation !== generation || !lease.isCurrent())
    throw new Error("That agent's host is unavailable");
  return planCoreKill(lease, [terminal]);
}
