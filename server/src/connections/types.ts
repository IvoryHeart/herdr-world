import type { ServerWebSocket } from "bun";

export const STARTUP_DEFAULT_CONNECTION_ID = "startup-default";
// Kept for settings written by the upstream Roamgate runtime. New World
// state uses the explicit startup connection identity.
export const LEGACY_DEFAULT_CONNECTION_ID = "legacy-default";

export type ConnectionId = string;

/** How a runtime event changes World's observation of its owning connection. */
export type RuntimeEventInvalidation =
  "activity" | "subscription-closed" | "subscription-ready";

export type ConnectionIdentity = {
  id: ConnectionId;
  label: string;
  source: string;
};

export type RuntimeEventConsumer = (
  event: unknown,
  identity: ConnectionIdentity,
  kind?: RuntimeEventInvalidation,
) => void;

export type StartupConnectionIdentity = ConnectionIdentity & {
  id: typeof STARTUP_DEFAULT_CONNECTION_ID;
  label: "Default";
  source: "startup-config";
};

export type ConnectionState =
  | "disconnected"
  | "connecting"
  | "ready"
  | "reconnecting"
  | "stopping"
  | "error";

export type ConnectionStatus = {
  id: ConnectionId;
  label: string;
  source: string;
  is_default: boolean;
  state: ConnectionState;
  generation: number;
  error?: {
    message: string;
  };
  /** Epoch ms of the next automatic attempt, while reconnecting (#1869). */
  retry_at?: number;
};

export const STARTUP_DEFAULT_CONNECTION: StartupConnectionIdentity = {
  id: STARTUP_DEFAULT_CONNECTION_ID,
  label: "Default",
  source: "startup-config",
};

/** Sends one line to a browser socket; false when it could not. */
export type SafeSend = (
  ws: ServerWebSocket<unknown>,
  payload: string,
  context?: string,
) => boolean;

/** Marks a browser's request as failed. */
export type MarkRpcError = (
  ws: ServerWebSocket<unknown>,
  id: string | null | undefined,
  detail?: string,
) => void;
