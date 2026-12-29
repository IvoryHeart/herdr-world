import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { bridge } from "../api";
import { clock } from "../clock";
import { hostConnectionView } from "./hostConnection";
import { unreachedAuthority } from "../../../shared/worldFacts";
import { useWorldPublishedHost } from "./runtimeHooks";
import "./hostConnectionNotice.css";

/** Ask World to try a host now and reset its backoff (#1869). */
async function reconnectHost(connectionId: string): Promise<void> {
  await bridge.call("connections.reconnect_host", { id: connectionId });
}

/**
 * The notice for a host World publishes as not connected, else null; for
 * surfaces that fall back to another notice when the host is fine. It reads
 * the host's current published state by its connection ID, so a view still
 * showing an item from an earlier generation of that connection gets the
 * current state and Reconnect too.
 */
export function useHostConnectionNotice(
  connectionId: string,
  options: { hostLabel?: string; compact?: boolean } = {},
) {
  const host = useWorldPublishedHost(connectionId);
  const state = host
    ? (host.authority ?? unreachedAuthority(host.state)).state
    : "ready";
  return state === "ready" ? null : (
    <HostConnectionNotice
      connectionId={connectionId}
      hostLabel={options.hostLabel}
      compact={options.compact}
    />
  );
}

/**
 * The one connection-state notice every view shows for a host that is not
 * connected: "Reconnecting…" with the next try, or "Can't reach <host>" with
 * why, and a Reconnect button when World published that it can try now.
 * It renders nothing on a connected host, and disappears by itself when
 * World publishes the host again.
 */
export function HostConnectionNotice({
  connectionId,
  hostLabel,
  compact = false,
  reconnect = reconnectHost,
}: {
  connectionId: string;
  /** The host's name as the view shows it; else World's published label. */
  hostLabel?: string;
  /**
   * One line (host list, navigator, Town, Board cards, peeks): the title and
   * the next try; the full detail moves to the tooltip.
   */
  compact?: boolean;
  /** @internal Test seam for the Reconnect call. */
  reconnect?: (connectionId: string) => Promise<void>;
}) {
  // World's published connection state; this browser's own while its link
  // to World is down (runtimeStore.ts).
  const host = useWorldPublishedHost(connectionId);
  const authority = host
    ? (host.authority ?? unreachedAuthority(host.state))
    : undefined;
  const label = hostLabel ?? host?.label ?? "this host";
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const view = hostConnectionView(label, authority, clock.now());
  if (!view) return null;
  const run = async () => {
    setWorking(true);
    setError(null);
    try {
      await reconnect(connectionId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setWorking(false);
    }
  };
  return (
    <div
      className="host-connection-notice"
      role="status"
      data-state={view.state}
      data-compact={compact || undefined}
      title={compact ? view.detail : undefined}
    >
      <span className="host-connection-notice-dot" aria-hidden="true" />
      <span className="host-connection-notice-text">
        <b>{view.title}</b>
        {compact ? (
          view.short ? (
            <span> {view.short}</span>
          ) : null
        ) : (
          <span> {view.detail}</span>
        )}
      </span>
      {view.reconnect ? (
        <button
          type="button"
          className="host-connection-notice-action"
          disabled={working}
          aria-label={`Reconnect ${label}`}
          onClick={(event) => {
            event.stopPropagation();
            void run();
          }}
        >
          <RefreshCw size={12} aria-hidden="true" />
          {working ? "Reconnecting…" : "Reconnect"}
        </button>
      ) : null}
      {error ? (
        <span className="host-connection-notice-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
