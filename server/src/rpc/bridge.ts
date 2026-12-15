import { RUNTIME_GROUPING_SETTING_KEY } from "../../../shared/hostGrouping";
import { CONTAINER_ENGINE_SETTING_KEY } from "../../../shared/containerEngine";
import { AGENT_ORDER_SETTING_KEY } from "../../../shared/worldAgentOrder";
import type { BridgeRpcContext } from "./context";
import { SHARING_SETTING_KEY } from "../../../shared/sharingSetting";

/** The longest a `?latePing` reply waits: past the page's reconnect grace. */
const MAX_LATE_PING_MS = 30_000;

/** Bridge-global methods: ping, status, assistant and pausing other clients. */
export function handleBridgeRpc(
  rpc: BridgeRpcContext,
): false | Promise<false | void> {
  const { method } = rpc;
  if (
    !(
      method === "bridge.ping" ||
      method === "bridge.status" ||
      method === "bridge.ui_settings.get" ||
      method === "bridge.ui_settings.update" ||
      method.startsWith("bridge.assistant.") ||
      method === "bridge.pause_others"
    )
  )
    return false;
  return dispatchBridgeRpc(rpc);
}

async function dispatchBridgeRpc(rpc: BridgeRpcContext): Promise<false | void> {
  const { id, method, params, sendError, sendReply, ws } = rpc;
  const {
    clients,
    connectionManager,
    connectionProfiles,
    getAssistantService,
    safeSend,
  } = rpc.services;
  if (method === "bridge.ping") {
    const reply = () => sendReply({ id, result: { ok: true } }, "bridge-ping");
    // The `?latePing` testing switch (web/src/latePing.ts): this one reply
    // comes late, as from a service busy reading a large transcript.
    const late = params?.test_delay_ms;
    if (typeof late === "number" && late > 0 && rpc.services.scheduler)
      rpc.services.scheduler.schedule(reply, Math.min(late, MAX_LATE_PING_MS));
    else reply();
    return;
  }
  if (
    method === "bridge.ui_settings.get" ||
    method === "bridge.ui_settings.update"
  ) {
    try {
      // An explicit "Group runtimes" choice is a World command, recorded in
      // history; only the browser's one-time legacy offer comes this way.
      if (
        method === "bridge.ui_settings.update" &&
        params?.key === RUNTIME_GROUPING_SETTING_KEY &&
        params.only_if_absent !== true
      )
        throw new Error("Group runtimes changes through world.command");
      // Spaces' agent order is World's fact too (world-one-object 9.2).
      if (
        method === "bridge.ui_settings.update" &&
        params?.key === AGENT_ORDER_SETTING_KEY
      )
        throw new Error("The agent order changes through world.command");
      if (
        method === "bridge.ui_settings.update" &&
        params?.key === CONTAINER_ENGINE_SETTING_KEY
      )
        throw new Error("The container engine changes through world.command");
      if (
        method === "bridge.ui_settings.update" &&
        params?.key === SHARING_SETTING_KEY
      )
        throw new Error("Sharing is turned on or off through world.command");
      const result = await rpc.services.uiSettings(method, params ?? {});
      // Every browser follows the change through the World publication.
      if (method === "bridge.ui_settings.update") rpc.services.publishWorld?.();
      sendReply({ id, result }, "ui-settings");
    } catch (error) {
      sendError("ui-settings-error", error);
    }
    return;
  }
  if (method === "bridge.status") {
    sendReply(
      {
        id,
        result: {
          clients: clients.size,
          terminals:
            connectionManager
              .defaultReadyRuntime()
              ?.terminalBridge.statusTerminals() ?? [],
          default_connection_id: connectionManager.defaultId(),
          connections: connectionProfiles.list(),
          // The page's catalogue poll: herdr-core hosts ride along, as in connections.list.
          core_connections: connectionProfiles.coreList(),
        },
      },
      "bridge-status",
    );
    return;
  }
  if (method.startsWith("bridge.assistant.")) {
    try {
      // Browser admissions must carry the selected catalogue scope. Internal
      // scheduled turns may use the service's own verified fixed scope.
      if (
        [
          "bridge.assistant.send",
          "bridge.assistant.task.create",
          "bridge.assistant.task.update",
        ].includes(method) &&
        !Array.isArray(params?.scope)
      )
        throw new Error("Invalid workspace scope");
      const result =
        method === "bridge.assistant.context"
          ? await (await getAssistantService()).workspaceCatalog()
          : method === "bridge.assistant.mentions"
            ? await (await getAssistantService()).mentionCatalog(params ?? {})
            : method === "bridge.assistant.task.get"
              ? await (await getAssistantService()).taskDetail(params ?? {})
              : await (await getAssistantService()).handle(
                  method,
                  params ?? {},
                );
      sendReply({ id, result }, "assistant-rpc");
    } catch (error) {
      sendError("assistant-rpc-error", error);
    }
    return;
  }
  if (method === "bridge.pause_others") {
    const targets = Array.from(clients).filter((client) => client !== ws);
    let pausedClients = 0;
    for (const client of targets) {
      const ok = safeSend(
        client,
        JSON.stringify({
          control: {
            type: "pause_connection",
            reason:
              "Another Herdr World client paused this connection. Resume when you want this browser to sync again.",
          },
        }),
        "pause-other-client",
      );
      if (ok) pausedClients += 1;
    }
    sendReply(
      {
        id,
        result: {
          ok: true,
          paused_clients: pausedClients,
          clients: clients.size,
        },
      },
      "bridge-pause-others",
    );
    return;
  }
  return false;
}
