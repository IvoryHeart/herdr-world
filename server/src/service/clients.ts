import type { ServerWebSocket } from "bun";
import {
  sendWebSocketMessage,
  WebSocketCleanupTracker,
} from "../terminal/websocket-send";
import { sanitizeConnectionError } from "../connections/manager";
import { serializeHerdrEventEnvelope } from "../connections/protocol";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import type { Logger } from "../utils/logger";
import { rpcLogLevel, shouldLogRpc } from "../utils/rpc-logging";
import type { Clock } from "./ports";

type Socket = ServerWebSocket<unknown>;

interface WebSocketCleanupSnapshot {
  client: string;
  viewedTerminals: string[];
}

/** One bounded, control-free log field. */
export function logDetail(value: string): string {
  return sanitizeConnectionError(value)
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, "?")
    .trim()
    .slice(0, 300);
}

function summarizeHerdrEvent(event: any): string {
  const type = logDetail(String(event?.event ?? event?.type ?? "unknown"));
  const data = event?.data && typeof event.data === "object" ? event.data : {};
  const ids = ["workspace_id", "tab_id", "pane_id", "agent_id", "terminal_id"]
    .map((key) => {
      const value = data[key] ?? event?.[key];
      return typeof value === "string" && value
        ? `${key}=${logDetail(value)}`
        : "";
    })
    .filter(Boolean);
  return [`type=${type}`, ...ids].join(" ");
}

/** Log a Herdr event and forward it to every browser; an invalid one is dropped. */
export function relayHerdrEvent(
  logger: Logger,
  broadcast: (line: string, context: string) => void,
  connectionId: string,
  event: unknown,
  generation: number,
): void {
  logger.debug("Herdr event", {
    connection: connectionId,
    detail: summarizeHerdrEvent(event),
  });
  try {
    broadcast(
      serializeHerdrEventEnvelope(connectionId, event, generation),
      "event",
    );
  } catch (error) {
    logger.warn("dropped invalid Herdr event", {
      connection: connectionId,
      error: sanitizeConnectionError(error),
    });
  }
}

/** The browsers connected to one service: labels, sends, cleanup, RPC logs. */
/** Per-socket state a page's socket holds elsewhere in the service. */
export type SocketOwner = {
  release(socket: Socket): void;
  drained?(socket: Socket): void;
};

export function createBrowserClients(deps: {
  logger: Logger;
  clock: Clock;
  /** Every current connection runtime, for terminal views and counts. */
  forEachRuntime(visit: (runtime: LegacyConnectionRuntime) => void): void;
  /**
   * What holds per-socket state: each is released when its page's socket
   * closes and told when the socket's send buffer drains after backpressure.
   */
  sockets?(): readonly SocketOwner[];
  countChanged?(): void;
}) {
  const { logger } = deps;
  const clients = new Set<Socket>();
  const clientIds = new WeakMap<Socket, number>();
  const clientSessions = new WeakMap<Socket, string | null>();
  let nextClientId = 1;
  let lastClientCount = 0;

  // Conversation watchers each browser registered with, for cleanup on close.
  const conversationWatchers = new WeakMap<
    Socket,
    Set<{ unwatch(owner: object): void }>
  >();

  const rpcOutcomes = new Map<string, { status: "error"; detail?: string }>();

  function clientLabel(ws: Socket): string {
    const id = clientIds.get(ws);
    return id ? `c${id}` : "unknown";
  }

  function assignClientId(ws: Socket): string {
    clientIds.set(ws, nextClientId++);
    return clientLabel(ws);
  }

  /**
   * A page's socket opened. Opens and closes log at info: a reload, a
   * reconnect and a tab the browser discarded are told apart only by these
   * lines and the close code and reason (`4000 bridge heartbeat timed out`).
   */
  function logOpened(ws: Socket): string {
    const client = assignClientId(ws);
    logger.info("client connected", { client, clients: clients.size });
    return client;
  }

  /** A page's socket closed: release what it held and log why. */
  function logClosed(ws: Socket, code: number, reason: string) {
    const { client, viewedTerminals } = webSocketCleanup.complete(ws);
    logger.info("client disconnected", {
      client,
      code,
      reason: reason ? logDetail(reason) : "none",
      clients: clients.size,
      terminals: viewedTerminals.length ? viewedTerminals.join(",") : "none",
    });
  }

  function rpcOutcomeKey(ws: Socket, id: string) {
    return `${clientLabel(ws)}\0${id}`;
  }

  function markRpcError(
    ws: Socket,
    id: string | null | undefined,
    detail?: string,
  ) {
    if (!id) return;
    rpcOutcomes.set(rpcOutcomeKey(ws, id), { status: "error", detail });
  }

  function takeRpcOutcome(ws: Socket, id: string | null) {
    if (!id) return null;
    const key = rpcOutcomeKey(ws, id);
    const outcome = rpcOutcomes.get(key) ?? null;
    rpcOutcomes.delete(key);
    return outcome;
  }

  /** `startedAt` is `clock.monotonic()` when the request arrived. */
  function logRpc(
    ws: Socket,
    method: string | null,
    startedAt: number,
    status: "ok" | "error",
    connectionId: string | null,
    detail?: string,
  ) {
    const elapsedMs = Math.round(deps.clock.monotonic() - startedAt);
    const failed = status === "error";
    if (!shouldLogRpc(method, elapsedMs, failed)) return;
    const level = rpcLogLevel({ method, status, detail });
    logger[level]("rpc completed", {
      status,
      client: clientLabel(ws),
      method: method ? logDetail(method) : "unknown",
      connection: connectionId ? logDetail(connectionId) : undefined,
      duration_ms: elapsedMs,
      detail: detail ? logDetail(detail) : undefined,
    });
  }

  function notifyBrowserClientCount() {
    if (lastClientCount !== clients.size) {
      lastClientCount = clients.size;
      deps.countChanged?.();
    }
    deps.forEachRuntime((runtime) => {
      runtime.terminalBridge.browserClientCountChanged(clients.size);
    });
  }

  const webSocketCleanup = new WebSocketCleanupTracker<
    Socket,
    WebSocketCleanupSnapshot
  >((ws) => {
    const viewedTerminals: string[] = [];
    deps.forEachRuntime((runtime) => {
      viewedTerminals.push(...runtime.terminalBridge.viewedTerminals(ws));
      runtime.terminals.closeViewer(ws);
    });
    const snapshot = {
      client: clientLabel(ws),
      viewedTerminals,
    };
    clients.delete(ws);
    for (const owner of deps.sockets?.() ?? []) owner.release(ws);
    notifyBrowserClientCount();
    return snapshot;
  });

  function safeSend(
    ws: Socket,
    payload: string,
    context = "message",
    coalesceKey?: string,
  ): boolean {
    return sendWebSocketMessage(ws, payload, {
      cleanup: () => {
        webSocketCleanup.cleanup(ws);
      },
      coalesceKey,
      context,
      warn: (message) =>
        logger.warn("websocket send failed", {
          detail: message.replace(/^\[bridge\] /, ""),
        }),
    });
  }

  /** Send one line to every connected page. */
  function broadcast(payload: string, context?: string, coalesceKey?: string) {
    for (const ws of clients) safeSend(ws, payload, context, coalesceKey);
  }

  return {
    drained: (ws: Socket) => {
      for (const owner of deps.sockets?.() ?? []) owner.drained?.(ws);
    },
    clients,
    clientSessions,
    conversationWatchers,
    clientLabel,
    logOpened,
    logClosed,
    markRpcError,
    takeRpcOutcome,
    logRpc,
    notifyBrowserClientCount,
    webSocketCleanup,
    safeSend,
    broadcast,
  };
}

export type BrowserClients = ReturnType<typeof createBrowserClients>;
