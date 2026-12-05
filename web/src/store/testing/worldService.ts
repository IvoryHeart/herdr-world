import { withStatuses } from "../../../../shared/agentStatus";
import { bridge } from "../../api";
import { parseWorldSnapshotResult } from "../../world/runtimeDecode";
import { readWorldWith } from "../refresh";
import { createThroughWorldWith } from "../../world/worldCreate";
import type { StoreConnectionLease } from "../types";
import type { Pane, PaneLayout } from "../../types";
import type { WorldRuntimeConnection } from "../../world/runtimeStore";

type Row = Record<string, any>;

/**
 * World's host read for tests (server/src/world/host-read.ts): the four
 * lists with World's status on each pane (shared/agentStatus.ts), navigation and the geometry of split and active tabs, read on the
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
        panes: withStatuses({ panes: paneRows }).panes as Pane[],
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

/**
 * World's creation for tests (server/src/rpc/world-create.ts): a room or a
 * tab made on the named connection's own runtime client, which tests fake,
 * and a numbered tab named "Tab N" there, as the service does.
 */
export async function createLikeWorld(params: Row) {
  const client = bridge.connection(
    params.connection_id,
    params.connection_generation,
  );
  const source = Object.hasOwn(params, "browser_source")
    ? { browser_source: params.browser_source }
    : {};
  let result: Row =
    params.kind === "room"
      ? await client.call("workspace.create", {
          label: params.label,
          cwd: params.cwd,
          focus: params.focus,
          ...source,
        })
      : await client.call("tab.create", {
          workspace_id: params.workspace_id,
          focus: params.focus,
          ...(params.label ? { label: params.label } : {}),
          ...source,
        });
  const tab = result?.type === "tab_created" ? result.tab : null;
  if (
    params.numbered_label === true &&
    typeof tab?.tab_id === "string" &&
    Number.isInteger(tab.number) &&
    tab.number > 0
  ) {
    try {
      await client.call("tab.rename", {
        tab_id: tab.tab_id,
        label: `Tab ${tab.number}`,
      });
    } catch (error) {
      result = { ...result, naming_failed: (error as Error).message };
    }
  }
  const pane = result?.root_pane ?? result?.pane;
  const ids = {
    workspace_id:
      pane?.workspace_id ??
      result?.tab?.workspace_id ??
      result?.workspace?.workspace_id,
    tab_id: pane?.tab_id ?? result?.tab?.tab_id,
    pane_id: pane?.pane_id,
    terminal_id: pane?.terminal_id,
  };
  return {
    ...result,
    created: {
      connection_id: params.connection_id,
      connection_generation: params.connection_generation,
      ...Object.fromEntries(
        Object.entries(ids).filter(([, value]) => typeof value === "string"),
      ),
    },
  };
}

/** Serve Spaces and creation from fake runtime clients through a World stand-in. */
export function serveWorldFromRuntimeFakes(): () => void {
  readWorldWith(readHostLikeWorld);
  createThroughWorldWith(createLikeWorld);
  return () => {
    readWorldWith(null);
    createThroughWorldWith(null);
  };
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
