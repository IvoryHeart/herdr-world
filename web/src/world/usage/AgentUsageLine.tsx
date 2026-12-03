import { AlertTriangle } from "lucide-react";
import { useMemo } from "react";
import {
  usageFlagText,
  usageRoleLabel,
  usageRunFacts,
  usageRunForPane,
  usageRunList,
} from "../../../../shared/usageDerived";
import { openUsage, usageRunCard } from "./usageOpener";
import { useUsageAnalytics } from "./usageStore";
import "./agentUsageLine.css";

export type AgentUsagePane = {
  connectionId: string;
  generation: number;
  paneId: string;
};

/**
 * An agent's run on its cards (#1029): its role and item, tokens, calls and
 * largest prompt this run (for a harness World reads no log of, its time at
 * work and that tokens are not available), and what may be waste (a fixer's
 * later round, many calls, a near-full context), as the service derives it.
 * It shares the observatory's one run read; while that read is not in it
 * says nothing, and a pane with no run read says "unknown", never a guess.
 * With `onOpen` it is a button to the observatory's This week by agent,
 * the run's card open (#1591).
 */
export function AgentUsageLine({
  pane,
  onOpen,
}: {
  pane: AgentUsagePane | null;
  /** Called before the observatory opens, as a peek closes itself. */
  onOpen?: (() => void) | null;
}) {
  const state = useUsageAnalytics("run", "7d", pane !== null);
  const runs = useMemo(
    () => (state.status === "ready" ? usageRunList(state.data.rows) : []),
    [state],
  );
  if (!pane || state.status !== "ready") return null;
  const run = usageRunForPane(runs, pane);
  const flags = run ? run.run.flags.map(usageFlagText) : [];
  const body = run ? (
    <>
      <span className="agent-usage-facts">
        {run.run.role ? `${usageRoleLabel(run.run.role)} · ` : ""}
        {run.run.item.key === "none" ? "" : `${run.run.item.label} · `}
        {usageRunFacts(run)}
      </span>
      {flags.map((flag) => (
        <span key={flag} className="agent-usage-flag">
          <AlertTriangle size={12} aria-hidden="true" />
          {flag}
        </span>
      ))}
    </>
  ) : (
    <span className="agent-usage-facts">This run: usage unknown</span>
  );
  return onOpen ? (
    <button
      type="button"
      className="agent-usage"
      title="Open in the observatory"
      aria-label={`This run's usage: ${run ? `${usageRunFacts(run)}${flags.length ? `, ${flags.join(", ")}` : ""}` : "unknown"}. Open in the observatory`}
      onClick={() => {
        onOpen();
        openUsage(run ? usageRunCard(run.key) : null);
      }}
    >
      {body}
    </button>
  ) : (
    <p className="agent-usage">{body}</p>
  );
}
