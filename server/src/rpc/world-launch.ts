import { resolveReadyConnection } from "../connections/protocol";
import type { BridgeRpcContext } from "./context";
import { handleCoreRpc } from "./core";
import { handleLauncherRpc } from "./launcher";
import { createdIds } from "./world-create";
import { bindResumedAgent } from "../world/agent-resume";
import type { WorldCreated } from "../../../shared/worldCreated";

/**
 * One launch route (openspec world-one-object 11.2). Every view starts an
 * agent with `world.launch` on the room's own connection and the runtime
 * generation it showed; the service runs it on that host's runtime, the
 * herdr-core launch for a core connection and the Herdr launcher for a TUI
 * one, never on another connection. Its outcome is one history entry.
 */

type Outcome = { status?: unknown; message?: unknown };

const STARTED = new Set(["started", "sent"]);

/** @internal The history line for one launch's outcome. */
export function launchSummary(
  params: Record<string, unknown>,
  result: unknown,
) {
  const label =
    (typeof params.label === "string" && params.label.trim()) ||
    (typeof params.kind === "string" && params.kind) ||
    "agent";
  const outcome = (result ?? {}) as Outcome;
  const status = typeof outcome.status === "string" ? outcome.status : "";
  if (STARTED.has(status)) return `Started agent “${label}”`;
  const reason =
    typeof outcome.message === "string" && outcome.message
      ? `: ${outcome.message.slice(0, 200)}`
      : "";
  return status === "uncertain"
    ? `Starting agent “${label}” is uncertain${reason}`
    : `Starting agent “${label}” failed${reason}`;
}

export async function handleWorldLaunch(rpc: BridgeRpcContext): Promise<void> {
  const p = (rpc.params ?? {}) as Record<string, unknown>;
  const { services } = rpc;
  const connectionId =
    typeof p.connection_id === "string" ? p.connection_id : "";
  // A resume's launch time: a newcomer World admits after it is this launch.
  const launchedAt =
    typeof p.resume_resident === "string" ? services.clock.now() : 0;
  const core =
    !services.connectionManager.has(connectionId) &&
    !!services.coreControl?.manager.has(connectionId);
  // A resume of a resident an away World agent ran brings that agent back
  // in the terminal this launch started (task 9.2). A failure leaves the
  // new agent with a "Same agent?" offer instead; the launch still stands.
  const resumed = (terminalId: string) => {
    const resident =
      typeof p.resume_resident === "string"
        ? services.apartments?.apartments.get(p.resume_resident)
        : undefined;
    if (!resident) return;
    void bindResumedAgent(services.agents?.(), resident, {
      adapter: core ? "herdr-core" : "herdr",
      connection_id: connectionId,
      terminal_id: terminalId,
      launched_at: launchedAt,
    })
      .then((agent) => {
        if (!agent) return;
        services.publishWorld?.();
        services.apartments?.apartments.agentsChanged();
      })
      .catch((error) =>
        services.logger.warn("resumed agent not bound", {
          error: (error as Error).message,
        }),
      );
  };
  const generationIsCurrent = () => {
    if (core) {
      const lease =
        services.coreControl?.manager.readyRuntimeLease(connectionId);
      return (
        !!lease &&
        lease.generation === p.connection_generation &&
        lease.isCurrent()
      );
    }
    try {
      resolveReadyConnection(
        services.connectionManager,
        connectionId,
        p.connection_generation,
      );
      return true;
    } catch {
      return false;
    }
  };
  const record = (result: unknown, failure?: unknown) =>
    services.worldCli
      .recordRuntimeChange({
        command: "agent launch",
        connection_id: connectionId,
        summary: launchSummary(
          p,
          failure === undefined
            ? result
            : { status: "failed", message: (failure as Error).message },
        ),
      })
      .catch((error) =>
        services.logger.warn("launch history not recorded", {
          error: (error as Error).message,
        }),
      );
  // The launch's reply is its outcome: recorded once, then sent with the
  // terminal it started, on this connection and generation (both runtimes
  // refuse any other generation before they launch).
  const sendReply: BridgeRpcContext["sendReply"] = (message, context) => {
    void record(message.result);
    const ids = createdIds(message.result);
    if (!ids.terminal_id) return rpc.sendReply(message, context);
    // Only a started launch on a still-current generation is World's resume
    // result; a refusal (a missing executable) or a stale reply that still
    // names a terminal leaves the away agent away and resumable.
    if (STARTED.has((message.result as Outcome | undefined)?.status as string))
      if (generationIsCurrent()) resumed(ids.terminal_id);
    const created: WorldCreated = {
      connection_id: connectionId,
      connection_generation: Number(p.connection_generation),
      ...ids,
    };
    return rpc.sendReply(
      {
        ...message,
        result: { ...(message.result as object), created },
      },
      context,
    );
  };
  const sendError: BridgeRpcContext["sendError"] = (context, error) => {
    void record(undefined, error);
    rpc.sendError(context, error);
  };
  if (core)
    return handleCoreRpc({
      ...rpc,
      method: "world.core.launch",
      sendReply,
      sendError,
    });
  let route;
  try {
    route = {
      scope: "connection" as const,
      ...resolveReadyConnection(
        services.connectionManager,
        connectionId,
        p.connection_generation,
      ),
    };
  } catch (error) {
    rpc.sendError("world-launch-error", error);
    return;
  }
  const current = route.isCurrent;
  await handleLauncherRpc({
    ...rpc,
    method: "launcher.start",
    route,
    connection: route.runtime,
    connectionId: route.connectionId,
    requestIsCurrent: () => rpc.requestIsCurrent() && current(),
    sendReply,
    sendError,
  });
}
