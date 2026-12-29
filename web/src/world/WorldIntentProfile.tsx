import { useState } from "react";
import { X } from "lucide-react";
import { AgentIcon } from "../components/AgentIcon";
import { hostStateLabel } from "./hostConnection";
import { useHostConnectionNotice } from "./HostConnectionNotice";
import type { WorldObjectNode } from "./worldObject";

export function worldReadOnlyMessage(
  currentGeneration: boolean,
  canSwitchHost: boolean,
) {
  if (!currentGeneration) {
    return "This view belongs to an earlier connection. Select the current item to continue.";
  }
  if (canSwitchHost) return "Switch hosts to activate this view.";
  return "This host is not ready. Switch hosts or reconnect it to continue.";
}

export default function WorldIntentProfile({
  node,
  currentGeneration,
  inspectorOpen,
  intentOpening,
  resourceError,
  onActivateHost,
  onClose,
}: {
  node: WorldObjectNode;
  currentGeneration: boolean;
  inspectorOpen: boolean;
  intentOpening: boolean;
  resourceError: string | null;
  onActivateHost(): Promise<void>;
  onClose(): void;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leaf = node.kind === "agent" || node.kind === "terminal" ? node : null;
  const disabled = !currentGeneration || working;
  // The host's current published connection state (#1869), read by its
  // connection ID: an item kept from an earlier generation still shows the
  // host reconnecting with Reconnect, while its own actions stay fenced.
  const hostNotice = useHostConnectionNotice(node.connectionId, {
    hostLabel: node.hostLabel,
  });
  const stateLabel = !currentGeneration
    ? "Stale"
    : leaf?.kind === "agent"
      ? (leaf.stateLabels[leaf.status] ?? leaf.status)
      : hostStateLabel(node.hostState);

  async function run(action: () => Promise<void>, requiresActionable = true) {
    if (disabled || (requiresActionable && !node.actionable)) return;
    setWorking(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setWorking(false);
    }
  }

  // Once the Inspector owns the selected resource it also renders this
  // identity. Keeping a second profile shell above it creates two close
  // controls and can bury the dock controls in the bottom layout.
  if (inspectorOpen) return null;

  return (
    <aside
      className="world-selection-panel world-intent-profile"
      aria-label="World selection"
      data-kind={node.kind}
    >
      <header className="world-intent-profile-header">
        <span className="world-intent-avatar" aria-hidden="true">
          {node.kind === "agent" ? (
            <AgentIcon agent={node.pane.agent} compact />
          ) : node.kind === "terminal" ? (
            ">_"
          ) : node.kind === "space" ? (
            "S"
          ) : (
            "H"
          )}
        </span>
        <div className="world-intent-identity">
          <p className="world-eyebrow">
            {node.kind} · {stateLabel}
          </p>
          <h2>{node.label}</h2>
          <p className="world-intent-context">
            {leaf ? `${leaf.spaceLabel} · ` : ""}
            {node.hostLabel}
          </p>
        </div>
        <div className="world-intent-header-actions">
          <button
            className="world-panel-close"
            type="button"
            onClick={onClose}
            title="Close profile"
            aria-label="Close profile"
          >
            <X size={16} />
          </button>
        </div>
      </header>
      {leaf?.taskSummary ? (
        <section className="world-task-summary" aria-label="Current task">
          <span>Current task</span>
          <p>{leaf.taskSummary}</p>
        </section>
      ) : null}
      {currentGeneration && node.capabilities.activateHost ? (
        <div className="world-panel-actions">
          <button
            type="button"
            disabled={working}
            onClick={() => void run(onActivateHost, false)}
          >
            Switch Now
          </button>
        </div>
      ) : null}
      {hostNotice ??
        (!currentGeneration || !node.actionable ? (
          <p className="world-panel-warning">
            {worldReadOnlyMessage(
              currentGeneration,
              node.capabilities.activateHost,
            )}
          </p>
        ) : null)}
      {intentOpening ? (
        <p className="world-intent-loading" role="status">
          Opening intent…
        </p>
      ) : null}
      {error || resourceError ? (
        <p className="world-panel-error" role="alert">
          {error ?? resourceError}
        </p>
      ) : null}
    </aside>
  );
}
