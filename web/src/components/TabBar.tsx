import { useAppearanceDocument, leafAppearance } from "../world/appearance";
import { SpacesTerminalAppearance } from "../world/SpacesTerminalAppearance";
import { shortcutTitle, useShortcutPreferences } from "../shortcutPreferences";
import {
  shallowEqual,
  useOperationalStore,
  useStoreSelector,
  useEndpointCreationReason,
} from "../store";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, MessageSquareText, PanelRight, Pin } from "lucide-react";
import { requestAgentLaunch } from "../world/agentProfiles";
import { renameTabThroughWorld } from "../world/worldCommands";
import type { Tab } from "../types";
import {
  orderTabsForDisplay,
  PINNED_TAB_CLOSE_REASON,
  setTabPinned,
  useTabPins,
} from "../tabPins";
import { AgentStatusIcon } from "./AgentStatusIcon";
import { ConfirmDialog, TextInputDialog } from "./ModalDialogs";
import {
  terminalComposerCloseWarning,
  terminalComposerDraftPaneIds,
} from "../terminalComposer";
import { summarizeTabAgents } from "./agentSession";
import {
  WindowArrangementMenu,
  type WindowArrangementControl,
} from "./WindowArrangementMenu";
import { tabMoveInsertIndex } from "../tabReorder";
import { useTabReorderDrag } from "./useTabReorderDrag";
import { useTabStripScroll } from "./useTabStripScroll";
import { useLayer } from "../layerStack";
import { ColorSwatches } from "./ColorSwatch";
import "./TabBar.css";

export type { WindowArrangementControl } from "./WindowArrangementMenu";

const LONG_PRESS_MS = 550;
const LONG_PRESS_MOVE_PX = 10;
const REQUEST_CLOSE_TAB_EVENT = "herdr-world:request-close-tab";
const REQUEST_CLOSE_PANE_EVENT = "herdr-world:request-close-pane";

/**
 * Optional tab colours, supplied by the host application. The strip shows each
 * tab's colour and the tab menu offers a palette and a reset; where the colour
 * is stored is the host's concern.
 */
export type TabColorControl = {
  palette: readonly { id: string; hex: string }[];
  colorOf(owner: TabColorOwner, tab: Tab): { id: string; custom: boolean };
  onColor(owner: TabColorOwner, tab: Tab, id: string | null): void;
};
export type TabColorOwner = {
  connectionId: string;
  workspaceIds: readonly string[];
};

interface TabMenuState {
  tab: Tab;
  x: number;
  y: number;
}

export function tabName(tab?: Tab) {
  if (!tab) return "";
  return tab.label && tab.label !== String(tab.number)
    ? tab.label
    : `Tab ${tab.number}`;
}

/**
 * Routes non-TabBar close controls through the same confirmation dialog used
 * by the tab strip, so keyboard shortcuts cannot bypass destructive-action UX.
 */
export function requestCloseTab(
  tabId: string,
  owner: { connectionId: string; runtimeGeneration: number },
) {
  window.dispatchEvent(
    new CustomEvent(REQUEST_CLOSE_TAB_EVENT, { detail: { tabId, ...owner } }),
  );
}

/** Routes pane shortcuts through confirmation even when terminals are hidden. */
export function requestClosePane(
  paneId: string,
  owner: { connectionId: string; runtimeGeneration: number },
) {
  window.dispatchEvent(
    new CustomEvent(REQUEST_CLOSE_PANE_EVENT, { detail: { paneId, ...owner } }),
  );
}

/**
 * Tab strip for the focused workspace, with create (+) and close (×) controls.
 * Desktop keeps the strip visible even with one tab, while mobile hides it when
 * there is no real tab choice to save vertical terminal space.
 */
export function TabBar({
  mobile = false,
  inspectorOpen = false,
  showInspector = true,
  annotationsOpen = false,
  annotationCount = 0,
  onToggleInspector,
  onToggleAnnotations,
  onFocusSurface,
  onSelectTab,
  arrangementControl,
  tabColors,
}: {
  mobile?: boolean;
  inspectorOpen?: boolean;
  showInspector?: boolean;
  annotationsOpen?: boolean;
  annotationCount?: number;
  onToggleInspector?: () => void;
  onToggleAnnotations?: () => void;
  arrangementControl?: WindowArrangementControl;
  onFocusSurface?: (selection: {
    connectionId: string;
    runtimeGeneration: number;
    workspaceId: string;
    paneId?: string;
  }) => void | Promise<unknown>;
  onSelectTab?: (tabId: string) => void;
  tabColors?: TabColorControl;
}) {
  const store = useOperationalStore();
  useShortcutPreferences();
  const s = useStoreSelector(
    (state) => ({
      activeConnectionId: state.activeConnectionId,
      connectionGeneration: state.connectionGeneration,
      serverRuntimeGeneration: state.serverRuntimeGeneration,
      status: state.status,
      catalogueReady: state.catalogueReady,
      tabMoveSupported: state.tabMoveSupported,
      panes: state.panes,
      tabs: state.tabs,
      workspaces: state.workspaces,
    }),
    shallowEqual,
  );
  const [pendingCloseTabId, setPendingCloseTabId] = useState<string | null>(
    null,
  );
  const [pendingClosePaneId, setPendingClosePaneId] = useState<string | null>(
    null,
  );
  const [pendingRenameTab, setPendingRenameTab] = useState<Tab | null>(null);
  const [menu, setMenu] = useState<TabMenuState | null>(null);
  const appearance = useAppearanceDocument();
  const pinnedTabIds = useTabPins(s.activeConnectionId);
  const focusedWs = s.workspaces.find((w) => w.focused);
  const createReason = useEndpointCreationReason(
    "tab.create",
    focusedWs?.workspace_id,
  );
  const tabs = orderTabsForDisplay(
    s.tabs.filter((t) => t.workspace_id === focusedWs?.workspace_id),
    pinnedTabIds,
  );
  const reorder = useTabReorderDrag({
    groupOf: (tabId) => {
      if (!s.tabMoveSupported) return [];
      const pinned = pinnedTabIds.has(tabId);
      return tabs
        .filter((tab) => pinnedTabIds.has(tab.tab_id) === pinned)
        .map((tab) => tab.tab_id);
    },
    orderKey: tabs.map((tab) => tab.tab_id).join(" "),
    onDrop: (tabId, groupOrder) => {
      const herdrOrder = s.tabs
        .filter((tab) => tab.workspace_id === focusedWs?.workspace_id)
        .map((tab) => tab.tab_id);
      const insertIndex = tabMoveInsertIndex(herdrOrder, tabId, groupOrder);
      if (insertIndex !== null) void store.moveTab(tabId, insertIndex);
    },
  });
  const stripScroll = useTabStripScroll({
    activeTabId: tabs.find((tab) => tab.focused)?.tab_id,
    tabsKey: tabs.map((tab) => tab.tab_id).join(" "),
  });
  const pendingCloseTab = s.tabs.find((t) => t.tab_id === pendingCloseTabId);
  const pendingCloseTabName = tabName(pendingCloseTab);
  const pendingCloseTabPaneIds = s.panes
    .filter((pane) => pane.tab_id === pendingCloseTabId)
    .map((pane) => pane.pane_id);
  const pendingCloseDraftWarning = terminalComposerCloseWarning(
    terminalComposerDraftPaneIds(
      s.activeConnectionId,
      s.connectionGeneration,
      pendingCloseTabPaneIds,
    ).length,
  );
  const pendingClosePane = s.panes.find(
    (pane) => pane.pane_id === pendingClosePaneId,
  );
  const pendingClosePaneDraftWarning = terminalComposerCloseWarning(
    terminalComposerDraftPaneIds(
      s.activeConnectionId,
      s.connectionGeneration,
      pendingClosePane ? [pendingClosePane.pane_id] : [],
    ).length,
  );
  const showTabStrip = !!focusedWs && (!mobile || tabs.length > 1);
  const gitStatus = focusedWs?.worktree?.git_status;
  const changedCount = gitStatus
    ? gitStatus.staged +
      gitStatus.unstaged +
      gitStatus.untracked +
      gitStatus.conflicted
    : 0;

  const focusTab = async (tab: Tab) => {
    onSelectTab?.(tab.tab_id);
    const pane =
      s.panes.find(
        (candidate) => candidate.tab_id === tab.tab_id && candidate.focused,
      ) ?? s.panes.find((candidate) => candidate.tab_id === tab.tab_id);
    if (onFocusSurface) {
      if (s.serverRuntimeGeneration === null) return;
      await onFocusSurface({
        connectionId: s.activeConnectionId,
        runtimeGeneration: s.serverRuntimeGeneration,
        workspaceId: tab.workspace_id,
        ...(pane ? { paneId: pane.pane_id } : {}),
      });
      return;
    }
    await store.focusTab(tab.tab_id);
  };

  useEffect(() => {
    const onRequestClose = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          tabId?: unknown;
          connectionId?: string;
          runtimeGeneration?: number;
        }>
      ).detail;
      if (
        detail?.connectionId !== s.activeConnectionId ||
        detail?.runtimeGeneration !== s.serverRuntimeGeneration
      )
        return;
      const tabId = detail.tabId;
      if (typeof tabId === "string" && tabId) setPendingCloseTabId(tabId);
    };
    const onRequestClosePane = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          paneId?: unknown;
          connectionId?: string;
          runtimeGeneration?: number;
        }>
      ).detail;
      if (
        detail?.connectionId !== s.activeConnectionId ||
        detail?.runtimeGeneration !== s.serverRuntimeGeneration
      )
        return;
      const paneId = detail.paneId;
      if (typeof paneId === "string" && paneId) setPendingClosePaneId(paneId);
    };
    window.addEventListener(REQUEST_CLOSE_TAB_EVENT, onRequestClose);
    window.addEventListener(REQUEST_CLOSE_PANE_EVENT, onRequestClosePane);
    return () => {
      window.removeEventListener(REQUEST_CLOSE_TAB_EVENT, onRequestClose);
      window.removeEventListener(REQUEST_CLOSE_PANE_EVENT, onRequestClosePane);
    };
  }, [s.activeConnectionId, s.serverRuntimeGeneration]);

  useEffect(() => {
    setMenu(null);
    setPendingCloseTabId(null);
    setPendingClosePaneId(null);
    setPendingRenameTab(null);
  }, [s.activeConnectionId, s.serverRuntimeGeneration]);

  if (!focusedWs) return null;

  const colorOwner: TabColorOwner = {
    connectionId: s.activeConnectionId,
    workspaceIds: s.workspaces.map((w) => w.workspace_id),
  };
  const colorOf = (tab: Tab) => {
    if (!tabColors) return null;
    const { id, custom } = tabColors.colorOf(colorOwner, tab);
    const hex = tabColors.palette.find((entry) => entry.id === id)?.hex;
    return hex ? { id, custom, hex } : null;
  };
  const menuColor = menu ? colorOf(menu.tab) : null;

  const overlays = (
    <>
      <TabContextMenu
        state={menu}
        pinned={!!menu && pinnedTabIds.has(menu.tab.tab_id)}
        onClose={() => setMenu(null)}
        onFocus={(tab) => {
          void focusTab(tab);
        }}
        onRename={(tab) => setPendingRenameTab(tab)}
        onTogglePin={(tab, pinned) =>
          setTabPinned(s.activeConnectionId, tab.tab_id, pinned)
        }
        onCloseTab={(tab) => setPendingCloseTabId(tab.tab_id)}
        color={
          tabColors && menuColor
            ? {
                palette: tabColors.palette,
                current: menuColor,
                onColor: (tab, id) => tabColors.onColor(colorOwner, tab, id),
              }
            : null
        }
        createReason={createReason}
        onCreateTab={() => {
          store.createTab(focusedWs.workspace_id);
        }}
      />
      <ConfirmDialog
        open={!!pendingCloseTabId}
        title="Close Tab"
        message={`${
          pendingCloseTabName
            ? `Close "${pendingCloseTabName}"?`
            : "Close this tab?"
        }${pendingCloseDraftWarning}`}
        confirmLabel="Close"
        danger
        onClose={() => setPendingCloseTabId(null)}
        onConfirm={() => {
          if (pendingCloseTabId) {
            store.closeTab(pendingCloseTabId);
          }
        }}
      />
      <ConfirmDialog
        open={!!pendingClosePane}
        title="Close Pane"
        message={`Close this terminal pane?${pendingClosePaneDraftWarning}`}
        confirmLabel="Close"
        danger
        onClose={() => setPendingClosePaneId(null)}
        onConfirm={() => {
          if (!pendingClosePane) return;
          store.closePane(pendingClosePane.pane_id);
        }}
      />
      <TextInputDialog
        open={!!pendingRenameTab}
        title="Rename Tab"
        label="Name"
        initialValue={tabName(pendingRenameTab ?? undefined)}
        submitLabel="Rename"
        onClose={() => setPendingRenameTab(null)}
        onSubmit={(label) => {
          const value = label.trim();
          if (pendingRenameTab && value) {
            void renameTabThroughWorld(
              store.get().activeConnectionId,
              pendingRenameTab.tab_id,
              value,
            );
          }
          setPendingRenameTab(null);
        }}
      />
    </>
  );

  return (
    <>
      {showTabStrip ? (
        <div
          className="tabbar"
          data-terminal-owner={s.activeConnectionId}
          data-terminal-generation={
            s.serverRuntimeGeneration ?? s.connectionGeneration
          }
          data-workspace-id={focusedWs?.workspace_id}
        >
          <div
            ref={stripScroll.ref}
            className="tabbar-tabs"
            data-overflow-start={stripScroll.overflow.start || undefined}
            data-overflow-end={stripScroll.overflow.end || undefined}
          >
            {tabs.map((t) => {
              const name =
                t.label && t.label !== String(t.number)
                  ? t.label
                  : `Tab ${t.number}`;
              const agentSummary = summarizeTabAgents(s.panes, t.tab_id);
              const selectedPane =
                s.panes.find(
                  (pane) => pane.tab_id === t.tab_id && pane.focused,
                ) ?? s.panes.find((pane) => pane.tab_id === t.tab_id);
              const custom = selectedPane
                ? leafAppearance(
                    appearance,
                    {
                      connectionId: s.activeConnectionId,
                      tabId: t.tab_id,
                      nativeId: selectedPane.pane_id,
                      terminalId: selectedPane.terminal_id,
                      stale: s.status !== "connected" || !s.catalogueReady,
                      actionable: s.status === "connected" && s.catalogueReady,
                    },
                    s.panes
                      .filter((pane) => pane.tab_id === t.tab_id)
                      .map((pane) => pane.terminal_id),
                  )
                : undefined;
              const pinned = pinnedTabIds.has(t.tab_id);
              const reorderHandlers = reorder.handlers(t.tab_id);
              const color = colorOf(t);
              return (
                <div
                  key={t.tab_id}
                  data-tab-id={t.tab_id}
                  ref={reorder.register(t.tab_id)}
                  {...reorderHandlers}
                  onPointerDown={
                    s.tabMoveSupported
                      ? reorderHandlers.onPointerDown
                      : undefined
                  }
                  className={`tabbar-tab ${t.focused ? "is-active" : ""} ${
                    pinned ? "is-pinned" : ""
                  }`}
                  data-color={color?.id}
                  style={
                    color
                      ? ({ "--tab-color": color.hex } as React.CSSProperties)
                      : undefined
                  }
                  onClick={() => {
                    void focusTab(t);
                  }}
                  onDoubleClick={(e) => {
                    if (
                      (e.target as Element).closest("button") ||
                      e.currentTarget.matches(".is-dragging, .is-settling")
                    )
                      return;
                    e.preventDefault();
                    setPendingRenameTab(t);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setMenu({ tab: t, x: e.clientX, y: e.clientY });
                  }}
                  title={[tabName(t), custom?.status]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  {tabColors && color ? (
                    <span onClick={(event) => event.stopPropagation()}>
                      <SpacesTerminalAppearance
                        connectionId={s.activeConnectionId}
                        generation={s.serverRuntimeGeneration ?? -1}
                        tab={t}
                        color={{
                          palette: tabColors.palette,
                          current: { id: color.id, custom: color.custom },
                          onColor: (id) => tabColors.onColor(colorOwner, t, id),
                        }}
                      />
                    </span>
                  ) : null}
                  {agentSummary ? (
                    <span
                      className="tabbar-agent-marker"
                      title={`${agentSummary.primaryAgent} · ${agentSummary.status}${
                        agentSummary.additionalAgents > 0
                          ? ` · ${agentSummary.additionalAgents} more agent${
                              agentSummary.additionalAgents === 1 ? "" : "s"
                            }`
                          : ""
                      }`}
                      aria-label={`${agentSummary.primaryAgent}, status ${agentSummary.status}`}
                    >
                      <AgentStatusIcon
                        agent={agentSummary.primaryAgent}
                        status={agentSummary.status}
                      />
                      {agentSummary.additionalAgents > 0 ? (
                        <span className="tabbar-agent-more">
                          +{agentSummary.additionalAgents}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                  <TabLongPressTarget
                    tab={t}
                    onOpenMenu={(x, y) => setMenu({ tab: t, x, y })}
                  >
                    <span className="tabbar-name">{name}</span>
                  </TabLongPressTarget>
                  {pinned ? (
                    <Pin
                      className="tabbar-pin"
                      size={11}
                      fill="currentColor"
                      aria-label="Pinned"
                    />
                  ) : (
                    <button
                      className="tabbar-close"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingCloseTabId(t.tab_id);
                      }}
                      title="Close tab"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {/* Outside the scrolling strip so it stays reachable with many tabs. */}
          <button
            className="tabbar-add"
            onClick={() => {
              store.createTab(focusedWs.workspace_id);
            }}
            disabled={!!createReason}
            title={createReason ?? shortcutTitle("New tab", "tab.create")}
          >
            +
          </button>
          <button
            type="button"
            className="tabbar-add tabbar-add-agent"
            aria-label="New agent"
            disabled={!!createReason || s.serverRuntimeGeneration === null}
            title={createReason ?? "New agent from a profile or a kind"}
            onClick={() => {
              if (s.serverRuntimeGeneration === null) return;
              requestAgentLaunch({
                connectionId: s.activeConnectionId,
                generation: s.serverRuntimeGeneration,
                workspaceId: focusedWs.workspace_id,
                workspaceLabel: focusedWs.label,
              });
            }}
          >
            <Bot size={15} aria-hidden="true" />
          </button>
          <div className="tabbar-utilities">
            {showInspector ? (
              <button
                type="button"
                className={inspectorOpen ? "is-active" : ""}
                aria-expanded={inspectorOpen}
                title={shortcutTitle(
                  inspectorOpen
                    ? "Close Workspace Inspector"
                    : "Open Workspace Inspector",
                  "inspector.toggle",
                )}
                onClick={onToggleInspector}
              >
                <PanelRight size={14} />
                <span>Inspector</span>
                {changedCount > 0 ? (
                  <span className="tabbar-change-count">{changedCount}</span>
                ) : null}
              </button>
            ) : null}
            <button
              type="button"
              className={annotationsOpen ? "is-active" : ""}
              aria-expanded={annotationsOpen}
              title={shortcutTitle(
                annotationsOpen ? "Close Annotations" : "Open Annotations",
                "annotations.toggle",
              )}
              onClick={onToggleAnnotations}
            >
              <MessageSquareText size={14} />
              <span>Annotations</span>
              {annotationCount > 0 ? (
                <span className="tabbar-change-count">{annotationCount}</span>
              ) : null}
            </button>
            {arrangementControl && !mobile ? (
              <WindowArrangementMenu control={arrangementControl} />
            ) : null}
          </div>
        </div>
      ) : null}
      {createPortal(overlays, document.body)}
    </>
  );
}

function TabLongPressTarget({
  tab,
  children,
  onOpenMenu,
}: {
  tab: Tab;
  children: React.ReactNode;
  onOpenMenu: (x: number, y: number) => void;
}) {
  // Touch long-press opens the same menu as desktop right-click.
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStart = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggered = useRef(false);

  const clearLongPressTimer = () => {
    if (!longPressTimer.current) return;
    clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };

  useEffect(() => clearLongPressTimer, []);

  return (
    <span
      className="tabbar-name-hit"
      onClick={(e) => {
        if (!longPressTriggered.current) return;
        longPressTriggered.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse") return;
        longPressTriggered.current = false;
        longPressStart.current = { x: e.clientX, y: e.clientY };
        clearLongPressTimer();
        longPressTimer.current = setTimeout(() => {
          longPressTriggered.current = true;
          onOpenMenu(e.clientX, e.clientY);
        }, LONG_PRESS_MS);
      }}
      onPointerMove={(e) => {
        const start = longPressStart.current;
        if (!start) return;
        const dx = Math.abs(e.clientX - start.x);
        const dy = Math.abs(e.clientY - start.y);
        if (dx > LONG_PRESS_MOVE_PX || dy > LONG_PRESS_MOVE_PX) {
          clearLongPressTimer();
          longPressStart.current = null;
        }
      }}
      onPointerUp={clearLongPressTimer}
      onPointerCancel={clearLongPressTimer}
      onPointerLeave={clearLongPressTimer}
      title={tab.tab_id}
    >
      {children}
    </span>
  );
}

function TabContextMenu({
  state,
  pinned,
  onClose,
  onFocus,
  onRename,
  onTogglePin,
  onCloseTab,
  onCreateTab,
  color,
  createReason,
}: {
  state: TabMenuState | null;
  pinned: boolean;
  onClose: () => void;
  onFocus: (tab: Tab) => void;
  onRename: (tab: Tab) => void;
  onTogglePin: (tab: Tab, pinned: boolean) => void;
  onCloseTab: (tab: Tab) => void;
  onCreateTab: () => void;
  color: {
    palette: TabColorControl["palette"];
    current: { id: string; custom: boolean };
    onColor: (tab: Tab, id: string | null) => void;
  } | null;
  createReason: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Keep the floating menu tied to the current interaction.
  useLayer(state !== null, onClose, { element: () => ref.current });
  useEffect(() => {
    if (!state) return;
    const t = setTimeout(() => {
      window.addEventListener("scroll", onClose, true);
    }, 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [state, onClose]);

  if (!state) return null;

  const items = [
    { label: "Focus tab", action: () => onFocus(state.tab) },
    { label: "Rename tab...", action: () => onRename(state.tab) },
    {
      label: pinned ? "Unpin tab" : "Pin tab",
      action: () => onTogglePin(state.tab, !pinned),
    },
    { label: "Create tab", action: onCreateTab, reason: createReason },
    {
      label: "Close tab",
      danger: true,
      action: () => onCloseTab(state.tab),
      reason: pinned ? PINNED_TAB_CLOSE_REASON : null,
    },
  ];
  const menuMargin = 8;
  const menuWidth = 200;
  const style: React.CSSProperties = {
    position: "fixed",
    left: Math.max(
      menuMargin,
      Math.min(state.x, window.innerWidth - menuWidth - menuMargin),
    ),
    top: Math.max(
      menuMargin,
      Math.min(
        state.y,
        window.innerHeight - items.length * 34 - (color ? 64 : 0) - menuMargin,
      ),
    ),
    zIndex: 1000,
  };

  return (
    <div ref={ref} className="context-menu" style={style}>
      {items.map((item) => (
        <button
          key={item.label}
          disabled={!!item.reason}
          title={item.reason ?? undefined}
          className={`context-menu-item ${item.danger ? "is-danger" : ""}`}
          onClick={() => {
            onClose();
            item.action();
          }}
        >
          {item.label}
        </button>
      ))}
      {color ? (
        <div className="context-menu-colors">
          <ColorSwatches
            palette={color.palette}
            current={color.current}
            label="Tab colour"
            onColor={(id) => {
              onClose();
              color.onColor(state.tab, id);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
