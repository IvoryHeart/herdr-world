import { useState } from "react";
import { bridge, type ConnectionLifecycleState } from "../api";
import { reconnectConnectionProfile } from "../connectionProfiles";
import { store } from "../store";
import { worldRuntimeStore } from "./runtimeStore";
import { useHostConnectionNotice } from "./HostConnectionNotice";
import "./connectionRecovery.css";

/** Reuse the existing profile recovery verb, always on the captured host ID. */
export async function reconnectCachedHost(
  connectionId: string,
  deps?: {
    call(method: string, params: Record<string, unknown>): Promise<unknown>;
    refresh(): Promise<unknown>;
  },
) {
  const call = deps?.call ?? ((method, params) => bridge.call(method, params));
  const refresh =
    deps?.refresh ??
    (async () => {
      await store.refreshConnections();
      await worldRuntimeStore.refresh();
    });
  try {
    await reconnectConnectionProfile({ connectionId, call });
  } finally {
    await refresh().catch(() => undefined);
  }
}

/**
 * A stale host's recovery line on Town's building and reception and the
 * Board's host zone. While World publishes the host as reconnecting or down
 * it is the one connection-state notice (#1869): the state, the next try and
 * Reconnect. Only a host World still publishes as connected whose view is
 * stale (its last read failed) keeps the plain "Stale · Reconnect" line.
 */
export function ConnectionRecoveryBanner({
  connectionId,
  label,
  state,
}: {
  connectionId: string;
  label: string;
  state?: ConnectionLifecycleState;
}) {
  const notice = useHostConnectionNotice(connectionId, {
    hostLabel: label,
    compact: true,
  });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const reconnect = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await reconnectCachedHost(connectionId);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="connection-recovery"
      role="status"
      data-connection-recovery={connectionId}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {notice ?? (
        <>
          <span>{state && state !== "ready" ? "Disconnected" : "Stale"} ·</span>
          <button
            type="button"
            disabled={busy}
            aria-label={`Reconnect ${label}`}
            onClick={() => void reconnect()}
          >
            {busy ? "Reconnecting…" : "Reconnect"}
          </button>
          {failed ? (
            <small>
              Reconnect failed. Open Manage connections for details.
            </small>
          ) : null}
        </>
      )}
    </div>
  );
}
