import { terminalStreamVerb } from "../adapters/runtime-ports";
import type { ServerWebSocket } from "bun";
import { admitVerb, checkVerbResult, VerbRefusal } from "../verbs/admission";
import { commandEvidence } from "../verbs/evidence";
import { registeredVerb } from "../verbs/registry";
import type { Admission, Verb } from "../verbs/types";
import {
  actedVerb,
  missingActionTarget,
  actionSummary,
  WORLD_ACT_METHOD,
  type WorldAction,
} from "../../../shared/worldActions";
import {
  ConnectionRoutingError,
  createConnectionReplyPublisher,
  type createLegacyRoutingLogger,
  serializeConnectionEnvelope,
  validateConnectionGeneration,
  validateConnectionId,
} from "../connections/protocol";
import {
  type ConnectionRpcRequest,
  isConnectionRpcEnvelope,
  resolveRpcRoute,
} from "../connections/rpc-routing";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import { unixOnlyMessage } from "../connections/unix-only";
import { enrichIntegrationVersions } from "../herdr/integration-versions";
import { handleAgentRpc } from "../rpc/agent";
import { handleBoardTownRpc } from "../rpc/board-town";
import { handleBridgeRpc } from "../rpc/bridge";
import { handleConnectionsRpc } from "../rpc/connections";
import type {
  BridgeRpcContext,
  ConnectionRpcContext,
  RpcServices,
} from "../rpc/context";
import { answersOnCore, callCoreHost } from "../rpc/core-host";
import { coreHostRefusal } from "../../../shared/coreHostMethods";
import { handleFilesRpc } from "../rpc/files";
import { handleGitRpc } from "../rpc/git";
import { handleLauncherRpc } from "../rpc/launcher";
import { handleWorldRpc } from "../rpc/world";
import { inspectRuntimeWorkspacePath } from "../workspace/path";
import {
  HOST_LIST_METHODS,
  readHostList,
  type HostListMethod,
} from "../world/host-read";

/** Composer input sent through Herdr's pane API rather than terminal.input. */
const PANE_INPUT_METHODS = new Set([
  "pane.send_input",
  "pane.send_text",
  "pane.send_keys",
]);

type RpcRequest = ConnectionRpcRequest;
type LegacyRoutingLogger = ReturnType<typeof createLegacyRoutingLogger>;

/**
 * One browser message: routing, then the rpc/ namespace handlers, then the
 * connection's terminal and settings handlers, then Herdr itself.
 */
/**
 * What a browser request may use: bridge-global methods (world.*, bridge.*,
 * connections.*) carry no connection identity, so never the runtime
 * capability; a handler that needs a host's runtime qualifies it itself.
 */
export const routeCapabilities = (scope: "bridge" | "connection") =>
  new Set(scope === "bridge" ? ["world"] : ["world", "runtime", "terminal"]);

export function createRpcDispatcher(
  services: RpcServices,
  legacyRoutingLogger: LegacyRoutingLogger,
) {
  return (ws: ServerWebSocket<unknown>, raw: string) =>
    handleRpc(services, legacyRoutingLogger, ws, raw);
}

async function handleRpc(
  services: RpcServices,
  legacyRoutingLogger: LegacyRoutingLogger,
  ws: ServerWebSocket<unknown>,
  raw: string,
) {
  const { connectionManager, markRpcError, safeSend, snapshotAdmission } =
    services;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    safeSend(
      ws,
      JSON.stringify({ error: { message: "bad json" } }),
      "bad-json",
    );
    return;
  }
  if (snapshotAdmission.acknowledge(ws, parsed)) return;
  if (!isConnectionRpcEnvelope(parsed)) {
    safeSend(
      ws,
      JSON.stringify({ error: { message: "invalid request envelope" } }),
      "invalid-request-envelope",
    );
    return;
  }
  let req = parsed as RpcRequest;
  const { id } = req;
  let { method, params } = req;
  let validationConnectionId: string | undefined;
  let connectionIdValidationFailed = false;
  if (Object.hasOwn(req, "connection_id")) {
    try {
      validationConnectionId = validateConnectionId(req.connection_id);
    } catch {
      connectionIdValidationFailed = true;
    }
  }
  let validationConnectionGeneration: number | undefined;
  let connectionGenerationValidationFailed = false;
  if (Object.hasOwn(req, "connection_generation")) {
    try {
      validationConnectionGeneration = validateConnectionGeneration(
        req.connection_generation,
      );
    } catch {
      connectionGenerationValidationFailed = true;
    }
  }
  if (typeof id !== "string" || !id || typeof method !== "string" || !method) {
    const message = connectionIdValidationFailed
      ? "invalid connection_id"
      : connectionGenerationValidationFailed
        ? "invalid connection_generation"
        : "missing id/method";
    markRpcError(ws, typeof id === "string" ? id : undefined, message);
    const responseId = typeof id === "string" ? id : undefined;
    const payload = validationConnectionId
      ? serializeConnectionEnvelope(
          validationConnectionId,
          {
            ...(responseId ? { id: responseId } : {}),
            error: { message },
          },
          validationConnectionGeneration,
        )
      : JSON.stringify({
          ...(responseId ? { id: responseId } : {}),
          error: { message },
        });
    safeSend(ws, payload, "invalid-request");
    return;
  }
  let verb = registeredVerb("rpc", method);
  const admission: Admission = {
    actor: "browser",
    authorized: () => services.clients.has(ws),
    capabilities: () => new Set(["world", "runtime", "terminal"]),
    preconditions: () => true,
  };
  let action: WorldActionRun | null = null;
  try {
    admitVerb(verb, params ?? {}, admission);
    if (method === WORLD_ACT_METHOD) {
      // World's action route (world-one-object 14.1): the action runs on
      // the connection and generation the request names, never the active
      // one, and World admits the closed verb on the browser's behalf.
      if (
        validationConnectionId === undefined ||
        validationConnectionGeneration === undefined
      )
        throw new VerbRefusal(
          "World acts only on a host's own connection and the runtime generation the view showed.",
        );
      const acted = actedVerb(method, params);
      if (!acted) throw new VerbRefusal("unknown World action");
      const inner = params?.params ?? {};
      if (typeof inner !== "object" || inner === null || Array.isArray(inner))
        throw new VerbRefusal(`${acted} needs its parameters`);
      const missing = missingActionTarget(
        acted,
        inner as Record<string, unknown>,
      );
      if (missing) throw new VerbRefusal(missing);
      action = worldActionRun(services, ws, acted, validationConnectionId);
      method = acted;
      params = inner as Record<string, unknown>;
      req = { ...req, method, params };
      verb = admittedByWorld(registeredVerb("rpc", method));
      admitVerb(verb, params, admission);
    }
  } catch (error) {
    const message = (error as Error).message;
    markRpcError(ws, id, message);
    const reply = {
      id,
      error: { message },
      command_evidence: { stage: "refused" },
    };
    safeSend(
      ws,
      validationConnectionId
        ? serializeConnectionEnvelope(
            validationConnectionId,
            reply,
            validationConnectionGeneration,
          )
        : JSON.stringify(reply),
      "verb-refused",
    );
    return;
  }
  const evidence = commandEvidence(verb);
  // A herdr-core connection answers only its host methods, from its own
  // manager: a Herdr (TUI) connection of any ID never reaches it.
  if (
    validationConnectionId !== undefined &&
    !connectionManager.has(validationConnectionId) &&
    services.coreControl?.manager.has(validationConnectionId)
  )
    return dispatchCoreHostRpc(
      services,
      ws,
      req,
      validationConnectionId,
      admission,
      evidence,
      verb,
      action,
    );
  let route: ReturnType<typeof resolveRpcRoute<LegacyConnectionRuntime>>;
  try {
    route = resolveRpcRoute({
      request: req,
      registry: connectionManager,
      legacyClient: ws,
      legacyLogger: legacyRoutingLogger,
    });
  } catch (error) {
    const message = (error as Error).message;
    markRpcError(ws, id, message);
    const connectionId =
      error instanceof ConnectionRoutingError ? error.connectionId : undefined;
    const connectionGeneration =
      error instanceof ConnectionRoutingError
        ? error.connectionGeneration
        : undefined;
    const payload = connectionId
      ? serializeConnectionEnvelope(
          connectionId,
          {
            id,
            error: { message },
            command_evidence: { stage: "refused" },
          },
          connectionGeneration,
        )
      : JSON.stringify({
          id,
          error: { message },
          command_evidence: { stage: "refused" },
        });
    safeSend(ws, payload, "connection-routing-error");
    return connectionId ?? null;
  }
  const connectionId = route.scope === "connection" ? route.connectionId : null;
  const requestIsCurrent = () =>
    services.clients.has(ws) && (route.scope === "bridge" || route.isCurrent());
  admission.preconditions = requestIsCurrent;
  admission.capabilities = () => routeCapabilities(route.scope);
  const recheck = () => admitVerb(verb, params ?? {}, admission);
  const encode = (message: Record<string, unknown>) =>
    route.scope === "connection"
      ? serializeConnectionEnvelope(
          route.connectionId,
          message,
          route.generation,
        )
      : JSON.stringify(message);
  const replyPublisher =
    route.scope === "connection"
      ? createConnectionReplyPublisher({
          connectionId: route.connectionId,
          generation: route.generation,
          requestId: id,
          isCurrent: route.isCurrent,
          send: (payload, context) => safeSend(ws, payload, context),
          markError: (message) => markRpcError(ws, id, message),
        })
      : null;
  const sendReply = (
    message: Record<string, unknown>,
    context: string,
  ): boolean => {
    if (Object.hasOwn(message, "result") && !message.error) {
      checkVerbResult(verb, message.result);
      // The next World read must start after this write (the epoch fence),
      // not answer from a host read taken before it.
      if (
        route.scope === "connection" &&
        route.isCurrent() &&
        (action || TOPOLOGY_WRITES.test(method)) &&
        verb.recovery !== "read"
      )
        services.publishWorldInvalidation(route.connectionId, route.generation);
    }
    action?.settle(
      message.error
        ? String((message.error as { message?: unknown }).message ?? "failed")
        : undefined,
    );
    message = { ...message, command_evidence: evidence.get() };
    const sent = replyPublisher
      ? replyPublisher.send(message, context)
      : safeSend(ws, encode(message), context);
    return sent;
  };
  const sendError = (context: string, error: unknown) => {
    const message = (error as Error).message;
    markRpcError(ws, id, message);
    if (evidence.get().stage !== "uncertain")
      evidence.record({
        stage: error instanceof VerbRefusal ? "refused" : "failed",
        reason: message,
      });
    sendReply({ id, error: { message } }, context);
  };

  // A handler that answers on its own (settings, forwards) reports its
  // outcome here, so World fences the host and records the action.
  const settleAction = action
    ? (failure?: string) => {
        if (
          failure === undefined &&
          route.scope === "connection" &&
          route.isCurrent()
        )
          services.publishWorldInvalidation(
            route.connectionId,
            route.generation,
          );
        action.settle(failure);
      }
    : undefined;

  const rpc: BridgeRpcContext = {
    ws,
    req,
    id,
    method,
    params,
    route,
    connectionId,
    requestIsCurrent,
    sendReply,
    sendError,
    services,
  };
  for (const handle of [
    handleBridgeRpc,
    handleConnectionsRpc,
    handleWorldRpc,
  ]) {
    try {
      recheck();
    } catch (error) {
      sendError("verb-refused", error);
      return;
    }
    const result = handle(rpc);
    if (result !== false && (await result) !== false) return;
  }
  if (route.scope === "bridge") {
    sendError(
      "unknown-bridge-method",
      new Error(`unknown bridge-global method: ${method}`),
    );
    return null;
  }
  const connection = route.runtime;
  if (
    connection.remotePlatform === "windows" &&
    /^(?:file\.|git\.|worktree\.|agent_history\.|agent_session\.|settings\.(?:workspace_auto_sync|worktree_hooks)\.)/.test(
      method,
    )
  ) {
    sendError(
      "unsupported-windows-operation",
      new Error(unixOnlyMessage("This operation")),
    );
    return;
  }
  const { sshHost, tui, operations, handleSettingsRpc, terminalBridge } =
    connection;

  if (method.startsWith("forward.")) {
    try {
      recheck();
      if (
        req.connection_id === undefined ||
        req.connection_generation === undefined
      )
        throw new Error(
          "Port forwarding requires an explicit connection and runtime generation",
        );
      if (!connection.handleForwardRpc)
        throw new Error("Port forwarding is unavailable");
      return await connection.handleForwardRpc(
        ws,
        id,
        method,
        params ?? {},
        requestIsCurrent,
        settleAction,
      );
    } catch (error) {
      sendError("forward-error", error);
      return;
    }
  }

  if (method === "workspace.path") {
    try {
      const info = await inspectRuntimeWorkspacePath(
        connection,
        params?.path,
        true,
      );
      sendReply({ id, result: info }, method);
    } catch (error) {
      sendError(`${method}-error`, error);
    }
    return;
  }

  const connectionRpc: ConnectionRpcContext = {
    ...rpc,
    route,
    params,
    connection,
  };
  for (const handle of [
    handleLauncherRpc,
    handleBoardTownRpc,
    handleAgentRpc,
    handleFilesRpc,
    handleGitRpc,
  ]) {
    try {
      recheck();
    } catch (error) {
      sendError("verb-refused", error);
      return;
    }
    const result = handle(connectionRpc);
    if (result !== false && (await result) !== false) return;
  }
  if (method.startsWith("terminal.")) {
    recheck();
    const streamVerb = terminalStreamVerb(method);
    if (streamVerb)
      return connection.terminals.dispatch(
        ws,
        id,
        streamVerb,
        params ?? {},
        requestIsCurrent,
      );
    // Popups and other TUI-specific surfaces remain on its native bridge.
    return terminalBridge.handleTerminalRpc(
      ws,
      id,
      method,
      params ?? {},
      requestIsCurrent,
    );
  }
  if (method.startsWith("settings.")) {
    recheck();
    return handleSettingsRpc(
      ws,
      id,
      method,
      params ?? {},
      requestIsCurrent,
      settleAction,
    );
  }
  try {
    recheck();
    if (HOST_LIST_METHODS.includes(method as HostListMethod)) {
      const result = await readHostList(
        connection,
        method as HostListMethod,
        params ?? {},
      );
      sendReply({ id, result }, method);
      return;
    }
    // Roamgate #526: a clipboard write made by a command the composer sent
    // returns to the browser that sent it. Resolve the recipient terminal on
    // this connection before input can produce one; a failed lookup never
    // blocks input. The bridge binds the target to this runtime, the viewing
    // socket and the terminal.
    let inputTerminalId: string | undefined;
    if (PANE_INPUT_METHODS.has(method) && typeof params?.pane_id === "string") {
      try {
        const pane = await operations.getTerminal(
          { pane_id: params.pane_id },
          { timeoutMs: 2000 },
        );
        if (typeof pane?.pane?.terminal_id === "string")
          inputTerminalId = pane.pane.terminal_id;
      } catch {
        // Input still goes; only its clipboard routing is unknown.
      }
    }
    const rawResult = await tui.call(method, params ?? {}, 8000, () => {
      recheck();
      if (inputTerminalId)
        terminalBridge.noteTerminalInput(ws, inputTerminalId);
    });
    if (verb.recovery !== "read")
      evidence.record({
        stage: "sent",
        connection_id: route.connectionId,
        connection_generation: route.generation,
      });
    let result = rawResult;
    if (
      method === "integration.list" &&
      connection.remotePlatform !== "windows"
    ) {
      result = await enrichIntegrationVersions(result, {
        run: connection.runProcessWithCodeTimeout,
        sshHost: sshHost(),
        ping: () => connection.herdr.ping(),
      });
    }
    sendReply({ id, result }, method);
  } catch (e) {
    if (verb.recovery === "opaque" && !(e instanceof VerbRefusal))
      evidence.record({
        stage: "uncertain",
        connection_id: route.connectionId,
        connection_generation: route.generation,
        reason: (e as Error).message,
      });
    sendError(`${method}-error`, e);
  }
}

/** Browser runtime writes that change what World publishes for the host. */
const TOPOLOGY_WRITES =
  /^(workspace\.(create|close|focus|move|rename)|tab\.(create|close|focus|move|next|previous|rename)|pane\.(close|focus|focus_direction|move|resize|split|swap|zoom)|launcher\.start|worktree\.(create|open|remove))$/;

/**
 * A connection method naming a herdr-core connection (P4: Files, Git and an
 * agent's worktree). It must name the runtime generation it saw: the reply
 * is published only while that generation is current, and a retired one
 * answers "connection changed", never another generation's result.
 */
async function dispatchCoreHostRpc(
  services: RpcServices,
  ws: ServerWebSocket<unknown>,
  req: RpcRequest,
  connectionId: string,
  admission: Admission,
  evidence: ReturnType<typeof commandEvidence>,
  verb: Verb | undefined,
  action: WorldActionRun | null,
) {
  const { id, method } = req;
  const params = req.params ?? {};
  const core = services.coreControl!;
  const lease = core.manager.readyRuntimeLease(connectionId);
  const generation = lease?.generation ?? req.connection_generation;
  const refuse = (message: string) => {
    action?.settle(message);
    services.markRpcError(ws, id, message);
    services.safeSend(
      ws,
      serializeConnectionEnvelope(
        connectionId,
        { id, error: { message }, command_evidence: { stage: "refused" } },
        typeof generation === "number" ? generation : undefined,
      ),
      "core-host-refused",
    );
  };
  if (!lease?.isCurrent())
    return refuse("The host's herdr-core is not connected.");
  if (req.connection_generation !== lease.generation)
    return refuse("The host's herdr-core reconnected; look again and retry.");
  if (!answersOnCore(method)) return refuse(coreHostRefusal(method));
  admission.preconditions = () => services.clients.has(ws) && lease.isCurrent();
  admission.capabilities = () => routeCapabilities("connection");
  const publisher = createConnectionReplyPublisher({
    connectionId,
    generation: lease.generation,
    requestId: id,
    isCurrent: () => services.clients.has(ws) && lease.isCurrent(),
    send: (payload, context) => services.safeSend(ws, payload, context),
    markError: (message) => services.markRpcError(ws, id, message),
  });
  try {
    admitVerb(verb, params, admission);
    const host = core.hostRuntime(lease);
    const result = await callCoreHost(host, method, params, {
      remoteAddress: ws.remoteAddress,
      owner: ws,
      // The same notice a Herdr connection's watch sends (rpc/agent.ts).
      conversationChanged: (paneId) =>
        services.safeSend(
          ws,
          JSON.stringify({
            control: {
              type: "agent_conversation_changed",
              connection_id: connectionId,
              connection_generation: lease.generation,
              pane_id: paneId,
            },
          }),
          "agent-conversation",
        ),
    });
    if (method === "agent_conversation.watch") {
      // A closed browser stops watching (listener.ts).
      const sessions = host.agentSessions();
      let watchers = services.conversationWatchers.get(ws);
      if (!watchers) {
        watchers = new Set();
        services.conversationWatchers.set(ws, watchers);
      }
      watchers.add(sessions);
    }
    checkVerbResult(verb, result);
    if (action && lease.isCurrent())
      services.publishWorldInvalidation(connectionId, lease.generation);
    action?.settle();
    publisher.send(
      { id, result, command_evidence: evidence.get() },
      `core-${method}`,
    );
  } catch (error) {
    const message = (error as Error).message;
    services.markRpcError(ws, id, message);
    if (evidence.get().stage !== "uncertain")
      evidence.record({
        stage: error instanceof VerbRefusal ? "refused" : "failed",
        reason: message,
      });
    action?.settle(message);
    publisher.send(
      { id, error: { message }, command_evidence: evidence.get() },
      `core-${method}-error`,
    );
  }
}

/**
 * A closed runtime write World admits on the browser's behalf, once its own
 * checks passed (world-one-object 14.1): no actor may send it directly.
 */
function admittedByWorld(verb: Verb | undefined): Verb | undefined {
  if (!verb) return verb;
  return Object.freeze({
    ...verb,
    policy: Object.freeze({ ...verb.policy, browser: "allow" as const }),
  });
}

type WorldActionRun = { settle(failure?: string): void };

/** The action's one history entry, recorded with its outcome. */
function worldActionRun(
  services: RpcServices,
  ws: ServerWebSocket<unknown>,
  verb: WorldAction,
  connectionId: string,
): WorldActionRun {
  let settled = false;
  return {
    settle(failure) {
      if (settled) return;
      settled = true;
      void services.worldCli
        .recordRuntimeChange({
          command: `act ${verb}`,
          connection_id: connectionId,
          summary: actionSummary(verb, failure),
        })
        .catch((error: unknown) =>
          services.logger.warn("action history not recorded", {
            error: (error as Error).message,
            client: services.clients.has(ws),
          }),
        );
    },
  };
}
