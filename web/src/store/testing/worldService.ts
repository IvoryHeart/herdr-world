import { bridge } from "../../api";
import { parseWorldSnapshotResult } from "../../world/runtimeDecode";
import { readWorldWith } from "../refresh";
import type { StoreConnectionLease } from "../types";
import type { Pane, PaneLayout } from "../../types";
import type { WorldRuntimeConnection } from "../../world/runtimeStore";

type Row = Record<string, any>;

/**
 * World's host read for tests (server/src/world/host-read.ts): the four
 * lists, navigation and the geometry of split and active tabs, read on the
 * lease's own runtime client, which tests fake. Spaces then shows the
 * result as it shows World's published host.
 */
export async function readHostLikeWorld(
  lease: StoreConnectionLease,
): Promise<WorldRuntimeConnection[]> {
  const call = (method: string, params: Row = {}) =>
    lease.client.call(method, params);
  const [workspaces, tabs, panes, agents] = await Promise.all([
    call("workspace.list"),
    call("tab.list"),
    call("pane.list"),
    call("agent.list").catch(() => null),
  ]);
  const paneRows: Row[] = panes?.panes ?? [];
  const byTab = new Map<string, Row[]>();
  for (const pane of paneRows)
    byTab.set(pane.tab_id, [...(byTab.get(pane.tab_id) ?? []), pane]);
  const active = new Set<string>(
    (workspaces?.workspaces ?? []).flatMap((workspace: Row) =>
      workspace.active_tab_id ? [workspace.active_tab_id] : [],
    ),
  );
  for (const tab of tabs?.tabs ?? []) if (tab.focused) active.add(tab.tab_id);
  const layouts: PaneLayout[] = [];
  for (const [tabId, members] of byTab) {
    if (members.length < 2 && !active.has(tabId)) continue;
    const first = members.find((pane) => pane.focused) ?? members[0]!;
    try {
      const reply = await call("pane.layout", { pane_id: first.pane_id });
      if (reply?.layout?.tab_id === tabId) layouts.push(reply.layout);
    } catch {
      // Unread geometry is drawn provisionally.
    }
  }
  const generation = lease.client.serverRuntimeGeneration ?? lease.generation;
  return [
    {
      connectionId: lease.connectionId,
      label: lease.connectionId,
      source: "synthetic",
      isDefault: true,
      state: "ready",
      generation,
      snapshotGeneration: generation,
      stale: false,
      actionable: true,
      snapshot: {
        workspaces: workspaces?.workspaces ?? [],
        tabs: tabs?.tabs ?? [],
        panes: paneRows as Pane[],
        agents: agents?.agents ?? [],
        navigation: {
          mode:
            workspaces?.navigation_mode === "browser-local"
              ? "browser-local"
              : "shared",
          tabMoveSupported: workspaces?.tab_move_supported === true,
          ...(workspaces?.endpoint_availability !== undefined
            ? { endpointAvailability: workspaces.endpoint_availability }
            : {}),
        },
        layouts,
      },
    },
  ];
}

/** Serve Spaces from fake runtime clients through a World stand-in. */
export function serveWorldFromRuntimeFakes(): () => void {
  readWorldWith(readHostLikeWorld);
  return () => readWorldWith(null);
}

/**
 * World's publication as the browser decodes it, without the replica's
 * view preparation: Spaces against a simulated service's `world.snapshot`.
 */
async function readPublishedWorld(): Promise<WorldRuntimeConnection[]> {
  const parsed = parseWorldSnapshotResult(
    await bridge.call("world.snapshot", {}),
  );
  if (!parsed) throw new Error("invalid World snapshot response");
  return parsed.connections;
}

/** Serve Spaces from a simulated service's `world.snapshot`. */
export function servePublishedWorld(): () => void {
  readWorldWith(readPublishedWorld);
  return () => readWorldWith(null);
}
