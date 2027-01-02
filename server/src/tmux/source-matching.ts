import { basename } from "node:path";
import type {
  WorldAgentEntry,
  WorldConnectionSnapshot,
} from "../world/snapshot-types";
import type { ProcessClaim } from "../world/process-conversations";
import { leafFacts } from "../../../shared/worldFacts";
import { publishedStatus } from "../../../shared/agentStatus";

/** Exact conversation, same host, actual process owner and native client witness. */
export function coalesceNestedTmux(
  agents: WorldAgentEntry[],
  connections: WorldConnectionSnapshot[],
  ports: {
    sameHost(a: string, b: string): boolean;
    claim(
      connection: string,
      terminal: string,
      generation: number,
    ): ProcessClaim | null;
  },
) {
  const live = connections.filter(
    (connection) =>
      !connection.stale &&
      connection.state === "ready" &&
      connection.generation === connection.snapshot_generation,
  );
  const owned = agents.filter(
    (agent) =>
      agent.seat &&
      agent.conversation.item &&
      ["known", "empty"].includes(agent.conversation.state),
  );
  const links = new Map<
    string,
    { connection_id: string; terminal_id: string }
  >();
  const hidden = new Set<string>();
  for (const inner of owned) {
    const seat = inner.seat!;
    const connection = live.find(
      (source) =>
        source.connection_id === seat.connection_id &&
        source.runtime === "tmux",
    );
    const pane = connection?.snapshot?.panes.find(
      (pane) => pane.terminal_id === seat.terminal_id,
    );
    const claim =
      connection &&
      ports.claim(seat.connection_id, seat.terminal_id, connection.generation);
    if (
      !pane ||
      !claim ||
      claim.state === "unknown" ||
      claim.source ||
      !pane.foreground_verified ||
      !Array.isArray(pane.nested_clients)
    )
      continue;
    const owners = owned.filter((candidate) => {
      if (
        candidate.conversation.item !== inner.conversation.item ||
        !ports.sameHost(candidate.seat!.connection_id, seat.connection_id)
      )
        return false;
      const source = live.find(
        (row) =>
          row.connection_id === candidate.seat!.connection_id &&
          row.runtime === "tmux",
      );
      const proof =
        source &&
        ports.claim(
          source.connection_id,
          candidate.seat!.terminal_id,
          source.generation,
        );
      return proof && proof.state !== "unknown" && !proof.source;
    });
    if (owners.length !== 1) continue;
    for (const outer of owned) {
      if (
        outer.agent_id === inner.agent_id ||
        outer.conversation.item !== inner.conversation.item ||
        !ports.sameHost(outer.seat!.connection_id, seat.connection_id)
      )
        continue;
      const source = live.find(
        (row) => row.connection_id === outer.seat!.connection_id,
      );
      const foreground =
        source &&
        ports.claim(
          source.connection_id,
          outer.seat!.terminal_id,
          source.generation,
        )?.foreground;
      if (
        !source ||
        !foreground ||
        basename(foreground.name) !== "tmux" ||
        !pane.nested_clients.includes(foreground.pid)
      )
        continue;
      hidden.add(outer.agent_id);
      links.set(
        JSON.stringify([source.connection_id, outer.seat!.terminal_id]),
        { connection_id: seat.connection_id, terminal_id: seat.terminal_id },
      );
    }
  }
  if (!links.size) return { agents, connections };
  return {
    agents: agents.filter((agent) => !hidden.has(agent.agent_id)),
    connections: connections.map((connection) => {
      const snapshot = connection.snapshot;
      if (!snapshot) return connection;
      const removed = snapshot.panes.filter((pane) =>
        links.has(JSON.stringify([connection.connection_id, pane.terminal_id])),
      );
      if (!removed.length) return connection;
      const agents = snapshot.agents.filter(
        (agent) => !removed.some((pane) => pane.pane_id === agent.pane_id),
      );
      const panes = snapshot.panes.map((pane) => {
        const linked_desk = links.get(
          JSON.stringify([connection.connection_id, pane.terminal_id]),
        );
        if (!linked_desk) return pane;
        // Coalescence removes duplicate agent facts, not this terminal's
        // native controls or the captured seat of questions asked through it.
        const terminal = {
          ...pane,
          agent: "",
          agent_id: undefined,
          linked_desk,
        };
        return { ...terminal, facts: leafFacts(terminal, agents) };
      });
      const coverage = structuredClone(snapshot.coverage);
      for (const pane of removed) {
        const status = publishedStatus(pane.status);
        coverage.agent_panes--;
        coverage.status[status]--;
        const label = (pane.facts as { agent_label?: string } | undefined)
          ?.agent_label;
        if (status === "working" && label && coverage.at_work?.[label]) {
          coverage.at_work[label]--;
          if (!coverage.at_work[label]) delete coverage.at_work[label];
        }
        const room = coverage.by_workspace.find(
          (room) => room.workspace_id === pane.workspace_id,
        );
        if (room) {
          room.agent_panes--;
          room.status[status]--;
        }
      }
      return {
        ...connection,
        snapshot: { ...snapshot, panes, agents, coverage },
      };
    }),
  };
}
