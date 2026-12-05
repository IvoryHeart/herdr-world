/** Session-qualified recency shared by list enrichment and pushed values. */
export type AgentActivityEntry = {
  pane_id: string;
  terminal_id: string;
  agent: string;
  session: string | null;
  last_activity_at: number;
};
export type AgentActivityIdentity = Omit<
  AgentActivityEntry,
  "last_activity_at"
>;

export function activityIdentity(
  value: unknown,
  wire = false,
): AgentActivityIdentity | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const rawSession = row.agent_session;
  const session = wire
    ? row.session
    : rawSession && typeof rawSession === "object"
      ? ((rawSession as Record<string, unknown>).value ?? null)
      : null;
  if (
    typeof row.pane_id !== "string" ||
    !row.pane_id ||
    typeof row.terminal_id !== "string" ||
    !row.terminal_id ||
    typeof row.agent !== "string" ||
    !row.agent ||
    (session !== null && typeof session !== "string")
  )
    return null;
  return {
    pane_id: row.pane_id,
    terminal_id: row.terminal_id,
    agent: row.agent,
    session,
  };
}

export function activityKey(value: AgentActivityIdentity): string {
  return JSON.stringify([
    value.pane_id,
    value.terminal_id,
    value.agent,
    value.session,
  ]);
}

/** @internal */
export function activityEntries(
  value: unknown,
  wire = false,
): AgentActivityEntry[] {
  if (!Array.isArray(value)) return [];
  const entries = new Map<string, AgentActivityEntry>();
  for (const row of value) {
    const identity = activityIdentity(row, wire);
    const time: unknown = row?.last_activity_at;
    if (
      !identity ||
      typeof time !== "number" ||
      !Number.isFinite(time) ||
      time <= 0
    )
      continue;
    const key = activityKey(identity);
    if (time > (entries.get(key)?.last_activity_at ?? 0))
      entries.set(key, { ...identity, last_activity_at: time });
  }
  return [...entries]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, entry]) => entry);
}

export function activityFromList(result: unknown): AgentActivityEntry[] {
  return activityEntries(
    result && typeof result === "object" && "agents" in result
      ? result.agents
      : null,
  );
}

export function enrichActivityList<T>(
  result: T,
  entries: readonly AgentActivityEntry[],
): T {
  if (
    !result ||
    typeof result !== "object" ||
    !("agents" in result) ||
    !Array.isArray(result.agents)
  )
    return result;
  const byKey = new Map(
    entries.map((entry) => [activityKey(entry), entry.last_activity_at]),
  );
  return {
    ...result,
    agents: result.agents.map((agent) => {
      const identity = activityIdentity(agent);
      const time = identity && byKey.get(activityKey(identity));
      return time ? { ...agent, last_activity_at: time } : agent;
    }),
  };
}

type ActivityPane = {
  pane_id: string;
  terminal_id: string;
  agent?: string;
  agent_status: string;
  agent_session?: { value?: string };
};
/** What the join may add to a pane row. */
type JoinedActivity = {
  agent_name?: string;
  state_change_seq?: number;
  last_activity_at?: number;
};

/**
 * Join one read's `agent.list` names and sequence metadata onto its pane
 * rows; recency additionally requires session identity. Both rows come from
 * the same runtime read, so their own status words decide whether the
 * sequence belongs to the pane's state; views show World's `status`, never
 * these words.
 */
export function withAgentActivity<Pane extends ActivityPane>(
  panes: readonly Pane[],
  result: unknown,
): (Pane & JoinedActivity)[] {
  const agents =
    result && typeof result === "object" && "agents" in result
      ? result.agents
      : null;
  if (!Array.isArray(agents)) return [...panes];
  const byPane = new Map<string, Record<string, unknown>>();
  for (const agent of agents) {
    if (
      !agent ||
      typeof agent !== "object" ||
      typeof agent.pane_id !== "string"
    )
      continue;
    byPane.set(agent.pane_id, agent);
  }
  return panes.map((pane) => {
    const agent = byPane.get(pane.pane_id);
    const sameAgent =
      !!agent &&
      agent.terminal_id === pane.terminal_id &&
      agent.agent === pane.agent;
    const name =
      sameAgent && typeof agent.name === "string"
        ? agent.name.trim().slice(0, 100)
        : "";
    const named = name ? { ...pane, agent_name: name } : pane;
    // Done and Idle share Herdr's underlying Idle state and sequence; only
    // the seen flag changes. The list calls can straddle an acknowledgement.
    const sameCompletedState =
      (pane.agent_status === "idle" || pane.agent_status === "done") &&
      (agent?.agent_status === "idle" || agent?.agent_status === "done");
    if (!sameAgent || !agent) return named;
    const sequence = agent.state_change_seq;
    const activity = agent.last_activity_at;
    const paneIdentity = activityIdentity(pane);
    const agentIdentity = activityIdentity(agent);
    const sameSession =
      paneIdentity &&
      agentIdentity &&
      activityKey(paneIdentity) === activityKey(agentIdentity);
    const sequenceMatches =
      (agent.agent_status === pane.agent_status || sameCompletedState) &&
      typeof sequence === "number" &&
      Number.isSafeInteger(sequence) &&
      sequence >= 0;
    const activityMatches =
      sameSession &&
      typeof activity === "number" &&
      Number.isFinite(activity) &&
      activity > 0;
    if (!sequenceMatches && !activityMatches) return named;
    return {
      ...named,
      ...(sequenceMatches ? { state_change_seq: sequence as number } : {}),
      ...(activityMatches ? { last_activity_at: activity as number } : {}),
    };
  });
}
