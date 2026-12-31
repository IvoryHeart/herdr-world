import { terminalActions } from "../../../shared/elements/actions";
import { hostAuthority } from "../../../shared/worldFacts";
import type { PublishedDeskColumn } from "../../../shared/deskPublication";
import type {
  WorldAgentEntry,
  WorldConnectionSnapshot,
} from "./snapshot-types";

/** Side facts share the revision without replacing unchanged runtime topology. */
export function publishedViewFacts(
  connections: WorldConnectionSnapshot[],
  agents: WorldAgentEntry[] | undefined,
  columns: unknown,
) {
  const byConnection = new Map<string, PublishedDeskColumn[]>();
  for (const row of (columns ?? []) as PublishedDeskColumn[]) {
    const entries = byConnection.get(row.connection_id) ?? [];
    entries.push(row);
    byConnection.set(row.connection_id, entries);
  }
  const paneFacts = new Map<
    string,
    { desk?: PublishedDeskColumn; actions: ReturnType<typeof terminalActions> }
  >();
  const published = connections.map((connection) => {
    const desk_columns = byConnection.get(connection.connection_id) ?? [];
    const desks = new Map(desk_columns.map((row) => [row.pane_id, row]));
    const pane_actions: Record<string, ReturnType<typeof terminalActions>> = {};
    for (const pane of connection.snapshot?.panes ?? []) {
      const actions = terminalActions(connection, pane);
      pane_actions[String(pane.pane_id)] = actions;
      paneFacts.set(
        JSON.stringify([connection.connection_id, pane.terminal_id]),
        { desk: desks.get(String(pane.pane_id)), actions },
      );
    }
    return {
      ...connection,
      authority: hostAuthority(connection),
      desk_columns,
      pane_actions,
    };
  });
  return {
    connections: published,
    ...(agents
      ? {
          agents: agents.map((agent) => ({
            ...agent,
            ...((agent.seat
              ? paneFacts.get(
                  JSON.stringify([
                    agent.seat.connection_id,
                    agent.seat.terminal_id,
                  ]),
                )
              : undefined) ?? {
              actions: terminalActions(
                {
                  stale: false,
                  state: "ready",
                  generation: 0,
                  snapshot_generation: 0,
                },
                {},
              ),
            }),
          })),
        }
      : {}),
  };
}
