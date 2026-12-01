import { useMemo } from "react";
import type { ApartmentResident } from "../../../../shared/apartments";
import {
  residentUsageGap,
  usageAgentFacts,
  usageAgentRows,
  usageSumRows,
} from "../../../../shared/usageDerived";
import { openUsage, usageAgentCard } from "./usageOpener";
import type { UsageReadState } from "./usageStore";
import "./agentUsageLine.css";

/**
 * A resident's week of usage in Apartments (#1101), worded as an agent card's
 * run line: time at work, waiting on you, and tokens or that its harness's
 * are not available. It reads the agent rows of the IDs the resident was
 * counted under; with none this week it says "usage unknown" and why
 * (residentUsageGap). Numbers other residents share (runs in one shell
 * terminal, residentUsageSharing) say so. While the read is not in it says
 * nothing. With `onOpen` every resident is a button to the observatory's
 * sky chart by agent (#1591), its constellation's card open when it ran
 * this week.
 */
export function ResidentUsageLine({
  resident,
  usage,
  shared = 0,
  onOpen,
}: {
  resident: Pick<
    ApartmentResident,
    "name" | "harness" | "move_out" | "usage_agent_ids"
  >;
  /** The one `agent`/7d read the Apartments window shares. */
  usage: UsageReadState;
  /** Other residents counted under one of its usage agent IDs. */
  shared?: number;
  /** Called before the observatory opens, as Apartments closes itself. */
  onOpen?: (() => void) | null;
}) {
  const ids = resident.usage_agent_ids;
  const read = useMemo(() => {
    if (usage.status !== "ready" || !ids?.length) return null;
    const rows = usageAgentRows(usage.data, ids);
    if (!rows.length) return null;
    // Its constellation is the ID it spent the most tokens under.
    const main = rows.reduce((a, b) =>
      (b.total_tokens.value ?? 0) > (a.total_tokens.value ?? 0) ? b : a,
    );
    return { metrics: usageSumRows(rows), agent: main.dimension };
  }, [usage, ids]);
  if (usage.status !== "ready") return null;
  const why = read ? null : residentUsageGap(resident);
  const facts = usageAgentFacts(
    read?.metrics ?? null,
    resident.harness,
    why,
    shared,
  );
  return onOpen ? (
    <button
      type="button"
      className="agent-usage apartments-usage"
      title="Open in the observatory"
      aria-label={`${facts}. Open ${resident.name} in the observatory`}
      onClick={() => {
        onOpen();
        openUsage(read?.agent ? usageAgentCard(read.agent) : null);
      }}
    >
      <span className="agent-usage-facts">{facts}</span>
    </button>
  ) : (
    <p className="agent-usage apartments-usage">
      <span className="agent-usage-facts">{facts}</span>
    </p>
  );
}
