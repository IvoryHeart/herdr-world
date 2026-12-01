/** Display metadata matching; identity and progress admission remain separate. */
export function agentListRecord(
  agents: readonly Record<string, unknown>[],
  pane: { pane_id: unknown; terminal_id?: unknown; agent?: unknown },
): Record<string, unknown> | null {
  return (
    agents.find(
      (candidate) =>
        candidate.pane_id === pane.pane_id &&
        (typeof candidate.terminal_id !== "string" ||
          candidate.terminal_id === pane.terminal_id) &&
        (typeof candidate.agent !== "string" || candidate.agent === pane.agent),
    ) ?? null
  );
}

/** The activity component of the canonical World/Desk review stop. */
export function agentActivityAt(
  pane: { last_activity_at?: unknown },
  metadata: Record<string, unknown> | null | undefined,
): number | null {
  const activity = pane.last_activity_at ?? metadata?.last_activity_at;
  return typeof activity === "number" &&
    Number.isFinite(activity) &&
    activity > 0
    ? activity
    : null;
}

/**
 * A title that names who you are talking to before what runs it:
 * "reviewer · claude". Without a Herdr name it is the harness alone.
 */
export function agentTitle(
  name: string | undefined,
  harness: string | undefined,
): string {
  const who = name?.trim() ?? "";
  const what = harness?.trim() ?? "";
  if (!who) return what;
  return what && what.toLowerCase() !== who.toLowerCase()
    ? `${who} · ${what}`
    : who;
}
