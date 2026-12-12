import type { BinEntry } from "../../../../shared/bin";

/** An agent as the views know it: its key and the pane it is in now. */
type PanedAgent = {
  key: string;
  currentPaneRef: {
    connectionId: string;
    generation: number;
    nativeId: string;
  };
};

/**
 * Which agent each bin entry holds, by entry ID: the agent whose current
 * pane is the entry's (connection, runtime generation and pane). Shared by
 * every view that shows the bin's agents (Town's riders, the World view's):
 * an entry whose pane no shown agent has is left out.
 */
export function binAgentKeys(
  entries: readonly BinEntry[],
  agents: Iterable<PanedAgent>,
): Map<string, string> {
  const byPane = new Map<string, string>();
  for (const agent of agents) {
    const pane = agent.currentPaneRef;
    byPane.set(
      `${pane.connectionId}\0${pane.generation}\0${pane.nativeId}`,
      agent.key,
    );
  }
  const held = new Map<string, string>();
  for (const entry of entries) {
    const key = byPane.get(
      `${entry.connection_id}\0${entry.connection_generation}\0${entry.pane_id}`,
    );
    if (key) held.set(entry.id, key);
  }
  return held;
}
