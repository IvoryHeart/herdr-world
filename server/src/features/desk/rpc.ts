import {
  validDeskIdentity,
  type DeskIdentity,
} from "../../../../shared/deskState";
import { deskSessionFingerprint } from "../../world/desk-observation";
import type { RpcServices } from "../../rpc/context";
import type { FeatureKernel, FeatureRpcHandler } from "../contract";

type Services = Pick<
  RpcServices,
  "worldDesk" | "publishDeskChanged" | "deskWatches" | "persistentMarks"
> & {
  connectionManager: ReturnType<FeatureKernel["connections"]>;
  /**
   * Marks a finish only the service's reads saw (a `seen:` stop, herdr-core):
   * false unless it names the agent's current finish (world-finishes.ts).
   */
  reviewFinish?(
    identity: DeskIdentity,
    stop: string,
    reviewed: boolean,
  ): boolean;
};

/** Service-owned metadata only; this never sends input to an agent. */
export async function handleDeskRpc(
  rpc: Parameters<FeatureRpcHandler>[0],
  services: Services,
): Promise<void> {
  const { id, method, params, sendReply, sendError } = rpc;
  if (method === "world.desk.observe") {
    try {
      services.deskWatches.declare(rpc.ws, params);
      sendReply({ id, result: { ok: true } }, method);
    } catch (error) {
      sendError("world-desk-observe-error", error);
    }
    return;
  }
  const { worldDesk, publishDeskChanged, connectionManager } = services;
  const revision = worldDesk.list().revision;
  try {
    if (method === "world.desk.get" && services.persistentMarks)
      await services.persistentMarks.expire();
    else if (!services.persistentMarks) worldDesk.expire(Date.now());
    services.persistentMarks?.assertDeskAvailable();
    if (method !== "world.desk.get") {
      if (method !== "world.desk.review" && method !== "world.desk.open")
        throw new Error("unknown Desk operation");
      if (!validDeskIdentity(params))
        throw new Error("invalid Desk agent identity");
      const identity = params;
      const mutation = params as typeof params & {
        reviewed?: unknown;
        stop_id?: unknown;
      };
      // A finish Desk has no stop for is World's in-memory finish: its review
      // is checked against the service's last read of that occupant.
      if (
        method === "world.desk.review" &&
        typeof mutation.stop_id === "string" &&
        mutation.stop_id.startsWith("seen:")
      ) {
        if (
          typeof mutation.reviewed !== "boolean" ||
          !services.reviewFinish?.(
            identity,
            mutation.stop_id,
            mutation.reviewed,
          )
        )
          throw new Error("Desk agent session changed");
        sendReply({ id, result: worldDesk.list() }, "world-desk");
        return;
      }
      if (services.persistentMarks) {
        await services.persistentMarks.mutate(identity, (draft, pane, now) => {
          if (
            !pane.agent ||
            deskSessionFingerprint(pane.agent_session) !==
              identity.agent_session_fingerprint
          )
            throw new Error("Desk agent session changed");
          if (method === "world.desk.review") {
            if (
              typeof mutation.reviewed !== "boolean" ||
              typeof mutation.stop_id !== "string"
            )
              throw new Error("invalid Desk review mark");
            draft.desk.mark(identity, mutation.stop_id, mutation.reviewed, now);
          } else draft.desk.open(identity, now);
        });
        sendReply({ id, result: worldDesk.list() }, "world-desk");
        return;
      }
      const lease = connectionManager.readyRuntimeLease(identity.connection_id);
      if (
        !lease ||
        lease.generation !== identity.connection_generation ||
        !lease.isCurrent()
      )
        throw new Error("Desk agent is unavailable");
      const mutationIsCurrent = worldDesk.captureMutation(identity);
      const result = await lease.runtime.operations.listTerminals(
        {},
        { timeoutMs: 5_000 },
      );
      const panes = (result as { panes?: unknown })?.panes;
      const matches = Array.isArray(panes)
        ? panes.filter((pane) => pane?.terminal_id === identity.terminal_id)
        : [];
      if (
        !lease.isCurrent() ||
        !mutationIsCurrent() ||
        matches.length !== 1 ||
        !matches[0].agent ||
        deskSessionFingerprint(matches[0].agent_session) !==
          identity.agent_session_fingerprint
      )
        throw new Error("Desk agent session changed");
      if (method === "world.desk.review") {
        if (
          typeof mutation.reviewed !== "boolean" ||
          typeof mutation.stop_id !== "string"
        )
          throw new Error("invalid Desk review mark");
        worldDesk.mark(
          identity,
          mutation.stop_id,
          mutation.reviewed,
          Date.now(),
        );
      } else worldDesk.open(identity, Date.now());
    }
    sendReply({ id, result: worldDesk.list() }, "world-desk");
  } catch (error) {
    sendError("world-desk-error", error);
  } finally {
    const next = worldDesk.list().revision;
    if (!services.persistentMarks && next !== revision)
      publishDeskChanged(next);
  }
}
