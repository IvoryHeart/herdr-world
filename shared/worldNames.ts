import { agentListRecord } from "./agentMetadata";

/**
 * One name per agent, terminal and tab (openspec world-one-object, task
 * 5.1). The service derives it once per read and publishes it as `name` on
 * each pane and tab row of `world.snapshot`; Town, Desk, Board, Spaces, the
 * Inspector, Needs you and `herdr-world ls` show that value and never name
 * an entity themselves. Names are derived, never stored.
 *
 * - An agent: the name a person gave its tab, when it is the tab's only
 *   agent (the Herdr tab label or core app tab name, renamed in the runtime
 *   or in World); else the name its runtime gave it (`herdr agent start
 *   --name`, Herdr's `agent.list` name or core's terminal name); else its
 *   harness (`display_agent`, else `agent`); else "Agent". A tab's default
 *   title is not a name: blank, a bare number, `Tab <number>`, its room's
 *   own name, or the agent's harness. The harness thread title is not a
 *   name: it changes with each conversation.
 * - A plain terminal: its runtime label, else `Terminal <pane ID prefix>`.
 * - A tab (a Town desk): its one agent's name when a person or runtime gave
 *   one (the first two steps above), else the tab's runtime label, else
 *   `Tab <number>`.
 *
 * A World-stored agent name (a rename through World) wins over all of
 * these; server/src/world/agent-records.ts applies it on the live seat.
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

/** The harness an agent runs, as its row and `agent.list` show it. */
function harnessName(pane: Row, agents: readonly object[]) {
  const listed = agentListRecord(agents as Row[], pane as never);
  return boundedOptionalText(
    pane.display_agent ?? listed?.display_agent ?? pane.agent,
    NAME_LIMIT,
  );
}

/**
 * The desk an agent names: its tab, when the agent is that tab's only one,
 * with the tab's room (for the room-name default).
 */
type AgentDesk = { tab: object; room?: object | undefined };

/**
 * The tab label a person gave the agent seated alone at it, if any. A
 * runtime's default title is not a name: blank, a bare number, `Tab <n>`,
 * the room's own name (a core folder room's desk) or the agent's harness.
 */
function deskGivenName(
  pane: Row,
  agents: readonly object[],
  desk: AgentDesk | undefined,
) {
  if (!desk) return undefined;
  const tab = desk.tab as Row;
  const label = boundedOptionalText(tab.label, NAME_LIMIT);
  if (!label) return undefined;
  const folded = label.toLocaleLowerCase();
  const defaults = [
    boundedOptionalText((desk.room as Row | undefined)?.label, NAME_LIMIT),
    harnessName(pane, agents),
    boundedOptionalText(pane.agent, NAME_LIMIT),
  ];
  if (
    /^(?:tab\s+)?\d+$/iu.test(label) ||
    defaults.some((other) => other?.toLocaleLowerCase() === folded)
  )
    return undefined;
  return label;
}

/**
 * A pane's one name (see the order above); `desk` is its tab when it is
 * that tab's only agent.
 * @internal withNames applies it; exported for its unit test.
 */
export function paneName(
  row: object,
  agents: readonly object[],
  desk?: AgentDesk,
): string {
  const pane = row as Row;
  if (!isAgent(pane))
    return (
      boundedOptionalText(pane.label, NAME_LIMIT) ??
      `Terminal ${String(pane.pane_id ?? "").slice(0, 8)}`.trimEnd()
    );
  return (
    deskGivenName(pane, agents, desk) ??
    givenName(pane, agents) ??
    harnessName(pane, agents) ??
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
  room?: object,
): string {
  const tab = row as Row;
  const panes = rows as readonly Row[];
  const seated = panes.filter(
    (pane) => pane.tab_id === tab.tab_id && isAgent(pane),
  );
  const only =
    seated.length === 1
      ? (deskGivenName(seated[0]!, agents, { tab, room }) ??
        givenName(seated[0]!, agents))
      : undefined;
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
  Snapshot extends {
    workspaces?: Row[];
    tabs: Row[];
    panes: Row[];
    agents: Row[];
  },
>(snapshot: Snapshot): Snapshot {
  const byTab = new Map<unknown, Row[]>();
  const seated = new Map<unknown, number>();
  for (const pane of snapshot.panes) {
    const panes = byTab.get(pane.tab_id);
    if (panes) panes.push(pane);
    else byTab.set(pane.tab_id, [pane]);
    if (isAgent(pane))
      seated.set(pane.tab_id, (seated.get(pane.tab_id) ?? 0) + 1);
  }
  const rooms = new Map(
    (snapshot.workspaces ?? []).map((room) => [room.workspace_id, room]),
  );
  const desks = new Map<unknown, AgentDesk>();
  for (const tab of snapshot.tabs)
    desks.set(tab.tab_id, { tab, room: rooms.get(tab.workspace_id) });
  const deskOf = (pane: Row) =>
    seated.get(pane.tab_id) === 1 ? desks.get(pane.tab_id) : undefined;
  return {
    ...snapshot,
    tabs: snapshot.tabs.map((tab) => ({
      ...tab,
      name: tabName(
        tab,
        byTab.get(tab.tab_id) ?? [],
        snapshot.agents,
        rooms.get(tab.workspace_id),
      ),
    })),
    panes: snapshot.panes.map((pane) => ({
      ...pane,
      name: paneName(
        pane,
        snapshot.agents,
        isAgent(pane) ? deskOf(pane) : undefined,
      ),
    })),
  };
}
