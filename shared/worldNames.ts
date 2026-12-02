import { agentListRecord } from "./agentMetadata";

/**
 * One name per agent, terminal and tab (openspec world-one-object, task
 * 5.1). The service derives it once per read and publishes it as `name` on
 * each pane and tab row of `world.snapshot`; Town, Desk, Board, Spaces, the
 * Inspector, Needs you and `herdr-world ls` show that value and never name
 * an entity themselves. Names are derived, never stored.
 *
 * - An agent: the name its runtime gave it (`herdr agent start --name`,
 *   Herdr's `agent.list` name or core's terminal name), else its harness
 *   (`display_agent`, else `agent`), else "Agent". The harness thread title
 *   is not a name: it changes with each conversation.
 * - A plain terminal: its runtime label, else `Terminal <pane ID prefix>`.
 * - A tab (a Town desk): the given name of its one agent, else the tab's
 *   runtime label, else `Tab <number>`.
 */
type Row = Record<string, unknown>;

const NAME_LIMIT = 100;

/** Text bounded to `limit` code points, control characters and runs of space folded. */
export function boundedOptionalText(
  value: unknown,
  limit: number,
): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  return normalized
    ? boundedCodePointPrefix(normalized, limit).trimEnd()
    : undefined;
}

export function boundedCodePointPrefix(value: string, limit: number) {
  // Most admitted labels already fit. Their UTF-16 length is an upper bound
  // on code points, so retain the string instead of allocating per character.
  if (value.length <= limit) return value;
  let result = "";
  let length = 0;
  for (const character of value) {
    if (length >= limit) break;
    result += character;
    length += 1;
  }
  return result;
}

const isAgent = (pane: Row) =>
  typeof pane.agent === "string" && pane.agent.trim().length > 0;

/** The name a runtime gave an agent, if any. */
function givenName(pane: Row, agents: readonly object[]) {
  const listed = agentListRecord(agents as Row[], pane as never);
  return (
    boundedOptionalText(listed?.name, NAME_LIMIT) ??
    boundedOptionalText(pane.agent_name, NAME_LIMIT)
  );
}

/**
 * A pane's one name (see the order above). withNames applies it; a desk
 * moving between runtimes carries it (server/src/world/agent-move.ts).
 */
export function paneName(row: object, agents: readonly object[]): string {
  const pane = row as Row;
  if (!isAgent(pane))
    return (
      boundedOptionalText(pane.label, NAME_LIMIT) ??
      `Terminal ${String(pane.pane_id ?? "").slice(0, 8)}`.trimEnd()
    );
  const listed = agentListRecord(agents as Row[], pane as never);
  return (
    givenName(pane, agents) ??
    boundedOptionalText(
      pane.display_agent ?? listed?.display_agent ?? pane.agent,
      NAME_LIMIT,
    ) ??
    "Agent"
  );
}

/**
 * A tab's one name (see the order above); `rows` may be every pane.
 * @internal withNames applies it; exported for its unit test.
 */
export function tabName(
  row: object,
  rows: readonly object[],
  agents: readonly object[],
): string {
  const tab = row as Row;
  const panes = rows as readonly Row[];
  const seated = panes.filter(
    (pane) => pane.tab_id === tab.tab_id && isAgent(pane),
  );
  const only = seated.length === 1 ? givenName(seated[0]!, agents) : undefined;
  return (
    only ??
    boundedOptionalText(tab.label, NAME_LIMIT) ??
    (Number.isSafeInteger(tab.number) ? `Tab ${tab.number}` : "Tab")
  );
}

/**
 * A connection's rows with their names: every pane and tab gains `name`,
 * each tab from its own panes, indexed once. The rows are copies; the
 * runtime's fields are unchanged.
 */
export function withNames<
  Snapshot extends { tabs: Row[]; panes: Row[]; agents: Row[] },
>(snapshot: Snapshot): Snapshot {
  const byTab = new Map<unknown, Row[]>();
  for (const pane of snapshot.panes) {
    const panes = byTab.get(pane.tab_id);
    if (panes) panes.push(pane);
    else byTab.set(pane.tab_id, [pane]);
  }
  return {
    ...snapshot,
    tabs: snapshot.tabs.map((tab) => ({
      ...tab,
      name: tabName(tab, byTab.get(tab.tab_id) ?? [], snapshot.agents),
    })),
    panes: snapshot.panes.map((pane) => ({
      ...pane,
      name: paneName(pane, snapshot.agents),
    })),
  };
}
