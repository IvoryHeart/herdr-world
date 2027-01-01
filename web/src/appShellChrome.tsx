import { clock } from "./clock";
import { lazyWithReload } from "./lazyWithReload";
import { inspectorFileEntry } from "./components/inspectorCheckout";
import { TerminalLoadingFallback } from "./components/AppTerminalView";
import { blurActiveInput } from "./appInput";
import { shortcutTitle } from "./shortcutPreferences";
import { Compass } from "lucide-react";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { zenCovers } from "./appearance";
import { focusIfUnchanged } from "./components/dialogFocus";
import { assistantActionExecuting } from "./assistant";
import {
  type InspectorView,
  resourceOwnerKey,
  resourceStateKey,
} from "./workspaceResource";
import type { useAppLayoutControls } from "./appLayoutControls";
import {
  fileViewerPath,
  spacesViewerPaneId,
  useFileViewerStore,
  useViewerTreeFolders,
} from "./world/fileViewer/fileViewerState";
import type { FileExplorerOpenFile } from "./components/FileExplorerDialog";

const WorkspaceInspectorHost = lazyWithReload("workspace-inspector", () =>
  import("./components/WorkspaceInspectorHost").then((module) => ({
    default: module.WorkspaceInspectorHost,
  })),
);

export type AppShellChromeScope = ReturnType<typeof useAppLayoutControls>;

export function useAppShellChrome(ctx: AppShellChromeScope) {
  const {
    inspectorPortal,
    workspaceSurfaceInspector,
    onFocusSpacesTabWindow,
    onTerminalPopOut,
    inspectorContext,
    zenOnMobile,
    zenOnMobileList,
    onZenActiveChange,
    operations,
    assistantSnapshot,
    s,
    connectionClient,
    mobile,
    mobileView,
    setMobileView,
    assistantVisible,
    zenMode,
    sidebarHidden,
    mobileControlsCollapsed,
    inspectorState,
    resourceUiKey,
    readAnnotationDraft,
    setAnnotationsOpen,
    setFocusedAnnotationId,
    finishInspectorFocus,
    inspectorStageRef,
    setInspectorTerminalPortal,
    activeDiff,
    activeFilePreview,
    fileQuickOpenRequestRef,
    activeSpacesTabId,
    visibleSpacesTabWindows,
    activePaneId,
    inspectorWorkspace,
    inspectorHistoryPane,
    inspectorFloatingTerminal,
    terminalPresentation,
    setAnnotationDraftScope,
    loadInspectorFilePreview,
    toggleAssistant,
    reanchorFileAnnotations,
    reanchorDiffAnnotations,
    addAnnotation,
    openFileExplorerFile,
    closeInspector,
    setInspectorExpanded,
    handleDiffSelectionChange,
    handleFilePreviewChange,
    setInspectorView,
    setInspectorDock,
    clearInspectorDetail,
  } = ctx;
  const fileViewerStore = useFileViewerStore();
  // Spaces (#1988): every file the Inspector opens goes to the viewer of the
  // room's active pane, held by its absolute path on this connection.
  const viewerPane = inspectorWorkspace
    ? {
        connectionId: connectionClient.connectionId,
        workspaceId: inspectorWorkspace.workspace_id,
        paneId: spacesViewerPaneId(
          s.panes,
          activePaneId,
          inspectorWorkspace.workspace_id,
        ),
      }
    : null;
  const treeFolders = useViewerTreeFolders(viewerPane);
  const openInViewer: FileExplorerOpenFile = (path, options) => {
    if (!viewerPane || !inspectorWorkspace) return;
    fileViewerStore.open({
      ...viewerPane,
      path: fileViewerPath(
        path,
        inspectorWorkspace.worktree?.checkout_path ?? inspectorWorkspace.cwd,
      ),
      line: options.line,
      fragment: options.fragment,
      error: options.error,
    });
  };
  const inspectorSlot = inspectorState ? (
    <div
      className={`workspace-inspector-slot ${
        inspectorState.open ? "" : "is-closed"
      }`}
      style={
        inspectorPortal || inspectorState.expanded
          ? undefined
          : inspectorState.dock === "right"
            ? { width: inspectorState.size }
            : { height: inspectorState.size }
      }
    >
      <Suspense
        fallback={<TerminalLoadingFallback label="Loading Inspector" />}
      >
        <WorkspaceInspectorHost
          key={`${resourceUiKey}:${resourceOwnerKey(inspectorState.scope)}`}
          state={inspectorState}
          onReady={finishInspectorFocus}
          annotations={readAnnotationDraft(inspectorState.scope)}
          onCreateAnnotation={addAnnotation}
          onReanchorFileAnnotations={reanchorFileAnnotations}
          onReanchorDiffAnnotations={reanchorDiffAnnotations}
          onEditAnnotation={(id) => {
            if (!connectionClient.isCurrent()) return;
            setAnnotationDraftScope(inspectorState.scope, true);
            setFocusedAnnotationId(id);
            setAnnotationsOpen(true);
            if (mobile) setMobileView("annotations");
          }}
          visible={
            inspectorPortal
              ? true
              : !mobile || mobileView === inspectorState.view
          }
          workspace={inspectorWorkspace}
          historyPane={inspectorHistoryPane}
          onOpenFileInViewer={openInViewer}
          treeFolders={treeFolders}
          onSelectFileTab={(path) => {
            if (inspectorWorkspace)
              openFileExplorerFile(
                inspectorWorkspace.workspace_id,
                inspectorFileEntry(path),
              );
          }}
          fileSelection={activeFilePreview}
          previewRequestRef={fileQuickOpenRequestRef}
          diffSelection={activeDiff}
          connectionClient={connectionClient}
          onFileSelectionChange={(selection) =>
            handleFilePreviewChange(
              resourceStateKey(inspectorState.scope),
              selection,
            )
          }
          onDiffSelectionChange={(selection) =>
            handleDiffSelectionChange(
              resourceStateKey(inspectorState.scope),
              selection,
            )
          }
          onRefreshFile={() => {
            if (inspectorWorkspace && activeFilePreview.entry)
              loadInspectorFilePreview(
                inspectorWorkspace.workspace_id,
                activeFilePreview.entry,
                activeFilePreview.fragment,
                activeFilePreview.line,
              );
          }}
          onOpenDiffFile={(entry) => entry && openInViewer(entry.path, {})}
          onOpenDocument={(path, fragment) => openInViewer(path, { fragment })}
          onTerminalPortalChange={setInspectorTerminalPortal}
          onTerminalPopOut={onTerminalPopOut}
          terminalDetached={Boolean(inspectorFloatingTerminal)}
          onFocusTabWindow={
            terminalPresentation === "spaces" && activeSpacesTabId
              ? () => {
                  const pane =
                    s.panes.find(
                      (candidate) =>
                        candidate.pane_id === activePaneId &&
                        candidate.tab_id === activeSpacesTabId,
                    ) ??
                    s.panes.find(
                      (candidate) =>
                        candidate.tab_id === activeSpacesTabId &&
                        candidate.focused,
                    ) ??
                    s.panes.find(
                      (candidate) => candidate.tab_id === activeSpacesTabId,
                    );
                  const source = document.activeElement;
                  onFocusSpacesTabWindow?.(
                    activeSpacesTabId,
                    pane?.pane_id ?? null,
                  );
                  if (!pane) return;
                  void operations.focusPane(pane.pane_id).then(() => {
                    clock.requestAnimationFrame(() => {
                      const target =
                        visibleSpacesTabWindows.find(
                          (window) => window.tabId === activeSpacesTabId,
                        )?.portal ?? inspectorStageRef.current;
                      const input =
                        target?.querySelector<HTMLElement>(
                          ".pane-layout-cell.is-active .xterm-helper-textarea, .pane-layout-single .xterm-helper-textarea, .pane-switcher-layout .xterm-helper-textarea",
                        ) ?? null;
                      focusIfUnchanged(input, source);
                    });
                  });
                }
              : undefined
          }
          onViewChange={setInspectorView}
          onDockChange={setInspectorDock}
          onExpandedChange={setInspectorExpanded}
          onClose={closeInspector}
          onBack={clearInspectorDetail}
          context={inspectorContext}
        />
      </Suspense>
    </div>
  ) : null;
  const desktopSidebarHidden = !mobile && (sidebarHidden || zenMode);
  // Zen applies on desktop, and on a phone only where its host allows it.
  const zenActive =
    zenMode && zenCovers(mobile, zenOnMobile, zenOnMobileList, mobileView);
  const onZenActiveChangeRef = useRef(onZenActiveChange);
  onZenActiveChangeRef.current = onZenActiveChange;
  useEffect(() => onZenActiveChangeRef.current?.(zenActive), [zenActive]);
  // A phone's Spaces list is its own screen, shown in Zen too
  // (zenOnMobileList); Zen over another view hides it.
  const sidebarShown = mobile
    ? mobileView === "workspaces" && (!zenActive || zenOnMobileList)
    : !desktopSidebarHidden;
  const [sidebarVisited, setSidebarVisited] = useState(sidebarShown);
  useEffect(() => {
    if (sidebarShown) setSidebarVisited(true);
  }, [sidebarShown]);
  // Desktop Zen keeps the navigator as a left-edge rail that slides open on
  // hover or focus. Opening the rail is a reveal: mount its content then,
  // or the rail opens empty.
  const sidebarRail = desktopSidebarHidden && zenActive;
  const revealSidebarRail = useCallback(() => setSidebarVisited(true), []);
  const workspaceSurfaceMobileView =
    workspaceSurfaceInspector?.view === "terminal"
      ? "session"
      : workspaceSurfaceInspector?.view;
  const mobileNavigationView =
    mobileView === "annotations" || mobileView === "workspaces"
      ? mobileView
      : (workspaceSurfaceMobileView ?? mobileView);
  const workspaceSurfaceInspectorSupports = (view: InspectorView) =>
    workspaceSurfaceInspector?.availableViews.includes(view) ?? false;
  const selectWorkspaceSurfaceInspectorView = (view: InspectorView) => {
    if (!workspaceSurfaceInspectorSupports(view)) return false;
    setAnnotationsOpen(false);
    setMobileView("session");
    workspaceSurfaceInspector!.onViewChange(view);
    return true;
  };
  const assistantEntry = (
    <button
      type="button"
      className={
        mobile
          ? `assistant-entry ${assistantVisible ? "active" : ""}`
          : `topbar-button assistant-entry ${assistantVisible ? "is-active" : ""}`
      }
      title={shortcutTitle("Ranger", "assistant.toggle")}
      aria-label={
        assistantSnapshot?.running ||
        assistantActionExecuting(assistantSnapshot)
          ? "Ranger is working"
          : "Open Ranger"
      }
      aria-pressed={assistantVisible}
      tabIndex={mobile && mobileControlsCollapsed ? -1 : 0}
      onPointerDown={mobile ? blurActiveInput : undefined}
      onClick={toggleAssistant}
    >
      <Compass size={mobile ? 16 : 15} aria-hidden="true" />
      <span className={mobile ? "mobile-nav-label" : "assistant-entry-label"}>
        Ranger
      </span>
      {assistantSnapshot?.running ||
      assistantActionExecuting(assistantSnapshot) ? (
        <span className="assistant-entry-running" aria-hidden="true" />
      ) : null}
    </button>
  );
  return {
    ...ctx,
    inspectorSlot,
    inspectorViewerPane: inspectorState?.open ? viewerPane : null,
    desktopSidebarHidden,
    zenActive,
    sidebarShown,
    sidebarVisited,
    sidebarRail,
    revealSidebarRail,
    mobileNavigationView,
    workspaceSurfaceInspectorSupports,
    selectWorkspaceSurfaceInspectorView,
    assistantEntry,
  };
}
