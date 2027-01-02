import { withFacts } from "../../../../shared/worldFacts";
import { topologyCoverage } from "../../world/snapshot-records";
import type {
  WorldAgentEntry,
  WorldConnectionSnapshot,
} from "../../world/snapshot-types";
import type { ProcessClaim } from "../../world/process-conversations";

export function nestedFixture() {
  const agents = ["outer", "inner"].map((id) => ({
    agent_id: id,
    harness: "claude",
    state: "live",
    conversation: { state: "known", item: "claude/opaque-A" },
    seat: { connection_id: id, terminal_id: id },
  })) as unknown as WorldAgentEntry[];
  const connections = ["outer", "inner"].map((id): WorldConnectionSnapshot => {
    const workspaces = [{ workspace_id: "room", label: "Agents" }];
    const tabs = [{ tab_id: "tab", workspace_id: "room" }];
    const panes = [
      {
        pane_id: id,
        terminal_id: id,
        tab_id: "tab",
        workspace_id: "room",
        agent: "claude",
        status: "working",
        agent_status: "working",
        name: id,
        foreground_verified: true,
        nested_clients: [5],
      },
    ];
    return {
      connection_id: id,
      label: id,
      source: "fixture",
      ...(id === "inner" ? { runtime: "tmux" } : {}),
      generation: 1,
      snapshot_generation: 1,
      state: "ready",
      actionable: true,
      stale: false,
      is_default: false,
      snapshot: {
        ...withFacts({ workspaces, panes, agents: panes }),
        tabs,
        coverage: topologyCoverage(workspaces, tabs, panes, workspaces, panes),
        watch_admission: {
          revision: 0,
          registered: 0,
          missing: 0,
          unresolved: 0,
          matched: 0,
          admitted: 0,
          admission_failed: 0,
        },
      },
    };
  });
  const claims: Record<string, ProcessClaim> = {
    outer: {
      state: "unknown",
      reason: "no harness process in front",
      foreground: { pid: 5, name: "/usr/bin/tmux" },
    },
    inner: { state: "known", session: { kind: "id", value: "opaque-A" } },
  };
  return { agents, connections, claims };
}
