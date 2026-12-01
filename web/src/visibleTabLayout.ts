import { useMemo, useSyncExternalStore } from "react";
import { shallowEqual, useStoreSelector, type State } from "./store";
import { drawableTabLayout, provisionalTabLayout } from "./tabLayout";
import type { PaneLayout } from "./types";
import { shownPublishedHost, subscribeShownHosts } from "./store/refresh";

type TabIdentity = {
  connectionId: string;
  connectionGeneration: number;
  runtimeGeneration: number | null;
  workspaceId: string;
  tabId: string;
};

/** Reject a layout after a lease change, pane move, split or close. */
export function tabLayoutMatchesSnapshot(
  layout: unknown,
  identity: TabIdentity,
  snapshot: Pick<
    State,
    | "activeConnectionId"
    | "connectionGeneration"
    | "serverRuntimeGeneration"
    | "workspaces"
    | "tabs"
    | "panes"
  >,
): layout is PaneLayout {
  if (!layout || typeof layout !== "object") return false;
  const candidate = layout as Partial<PaneLayout>;
  // A tab no client shows can have 0-cell panes and splits (see
  // drawableTabLayout); only its area must have a size.
  const validRect = (rect: unknown, sized = false) => {
    if (!rect || typeof rect !== "object") return false;
    const value = rect as Record<string, unknown>;
    if (
      !["x", "y", "width", "height"].every(
        (key) => typeof value[key] === "number" && Number.isFinite(value[key]),
      )
    )
      return false;
    const width = value.width as number;
    const height = value.height as number;
    return sized ? width > 0 && height > 0 : width >= 0 && height >= 0;
  };
  if (
    !Array.isArray(candidate.panes) ||
    !Array.isArray(candidate.splits) ||
    !validRect(candidate.area, true) ||
    typeof candidate.focused_pane_id !== "string" ||
    candidate.panes.some(
      (pane) => typeof pane?.pane_id !== "string" || !validRect(pane.rect),
    ) ||
    candidate.splits.some(
      (split) =>
        typeof split?.id !== "string" ||
        (split.direction !== "right" && split.direction !== "down") ||
        !Number.isFinite(split.ratio) ||
        split.ratio <= 0 ||
        split.ratio >= 1 ||
        !validRect(split.rect),
    )
  )
    return false;
  if (
    snapshot.activeConnectionId !== identity.connectionId ||
    snapshot.connectionGeneration !== identity.connectionGeneration ||
    snapshot.serverRuntimeGeneration !== identity.runtimeGeneration ||
    candidate.workspace_id !== identity.workspaceId ||
    candidate.tab_id !== identity.tabId ||
    !snapshot.workspaces.some(
      (workspace) => workspace.workspace_id === identity.workspaceId,
    ) ||
    !snapshot.tabs.some(
      (tab) =>
        tab.tab_id === identity.tabId &&
        tab.workspace_id === identity.workspaceId,
    )
  )
    return false;
  const paneIds = snapshot.panes
    .filter(
      (pane) =>
        pane.workspace_id === identity.workspaceId &&
        pane.tab_id === identity.tabId,
    )
    .map((pane) => pane.pane_id);
  const layoutIds = candidate.panes.map((pane) => pane.pane_id);
  return (
    paneIds.length > 0 &&
    new Set(layoutIds).size === layoutIds.length &&
    paneIds.length === layoutIds.length &&
    paneIds.every((paneId) => layoutIds.includes(paneId)) &&
    layoutIds.includes(candidate.focused_pane_id)
  );
}

/** The geometry World publishes for one tab of a host, if any. */
export function publishedTabLayout(
  connectionId: string,
  runtimeGeneration: number | null,
  tabId: string | undefined,
): PaneLayout | null {
  const host = shownPublishedHost(connectionId);
  if (!tabId || !host || host.generation !== runtimeGeneration) return null;
  return (
    host.snapshot?.layouts?.find((layout) => layout.tab_id === tabId) ?? null
  );
}

function usePublishedTabLayout(
  connectionId: string,
  runtimeGeneration: number | null,
  tabId: string,
): PaneLayout | null {
  const select = () =>
    publishedTabLayout(connectionId, runtimeGeneration, tabId);
  return useSyncExternalStore(subscribeShownHosts, select, select);
}

/**
 * A visible tab's geometry, as World publishes it: the store's active layout
 * (World's, projected for this browser's selection) or the published layout
 * of that tab. Views never read geometry from the runtime; until World has
 * read a split tab's geometry the tab is loading, and a single pane fills
 * its tab.
 */
export function useVisibleTabLayoutState(
  workspaceId: string,
  tabId: string,
): { layout: PaneLayout | null; error: string | null } {
  const snapshot = useStoreSelector(
    (state) => ({
      activeConnectionId: state.activeConnectionId,
      connectionGeneration: state.connectionGeneration,
      serverRuntimeGeneration: state.serverRuntimeGeneration,
      workspaces: state.workspaces,
      tabs: state.tabs,
      panes: state.panes,
      layout: state.layout,
    }),
    shallowEqual,
  );
  const identity: TabIdentity = {
    connectionId: snapshot.activeConnectionId,
    connectionGeneration: snapshot.connectionGeneration,
    runtimeGeneration: snapshot.serverRuntimeGeneration,
    workspaceId,
    tabId,
  };
  const published = usePublishedTabLayout(
    identity.connectionId,
    identity.runtimeGeneration,
    tabId,
  );
  const candidate = tabLayoutMatchesSnapshot(
    snapshot.layout,
    identity,
    snapshot,
  )
    ? snapshot.layout
    : published;
  const provisional = provisionalTabLayout(candidate, snapshot.panes, tabId);
  const observedLayout = tabLayoutMatchesSnapshot(
    provisional,
    identity,
    snapshot,
  )
    ? provisional
    : null;
  const layout = useMemo(
    () => (observedLayout ? drawableTabLayout(observedLayout) : null),
    [observedLayout],
  );
  return {
    layout,
    // Published geometry no pane can be drawn in (see drawableTabLayout).
    error: !layout && observedLayout ? "Tab layout is unavailable." : null,
  };
}
