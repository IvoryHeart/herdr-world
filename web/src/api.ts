import { WORLD_ACT_METHOD } from "../../shared/worldActions";
import { RuntimeGenerationCatalogue } from "./runtimeGenerations";
import { answersOnCore, coreHostRefusal } from "../../shared/coreHostMethods";
import { createConnectionBackgroundLanes, type RpcLane } from "./rpcLanes";
import { isBridgeHello } from "./bridgeHello";
import type { BridgeControlMsg } from "./bridgeControl";
export type { BridgeControlMsg } from "./bridgeControl";
import {
  lostRequestError,
  runtimeRetired,
  type Pending,
  type RequestOwner,
} from "./bridgePending";
import type { ConnectionClient } from "./connectionClient";
import { isValidPopupPayload } from "./popupPayload";
import {
  isAssistantSnapshot,
  isAssistantTaskNotification,
} from "../../shared/assistant";
import {
  type AssistantSnapshot,
  type AssistantTaskNotification,
} from "../../shared/assistant";
import {
  WORLD_SNAPSHOT_CHUNK_CHARACTERS,
  WORLD_SNAPSHOT_MAX_CHUNKS,
  WORLD_SNAPSHOT_ADMISSION_WINDOW,
} from "../../shared/worldSnapshotChunks";
import { decodeWorldSnapshot } from "./worldSnapshotDecode";
import { clock } from "./clock";
import { type CoreTerminalPush, parseCoreTerminalPush } from "./coreWatch";
import { yieldWorldAdmissionTask } from "./world/worldObject";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";
export {
  type ConnectionLifecycleState,
  type ConnectionSummary,
  parseConnectionSummary,
} from "./connectionSummary";
import type { ConnectionSummary } from "./connectionSummary";

export interface BridgeHello {
  hello: true;
  service_incarnation?: string;
  socket?: string;
  bridge_protocol_version: number;
  default_connection_id: string;
  capabilities: {
    connection_id?: boolean;
    connection_scoped_http?: boolean;
    connection_runtime_generation?: boolean;
    world_observation_v1?: boolean;
    world_snapshot_chunks?: boolean;
    world_snapshot_chunk_admission?: boolean;
    file_reveal?: boolean;
    /** Task notifications follow Herdr's semantic notifications, not pane status. */
    herdr_task_notifications?: boolean;
    embedded_assistant?: boolean;
    [key: string]: unknown;
  };
}

export interface HerdrEventMsg {
  connection_id: string;
  connection_generation?: number;
  event: string;
  /** Some Herdr events (e.g. pane.agent_status_changed) omit data.type. */
  data: { type?: string; [k: string]: unknown };
}

export interface TerminalPush {
  connection_id: string;
  connection_generation?: number;
  terminal_id: string;
  width: number;
  height: number;
  full: boolean;
  /** Present only for endpoint full pane repaints; absent on legacy streams. */
  mouse_reporting?: boolean;
  /** Opaque identity from this terminal socket's advertised read-only resolver. */
  link_frame?: string;
  /** Absolute rows of a complete endpoint pane viewport. */
  history?: import("./terminalHistorySelection").TerminalHistoryViewport;
  /** base64-encoded ANSI bytes */
  bytes: string;
}

export interface TerminalClipboardPush {
  connection_id: string;
  connection_generation?: number;
  terminal_id: string;
  /** Standard base64 text emitted by Herdr's Clipboard server message. */
  data: string;
}

export interface PopupStatePush {
  connection_id: string;
  connection_generation?: number;
  popup: {
    terminal_id: string;
    title: string;
    width: { kind: "cells" | "percent"; value: number } | null;
    height: { kind: "cells" | "percent"; value: number } | null;
  } | null;
}

export interface TerminalClosedPush {
  connection_id: string;
  connection_generation?: number;
  terminal_id: string;
  reason?: string;
}

export { UncertainRequestError } from "./uncertainRequest";
export type { ConnectionClient } from "./connectionClient";

const STARTUP_DEFAULT_CONNECTION_ID = "startup-default";
const RPC_TIMEOUT_MS = 30000;
const CONNECT_TIMEOUT_MS = 8000;
const HEARTBEAT_INTERVAL_MS = 10000;
/** A ping unanswered this long marks World busy; the socket stays. */
const HEARTBEAT_TIMEOUT_MS = 6000;
/**
 * A ping unanswered on a silent socket this long (two probe intervals) is
 * a dead link. A stall of the service (6–10 s while it reads a large
 * transcript) is only busy: dropping every tab's socket then reloads
 * everything on a service that is already behind (#1669).
 */
const HEARTBEAT_GRACE_MS = 2 * HEARTBEAT_INTERVAL_MS;
const MAX_WS_BUFFERED_BYTES = 4 * 1024 * 1024;

/**
 * Methods that carry no connection identity. `world.act` is World's action
 * on one host's runtime, so it names the connection and generation the view
 * showed (shared/worldActions.ts).
 */
export function isBridgeGlobalMethod(method: string): boolean {
  return (
    method.startsWith("bridge.") ||
    method.startsWith("connections.") ||
    (method.startsWith("world.") && method !== WORLD_ACT_METHOD)
  );
}

export async function logoutBrowserSession(): Promise<void> {
  const response = await fetch("/api/logout", {
    method: "POST",
    credentials: "same-origin",
    headers: { "x-herdr-world-logout": "1", "x-roamgate-logout": "1" },
  });
  if (!response.ok) throw new Error("Could not log out. Please try again.");
  location.replace("/login");
}

function wsUrl(): string {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.host}/ws`;
}

function scopedPayload<T extends object>(
  connectionId: unknown,
  connectionGeneration: unknown,
  payload: T,
  requireGeneration: boolean,
): (T & { connection_id: string; connection_generation?: number }) | null {
  if (typeof connectionId !== "string" || connectionId.length === 0) {
    return null;
  }
  const validGeneration =
    typeof connectionGeneration === "number" &&
    Number.isSafeInteger(connectionGeneration) &&
    connectionGeneration >= 0;
  if (requireGeneration && !validGeneration) return null;
  return {
    ...payload,
    connection_id: connectionId,
    ...(validGeneration ? { connection_generation: connectionGeneration } : {}),
  };
}

/**
 * Client for the same-origin Herdr World service (WebSocket).
 *
 * Downstream RPC: { id, method, params, connection_id }
 * Global RPC:     { id, method, params }
 * Scoped replies and pushes carry a top-level connection_id.
 */
export class Bridge {
  /** Bridge-global transport identity; focus changes do not advance it. */
  get connectionEpoch() {
    return this.transportEpoch;
  }
  private ws: WebSocket | null = null;
  private seq = 0;
  private pending = new Map<string, Pending>();
  private backgroundLanes = createConnectionBackgroundLanes();
  private eventHandlers = new Set<(e: HerdrEventMsg) => void>();
  private assistantHandlers = new Set<(snapshot: AssistantSnapshot) => void>();
  private assistantNotificationHandlers = new Set<
    (notification: AssistantTaskNotification) => void
  >();
  private terminalHandlers = new Set<(t: TerminalPush) => void>();
  private terminalClipboardHandlers = new Set<
    (clipboard: TerminalClipboardPush) => void
  >();
  private terminalClosedHandlers = new Set<
    (closed: TerminalClosedPush) => void
  >();
  private popupHandlers = new Set<(popup: PopupStatePush) => void>();
  /** Watched herdr-core terminals, by the page's own stream key. */
  private coreTerminalHandlers = new Map<
    string,
    (push: CoreTerminalPush) => void
  >();
  private statusHandlers = new Set<(s: ConnectionStatus) => void>();
  private controlHandlers = new Set<(c: BridgeControlMsg) => void>();
  private helloHandlers = new Set<(hello: BridgeHello) => void>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatInFlight = false;
  private _busy = false;
  private busyHandlers = new Set<(busy: boolean) => void>();
  /** When the current socket last delivered anything (Date.now). */
  private lastInboundAt = 0;
  private reconnectEnabled = true;
  private _status: ConnectionStatus = "disconnected";
  private _activeConnectionId = STARTUP_DEFAULT_CONNECTION_ID;
  private _clientGeneration = 0;
  private transportEpoch = 0;
  private _hello: BridgeHello | null = null;
  private helloAcceptedForSocket = false;
  private readonly runtimeGenerations = new Map<string, number>();
  private readonly runtimeLeases = new Map<string, object>();
  private readonly runtimeCatalogue = new RuntimeGenerationCatalogue(
    this.runtimeGenerations,
    this.runtimeLeases,
  );
  /** Page-local hosts (`?scene=town-scale`), served instead of the service. */
  synthetic: ((id: string) => ConnectionClient | null) | null = null;

  constructor(
    private readonly connectTimeoutMs = CONNECT_TIMEOUT_MS,
    private readonly reconnectDelayMs = 1500,
    private readonly decodeSnapshot = decodeWorldSnapshot,
    private readonly heartbeatTimeoutMs = HEARTBEAT_TIMEOUT_MS,
    private readonly heartbeatGraceMs = HEARTBEAT_GRACE_MS,
  ) {}

  /** A ping is late on an open socket: World is busy, not gone. */
  get busy() {
    return this._busy;
  }

  onBusy(cb: (busy: boolean) => void): () => void {
    this.busyHandlers.add(cb);
    return () => this.busyHandlers.delete(cb);
  }

  private setBusy(busy: boolean) {
    if (this._busy === busy) return;
    this._busy = busy;
    this.busyHandlers.forEach((h) => h(busy));
  }

  get status() {
    return this._status;
  }

  get activeConnectionId() {
    return this._activeConnectionId;
  }

  get clientGeneration() {
    return this._clientGeneration;
  }

  get hello() {
    return this._hello;
  }

  setConnectionRuntimeGenerations(
    connections: Array<
      Pick<ConnectionSummary, "id" | "generation"> &
        Partial<Pick<ConnectionSummary, "state">>
    >,
  ): void {
    this.runtimeCatalogue.setHosts(connections);
    this.rejectRetiredRuntimeRequests();
  }
  setCoreRuntimeGenerations(
    connections: Array<{ id: string; generation: number }>,
  ): void {
    this.runtimeCatalogue.setCore(connections);
    this.rejectRetiredRuntimeRequests();
  }
  private rejectRetiredRuntimeRequests(): void {
    this.rejectPending("connection runtime generation is unavailable", (p) =>
      runtimeRetired(p, this.runtimeGenerations),
    );
  }

  private pushGenerationMatches(
    connectionId: unknown,
    connectionGeneration: unknown,
  ): boolean {
    if (!this.helloAcceptedForSocket) return false;
    if (this._hello?.capabilities?.connection_runtime_generation !== true) {
      return true;
    }
    return (
      typeof connectionId === "string" &&
      this.runtimeGenerations.get(connectionId) === connectionGeneration
    );
  }

  /**
   * Select the compatibility routing target. Explicit runtime clients are
   * independent of this legacy focus lease.
   */
  setActiveConnection(connectionId: string): number {
    if (!connectionId) throw new Error("invalid connection_id");
    if (connectionId === this._activeConnectionId)
      return this._clientGeneration;
    this._activeConnectionId = connectionId;
    return this.advanceActiveConnectionGeneration();
  }

  /** Invalidate the legacy active client; runtime retirement uses the catalogue. */
  advanceActiveConnectionGeneration(): number {
    this._clientGeneration += 1;
    this.rejectPending(
      "connection changed during request",
      (pending) => pending.connectionId !== null && pending.legacyActiveLease,
    );
    return this._clientGeneration;
  }

  /** Explicit generation clients own a runtime lease; omission is legacy active-host admission only. */
  connection(
    connectionId = this._activeConnectionId,
    serverRuntimeGeneration: number | null = null,
  ): ConnectionClient {
    const synthetic = this.synthetic?.(connectionId);
    if (synthetic) return synthetic;
    const generation = this._clientGeneration;
    const transportEpoch = this.transportEpoch;
    const runtimeLease = this.runtimeLeases.get(connectionId);
    const legacyActiveLease = serverRuntimeGeneration === null;
    const requiresRuntimeGeneration = () =>
      this._hello?.capabilities?.connection_runtime_generation === true;
    const isCurrent = () =>
      this.helloAcceptedForSocket &&
      transportEpoch === this.transportEpoch &&
      (legacyActiveLease
        ? generation === this._clientGeneration &&
          connectionId === this._activeConnectionId &&
          !requiresRuntimeGeneration()
        : requiresRuntimeGeneration() &&
          runtimeLease !== undefined &&
          this.runtimeLeases.get(connectionId) === runtimeLease &&
          this.runtimeGenerations.get(connectionId) ===
            serverRuntimeGeneration);
    const acceptsServerGeneration = (value: unknown) =>
      isCurrent() &&
      (!requiresRuntimeGeneration() ||
        (serverRuntimeGeneration !== null &&
          value === serverRuntimeGeneration));
    const send = (
      method: string,
      params: Record<string, unknown>,
      timeoutMs: number | null,
      options?: Parameters<ConnectionClient["call"]>[3],
    ): Promise<any> => {
      if (!this.helloAcceptedForSocket) {
        return Promise.reject(new Error("bridge hello is unavailable"));
      }
      // A herdr-core connection answers only Files, Git, worktrees and Chat;
      // a Herdr-only call never leaves the page for it.
      // World's action names the method it runs (shared/worldActions.ts).
      const runs =
        method === WORLD_ACT_METHOD ? String(params.verb ?? method) : method;
      if (this.runtimeCatalogue.isCore(connectionId) && !answersOnCore(runs))
        return Promise.reject(new Error(coreHostRefusal(runs)));
      if (
        transportEpoch !== this.transportEpoch ||
        (legacyActiveLease &&
          (generation !== this._clientGeneration ||
            connectionId !== this._activeConnectionId))
      ) {
        return Promise.reject(new Error("connection changed during request"));
      }
      if (
        (!legacyActiveLease &&
          (!requiresRuntimeGeneration() ||
            runtimeLease === undefined ||
            this.runtimeLeases.get(connectionId) !== runtimeLease)) ||
        (requiresRuntimeGeneration() &&
          (serverRuntimeGeneration === null ||
            this.runtimeGenerations.get(connectionId) !==
              serverRuntimeGeneration))
      ) {
        return Promise.reject(
          new Error("connection runtime generation is unavailable"),
        );
      }
      return this.callScoped(
        connectionId,
        generation,
        serverRuntimeGeneration,
        method,
        params,
        timeoutMs,
        legacyActiveLease,
        options?.lane ?? "interactive",
      );
    };
    return {
      connectionId,
      generation,
      serverRuntimeGeneration,
      call: (method, params = {}, timeoutMs = RPC_TIMEOUT_MS, options) => {
        if (options?.lane !== "background")
          return send(method, params, timeoutMs, options);
        return this.backgroundLanes.run(
          connectionId,
          `${transportEpoch}:${generation}:${serverRuntimeGeneration}`,
          method,
          params,
          () => send(method, params, timeoutMs, options),
        );
      },
      isCurrent,
      acceptsServerGeneration,
    };
  }

  private setStatus(s: ConnectionStatus) {
    if (this._status === s) return;
    if (s !== "connected") this.setBusy(false);
    this._status = s;
    this.statusHandlers.forEach((h) => h(s));
  }

  connect() {
    this.reconnectEnabled = true;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    this.setStatus("connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl());
    } catch {
      this.handleDisconnect(null, "bridge connection could not be opened");
      return;
    }
    this.ws = ws;
    this.helloAcceptedForSocket = false;
    this.connectTimer = setTimeout(() => {
      if (this.ws !== ws || this.helloAcceptedForSocket) return;
      this.forceReconnect(
        ws.readyState === WebSocket.CONNECTING
          ? "bridge connection timed out"
          : "bridge hello timed out",
      );
    }, this.connectTimeoutMs);

    ws.onopen = () => {
      // A TCP/WebSocket open is not a usable bridge connection. Keep the
      // connecting state and deadline until a valid, unscoped hello arrives.
      if (this.ws !== ws) return;
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.lastInboundAt = Date.now();
      this.onMessage(ev.data);
    };
    ws.onerror = () => {
      // onclose will handle reconnect.
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      if (event?.code === 4001) {
        this.disconnect("logged out");
        // Clear the shared cookie in every tab before navigating. A close frame
        // can arrive before the initiating tab receives its logout response.
        void logoutBrowserSession().catch(() => location.replace("/login"));
        return;
      }
      this.handleDisconnect(ws, "bridge disconnected");
    };
  }

  disconnect(reason = "bridge connection paused") {
    this.reconnectEnabled = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const ws = this.ws;
    this.ws = null;
    this._hello = null;
    this.helloAcceptedForSocket = false;
    this.clearConnectTimer();
    this.stopHeartbeat();
    this.transportEpoch += 1;
    this.advanceActiveConnectionGeneration();
    this.rejectPending(reason);
    if (ws) {
      try {
        ws.close(1000, reason.slice(0, 120));
      } catch {
        // Ignore close errors; the socket is already considered inactive.
      }
    }
    this.setStatus("disconnected");
  }

  private startHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (!this.ws) return;
      // A socket that stopped being open without a close event is gone.
      if (this.ws.readyState !== WebSocket.OPEN) {
        if (this.ws.readyState !== WebSocket.CONNECTING)
          this.probeConnectionNow();
        return;
      }
      this.runHeartbeatProbe(this.heartbeatGraceMs);
    }, HEARTBEAT_INTERVAL_MS);
  }

  private runHeartbeatProbe(deadAfterMs: number) {
    if (this.heartbeatInFlight) return;
    this.heartbeatInFlight = true;
    const sentAt = Date.now();
    // Late but on an open socket: World is busy. The page keeps its socket,
    // its pending reads and what it shows; the ping keeps waiting.
    const late = clock.setTimeout(() => {
      if (this._status === "connected" && this.lastInboundAt <= sentAt)
        this.setBusy(true);
    }, this.heartbeatTimeoutMs);
    this.call("bridge.ping", {}, deadAfterMs).then(
      () => {
        clock.clearTimeout(late);
        this.heartbeatInFlight = false;
        this.setBusy(false);
      },
      () => {
        clock.clearTimeout(late);
        this.heartbeatInFlight = false;
        // A slow link that still delivers is alive: the ping's reply waits
        // behind what the service sent before it (snapshots and frames
        // during an agent move). Closing it then drops the replies still on
        // their way, so only a socket silent for the whole wait is dead.
        if (this.lastInboundAt > sentAt) {
          this.setBusy(false);
          return;
        }
        // A rejected ping can also arrive because the socket was already
        // torn down (rejectPending during handleDisconnect). Only a live
        // connection may be force-reconnected; otherwise the extra
        // handleDisconnect would advance the client generation a second
        // time without a status transition, silently desyncing every
        // generation-scoped client captured at the first transition.
        if (this._status === "connected") {
          this.forceReconnect("bridge heartbeat timed out");
        }
      },
    );
  }

  /**
   * Probes a seemingly connected socket right away. Mobile operating systems
   * can kill the WebSocket while the page is frozen without ever delivering
   * a close event, so on a foreground resume the next scheduled heartbeat
   * tick would be the first time a dead connection is noticed.
   */
  probeConnectionNow() {
    if (this._status !== "connected") return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      // The close event never fired (the OS froze the page first), so drop
      // the stale socket instead of waiting for the heartbeat interval.
      this.forceReconnect("bridge socket is no longer open");
      return;
    }
    // After a freeze a silent socket is likelier dead than World busy, so
    // the resume probe keeps the short deadline.
    this.runHeartbeatProbe(this.heartbeatTimeoutMs);
  }

  private stopHeartbeat() {
    if (!this.heartbeatTimer) return;
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
    this.heartbeatInFlight = false;
  }

  private clearConnectTimer() {
    if (!this.connectTimer) return;
    clearTimeout(this.connectTimer);
    this.connectTimer = null;
  }

  private rejectPending(
    message: string,
    predicate: (pending: Pending) => boolean = () => true,
  ) {
    for (const [id, pending] of this.pending) {
      if (!predicate(pending)) continue;
      if (pending.timer !== null) clearTimeout(pending.timer);
      pending.decodeAbort?.abort();
      pending.reject(lostRequestError(pending, message));
      this.pending.delete(id);
    }
  }

  private handleDisconnect(ws: WebSocket | null, reason: string) {
    if (ws && this.ws !== ws) return;
    // Defense in depth: once fully torn down, handleDisconnect is
    // idempotent. Stale close events are filtered by the socket-identity
    // check above and the heartbeat probe only force-reconnects a live
    // connection, but no current or future forceReconnect path may advance
    // the client generation twice without a status transition: listeners
    // captured the first advance and would never learn the second.
    if (!ws && this.ws === null && this._status === "disconnected") return;
    this.ws = null;
    this._hello = null;
    this.helloAcceptedForSocket = false;
    this.clearConnectTimer();
    this.stopHeartbeat();
    this.transportEpoch += 1;
    this.advanceActiveConnectionGeneration();
    this.setStatus("disconnected");
    this.rejectPending(reason);
    if (this.reconnectEnabled && !this.reconnectTimer) {
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, this.reconnectDelayMs);
    }
  }

  private forceReconnect(reason: string) {
    const ws = this.ws;
    if (ws) {
      try {
        ws.close(4000, reason.slice(0, 120));
      } catch {
        // Some browsers throw if the close reason is not accepted.
      }
    }
    this.handleDisconnect(ws, reason);
  }

  private onMessage(raw: string) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
    // pi-lens-ignore: no-unsafe-dictionary-any
    const msg = parsed as Record<string, any>;
    const owns = (field: string) =>
      Object.prototype.hasOwnProperty.call(msg, field);
    const hasHello = owns("hello");
    const hasReply = owns("id") || owns("result") || owns("error");
    const hasEvent = owns("event");
    const hasTerminal = owns("terminal");
    const hasClipboard = owns("terminal_clipboard");
    const hasTerminalClosed = owns("terminal_closed");
    const hasPopup = owns("popup");
    const hasControl = owns("control");
    const hasAssistant = owns("assistant");
    const hasAssistantNotification = owns("assistant_notification");
    const hasCoreTerminal = owns("core_terminal");
    const kindCount = [
      hasCoreTerminal,
      hasHello,
      hasReply,
      hasEvent,
      hasTerminal,
      hasClipboard,
      hasTerminalClosed,
      hasPopup,
      hasControl,
      hasAssistant,
      hasAssistantNotification,
    ].filter(Boolean).length;
    if (kindCount !== 1) return;

    if (hasHello) {
      if (this.helloAcceptedForSocket || !isBridgeHello(msg)) return;
      this.helloAcceptedForSocket = true;
      this._hello = msg;
      this.clearConnectTimer();
      if (this._activeConnectionId === STARTUP_DEFAULT_CONNECTION_ID) {
        this.setActiveConnection(msg.default_connection_id);
      }
      this.helloHandlers.forEach((handler) => handler(msg));
      this.setStatus("connected");
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.startHeartbeat();
      return;
    }

    if (!this.helloAcceptedForSocket) return;

    if (hasCoreTerminal) {
      // Bridge-scoped: the stream key is this page's own, not a connection's.
      if (owns("connection_id") || owns("connection_generation")) return;
      const push = parseCoreTerminalPush(msg.core_terminal);
      if (push) this.coreTerminalHandlers.get(push.stream)?.(push);
      return;
    }

    if (hasAssistant) {
      if (
        this._hello?.capabilities.embedded_assistant !== true ||
        owns("connection_id") ||
        owns("connection_generation") ||
        !isAssistantSnapshot(msg.assistant)
      )
        return;
      this.assistantHandlers.forEach((handler) => handler(msg.assistant));
      return;
    }

    if (hasAssistantNotification) {
      if (
        this._hello?.capabilities.embedded_assistant !== true ||
        owns("connection_id") ||
        owns("connection_generation") ||
        !isAssistantTaskNotification(msg.assistant_notification)
      )
        return;
      this.assistantNotificationHandlers.forEach((handler) =>
        handler(msg.assistant_notification),
      );
      return;
    }

    if (hasReply && owns("world_snapshot_chunk")) {
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      const chunk = msg.world_snapshot_chunk;
      if (
        !pending.acceptsChunks ||
        pending.decodeAbort !== undefined ||
        pending.method !== "world.snapshot" ||
        pending.connectionId !== null ||
        owns("connection_id") ||
        owns("connection_generation") ||
        owns("result") ||
        owns("error") ||
        !chunk ||
        typeof chunk !== "object" ||
        !Number.isInteger(chunk.total) ||
        chunk.total < 1 ||
        chunk.total > WORLD_SNAPSHOT_MAX_CHUNKS ||
        !Number.isInteger(chunk.index) ||
        chunk.index !== (pending.chunks?.parts.length ?? 0) ||
        chunk.index >= chunk.total ||
        typeof chunk.data !== "string" ||
        chunk.data.length > WORLD_SNAPSHOT_CHUNK_CHARACTERS ||
        (pending.chunks && pending.chunks.total !== chunk.total)
      ) {
        this.pending.delete(msg.id);
        pending.decodeAbort?.abort();
        if (pending.timer !== null) clearTimeout(pending.timer);
        pending.reject(new Error("invalid World snapshot chunk"));
        return;
      }
      pending.chunks ??= { total: chunk.total, parts: [] };
      pending.chunks.parts.push(chunk.data);
      if (
        pending.acceptsChunkAdmission &&
        (chunk.index + 1) % WORLD_SNAPSHOT_ADMISSION_WINDOW === 0 &&
        chunk.index + 1 < chunk.total
      ) {
        const socket = this.ws;
        void yieldWorldAdmissionTask().then(() => {
          if (
            !socket ||
            this.ws !== socket ||
            socket.readyState !== WebSocket.OPEN ||
            this.pending.get(msg.id) !== pending ||
            pending.transportEpoch !== this.transportEpoch
          )
            return;
          try {
            socket.send(
              JSON.stringify({
                world_snapshot_admitted: { id: msg.id, index: chunk.index },
              }),
            );
          } catch {
            this.forceReconnect("World snapshot admission could not be sent");
          }
        });
      }
      if (pending.chunks.parts.length !== chunk.total) return;
      const parts = pending.chunks.parts;
      pending.chunks = undefined;
      pending.decodeAbort = new AbortController();
      void this.decodeSnapshot(parts, pending.decodeAbort.signal).then(
        (result) => {
          if (
            this.pending.get(msg.id) !== pending ||
            pending.transportEpoch !== this.transportEpoch ||
            pending.decodeAbort?.signal.aborted
          )
            return;
          this.pending.delete(msg.id);
          if (pending.timer !== null) clearTimeout(pending.timer);
          pending.resolve(result);
        },
        (error) => {
          if (this.pending.get(msg.id) !== pending) return;
          this.pending.delete(msg.id);
          if (pending.timer !== null) clearTimeout(pending.timer);
          pending.reject(
            error instanceof Error
              ? error
              : new Error("invalid World snapshot response"),
          );
        },
      );
      return;
    }
    if (hasReply) {
      const hasResult = owns("result");
      const hasError = owns("error");
      if (
        typeof msg.id !== "string" ||
        !this.pending.has(msg.id) ||
        hasResult === hasError
      ) {
        return;
      }
      const pending = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      if (pending.timer !== null) clearTimeout(pending.timer);
      if (pending.decodeAbort) {
        pending.decodeAbort.abort();
        pending.reject(
          new Error("duplicate World snapshot response during decoding"),
        );
        return;
      }
      const requiresRuntimeGeneration =
        this._hello?.capabilities?.connection_runtime_generation === true;
      if (
        pending.connectionId === null &&
        (owns("connection_id") || owns("connection_generation"))
      ) {
        pending.reject(
          new Error("global response contains connection identity"),
        );
      } else if (
        pending.connectionId !== null &&
        msg.connection_id !== pending.connectionId
      ) {
        pending.reject(new Error("response connection_id mismatch"));
      } else if (
        pending.connectionId !== null &&
        requiresRuntimeGeneration &&
        msg.connection_generation !== pending.serverRuntimeGeneration
      ) {
        pending.reject(new Error("response connection_generation mismatch"));
      } else if (
        pending.connectionId !== null &&
        (pending.transportEpoch !== this.transportEpoch ||
          (pending.legacyActiveLease &&
            pending.clientGeneration !== this._clientGeneration) ||
          (pending.serverRuntimeGeneration !== null &&
            (this.runtimeGenerations.get(pending.connectionId) !==
              pending.serverRuntimeGeneration ||
              this.runtimeLeases.get(pending.connectionId) !==
                pending.runtimeLease)))
      ) {
        pending.reject(new Error("connection changed during request"));
      } else if (
        hasError &&
        (!msg.error ||
          typeof msg.error !== "object" ||
          typeof msg.error.message !== "string")
      ) {
        pending.reject(new Error("invalid error response"));
      } else if (hasError) {
        pending.reject(new Error(msg.error.message));
      } else {
        pending.resolve(msg.result);
      }
      return;
    }

    if (hasEvent) {
      if (
        typeof msg.event !== "string" ||
        !msg.data ||
        typeof msg.data !== "object" ||
        Array.isArray(msg.data) ||
        !this.pushGenerationMatches(
          msg.connection_id,
          msg.connection_generation,
        )
      ) {
        return;
      }
      const event = scopedPayload(
        msg.connection_id,
        msg.connection_generation,
        { event: msg.event, data: msg.data },
        this._hello?.capabilities?.connection_runtime_generation === true,
      );
      if (event) this.eventHandlers.forEach((handler) => handler(event));
      return;
    }

    if (hasTerminal) {
      if (
        !msg.terminal ||
        typeof msg.terminal !== "object" ||
        typeof msg.terminal.terminal_id !== "string" ||
        msg.terminal.terminal_id.length === 0 ||
        typeof msg.terminal.width !== "number" ||
        !Number.isSafeInteger(msg.terminal.width) ||
        msg.terminal.width < 0 ||
        typeof msg.terminal.height !== "number" ||
        !Number.isSafeInteger(msg.terminal.height) ||
        msg.terminal.height < 0 ||
        typeof msg.terminal.full !== "boolean" ||
        typeof msg.terminal.bytes !== "string" ||
        !this.pushGenerationMatches(
          msg.connection_id,
          msg.connection_generation,
        )
      ) {
        return;
      }
      const terminal = scopedPayload(
        msg.connection_id,
        msg.connection_generation,
        msg.terminal,
        this._hello?.capabilities?.connection_runtime_generation === true,
      );
      if (terminal) {
        this.terminalHandlers.forEach((handler) => handler(terminal));
      }
      return;
    }

    if (hasClipboard) {
      if (
        !msg.terminal_clipboard ||
        typeof msg.terminal_clipboard !== "object" ||
        typeof msg.terminal_clipboard.terminal_id !== "string" ||
        msg.terminal_clipboard.terminal_id.length === 0 ||
        typeof msg.terminal_clipboard.data !== "string" ||
        !this.pushGenerationMatches(
          msg.connection_id,
          msg.connection_generation,
        )
      ) {
        return;
      }
      const clipboard = scopedPayload(
        msg.connection_id,
        msg.connection_generation,
        msg.terminal_clipboard,
        this._hello?.capabilities?.connection_runtime_generation === true,
      );
      if (clipboard) {
        this.terminalClipboardHandlers.forEach((handler) => handler(clipboard));
      }
      return;
    }

    if (hasTerminalClosed) {
      if (
        !msg.terminal_closed ||
        typeof msg.terminal_closed !== "object" ||
        typeof msg.terminal_closed.terminal_id !== "string" ||
        msg.terminal_closed.terminal_id.length === 0 ||
        !this.pushGenerationMatches(
          msg.connection_id,
          msg.connection_generation,
        )
      ) {
        return;
      }
      const closed = scopedPayload(
        msg.connection_id,
        msg.connection_generation,
        msg.terminal_closed,
        this._hello?.capabilities?.connection_runtime_generation === true,
      );
      if (closed) {
        this.terminalClosedHandlers.forEach((handler) => handler(closed));
      }
      return;
    }

    if (hasPopup) {
      if (
        !isValidPopupPayload(msg.popup) ||
        !this.pushGenerationMatches(
          msg.connection_id,
          msg.connection_generation,
        )
      ) {
        return;
      }
      const popup = scopedPayload(
        msg.connection_id,
        msg.connection_generation,
        { popup: msg.popup },
        this._hello?.capabilities?.connection_runtime_generation === true,
      );
      if (popup) this.popupHandlers.forEach((handler) => handler(popup));
      return;
    }

    if (
      msg.control &&
      typeof msg.control === "object" &&
      typeof msg.control.type === "string"
    ) {
      this.controlHandlers.forEach((handler) =>
        handler(msg.control as BridgeControlMsg),
      );
    }
  }

  private sendCall(
    connectionId: string | null,
    clientGeneration: number,
    serverRuntimeGeneration: number | null,
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number | null,
    legacyActiveLease = false,
    lane: RpcLane = "interactive",
    owner?: RequestOwner,
  ): Promise<any> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("not connected to bridge"));
    }
    if (ws.bufferedAmount > MAX_WS_BUFFERED_BYTES) {
      this.forceReconnect("bridge send buffer is full");
      return Promise.reject(new Error("bridge send buffer is full"));
    }
    const id = `c${++this.seq}_${Date.now().toString(36)}`;
    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs === null
          ? null
          : setTimeout(() => {
              this.pending.get(id)?.decodeAbort?.abort();
              if (this.pending.delete(id)) {
                const lost = { connectionId, owner, method };
                reject(lostRequestError(lost, `timeout: ${method}`));
              }
            }, timeoutMs);
      this.pending.set(id, {
        resolve,
        reject,
        timer,
        connectionId,
        clientGeneration,
        serverRuntimeGeneration,
        transportEpoch: this.transportEpoch,
        legacyActiveLease,
        method,
        owner,
        acceptsChunks:
          connectionId === null &&
          method === "world.snapshot" &&
          this._hello?.capabilities.world_snapshot_chunks === true,
        acceptsChunkAdmission:
          connectionId === null &&
          method === "world.snapshot" &&
          this._hello?.capabilities.world_snapshot_chunks === true &&
          this._hello?.capabilities.world_snapshot_chunk_admission === true,
        runtimeLease:
          connectionId === null
            ? undefined
            : this.runtimeLeases.get(connectionId),
      });
      try {
        ws.send(
          JSON.stringify({
            id,
            method,
            params,
            ...(lane === "background" ? { lane } : {}),
            ...(connectionId === null &&
            method === "world.snapshot" &&
            this._hello?.capabilities.world_snapshot_chunks === true
              ? { accept_world_snapshot_chunks: true }
              : {}),
            ...(connectionId === null &&
            method === "world.snapshot" &&
            this._hello?.capabilities.world_snapshot_chunks === true &&
            this._hello?.capabilities.world_snapshot_chunk_admission === true
              ? { accept_world_snapshot_chunk_admission: true }
              : {}),
            ...(connectionId === null
              ? {}
              : {
                  connection_id: connectionId,
                  ...(serverRuntimeGeneration === null
                    ? {}
                    : { connection_generation: serverRuntimeGeneration }),
                }),
          }),
        );
      } catch (error) {
        if (timer !== null) clearTimeout(timer);
        this.pending.delete(id);
        this.forceReconnect("bridge send failed");
        reject(
          connectionId === null && !owner
            ? (error as Error)
            : lostRequestError({ connectionId, owner, method }, "send failed"),
        );
      }
    });
  }

  private callScoped(
    connectionId: string,
    generation: number,
    serverRuntimeGeneration: number | null,
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number | null,
    legacyActiveLease = false,
    lane: RpcLane = "interactive",
  ): Promise<any> {
    if (isBridgeGlobalMethod(method)) {
      return Promise.reject(
        new Error(`global RPC cannot use a connection client: ${method}`),
      );
    }
    return this.sendCall(
      connectionId,
      generation,
      serverRuntimeGeneration,
      method,
      params,
      timeoutMs,
      legacyActiveLease,
      lane,
    );
  }

  /**
   * Compatibility entry point. Global methods remain global; every downstream
   * method is explicitly scoped to the current browser routing lease.
   */
  call(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs: number | null = RPC_TIMEOUT_MS,
    options?: Parameters<ConnectionClient["call"]>[3] & {
      /** A global World write for one runtime (bridgePending.ts). */
      owner?: RequestOwner;
    },
  ): Promise<any> {
    if (isBridgeGlobalMethod(method)) {
      return this.sendCall(
        null,
        this._clientGeneration,
        null,
        method,
        params,
        timeoutMs,
        false,
        "interactive",
        options?.owner,
      );
    }
    if (!this.helloAcceptedForSocket) {
      return Promise.reject(new Error("bridge hello is unavailable"));
    }
    const serverRuntimeGeneration =
      this._hello?.capabilities?.connection_runtime_generation === true
        ? (this.runtimeGenerations.get(this._activeConnectionId) ?? null)
        : null;
    if (
      this._hello?.capabilities?.connection_runtime_generation === true &&
      serverRuntimeGeneration === null
    ) {
      return Promise.reject(
        new Error("connection runtime generation is unavailable"),
      );
    }
    const connectionId = this._activeConnectionId;
    const clientGeneration = this._clientGeneration;
    const transportEpoch = this.transportEpoch;
    const send = () => {
      if (
        connectionId !== this._activeConnectionId ||
        clientGeneration !== this._clientGeneration ||
        transportEpoch !== this.transportEpoch
      )
        return Promise.reject(new Error("connection changed during request"));
      if (
        serverRuntimeGeneration !== null &&
        this.runtimeGenerations.get(connectionId) !== serverRuntimeGeneration
      )
        return Promise.reject(
          new Error("connection runtime generation is unavailable"),
        );
      return this.callScoped(
        connectionId,
        clientGeneration,
        serverRuntimeGeneration,
        method,
        params,
        timeoutMs,
        true,
        options?.lane ?? "interactive",
      );
    };
    if (options?.lane !== "background") return send();
    return this.backgroundLanes.run(
      connectionId,
      `legacy:${transportEpoch}:${clientGeneration}:${serverRuntimeGeneration}`,
      method,
      params,
      send,
    );
  }

  onHello(cb: (hello: BridgeHello) => void): () => void {
    this.helloHandlers.add(cb);
    if (this._hello) cb(this._hello);
    return () => this.helloHandlers.delete(cb);
  }

  private scopedHandler<
    T extends { connection_id: string; connection_generation?: number },
  >(cb: (message: T) => void, client?: ConnectionClient): (message: T) => void {
    return client
      ? (message) => {
          if (
            client.isCurrent() &&
            message.connection_id === client.connectionId &&
            client.acceptsServerGeneration(message.connection_generation)
          )
            cb(message);
        }
      : cb;
  }

  onAssistant(cb: (snapshot: AssistantSnapshot) => void): () => void {
    this.assistantHandlers.add(cb);
    return () => this.assistantHandlers.delete(cb);
  }

  onAssistantNotification(
    cb: (notification: AssistantTaskNotification) => void,
  ): () => void {
    this.assistantNotificationHandlers.add(cb);
    return () => this.assistantNotificationHandlers.delete(cb);
  }

  onEvent(
    cb: (event: HerdrEventMsg) => void,
    client?: ConnectionClient,
  ): () => void {
    const handler = this.scopedHandler(cb, client);
    this.eventHandlers.add(handler);
    return () => this.eventHandlers.delete(handler);
  }

  onTerminal(
    cb: (terminal: TerminalPush) => void,
    client?: ConnectionClient,
  ): () => void {
    const handler = this.scopedHandler(cb, client);
    this.terminalHandlers.add(handler);
    return () => this.terminalHandlers.delete(handler);
  }

  /** Pushes for one watched core terminal; the key is chosen by the page. */
  onCoreTerminal(
    stream: string,
    cb: (push: CoreTerminalPush) => void,
  ): () => void {
    this.coreTerminalHandlers.set(stream, cb);
    return () => {
      if (this.coreTerminalHandlers.get(stream) === cb)
        this.coreTerminalHandlers.delete(stream);
    };
  }

  onTerminalClipboard(
    cb: (clipboard: TerminalClipboardPush) => void,
    client?: ConnectionClient,
  ): () => void {
    const handler = this.scopedHandler(cb, client);
    this.terminalClipboardHandlers.add(handler);
    return () => this.terminalClipboardHandlers.delete(handler);
  }

  onPopup(
    cb: (popup: PopupStatePush) => void,
    client?: ConnectionClient,
  ): () => void {
    const handler = this.scopedHandler(cb, client);
    this.popupHandlers.add(handler);
    return () => this.popupHandlers.delete(handler);
  }

  onTerminalClosed(
    cb: (closed: TerminalClosedPush) => void,
    client?: ConnectionClient,
  ): () => void {
    const handler = this.scopedHandler(cb, client);
    this.terminalClosedHandlers.add(handler);
    return () => this.terminalClosedHandlers.delete(handler);
  }

  onStatus(cb: (status: ConnectionStatus) => void): () => void {
    this.statusHandlers.add(cb);
    cb(this._status);
    return () => this.statusHandlers.delete(cb);
  }

  onControl(cb: (control: BridgeControlMsg) => void): () => void {
    this.controlHandlers.add(cb);
    return () => this.controlHandlers.delete(cb);
  }
}

export const bridge = new Bridge();
