import type { BinAdd, BinRouteReport } from "../world/bin";
import type { BridgeRpcContext } from "./context";
import { randomUUID } from "node:crypto";

/**
 * The agent bin (world.bin.*). Every method changes only the reversible,
 * in-memory holding; Herdr is reached only by the durable close intent
 * recorded when the bus leaves the map or on Close now.
 */
export async function handleBinRpc(rpc: BridgeRpcContext): Promise<void> {
  const { id, method, params, sendReply, sendError } = rpc;
  const bin = rpc.services.bin;
  const p = (params ?? {}) as Record<string, unknown>;
  const reply = (result: unknown) => {
    sendReply({ id, result }, "world-bin");
  };
  try {
    if (!bin) throw new Error("The bin needs World storage");
    const { registry } = bin;
    if (method === "world.bin.list") return reply(registry.list());
    if (method === "world.bin.restore" || method === "world.bin.add") {
      const commands = rpc.services.worldCommands;
      if (!commands) throw new Error("World's commands are unavailable");
      const target =
        method === "world.bin.add"
          ? (p as unknown as BinAdd)
          : registry.list().entries.find((entry) => entry.id === p.id);
      if (!target) throw new Error("That agent is no longer in the bin.");
      const result = await commands.submit({
        id: randomUUID(),
        entity: {
          kind: "pane",
          connection_id: target.connection_id,
          generation: target.connection_generation,
          pane_id: target.pane_id,
        },
        field: "binned",
        expected: method === "world.bin.add" ? "false" : "true",
        value: method === "world.bin.add" ? "true" : "false",
        options: { bin: target },
      });
      if (result.state !== "stored")
        throw new Error(result.detail ?? "World did not change the bin.");
      return reply(registry.list());
    }
    if (method === "world.bin.pause") return reply(registry.stopBus());
    if (method === "world.bin.resume") return reply(registry.goBus());
    if (method === "world.bin.route")
      return reply(registry.route(p as unknown as BinRouteReport));
    if (method === "world.bin.close_now")
      return reply(
        registry.closeNow(
          Array.isArray(p.ids) ? p.ids.map((id) => String(id)) : [],
        ),
      );
    throw new Error("unknown bin operation");
  } catch (error) {
    sendError("world-bin-error", error);
  }
}
