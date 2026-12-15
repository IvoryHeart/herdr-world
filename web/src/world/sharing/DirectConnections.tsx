import { Network } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import type { PublishedDirectNet } from "../../../../shared/shareNet";
import { worldRuntimeStore } from "../runtimeStore";
import { newId } from "../worldCommands";
import { bridgeShareCall, type ShareCall } from "./shareCommand";
import { failureText } from "./useSharedContainers";

const publishedNet = () => worldRuntimeStore.get().shareNet;

const STATE_LABELS: Record<PublishedDirectNet["state"], string> = {
  unsupported: "Not available",
  missing: "Not installed",
  installing: "Installing…",
  ready: "Ready",
  failed: "Failed",
};

/**
 * Asks World to install the library: one `world.command`, recorded in
 * history. Answers why it didn't go through, or null once World took it.
 */
async function installDirectNet(call: ShareCall) {
  try {
    const reply = (await call("world.command", {
      id: newId(),
      entity: { kind: "share_net" },
      field: "install",
      value: "",
    })) as { state?: unknown; detail?: unknown } | null;
    if (reply?.state === "stored") return null;
    return typeof reply?.detail === "string"
      ? reply.detail
      : "World did not install it.";
  } catch (cause) {
    return failureText(cause, "World could not install it.");
  }
}

/**
 * Integrations → Containers, "Direct connections" (share-world D18): the
 * direct-connection library's status as World published it, Install while
 * it is missing or failed, and how to put the file in place by hand. The
 * status changes only when World publishes again.
 * @internal Exported for its DOM test.
 */
export function DirectConnectionsView({
  net,
  call,
}: {
  net: PublishedDirectNet | undefined;
  call: ShareCall;
}) {
  const [sending, setSending] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  if (!net) return null;
  const offered = net.state === "missing" || net.state === "failed";
  const install = async () => {
    setSending(true);
    setWhy(await installDirectNet(call));
    setSending(false);
  };
  return (
    <section className="direct-connections" aria-label="Direct connections">
      <ul className="integrations-list">
        <li className="integration-row" data-net={net.state}>
          <span className="integration-icon" aria-hidden="true">
            <Network size={15} />
          </span>
          <div className="integration-row-copy">
            <span className="integration-row-title">
              <strong>Direct connections</strong> {STATE_LABELS[net.state]}
            </span>
            <p className="integration-row-detail">
              {net.detail} Two Worlds connect through iroh {net.version}; a
              connection may pass through n0's free public relay while a direct
              path is found, and is end-to-end encrypted either way.
            </p>
            {why ? (
              <p className="integration-row-detail" role="alert">
                {why}
              </p>
            ) : null}
            {net.manual && net.state !== "ready" ? (
              <details>
                <summary>Install it yourself</summary>
                <p className="integration-row-detail">
                  Download <code>{net.manual.url}</code>, take{" "}
                  <code>package/{net.manual.file}</code> out of it and put it at{" "}
                  <code>{net.manual.path}</code>. Its SHA-256 must be{" "}
                  <code>{net.manual.sha256}</code>; World loads no other file.
                </p>
              </details>
            ) : null}
          </div>
          {offered ? (
            <span className="integration-row-actions">
              <button
                type="button"
                className="ghost"
                disabled={sending}
                onClick={() => void install()}
              >
                {net.state === "failed" ? "Install again" : "Install"}
              </button>
            </span>
          ) : null}
        </li>
      </ul>
    </section>
  );
}

/** The card over World's published status and the bridge. */
export function DirectConnections() {
  const net = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedNet,
    publishedNet,
  );
  return <DirectConnectionsView net={net} call={bridgeShareCall} />;
}
