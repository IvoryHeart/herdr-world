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
  return islesSceneConnection(
    name,
    [4, 3, 3].map((desks, r) =>
      Array.from(
        { length: desks },
        (_, d) => STATES[(index + r + d) % STATES.length]!,
      ),
    ),
    { isDefault: index === 0 },
  );
}

/**
 * One synthetic Herdr runtime named `name`: a room per entry of `rooms`, a
 * tab (desk) per status, one agent pane per desk in that status ("shell": a
 * plain shell, no agent; "working+shell": one tab with a pane each;
 * "empty": a tab whose terminal ended, with none). Used by
 * the scale fixtures and the World view's model tests.
 */
export function islesSceneConnection(
  name: string,
  rooms: readonly (readonly string[])[],
  options: { isDefault?: boolean; stale?: boolean } = {},
): WorldRuntimeConnection {
  const workspaces: unknown[] = [];
  const tabs: unknown[] = [];
  const panes: unknown[] = [];
  rooms.forEach((statuses, r) => {
    const workspaceId = `${name}-room-${r + 1}`;
    let paneCount = 0;
    statuses.forEach((desk, d) => {
      const tabId = `${workspaceId}-t${d}`;
      // "working+idle+shell": one tab, a pane each; "empty": a tab with no
      // terminal (one whose terminal ended).
      const seats = desk === "empty" ? [] : desk.split("+");
      paneCount += seats.length;
      seats.forEach((status, p) =>
        panes.push({
          pane_id: `${tabId}-p${p}`,
          terminal_id: `${tabId}-term${p}`,
          workspace_id: workspaceId,
          tab_id: tabId,
          focused: p === 0,
          cwd: `/synthetic/${workspaceId}`,
          // "shell": a plain shell, no agent at its desk.
          ...(status === "shell"
            ? {}
            : { agent: "claude", agent_status: status }),
          revision: 1,
        }),
      );
      const status = seats.find((seat) => seat !== "shell") ?? "shell";
      tabs.push({
        tab_id: tabId,
        workspace_id: workspaceId,
        number: d + 1,
        label: `desk ${d + 1}`,
        focused: d === 0,
        pane_count: seats.length,
        ...(status === "shell" ? {} : { agent_status: status }),
      });
    });
    workspaces.push({
      workspace_id: workspaceId,
      number: r + 1,
      label: `room ${r + 1}`,
      focused: r === 0,
      pane_count: paneCount,
      tab_count: statuses.length,
      active_tab_id: `${workspaceId}-t0`,
      cwd: `/synthetic/${workspaceId}`,
      agent_status: "working",
    });
  });
  const stale = options.stale === true;
  return {
    connectionId: `scene-${name}`,
    label: name,
    source: "saved-profile",
    isDefault: options.isDefault === true,
    state: stale ? "reconnecting" : "ready",
    generation: 1,
    snapshotGeneration: 1,
    stale,
    actionable: !stale,
    authority: hostAuthority({
      state: stale ? "reconnecting" : "ready",
      actionable: !stale,
      stale,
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

/**
 * The machines World would publish for a fixture (`world.snapshot` `hosts`):
 * each with its one Herdr runtime ready, except a few whose bridges show
 * their states (D4): every seventh machine reconnecting, every eleventh
 * disconnected, and one more machine with no runtime installed.
 */
export function islesScaleHosts(
  connections: readonly WorldRuntimeConnection[],
): Record<string, unknown>[] {
  const hosts: Record<string, unknown>[] = connections.map(
    (connection, index) => {
      const state =
        index > 0 && index % 11 === 0
          ? "disconnected"
          : index > 0 && index % 7 === 0
            ? "reconnecting"
            : "ready";
      return {
        host_id: index === 0 ? "local" : `ssh:${connection.label}`,
        type: index === 0 ? "local" : "ssh",
        label: connection.label,
        auto_connect: true,
        connection_ids: [connection.connectionId],
        state:
          state === "ready"
            ? "ready"
            : state === "disconnected"
              ? "disconnected"
              : "degraded",
        discovery: "complete",
        runtimes: [
          {
            connection_id: connection.connectionId,
            kind: "herdr",
            version: "0.0.0",
            installed: true,
            state,
            generation: 1,
            snapshot_generation: 1,
            stale: state !== "ready",
            actionable: state === "ready",
          },
        ],
        installable_runtimes: [],
      };
    },
  );
  hosts.push({
    host_id: "ssh:isle-empty",
    type: "ssh",
    label: "isle-empty",
    auto_connect: false,
    connection_ids: [],
    state: "empty",
    discovery: "complete",
    runtimes: [],
    installable_runtimes: [{ kind: "herdr", label: "Herdr" }],
  });
  return hosts;
}
