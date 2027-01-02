import { bridge } from "../api";
import { store, useStoreSelector } from "../store";
import {
  runtimeDescriptor,
  runtimeHas,
} from "../../../shared/runtimeAbilities";
import {
  runtimeConnectionLabel,
  runtimeFixtureEnabled,
  type RuntimeConnectionSummary,
} from "../runtimeConnections";

const EMPTY: RuntimeConnectionSummary[] = [];

/** Registered watch providers share one card and the same saved connection path. */
export function RuntimeConnectionCards({
  pending,
  perform,
}: {
  pending: string | null;
  perform(
    key: string,
    operation: () => Promise<unknown>,
    success: string,
  ): unknown;
}) {
  const rows = useStoreSelector((state) => state.runtimeConnections ?? EMPTY);
  const cards = rows
    .filter(
      (row) =>
        !runtimeHas(row.support ?? row.runtime, "focusedTopology") &&
        !runtimeHas(row.support ?? row.runtime, "sharedLayout"),
    )
    .map((row) => {
      const support = row.support ?? runtimeDescriptor(row.runtime);
      const hasOptIn = typeof row.enabled === "boolean";
      const enabled = row.enabled === true;
      const toggle = async () => {
        await bridge.call("connections.runtime_enabled", {
          id: row.id,
          enabled: !enabled,
        });
        if (!enabled) await bridge.call("connections.connect", { id: row.id });
        else await bridge.call("connections.disconnect", { id: row.id });
        await store.refreshConnections();
      };
      return (
        <section className="connection-manager-card" key={row.id}>
          <strong>
            {runtimeConnectionLabel(row)}
            {hasOptIn && !enabled ? " found" : ""}
          </strong>
          <p>
            {row.type === "ssh" ? row.ssh_destination : "This computer"} ·{" "}
            {row.state} · {support?.level ?? "Watch"}
          </p>
          <p>
            {hasOptIn && !enabled
              ? "Off. Switching on makes this runtime’s panes visible, including private shells."
              : support?.watchingOnly}
          </p>
          {row.error ? <p role="status">{row.error.message}</p> : null}
          {hasOptIn ? (
            <button
              type="button"
              disabled={!!pending || row.read_only}
              onClick={() =>
                perform(
                  `watch-${row.id}`,
                  toggle,
                  enabled ? "Watching switched off." : "Watching switched on.",
                )
              }
            >
              {enabled
                ? "Switch off"
                : `Switch on ${runtimeConnectionLabel(row)}`}
            </button>
          ) : (
            <button
              type="button"
              disabled={!!pending}
              onClick={() =>
                perform(
                  `connect-${row.id}`,
                  () =>
                    bridge.call(
                      row.state === "ready"
                        ? "connections.disconnect"
                        : "connections.connect",
                      { id: row.id },
                    ),
                  "Connection updated.",
                )
              }
            >
              {row.state === "ready" ? "Disconnect" : "Connect"}
            </button>
          )}
          {enabled && row.state !== "ready" ? (
            <button
              type="button"
              disabled={!!pending}
              onClick={() =>
                perform(
                  `connect-${row.id}`,
                  () => bridge.call("connections.connect", { id: row.id }),
                  "Connection started.",
                )
              }
            >
              Reconnect
            </button>
          ) : null}
          {!row.read_only && !row.is_default ? (
            <button
              type="button"
              disabled={!!pending}
              onClick={() =>
                perform(
                  `remove-${row.id}`,
                  () => bridge.call("connections.remove", { id: row.id }),
                  "Connection removed.",
                )
              }
            >
              Remove
            </button>
          ) : null}
        </section>
      );
    });
  return (
    <>
      {runtimeFixtureEnabled() ? (
        <section className="connection-manager-card" aria-label="Sample tmux">
          <strong>Sample tmux</strong>
          <p>Testing only: two sample agents, no real processes or sockets.</p>
          <button
            type="button"
            disabled={!!pending}
            onClick={() =>
              perform(
                "fixture-add",
                () =>
                  bridge.call("connections.runtime_fixture", { action: "add" }),
                "Sample tmux found; switch it on below.",
              )
            }
          >
            Add sample tmux
          </button>
          <button
            type="button"
            disabled={!!pending}
            onClick={() =>
              perform(
                "fixture-restart",
                () =>
                  bridge.call("connections.runtime_fixture", {
                    action: "restart",
                  }),
                "Sample server restarted; its old desks end.",
              )
            }
          >
            Restart sample tmux
          </button>
        </section>
      ) : null}
      {cards}
    </>
  );
}
