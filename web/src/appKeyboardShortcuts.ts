import { tabShortcutIndex, appShouldHandleGlobalShortcut } from "./appSurface";
import { isEditableElement, blocksNavigationShortcuts } from "./appInput";
import { shortcutMatches } from "./shortcutPreferences";
import { useEffect } from "react";
import { CONFIG_MENU_ID } from "./components/ConfigMenu";
import { requestClosePane, requestCloseTab } from "./components/TabBar";
import { activePaneIdForSnapshot } from "./paneJump";
import { store } from "./store";
import { paneShortcutAction } from "./paneShortcuts";
import { pluginActionShortcut } from "./pluginActionShortcuts";
import {
  adjacentTabId,
  closeShortcutTarget,
  tabShortcutAction,
} from "./tabShortcuts";
import { orderTabsForDisplay, tabPinsFor } from "./tabPins";
import { isWorkspaceInspectorShortcut } from "./workspaceResource";
import type { useAppSessionSync } from "./appSessionSync";

export type AppKeyboardShortcutsScope = ReturnType<typeof useAppSessionSync>;

export function useAppKeyboardShortcuts(ctx: AppKeyboardShortcutsScope) {
  const {
    operationalShortcutsEnabled,
    operations,
    spacesSurfaceTabsRef,
    focusExplicitTab,
    mobile,
    shortcutCheatSheetOpen,
    setShortcutCheatSheetOpen,
    paneJumpOpen,
    setPaneJumpOpen,
    paneJumpSearch,
    paneJumpModifierRef,
    inspectorStateRef,
    paneJumpOptions,
    activateTerminalSurface,
    toggleSidebar,
    toggleZenMode,
    openWorkspaces,
    toggleAnnotations,
    toggleAssistant,
    toggleWorkspaceInspector,
    setInspectorExpanded,
    toggleFileExplorer,
    toggleDiffViewer,
    closePaneJump,
    selectPaneJumpIndex,
    commitPaneJump,
    movePaneJumpSelection,
    defaultPaneJumpIndex,
    openPaneJumpSearch,
  } = ctx;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      if (
        document.querySelector(
          ".modal-backdrop, .command-popover, .context-menu",
        ) ||
        document.getElementById(CONFIG_MENU_ID)
      )
        return;
      // Open but not yet rendered: its chunk is loading, so dismiss it here.
      if (
        shortcutCheatSheetOpen &&
        (e.key === "Escape" || shortcutMatches(e, "shortcuts.show"))
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) setShortcutCheatSheetOpen(false);
        return;
      }
      if (!paneJumpOpen && shortcutMatches(e, "shortcuts.show")) {
        if (mobile) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) setShortcutCheatSheetOpen(true);
        return;
      }
      if (!appShouldHandleGlobalShortcut(operationalShortcutsEnabled, e))
        return;
      if (paneJumpOpen) {
        const paneJumpNavigationKey =
          e.key === "Tab" ||
          e.key === "ArrowDown" ||
          e.key === "ArrowUp" ||
          e.key === "Enter" ||
          e.key === "Escape";
        const paneJumpSearchShortcut = shortcutMatches(e, "panes.search");
        if (paneJumpSearch !== null) {
          if (paneJumpSearchShortcut || paneJumpNavigationKey) {
            e.preventDefault();
            e.stopPropagation();
            if (paneJumpSearchShortcut && e.repeat) return;
            if (paneJumpSearchShortcut || e.key === "Escape")
              closePaneJump(true);
            else if (e.key === "Tab")
              movePaneJumpSelection(e.shiftKey ? -1 : 1);
            else if (e.key === "ArrowDown") movePaneJumpSelection(1);
            else if (e.key === "ArrowUp") movePaneJumpSelection(-1);
            else commitPaneJump();
          }
          return;
        }
        if (
          paneJumpSearchShortcut ||
          e.code === "KeyK" ||
          e.key.toLowerCase() === "k"
        ) {
          e.preventDefault();
          e.stopPropagation();
          openPaneJumpSearch();
          return;
        }
        if (paneJumpNavigationKey) {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Tab") {
            movePaneJumpSelection(e.shiftKey ? -1 : 1);
          } else if (e.key === "ArrowDown") {
            movePaneJumpSelection(1);
          } else if (e.key === "ArrowUp") {
            movePaneJumpSelection(-1);
          } else if (e.key === "Enter") {
            commitPaneJump();
          } else if (e.key === "Escape") {
            closePaneJump();
          }
          return;
        }
        if (
          !["Control", "Shift", "Alt", "Meta"].includes(e.key) &&
          !shortcutMatches(e, "panes.recent")
        ) {
          closePaneJump();
        }
      }
      const paneJumpShortcut = shortcutMatches(e, "panes.recent");
      if (paneJumpShortcut) {
        if (blocksNavigationShortcuts(e.target)) return;
        if (paneJumpOptions.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        if (!paneJumpOpen && !e.repeat) {
          paneJumpModifierRef.current = e.ctrlKey
            ? "ctrlKey"
            : e.altKey
              ? "altKey"
              : e.metaKey
                ? "metaKey"
                : null;
          selectPaneJumpIndex(defaultPaneJumpIndex());
          setPaneJumpOpen(true);
        } else if (paneJumpOpen) {
          movePaneJumpSelection(e.shiftKey ? -1 : 1);
        }
        return;
      }
      if (shortcutMatches(e, "terminal.focus")) {
        if (mobile) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) activateTerminalSurface();
        return;
      }
      if (e.key === "Escape") {
        if (
          document.getElementById(CONFIG_MENU_ID) ||
          document.querySelector(
            ".context-menu, .command-popover, .modal-backdrop",
          )
        ) {
          return;
        }
        const current = operations.get();
        const canDismissUpdate =
          current.updateInfo?.update_available &&
          current.dismissedUpdateVersion !==
            current.updateInfo.latest_version &&
          !current.updateInstalling;
        if (current.notice || canDismissUpdate) {
          e.preventDefault();
          e.stopPropagation();
          if (current.notice) store.clearNotice();
          if (canDismissUpdate) store.dismissUpdate();
          return;
        }
        return;
      }
      if (shortcutMatches(e, "panes.search")) {
        if (isEditableElement(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        openPaneJumpSearch();
        return;
      }
      const tabAction = tabShortcutAction(e);
      if (tabAction) {
        e.preventDefault();
        e.stopPropagation();
        if (
          blocksNavigationShortcuts(e.target) ||
          document.querySelector(".modal-backdrop")
        ) {
          return;
        }
        if (e.repeat && (tabAction === "create" || tabAction === "close")) {
          return;
        }
        const surfaceTabs = spacesSurfaceTabsRef.current;
        if (surfaceTabs) {
          // A herdr-core strip only switches: it creates and closes nothing.
          if (tabAction === "previous" || tabAction === "next")
            surfaceTabs(tabAction);
          return;
        }

        const current = operations.get();
        const focusedWorkspace = current.workspaces.find(
          (workspace) => workspace.focused,
        );
        if (!focusedWorkspace) return;
        if (tabAction === "create") {
          void operations.createTab(focusedWorkspace.workspace_id, {
            numberedLabel: true,
          });
          return;
        }

        const tabs = current.tabs.filter(
          (tab) => tab.workspace_id === focusedWorkspace.workspace_id,
        );
        const tabIds = new Set(tabs.map((tab) => tab.tab_id));
        const activeTabId = [
          focusedWorkspace.active_tab_id,
          current.layout?.tab_id,
          tabs.find((tab) => tab.focused)?.tab_id,
        ].find((tabId): tabId is string => !!tabId && tabIds.has(tabId));
        if (tabAction === "close") {
          const target = closeShortcutTarget(
            activeTabId,
            current.panes,
            activePaneIdForSnapshot(current),
          );
          if (target?.type === "pane")
            requestClosePane(target.id, {
              connectionId: current.activeConnectionId,
              runtimeGeneration: current.serverRuntimeGeneration ?? -1,
            });
          else if (target?.type === "tab")
            requestCloseTab(target.id, {
              connectionId: current.activeConnectionId,
              runtimeGeneration: current.serverRuntimeGeneration ?? -1,
            });
          return;
        }

        const targetTabId = adjacentTabId(
          tabs,
          activeTabId,
          tabAction,
          tabPinsFor(current.activeConnectionId),
        );
        if (!targetTabId || targetTabId === activeTabId) return;
        void focusExplicitTab(targetTabId);
        return;
      }
      const pluginAction = pluginActionShortcut(e);
      if (pluginAction) {
        e.preventDefault();
        e.stopPropagation();
        // Typing into the popup's own terminal never reaches here, since
        // isEditableElement stops at the xterm textarea. An agent chat's
        // message box lets it through.
        if (
          blocksNavigationShortcuts(e.target) ||
          document.querySelector(".modal-backdrop")
        ) {
          return;
        }
        if (e.repeat) return;
        const current = operations.get();
        const layoutActivePaneId = activePaneIdForSnapshot(current);
        const activePane = current.panes.find(
          (pane) => pane.pane_id === layoutActivePaneId,
        );
        // Hide-or-open is resolved against Herdr, not this client's popup
        // state, which a Space switch can leave stale. See togglePluginPopup.
        void operations.togglePluginPopup(
          pluginAction.pluginId,
          pluginAction.actionId,
          {
            workspace_id: activePane?.workspace_id,
            focused_pane_cwd: activePane?.foreground_cwd ?? activePane?.cwd,
          },
        );
        return;
      }
      const paneAction = paneShortcutAction(e);
      if (paneAction) {
        e.preventDefault();
        e.stopPropagation();
        if (
          blocksNavigationShortcuts(e.target) ||
          document.querySelector(".modal-backdrop")
        ) {
          return;
        }
        if (e.repeat && paneAction.type !== "focus") return;

        const current = operations.get();
        const focusedWorkspace = current.workspaces.find((w) => w.focused);
        const activeTab =
          current.tabs.find(
            (tab) => tab.tab_id === focusedWorkspace?.active_tab_id,
          ) ?? current.tabs.find((tab) => tab.focused);
        // Resolve the selection only while it belongs to the visible layout,
        // then fall back to tab-local panes like the command menu does.
        const layoutActivePaneId = activePaneIdForSnapshot(current);
        const activePane =
          current.panes.find((pane) => pane.pane_id === layoutActivePaneId) ??
          current.panes.find(
            (pane) => pane.tab_id === activeTab?.tab_id && pane.focused,
          ) ??
          current.panes.find((pane) => pane.tab_id === activeTab?.tab_id);
        if (!activePane) return;
        if (paneAction.type === "split") {
          void operations.splitPane(activePane.pane_id, paneAction.direction);
        } else if (paneAction.type === "zoom") {
          void operations.zoomPane(activePane.pane_id);
        } else {
          void operations.focusPaneDirection(
            activePane.pane_id,
            paneAction.direction,
          );
        }
        return;
      }
      const tabIndex = tabShortcutIndex(e);
      if (tabIndex !== null) {
        if (isEditableElement(e.target)) return;
        const surfaceTabs = spacesSurfaceTabsRef.current;
        if (surfaceTabs) {
          e.preventDefault();
          e.stopPropagation();
          surfaceTabs(tabIndex);
          return;
        }
        const current = operations.get();
        const focusedWorkspace = current.workspaces.find((w) => w.focused);
        // Number shortcuts address tab-strip positions, pinned tabs first.
        const tabs = orderTabsForDisplay(
          current.tabs.filter(
            (tab) => tab.workspace_id === focusedWorkspace?.workspace_id,
          ),
          tabPinsFor(current.activeConnectionId),
        );
        const targetTab = tabs[tabIndex];
        if (!targetTab) return;
        e.preventDefault();
        e.stopPropagation();
        void focusExplicitTab(targetTab.tab_id);
        return;
      }
      if (isWorkspaceInspectorShortcut(e)) {
        if (isEditableElement(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        toggleWorkspaceInspector();
        return;
      }
      if (shortcutMatches(e, "inspector.expand")) {
        if (mobile || isEditableElement(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        const current = inspectorStateRef.current;
        if (!current?.open) toggleWorkspaceInspector();
        setInspectorExpanded(!current?.open || !current.expanded);
        return;
      }
      if (shortcutMatches(e, "annotations.toggle")) {
        if (isEditableElement(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) toggleAnnotations();
        return;
      }
      if (shortcutMatches(e, "assistant.toggle")) {
        if (isEditableElement(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) toggleAssistant();
        return;
      }
      const fileExplorerShortcut = shortcutMatches(e, "files.toggle");
      if (fileExplorerShortcut) {
        if (isEditableElement(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        toggleFileExplorer();
        return;
      }
      const workspacesShortcut = shortcutMatches(e, "workspaces.open");
      if (workspacesShortcut) {
        if (blocksNavigationShortcuts(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        openWorkspaces();
        return;
      }
      const diffViewerShortcut = shortcutMatches(e, "diff.toggle");
      if (diffViewerShortcut) {
        if (isEditableElement(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        toggleDiffViewer();
        return;
      }
      if (shortcutMatches(e, "zen.toggle")) {
        if (isEditableElement(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        toggleZenMode();
        return;
      }
      if (
        !shortcutMatches(e, "sidebar.toggle") ||
        blocksNavigationShortcuts(e.target)
      )
        return;
      e.preventDefault();
      toggleSidebar();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!operationalShortcutsEnabled) return;
      const modifier = paneJumpModifierRef.current;
      if (paneJumpOpen && modifier && !e[modifier]) {
        e.preventDefault();
        e.stopPropagation();
        commitPaneJump();
      }
    };
    const onBlur = () => {
      if (paneJumpOpen) closePaneJump();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("keyup", onKeyUp, { capture: true });
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("keyup", onKeyUp, { capture: true });
      window.removeEventListener("blur", onBlur);
    };
  }, [
    operations,
    activateTerminalSurface,
    closePaneJump,
    commitPaneJump,
    defaultPaneJumpIndex,
    focusExplicitTab,
    movePaneJumpSelection,
    mobile,
    openPaneJumpSearch,
    openWorkspaces,
    operationalShortcutsEnabled,
    paneJumpOpen,
    paneJumpOptions.length,
    paneJumpSearch,
    selectPaneJumpIndex,
    setInspectorExpanded,
    shortcutCheatSheetOpen,
    toggleAnnotations,
    toggleAssistant,
    toggleDiffViewer,
    toggleFileExplorer,
    toggleSidebar,
    toggleWorkspaceInspector,
    toggleZenMode,
  ]);
  return ctx;
}
