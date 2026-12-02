import type { HostGrouping } from "../../../../../shared/hostGrouping";
import { hostAuthority } from "../../../../../shared/worldFacts";
import type { WorldRuntimeConnection } from "../../runtimeStore";
import {
  publishSceneSnapshot,
  townScaleConnections,
} from "../../scale/scaleScene";

/**
 * The World view's scale fixtures (world-view design D2): Town's scale scene
 * (3 hosts, 8 rooms each, 11–15 desks a room, 1–4 panes a desk) and a
 * 30-host fixture of 300 agents (3 rooms a host; 4, 3 and 3 desks, one
 * agent each). Synthetic names only; the same on every call. Each host is
 * its own machine, the first this computer, so the first is the home island.
 */
export type IslesScaleFixture = "town" | "thirty";

const STATES = ["working", "blocked", "done", "idle", "unknown"] as const;

function host(index: number): WorldRuntimeConnection {
  const name = `isle-${String(index + 1).padStart(2, "0")}`;
  const workspaces: unknown[] = [];
  const tabs: unknown[] = [];
  const panes: unknown[] = [];
  [4, 3, 3].forEach((desks, r) => {
    const workspaceId = `${name}-room-${r + 1}`;
    for (let d = 0; d < desks; d++) {
      const tabId = `${workspaceId}-t${d}`;
      const status = STATES[(index + r + d) % STATES.length]!;
      panes.push({
        pane_id: `${tabId}-p0`,
        terminal_id: `${tabId}-term0`,
        workspace_id: workspaceId,
        tab_id: tabId,
        focused: true,
        cwd: `/synthetic/${workspaceId}`,
        agent: "claude",
        agent_status: status,
        revision: 1,
      });
      tabs.push({
        tab_id: tabId,
        workspace_id: workspaceId,
        number: d + 1,
        label: `desk ${d + 1}`,
        focused: d === 0,
        pane_count: 1,
        agent_status: status,
      });
    }
    workspaces.push({
      workspace_id: workspaceId,
      number: r + 1,
      label: `room ${r + 1}`,
      focused: r === 0,
      pane_count: desks,
      tab_count: desks,
      active_tab_id: `${workspaceId}-t0`,
      cwd: `/synthetic/${workspaceId}`,
      agent_status: "working",
    });
  });
  return {
    connectionId: `scene-${name}`,
    label: name,
    source: "saved-profile",
    isDefault: index === 0,
    state: "ready",
    generation: 1,
    snapshotGeneration: 1,
    stale: false,
    actionable: true,
    authority: hostAuthority({
      state: "ready",
      actionable: true,
      stale: false,
      generation: 1,
      snapshot_generation: 1,
    }),
    snapshot: publishSceneSnapshot({ workspaces, tabs, panes }),
  } as WorldRuntimeConnection;
}

export function islesScaleConnections(
  fixture: IslesScaleFixture,
): WorldRuntimeConnection[] {
  return fixture === "town"
    ? townScaleConnections()
    : Array.from({ length: 30 }, (_, index) => host(index));
}

/** One group per host, by machine: the first on this computer. */
export function islesScaleGrouping(
  connections: readonly WorldRuntimeConnection[],
): HostGrouping {
  const groups = connections.map((connection, index) => {
    const machine = index === 0 ? "local" : `ssh:${connection.label}`;
    return {
      key: machine,
      host: machine,
      label: connection.label,
      members: [
        {
          connection_id: connection.connectionId,
          runtime: "herdr" as const,
          label: connection.label,
        },
      ],
    };
  });
  return {
    grouping: "machine",
    hosts: groups.map(({ key, label, members }) => ({ key, label, members })),
    groups,
    endpoints: [],
  };
}
