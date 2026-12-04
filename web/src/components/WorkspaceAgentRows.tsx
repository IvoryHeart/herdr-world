import { useLayer } from "../layerStack";
import { agentTitle } from "../agentName";
import { useContext, useEffect, useLayoutEffect, useRef } from "react";
import {
  focusTreeItem,
  keyboardContextMenuPoint,
  treeKeyboardAction,
} from "./treeKeyboard";
import {
  OperationalContext,
  store as sessionStore,
  useOperationalStore,
  useStoreSelector,
} from "../store";
import {
  useWorldPanes,
  useWorldPublishedHost,
  worldPaneName,
} from "../world/runtimeHooks";
import { publishedPaneStatus } from "../world/publishedRows";
import type { Pane } from "../types";
import { publishedStatus } from "../../../shared/agentStatus";
import { agentClass, basename, shortId } from "../utils";
import {
  paneHasAgentHistory,
  shouldShowAgentStatusLabel,
} from "./agentSession";
import { AgentStatusIcon } from "./AgentStatusIcon";
import { hasAgentIcon } from "./AgentIcon";
import { observeClampedContextMenu } from "./contextMenuPosition";
import { TREE_DEPTH_INDENT } from "./treeIndent";
import {
  isServerSourceAvailable,
  type ServerSessionSource,
} from "../useAllServerAgentSessions";
import "./WorkspaceAgentRows.css";
import "./ContextMenu.css";

const LONG_PRESS_MS = 550;
const LONG_PRESS_MOVE_PX = 10;

export interface AgentMenuState {
  pane: Pane;
  x: number;
  y: number;
  source?: ServerSessionSource;
}

type AgentContextMenuItem = {
  label: string;
  danger?: boolean;
  action: () => void;
};

type AgentContextMenuGroup = {
  label: string;
  items: AgentContextMenuItem[];
  danger?: boolean;
};

function agentLocationName(pane: Pane): string {
  const location = pane.foreground_cwd ?? pane.cwd;
  return location ? basename(location.replace(/\\/g, "/")) : "";
}

function meaningfulTabLabel(label: string): string {
  const trimmed = label.trim();
  return /^(?:Tab )?\d+$/.test(trimmed) ? "" : trimmed;
}

/**
 * A pane's one name as World publishes it (shared/worldNames.ts): the row's
 * own `name`, else World's row for the same terminal on that connection.
 * Spaces never names a pane itself; until World has, it reads "Agent" or
 * "Terminal".
 */
/** The connection whose World publication a Spaces row reads. */
function useRowConnectionId(connectionId?: string): string | null {
  const operational = useContext(OperationalContext);
  const activeConnectionId = useStoreSelector(
    (state) => state.activeConnectionId,
  );
  return connectionId ?? operational?.connectionId ?? activeConnectionId;
}

export function usePublishedPaneName(
  connectionId?: string,
): (pane: Pane) => string {
  const worldPanes = useWorldPanes(useRowConnectionId(connectionId));
  return (pane) =>
    worldPaneName(worldPanes, pane) || (pane.agent ? "Agent" : "Terminal");
}

function nestedAgentTitle(pane: Pane, name: string): string[] {
  const location = agentLocationName(pane);
  const harness = hasAgentIcon(pane.agent) ? "" : (pane.agent?.trim() ?? "");
  return [...new Set([name, location, harness])].filter(Boolean);
}

// Panes belong to a single workspace, as grouped by WorkspaceTree.
export function nestedAgentPaneIds(
  panes: readonly Pane[],
  nameOf: (pane: Pane) => string,
): Set<string> {
  const tabCounts = new Map<string, number>();
  const titleCounts = new Map<string, number>();
  const titles = panes.map((pane) => {
    const title = nestedAgentTitle(pane, nameOf(pane)).join(" · ");
    tabCounts.set(pane.tab_id, (tabCounts.get(pane.tab_id) ?? 0) + 1);
    titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
    return title;
  });
  return new Set(
    panes
      .filter(
        (pane, index) =>
          tabCounts.get(pane.tab_id)! > 1 ||
          titleCounts.get(titles[index])! > 1,
      )
      .map((pane) => pane.pane_id),
  );
}

export function AgentRow({
  pane,
  selected,
  depth = 0,
  showPaneId,
  variant = "nested",
  workspaceLabel,
  focusOnSelect = true,
  serverLabel,
  tabLabel: sourceTabLabel,
  onActivate,
  onSelect,
  onOpenMenu,
  drag,
}: {
  pane: Pane;
  selected: boolean;
  depth?: number;
  showPaneId: boolean;
  variant?: "nested" | "standalone";
  workspaceLabel?: string;
  focusOnSelect?: boolean;
  serverLabel?: string;
  tabLabel?: string;
  onActivate?: () => void;
  onSelect?: (pane: Pane) => void;
  onOpenMenu?: (x: number, y: number) => void;
  drag?: {
    isDragging: boolean;
    dropPosition: "before" | "after" | null;
    onDragStart: (event: React.DragEvent<HTMLDivElement>) => void;
    onDragOver: (event: React.DragEvent<HTMLDivElement>) => void;
    onDrop: (event: React.DragEvent<HTMLDivElement>) => void;
    onDragEnd: () => void;
  };
}) {
  const store = useOperationalStore();
  const rawTabLabel = useStoreSelector(
    (state) =>
      sourceTabLabel ??
      state.tabs
        .find(
          (tab) =>
            tab.tab_id === pane.tab_id &&
            tab.workspace_id === pane.workspace_id,
        )
        ?.label.trim() ??
      "",
  );
  const tabLabel = meaningfulTabLabel(rawTabLabel);
  const name = usePublishedPaneName(
    "connectionId" in pane && typeof pane.connectionId === "string"
      ? pane.connectionId
      : undefined,
  )(pane);
  const agentLabel = agentTitle(name, pane.agent) || "Agent";
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStart = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggered = useRef(false);

  const clearLongPressTimer = () => {
    if (!longPressTimer.current) return;
    clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };

  useEffect(() => clearLongPressTimer, []);

  const openMenu = (x: number, y: number) => {
    onOpenMenu?.(x, y);
  };
  const activate = () => {
    if (onActivate) onActivate();
    else {
      if (focusOnSelect) void store.focusPane(pane.pane_id);
      onSelect?.(pane);
    }
  };
  // World's published status; a stale host's agent reads unknown, as Town.
  const status = publishedStatus(pane.status);
  const showStatus = shouldShowAgentStatusLabel(status);
  const nested = variant === "nested";
  const [primaryTitle, ...secondaryTitles] = nestedAgentTitle(pane, name);
  const details = [
    `${agentLabel} pane ${pane.pane_id}`,
    rawTabLabel ? `tab ${rawTabLabel}` : `tab ${pane.tab_id}`,
    `status ${status}`,
    ...new Set([pane.foreground_cwd, pane.cwd].filter(Boolean)),
  ].join(", ");

  return (
    <div
      data-pane-id={pane.pane_id}
      className={`agent-row ${nested ? "is-nested" : "is-standalone"} ${
        selected ? "is-selected" : ""
      } ${pane.focused ? "is-focused" : ""} ${
        drag?.isDragging ? "is-dragging" : ""
      } ${drag?.dropPosition ? `drop-${drag.dropPosition}` : ""}`}
      style={
        nested
          ? { marginLeft: TREE_DEPTH_INDENT + depth * TREE_DEPTH_INDENT }
          : undefined
      }
      role={nested ? "treeitem" : "button"}
      draggable={!!drag}
      onDragStart={drag?.onDragStart}
      onDragOver={drag?.onDragOver}
      onDrop={drag?.onDrop}
      onDragEnd={drag?.onDragEnd}
      tabIndex={nested ? (selected ? 0 : -1) : 0}
      aria-level={nested ? depth + 1 : undefined}
      aria-selected={nested ? selected : undefined}
      aria-pressed={nested ? undefined : selected}
      onClick={(e) => {
        if (longPressTriggered.current) {
          longPressTriggered.current = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        activate();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        const action = treeKeyboardAction(event.key, event.shiftKey);
        if (!action) return;
        if (
          nested &&
          (action === "next" ||
            action === "previous" ||
            action === "first" ||
            action === "last")
        ) {
          event.preventDefault();
          focusTreeItem(event.currentTarget, action);
          return;
        }
        if (nested && (action === "expand" || action === "collapse")) {
          event.preventDefault();
          focusTreeItem(
            event.currentTarget,
            action === "expand" ? "next" : "previous",
          );
          return;
        }
        if (action !== "activate" && action !== "context-menu") return;
        if (action === "context-menu" && !onOpenMenu) return;
        event.preventDefault();
        event.stopPropagation();
        if (action === "activate") {
          activate();
        } else {
          const point = keyboardContextMenuPoint(event.currentTarget);
          openMenu(point.x, point.y);
        }
      }}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" || !onOpenMenu) return;
        longPressTriggered.current = false;
        longPressStart.current = { x: e.clientX, y: e.clientY };
        clearLongPressTimer();
        longPressTimer.current = setTimeout(() => {
          longPressTriggered.current = true;
          openMenu(e.clientX, e.clientY);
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
      onPointerUp={() => {
        clearLongPressTimer();
        longPressStart.current = null;
      }}
      onPointerCancel={() => {
        clearLongPressTimer();
        longPressStart.current = null;
      }}
      onPointerLeave={() => {
        clearLongPressTimer();
        longPressStart.current = null;
      }}
      onContextMenu={
        onOpenMenu
          ? (e) => {
              e.preventDefault();
              openMenu(e.clientX, e.clientY);
            }
          : undefined
      }
      title={
        nested
          ? details
          : [serverLabel, pane.pane_id, tabLabel, pane.cwd]
              .filter(Boolean)
              .join(" · ")
      }
      aria-label={
        nested
          ? details
          : `${serverLabel ? `${serverLabel}, ` : ""}${agentLabel} pane${tabLabel ? `, tab ${tabLabel}` : ""}, status ${status}`
      }
    >
      <AgentStatusIcon agent={pane.agent} status={status} />
      <div className="agent-info">
        <div className="agent-title">
          <span className="agent-title-label">
            {nested ? primaryTitle : (workspaceLabel ?? pane.workspace_id)}
            {nested ? (
              secondaryTitles.map((label) => (
                <span key={label} className="muted">
                  {" "}
                  · {label}
                </span>
              ))
            ) : tabLabel ? (
              <span className="muted"> · {tabLabel}</span>
            ) : null}
            {showPaneId ? (
              <span className="muted"> · {shortId(pane.pane_id)}</span>
            ) : null}
          </span>
          {showStatus ? (
            <span className={`${agentClass(status)} agent-row-status`}>
              {status}
            </span>
          ) : null}
        </div>
        {!nested ? (
          <div className="agent-sub muted">
            {serverLabel ? `${serverLabel} · ` : ""}
            {pane.agent ? agentLabel : name}
            {pane.cwd ? ` · ${basename(pane.cwd)}` : ""}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AgentContextMenu({
  state,
  onClose,
  onFocus,
  onBrowseFiles,
  onReviewChanges,
  onViewHistory,
  onExportSession,
  onClosePane,
}: {
  state: AgentMenuState | null;
  onClose: () => void;
  onFocus: (pane: Pane) => void;
  onBrowseFiles?: (pane: Pane) => void;
  onReviewChanges?: (pane: Pane) => void;
  onViewHistory?: (pane: Pane) => void;
  onExportSession: (pane: Pane) => void;
  onClosePane: (pane: Pane) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const nameOf = usePublishedPaneName(state?.source?.connectionId);
  // The menu keeps the row it opened on; its status is World's current one.
  const host = useWorldPublishedHost(
    useRowConnectionId(state?.source?.connectionId),
  );

  useLayer(state !== null, onClose, { element: () => ref.current });
  useEffect(() => {
    if (!state) return;
    const onScroll = (e: Event) => {
      const target = e.target;
      if (target instanceof Node && ref.current?.contains(target)) return;
      onClose();
    };
    const t = setTimeout(() => {
      window.addEventListener("scroll", onScroll, true);
    }, 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [state, onClose]);

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!state || !menu) return;
    return observeClampedContextMenu(menu, {
      left: state.x,
      top: state.y,
    });
  }, [state]);

  if (!state || (state.source && !isServerSourceAvailable(state.source)))
    return null;
  const remote =
    !!state.source &&
    state.source.connectionId !== sessionStore.get().activeConnectionId;

  const groups: AgentContextMenuGroup[] = remote
    ? [
        {
          label: state.source!.serverLabel,
          items: [
            { label: "Open terminal", action: () => onFocus(state.pane) },
          ],
        },
      ]
    : [
        {
          label: "Open",
          items: [
            { label: "Open terminal", action: () => onFocus(state.pane) },
            {
              label: paneHasAgentHistory(state.pane)
                ? "Browse files at agent CWD"
                : "Browse files at terminal CWD",
              action: () => onBrowseFiles?.(state.pane),
            },
            {
              label: "Review workspace changes",
              action: () => onReviewChanges?.(state.pane),
            },
          ],
        },
        ...(paneHasAgentHistory(state.pane)
          ? [
              {
                label: "Session",
                items: [
                  {
                    label: "View agent history",
                    action: () => onViewHistory?.(state.pane),
                  },
                  {
                    label: "Export session",
                    action: () => onExportSession(state.pane),
                  },
                ],
              },
            ]
          : []),
        {
          label: "Pane",
          danger: true,
          items: [
            {
              label: "Close pane",
              danger: true,
              action: () => onClosePane(state.pane),
            },
          ],
        },
      ];
  const style: React.CSSProperties = {
    position: "fixed",
    left: state.x,
    top: state.y,
    zIndex: 1000,
  };
  const status = publishedPaneStatus(host, state.pane);
  const agentName = agentTitle(nameOf(state.pane), state.pane.agent) || "Agent";
  const locationName = agentLocationName(state.pane);

  return (
    <div ref={ref} className="context-menu context-menu--grouped" style={style}>
      <div className="context-menu-header">
        <span>Agent</span>
        <strong title={agentName}>{agentName}</strong>
        <small>
          {status}
          {locationName ? ` · ${locationName}` : ""}
        </small>
      </div>
      {groups.map((group) => (
        <div
          key={group.label}
          className={`context-menu-group ${group.danger ? "is-danger" : ""}`}
        >
          <div className="context-menu-group-title">{group.label}</div>
          {group.items.map((item) => (
            <button
              key={item.label}
              className={`context-menu-item ${item.danger ? "is-danger" : ""}`}
              onClick={() => {
                onClose();
                if (
                  state.source &&
                  (!isServerSourceAvailable(state.source) ||
                    (!remote &&
                      sessionStore.get().activeConnectionId !==
                        state.source.connectionId))
                )
                  return;
                item.action();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
