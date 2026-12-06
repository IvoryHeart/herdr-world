import { useMemo, useSyncExternalStore } from "react";
import { ConnectionSwitcher } from "../../components/ConnectionSwitcher";
import { openIntegrations } from "../../integrations";
import type { WorldRuntimeState } from "../../world/runtimeStore";
import type { WorldObject } from "../../world/worldObject";
import { useServiceBusy } from "../../serviceBusy";

/** What the top bar says about the World a view presents. */
type WorldStatusCounts = {
  ready: number;
  stale: number;
  unknown: number;
  spaces: number;
  agents: number;
};

function worldStatusCounts(world: WorldObject): WorldStatusCounts {
  return {
    ready: world.hosts.filter(
      (host) =>
        host.hostState === "active" || host.hostState === "ready-inactive",
    ).length,
    stale: world.hosts.filter((host) => host.stale).length,
    unknown: world.hosts.filter((host) => !host.connection.snapshot).length,
    spaces: world.coverage.spaces,
    agents: world.coverage.agents,
  };
}

/**
 * The status of the World the mounted view presents (its Hosts, pins and
 * appearance applied). The view hands over each presented World; only the
 * top bar's status hears of it, and only when a count changes, so a new
 * revision never renders the page a second time (#1749).
 */
export class PresentedWorldStatus {
  #counts: WorldStatusCounts | null = null;
  #listeners = new Set<() => void>();

  get = () => this.#counts;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  present = (world: WorldObject) => {
    const next = worldStatusCounts(world);
    const current = this.#counts;
    if (
      current &&
      current.ready === next.ready &&
      current.stale === next.stale &&
      current.unknown === next.unknown &&
      current.spaces === next.spaces &&
      current.agents === next.agents
    )
      return;
    this.#counts = next;
    for (const listener of this.#listeners) listener();
  };
}

const nothingPresented = new PresentedWorldStatus();

export function WorldTopbarStatus({
  runtime,
  world,
  presented = nothingPresented,
  selectedHostLabel,
}: {
  runtime: WorldRuntimeState;
  /** Shown until a view presents its own World. */
  world: WorldObject;
  presented?: PresentedWorldStatus;
  selectedHostLabel: string;
}) {
  // A ping is late on the open socket: shown as busy, never as a reload.
  const busy = useServiceBusy();
  const shown = useSyncExternalStore(
    presented.subscribe,
    presented.get,
    presented.get,
  );
  const fallback = useMemo(
    () => (shown ? null : worldStatusCounts(world)),
    [shown, world],
  );
  const { ready, stale, unknown, spaces, agents } = (shown ?? fallback)!;
  const summary = `${selectedHostLabel} · ${ready} ready · ${spaces} observed spaces · ${agents} observed agents${stale ? ` · ${stale} stale` : ""}${unknown ? ` · ${unknown} hosts unobserved; counts unknown` : ""}${busy ? " · World is busy" : ""}${runtime.error ? " · World error" : ""}`;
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
