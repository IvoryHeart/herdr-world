/**
 * One agent status (openspec world-one-object, task 7.1). The service maps
 * each runtime's status word once per read and publishes it as `status` on
 * every pane row of `world.snapshot`; Town, Desk, Board, Spaces,
 * notifications and `herdr-world ls` show that value and never map a runtime
 * word themselves.
 *
 * - One mapping: Herdr's and the harnesses' words to five states.
 * - One stale rule: an agent on a host World can no longer read (its cached
 *   topology is shown) is `unknown`, since World can't tell what it does now.
 *   World publishes the stale host's cached rows unchanged, so going stale
 *   re-sends no topology; `publishedStatus` and `publishedCounts` apply the
 *   rule where the World object and `herdr-world ls` read them.
 * - One order: needs you first, then finished, working, idle and no signal.
 *   A tab or room shows its most urgent agent; one with none is `idle`.
 */
type Row = Record<string, unknown>;

export type WorldAgentStatus =
  | "working"
  | "idle"
  | "blocked"
  | "done"
  | "unknown";

/** The one status order: index 0 is the most urgent. */
export const STATUS_ORDER: readonly WorldAgentStatus[] = [
  "blocked",
  "done",
  "working",
  "idle",
  "unknown",
];

/** A runtime's status word, in any case, as the state World shows. */
export function agentStatus(value: unknown): WorldAgentStatus {
  const word = typeof value === "string" ? value.toLowerCase() : value;
  if (word === "working" || word === "busy" || word === "running")
    return "working";
  if (word === "idle" || word === "waiting") return "idle";
  if (word === "blocked" || word === "error") return "blocked";
  if (word === "done" || word === "completed") return "done";
  return "unknown";
}

/**
 * A status World published, on a host that is `stale` or not; anything else
 * reads as `unknown`.
 */
export function publishedStatus(
  value: unknown,
  stale = false,
): WorldAgentStatus {
  return !stale && STATUS_ORDER.includes(value as WorldAgentStatus)
    ? (value as WorldAgentStatus)
    : "unknown";
}

/** Published status counts; on a stale host every agent counts as unknown. */
export function publishedCounts(
  counts: Readonly<Record<WorldAgentStatus, number>>,
  stale = false,
): Record<WorldAgentStatus, number> {
  if (!stale) return { ...counts };
  let total = 0;
  for (const status of STATUS_ORDER) total += counts[status];
  return { working: 0, idle: 0, blocked: 0, done: 0, unknown: total };
}

/** Sort by the one order, most urgent first. */
export function compareStatus(a: WorldAgentStatus, b: WorldAgentStatus) {
  return STATUS_ORDER.indexOf(a) - STATUS_ORDER.indexOf(b);
}

/** The most urgent of these statuses; `idle` when there are none. */
export function mostUrgentStatus(
  statuses: Iterable<WorldAgentStatus>,
): WorldAgentStatus {
  let best: WorldAgentStatus | null = null;
  for (const status of statuses)
    if (best === null || compareStatus(status, best) < 0) best = status;
  return best ?? "idle";
}

/**
 * A read's rows with their statuses: every pane gains `status`. A view that
 * rolls a room or tab up takes the most urgent of the agents it shows
 * (`mostUrgentStatus`). The rows are copies; the runtime's fields are
 * unchanged.
 */
export function withStatuses<Snapshot extends { panes: Row[] }>(
  snapshot: Snapshot,
): Snapshot {
  return {
    ...snapshot,
    panes: snapshot.panes.map((pane) => ({
      ...pane,
      status: agentStatus(pane.agent_status),
    })),
  };
}

/**
 * Agents at work by harness (#1691): World's one count, read by the
 * Observatory's lights and boards and by `herdr-world usage`. An agent is at
 * work when World publishes its status `working`; a run the usage read calls
 * live (it answered in the last ten minutes) does not count by itself, so an
 * agent between turns is not at work. The service counts each host's agents
 * by their harness (the `agent_label` fact, shared/worldFacts.ts) as its
 * `coverage.at_work`; this adds hosts up, and a stale host's agents are
 * `unknown`, so none of them is at work.
 */
export type WorldAtWork = Readonly<Record<string, number>>;

/** Hosts' published at-work counts added up; a stale host adds none. */
export function publishedAtWork(
  hosts: Iterable<{ atWork: WorldAtWork | undefined; stale: boolean }>,
): Record<string, number> {
  const total: Record<string, number> = {};
  for (const host of hosts) {
    if (host.stale) continue;
    for (const [harness, count] of Object.entries(host.atWork ?? {}))
      if (count > 0) total[harness] = (total[harness] ?? 0) + count;
  }
  return total;
}
