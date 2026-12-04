import { ConnectionSwitcher } from "../../components/ConnectionSwitcher";
import { openIntegrations } from "../../integrations";
import type { WorldRuntimeState } from "../../world/runtimeStore";
import type { WorldObject } from "../../world/worldObject";
import { useServiceBusy } from "../../serviceBusy";

export function WorldTopbarStatus({
  runtime,
  world,
  selectedHostLabel,
}: {
  runtime: WorldRuntimeState;
  world: WorldObject;
  selectedHostLabel: string;
}) {
  // A ping is late on the open socket: shown as busy, never as a reload.
  const busy = useServiceBusy();
  const ready = world.hosts.filter(
    (host) =>
      host.hostState === "active" || host.hostState === "ready-inactive",
  ).length;
  const stale = world.hosts.filter((host) => host.stale).length;
  const unknown = world.hosts.filter(
    (host) => !host.connection.snapshot,
  ).length;
  const summary = `${selectedHostLabel} · ${ready} ready · ${world.coverage.spaces} observed spaces · ${world.coverage.agents} observed agents${stale ? ` · ${stale} stale` : ""}${unknown ? ` · ${unknown} hosts unobserved; counts unknown` : ""}${busy ? " · World is busy" : ""}${runtime.error ? " · World error" : ""}`;
  return (
    <div
      className="world-topbar-status"
      aria-label={`World status: ${summary}`}
      aria-live="polite"
      title={summary}
    >
      <span
        className="world-live-dot"
        data-status={busy ? "loading" : runtime.status}
      />
      {busy ? (
        <span
          className="world-runtime-busy"
          title="World is busy. This page keeps what it shows and catches up when World answers."
        >
          World is busy
        </span>
      ) : null}
      {runtime.error ? (
        <span className="world-runtime-error" title={runtime.error}>
          World error
        </span>
      ) : null}
    </div>
  );
}

/** @internal
 * The welcome card's words, apart from its store-bound connection switcher. */
export function WorldWelcomeText() {
  return (
    <>
      <img src="/herdr-world-logo.svg" alt="" width="68" height="68" />
      <p className="world-eyebrow">Welcome to Herdr World</p>
      <h2 id="world-connection-title">Add a connection profile</h2>
      <p>
        Connect a local or SSH Herdr runtime to see its agents in Town, Board,
        Desk and Spaces.
      </p>
    </>
  );
}

export function WorldConnectionRequired({
  status,
}: {
  status: "connecting" | "connected" | "disconnected";
}) {
  return (
    <section
      className="world-connection-required"
      aria-labelledby="world-connection-title"
    >
      <WorldWelcomeText />
      <ConnectionSwitcher />
      {status !== "connected" ? <small>World service: {status}</small> : null}
    </section>
  );
}

/** Town with no hosts: profiles live under Hosts → Manage connections. */
export function TownNoHosts() {
  return (
    <div className="world-empty" role="status">
      <img src="/herdr-world-logo.svg" alt="" width="68" height="68" />
      <h2>No connected spaces yet</h2>
      <p>
        Add or reconnect a local or SSH Herdr profile with{" "}
        <strong>Hosts → Manage connections</strong>.
      </p>
      <button type="button" onClick={() => openIntegrations()}>
        Connect
      </button>
    </div>
  );
}
