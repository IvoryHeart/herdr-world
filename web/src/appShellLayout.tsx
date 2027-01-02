import type { ReactNode } from "react";
import { PopupOverlay, FloatShellOverlay } from "./appSettings";
import { viewportDebugEnabled } from "./appViewport";
import { TerminalView } from "./components/AppTerminalView";
import { blurActiveInput } from "./appInput";
import { AppToasts } from "./components/AppToasts";
import { moveReviewAnnotation } from "./annotations";
import { togglePaneView } from "./paneView";
import { shortcutTitle } from "./shortcutPreferences";
import { activeTerminalInput } from "./activeTerminalInput";
import {
  ChevronLeft,
  ChevronRight,
  FileDiff,
  FolderTree,
  GitBranch,
  History,
  MessageSquareText,
  MessagesSquare,
  Minimize2,
  MoreHorizontal,
  PanelTop,
  Keyboard,
  SquareStack,
  SquareTerminal,
  X,
} from "lucide-react";
import { type CSSProperties, Suspense } from "react";
import { createPortal, flushSync } from "react-dom";
import { WorkspaceInspectorPortal } from "./components/WorkspaceInspectorPortal";
import { PaneJumpOverlay } from "./components/PaneJumpOverlay";
import { CloseButton } from "./components/CloseButton";
import { AnnotationPanel } from "./components/AnnotationPanel";
import { GlobalTooltip } from "./components/GlobalTooltip";
import { MobileTabSheet } from "./components/MobileTabSheet";
import { TabBar } from "./components/TabBar";
import { WindowArrangementMenu } from "./components/WindowArrangementMenu";
import { lazyWithReload } from "./lazyWithReload";
import {
  type FileViewerPaneRef,
  spacesFileViewerPane,
  spacesViewerPaneId,
  useFileViewerState,
  useFileViewerStore,
} from "./world/fileViewer/fileViewerState";
import { OperationalContext, store } from "./store";
import type { useAppShellChrome } from "./appShellChrome";

const AssistantPanel = lazyWithReload("assistant", () =>
  import("./components/AssistantPanel").then((module) => ({
    default: module.AssistantPanel,
  })),
);

const WorldTerminalPortalList = lazyWithReload(
  "world-terminal-portals",
  () => import("./world/WorldTerminalPortalList"),
);
const ViewportDebugOverlay = lazyWithReload(
  "viewport-debug-overlay",
  () => import("./components/ViewportDebugOverlay"),
);

const ShortcutCheatSheet = lazyWithReload("shortcut-cheatsheet", () =>
  import("./components/ShortcutLookupDialog").then((module) => ({
    default: module.ShortcutCheatSheet,
  })),
);

const WorkspaceTree = lazyWithReload("workspace-navigator", () =>
  import("./world/deferredShell").then((module) => ({
    default: module.WorkspaceTree,
  })),
);

const SpacesFileViewer = lazyWithReload(
  "spaces-file-viewer",
  () => import("./world/fileViewer/SpacesFileViewer"),
);

/**
 * Spaces' file viewer (#1988), loaded only once one it docks is open: of the
 * open Inspector's room's and the focused room's active pane's, the one a
 * file last opened in.
 */
function SpacesFileViewerSlot(props: {
  connectionId: string;
  places: readonly (FileViewerPaneRef | null | undefined)[];
  mobile: boolean;
}) {
  const store = useFileViewerStore();
  const state = useFileViewerState(store);
  if (!spacesFileViewerPane(state, props.places)) return null;
  return (
    <Suspense fallback={null}>
      <SpacesFileViewer {...props} />
    </Suspense>
  );
}

export type AppShellLayoutScope = ReturnType<typeof useAppShellChrome> & {
  topbar: ReactNode;
};

export function renderAppShell(ctx: AppShellLayoutScope) {
  const {
    operationalShortcutsEnabled,
    inspectorPortal,
    topbarPortal,
    workspaceNavigator,
    workspaceSurface,
    workspaceSurfaceInspector,
    workspaceSurfaceContext,
    onWorkspaceSurfaceSelect,
    arrangementControl,
    spacesWindowsSuspended,
    onSelectSpacesTab,
    onSpacesWindowLayerReady,
    spacesSurface,
    renderZenControl,
    hasWorkspaceSurface,
    spacesSurfaceShown,
    tabBarHidden,
    focusExplicitTab,
    s,
    mobile,
    layoutPreferences,
    sidebarWidth,
    mobileView,
    setMobileView,
    assistantMounted,
    assistantTaskTarget,
    consumeAssistantTaskTarget,
    assistantFloating,
    assistantVisible,
    assistantDocked,
    terminalFontScale,
    terminalFontFamily,
    mobileTerminalShortcuts,
    mobileTerminalSideShortcuts,
    terminalTheme,
    zenMode,
    shortcutCheatSheetOpen,
    closeShortcutCheatSheet,
    mobileControlsCollapsed,
    setMobileControlsCollapsed,
    mobileControlsPlacement,
    appRef,
    mobileControlsToggleRef,
    mobileControlsOffset,
    mobileTabSheetOpen,
    setMobileTabSheetOpen,
    mobileMoreOpen,
    setMobileMoreOpen,
    terminalComposerHasDraft,
    paneJumpOpen,
    paneJumpIndex,
    paneJumpSearch,
    inspectorState,
    resourceUiKey,
    annotations,
    annotationScope,
    annotationsOpen,
    annotationsFloating,
    annotationsDocked,
    toggleAnnotationsFloating,
    focusedAnnotationId,
    setFocusedAnnotationId,
    annotationPreferredPaneId,
    deliveredPaneId,
    annotationDeliveryBusy,
    inspectorStageRef,
    focusedWorkspace,
    activeSpacesTabId,
    visibleSpacesTabWindows,
    tabWorkspace,
    focusedWorkspaceTabCount,
    activePane,
    activeTerminalComposerDraftKey,
    terminalComposerOpen,
    setTerminalComposerOpen,
    paneJumpOptions,
    activePaneHasAgent,
    activePaneChat,
    historyInspectorOpen,
    agentHistoryOpen,
    terminalPresentation,
    setSpacesTerminalPortal,
    worldPresentationsForView,
    annotationStorageKey,
    annotationAgentPanes,
    commitAnnotations,
    activateTerminalSurface,
    toggleSidebar,
    exitZen,
    openWorkspaces,
    openInspector,
    worldTabColors,
    toggleAnnotations,
    closeAssistant,
    toggleAssistantFloating,
    openAssistantSource,
    closeAnnotations,
    clearAnnotations,
    copyFeedback,
    sendFeedback,
    goToDeliveredAgent,
    openFileExplorer,
    openDiffViewer,
    setAgentHistoryInspectorOpen,
    toggleWorkspaceInspector,
    keepInspectorForWorkspace,
    browseFilesForPane,
    reviewChangesForPane,
    handleTerminalWorkspaceFile,
    handleNoticeAction,
    closePaneJump,
    selectPaneJumpIndex,
    commitPaneJump,
    changePaneJumpSearch,
    resizeInspectorWithKeyboard,
    startInspectorResize,
    startResize,
    inspectorSlot,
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
    topbar,
    activePaneId,
    inspectorViewerPane,
  } = ctx;
  return (
    <div
      ref={appRef}
      style={
        {
          "--mobile-controls-offset-y": `${mobileControlsOffset}px`,
        } as CSSProperties
      }
      className={`app ${mobile && assistantVisible ? "assistant-view" : ""} ${mobileControlsPlacement.side === "left" ? "mobile-controls-left" : ""} ${desktopSidebarHidden ? "sidebar-hidden" : ""} ${
        zenActive ? "zen" : ""
      } ${mobileControlsCollapsed ? "mobile-controls-collapsed" : ""}`}
      data-mobile-more={mobile && mobileMoreOpen ? "open" : undefined}
    >
      {topbarPortal ? createPortal(topbar, topbarPortal) : topbar}
      {zenActive && !mobile ? (
        <div className={renderZenControl ? "zen-dock" : undefined}>
          {renderZenControl?.(exitZen)}
          <button
            type="button"
            className="zen-island"
            title={shortcutTitle("Exit Zen mode", "zen.toggle")}
            aria-label={shortcutTitle("Exit Zen mode", "zen.toggle")}
            onClick={exitZen}
          >
            <Minimize2 size={13} />
            <span>Exit Zen</span>
          </button>
        </div>
      ) : null}
      {zenActive && mobile ? renderZenControl?.(exitZen) : null}

      {mobile && mobileMoreOpen ? (
        <button
          type="button"
          className="mobile-more-backdrop"
          aria-label="Close more"
          onClick={() => setMobileMoreOpen(false)}
        />
      ) : null}
      <div
        className="mobile-controls-stack"
        onClick={(event) => {
          // Choosing a view or tool from the More sheet dismisses it.
          if (
            mobileMoreOpen &&
            (event.target as Element).closest?.("button:not(:disabled)")
          )
            setMobileMoreOpen(false);
        }}
      >
        {mobile && mobileMoreOpen ? (
          <div className="mobile-more-head">
            <span>More options</span>
            <CloseButton
              label="Close menu"
              onClick={() => setMobileMoreOpen(false)}
            />
          </div>
        ) : null}
        <nav
          className="mobile-nav"
          aria-label="Workspace view switcher"
          aria-hidden={mobileControlsCollapsed}
        >
          <button
            type="button"
            className={
              mobileNavigationView === "session" &&
              (workspaceSurfaceInspector !== null || !agentHistoryOpen)
                ? "active"
                : ""
            }
            title="Session"
            aria-label="Show terminal session"
            tabIndex={mobileControlsCollapsed ? -1 : 0}
            disabled={
              workspaceSurfaceInspector !== null &&
              !workspaceSurfaceInspectorSupports("terminal")
            }
            onClick={() => {
              if (!selectWorkspaceSurfaceInspectorView("terminal")) {
                activateTerminalSurface();
              }
            }}
          >
            <SquareTerminal size={16} />
            <span className="mobile-nav-label">Session</span>
          </button>
          <button
            type="button"
            className={mobileNavigationView === "files" ? "active" : ""}
            title={shortcutTitle("Files", "files.toggle")}
            aria-label="Show workspace files"
            tabIndex={mobileControlsCollapsed ? -1 : 0}
            disabled={
              workspaceSurfaceInspector !== null &&
              !workspaceSurfaceInspectorSupports("files")
            }
            onClick={() => {
              if (!selectWorkspaceSurfaceInspectorView("files")) {
                openFileExplorer();
              }
            }}
          >
            <FolderTree size={16} />
            <span className="mobile-nav-label">Files</span>
          </button>
          <button
            type="button"
            className={mobileNavigationView === "changes" ? "active" : ""}
            title={shortcutTitle("Changes", "diff.toggle")}
            aria-label="Show workspace changes"
            tabIndex={mobileControlsCollapsed ? -1 : 0}
            disabled={
              workspaceSurfaceInspector !== null &&
              !workspaceSurfaceInspectorSupports("changes")
            }
            onClick={() => {
              if (!selectWorkspaceSurfaceInspectorView("changes")) {
                openDiffViewer();
              }
            }}
          >
            <FileDiff size={16} />
            <span className="mobile-nav-label">Changes</span>
          </button>
          <button
            type="button"
            className={mobileNavigationView === "annotations" ? "active" : ""}
            title={shortcutTitle("Annotations", "annotations.toggle")}
            aria-label="Show review annotations"
            aria-pressed={annotationsOpen}
            tabIndex={mobileControlsCollapsed ? -1 : 0}
            onClick={toggleAnnotations}
          >
            <MessageSquareText size={16} />
            <span className="mobile-nav-label">
              {annotations.length > 0
                ? `Annotations ${annotations.length}`
                : "Annotations"}
            </span>
          </button>
          <button
            type="button"
            className={mobileNavigationView === "commits" ? "active" : ""}
            title="Commits"
            aria-label="Show workspace commits"
            tabIndex={mobileControlsCollapsed ? -1 : 0}
            disabled={
              workspaceSurfaceInspector !== null &&
              !workspaceSurfaceInspectorSupports("commits")
            }
            onClick={() => {
              if (!selectWorkspaceSurfaceInspectorView("commits"))
                openInspector("commits");
            }}
          >
            <GitBranch size={16} />
            <span className="mobile-nav-label">Commits</span>
          </button>
          <button
            type="button"
            className={mobileNavigationView === "history" ? "active" : ""}
            title={
              workspaceSurfaceInspector
                ? workspaceSurfaceInspectorSupports("history")
                  ? "History"
                  : "History is unavailable for this selection"
                : activePaneHasAgent || historyInspectorOpen
                  ? "History"
                  : "Select an agent pane to view History"
            }
            aria-label="Show agent message history"
            aria-pressed={
              workspaceSurfaceInspector
                ? mobileNavigationView === "history"
                : historyInspectorOpen
            }
            tabIndex={mobileControlsCollapsed ? -1 : 0}
            disabled={
              workspaceSurfaceInspector
                ? !workspaceSurfaceInspectorSupports("history")
                : !activePaneHasAgent && !historyInspectorOpen
            }
            onClick={() => {
              if (selectWorkspaceSurfaceInspectorView("history")) return;
              if (historyInspectorOpen && mobileView !== "history") {
                setMobileView("history");
              } else {
                setAgentHistoryInspectorOpen(!historyInspectorOpen);
              }
            }}
          >
            <History size={16} />
            <span className="mobile-nav-label">History</span>
          </button>
        </nav>
        <OperationalContext.Provider
          value={hasWorkspaceSurface ? workspaceSurfaceContext : null}
        >
          <MobileTabSheet
            key={`${hasWorkspaceSurface && workspaceSurfaceContext ? JSON.stringify(workspaceSurfaceContext) : resourceUiKey}:mobile-tabs`}
            open={mobile && mobileTabSheetOpen}
            windows={arrangementControl?.windows}
            onClose={() => setMobileTabSheetOpen(false)}
            onShowSession={activateTerminalSurface}
            onSelectTab={focusExplicitTab}
            workspaceId={tabWorkspace?.workspace_id}
          />
        </OperationalContext.Provider>
        <button
          type="button"
          className={`mobile-workspace-shortcut ${
            mobileView === "workspaces" ? "is-active" : ""
          }`}
          title={shortcutTitle("Workspaces", "workspaces.open")}
          aria-label={
            mobileView === "workspaces" ? "Hide workspaces" : "Show workspaces"
          }
          aria-pressed={mobileView === "workspaces"}
          aria-hidden={mobileControlsCollapsed}
          tabIndex={mobileControlsCollapsed ? -1 : 0}
          onPointerDown={blurActiveInput}
          onClick={
            mobileView === "workspaces"
              ? activateTerminalSurface
              : openWorkspaces
          }
        >
          <PanelTop size={17} />
        </button>
        <div className="mobile-terminal-controls">
          <nav
            className="mobile-nav mobile-terminal-tools mobile-workspace-tools"
            aria-label="Workspace tabs and arrangements"
            aria-hidden={mobileControlsCollapsed}
          >
            {activePaneHasAgent && activePane ? (
              <button
                type="button"
                className={activePaneChat ? "active" : ""}
                title={activePaneChat ? "Show the terminal" : "Show as a chat"}
                onPointerDown={blurActiveInput}
                onClick={() =>
                  togglePaneView(s.activeConnectionId, activePane.pane_id)
                }
              >
                <MessagesSquare size={20} />
                <span className="mobile-nav-label">
                  {activePaneChat ? "Terminal in pane" : "Chat in pane"}
                </span>
              </button>
            ) : null}
            {mobile ? assistantEntry : null}
            <button
              type="button"
              className={mobileTabSheetOpen ? "active" : ""}
              title="Tabs"
              aria-label="Show tabs"
              aria-pressed={mobileTabSheetOpen}
              tabIndex={mobileControlsCollapsed ? -1 : 0}
              disabled={!tabWorkspace && !arrangementControl?.windows?.length}
              onPointerDown={blurActiveInput}
              onClick={() => setMobileTabSheetOpen((open) => !open)}
            >
              <SquareStack size={16} />
              {focusedWorkspaceTabCount > 0 ? (
                <span className="mobile-nav-badge" aria-hidden="true">
                  {focusedWorkspaceTabCount}
                </span>
              ) : null}
              <span className="mobile-nav-label">Tabs</span>
            </button>
            {mobile && !mobileControlsCollapsed && arrangementControl ? (
              <WindowArrangementMenu
                control={arrangementControl}
                showWindowSwitcher={false}
              />
            ) : null}
          </nav>
          <button
            ref={mobileControlsToggleRef}
            type="button"
            className="mobile-controls-toggle"
            aria-description="Drag to move the controls"
            aria-label={
              mobileControlsCollapsed
                ? "Show mobile controls"
                : "Hide mobile controls"
            }
            title={
              mobileControlsCollapsed
                ? "Show mobile controls"
                : "Hide mobile controls"
            }
            aria-pressed={mobileControlsCollapsed}
            onClick={() => setMobileControlsCollapsed((value) => !value)}
          >
            {mobileControlsCollapsed ? (
              <MoreHorizontal size={17} />
            ) : (
              <X size={17} />
            )}
          </button>
        </div>
      </div>
      {operationalShortcutsEnabled &&
      activeTerminalComposerDraftKey &&
      !terminalComposerOpen ? (
        <button
          type="button"
          className="mobile-composer-shortcut"
          title="Open terminal input"
          aria-label={`Open terminal input${terminalComposerHasDraft ? ", unsent draft" : ""}`}
          aria-haspopup="dialog"
          onPointerDown={blurActiveInput}
          onClick={() => {
            flushSync(() => {
              setMobileTabSheetOpen(false);
              activateTerminalSurface();
              setTerminalComposerOpen(true);
            });
            // This button is the typing gesture; focus the active editor while
            // the browser may still raise its keyboard synchronously.
            activeTerminalInput(document)?.focus({ preventScroll: true });
          }}
        >
          <Keyboard size={20} />
          {terminalComposerHasDraft ? (
            <span className="mobile-composer-draft-dot" aria-hidden="true" />
          ) : null}
          <span className="mobile-nav-label">Type</span>
        </button>
      ) : null}

      <AppToasts
        status={s.status}
        updateInfo={s.updateInfo}
        dismissedUpdateVersion={s.dismissedUpdateVersion}
        updateInstalling={s.updateInstalling}
        notice={s.notice}
        onNoticeAction={handleNoticeAction}
      />

      <div
        className={`body mobile-view-${mobileView} ${
          workspaceSurfaceInspector ? "has-workspace-surface-inspector" : ""
        }`}
        style={{ gridTemplateColumns: `${sidebarWidth}px 6px minmax(0, 1fr)` }}
      >
        <div
          className="sidebar"
          id="workspace-navigator"
          style={!mobile ? { width: sidebarWidth } : undefined}
          onPointerEnter={sidebarRail ? revealSidebarRail : undefined}
          onFocus={sidebarRail ? revealSidebarRail : undefined}
          // Zen's rail is a tab stop too: focus opens it (:focus-within) and
          // loads its rooms, so the keyboard reaches it before anything in it
          // exists.
          {...(sidebarRail
            ? { role: "navigation", "aria-label": "Workspaces", tabIndex: 0 }
            : {})}
        >
          <div className="sidebar-content">
            <Suspense fallback={null}>
              {sidebarShown || sidebarVisited
                ? ((typeof workspaceNavigator === "function"
                    ? workspaceNavigator(() => setMobileView("session"))
                    : workspaceNavigator) ?? (
                    <WorkspaceTree
                      agentsFirst={
                        (mobile
                          ? layoutPreferences.mobileSidebarOrder
                          : layoutPreferences.desktopSidebarOrder) ===
                        "agents-first"
                      }
                      focusOnSelect={!onWorkspaceSurfaceSelect}
                      key={`${resourceUiKey}:workspaces`}
                      onSelect={(workspace) => {
                        if (onWorkspaceSurfaceSelect) {
                          if (s.serverRuntimeGeneration === null) return;
                          void onWorkspaceSurfaceSelect({
                            connectionId: s.activeConnectionId,
                            runtimeGeneration: s.serverRuntimeGeneration,
                            workspaceId: workspace.workspace_id,
                          });
                        } else {
                          keepInspectorForWorkspace(workspace.workspace_id);
                        }
                      }}
                      onBrowseFiles={(workspace) =>
                        openFileExplorer(workspace.workspace_id)
                      }
                      onReviewChanges={(workspace) =>
                        openDiffViewer(workspace.workspace_id)
                      }
                      onSelectAgent={(pane) => {
                        if (onWorkspaceSurfaceSelect) {
                          if (s.serverRuntimeGeneration === null) return;
                          void onWorkspaceSurfaceSelect({
                            connectionId: s.activeConnectionId,
                            runtimeGeneration: s.serverRuntimeGeneration,
                            workspaceId: pane.workspace_id,
                            paneId: pane.pane_id,
                          });
                        } else {
                          keepInspectorForWorkspace(pane.workspace_id, pane);
                        }
                      }}
                      onBrowseFilesForAgent={browseFilesForPane}
                      onReviewChangesForAgent={reviewChangesForPane}
                      onViewAgentHistory={(pane) =>
                        setAgentHistoryInspectorOpen(true, pane)
                      }
                    />
                  ))
                : null}
            </Suspense>
          </div>
        </div>
        <div
          className="resizer"
          onPointerDown={startResize}
          title="Drag to resize sidebar"
        >
          {!mobile ? (
            <button
              type="button"
              className="sidebar-visibility-toggle sidebar-hide"
              aria-label="Hide workspace navigator"
              aria-controls="workspace-navigator"
              aria-expanded="true"
              title="Hide workspace navigator"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={toggleSidebar}
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {desktopSidebarHidden && !zenMode ? (
          <button
            type="button"
            className="sidebar-visibility-toggle sidebar-show"
            aria-label="Show workspace navigator"
            aria-controls="workspace-navigator"
            aria-expanded="false"
            title="Show workspace navigator"
            onClick={toggleSidebar}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        ) : null}
        <main className="main">
          <OperationalContext.Provider
            value={hasWorkspaceSurface ? workspaceSurfaceContext : null}
          >
            {spacesSurfaceShown ? (
              spacesSurface!.tabs
            ) : tabBarHidden ? null : (
              <TabBar
                key={`${hasWorkspaceSurface && workspaceSurfaceContext ? JSON.stringify(workspaceSurfaceContext) : resourceUiKey}:tabs`}
                mobile={mobile}
                inspectorOpen={
                  !hasWorkspaceSurface && inspectorState?.open === true
                }
                showInspector={!hasWorkspaceSurface}
                annotationsOpen={annotationsOpen}
                annotationCount={annotations.length}
                onToggleInspector={toggleWorkspaceInspector}
                onToggleAnnotations={toggleAnnotations}
                onFocusSurface={onWorkspaceSurfaceSelect}
                onSelectTab={
                  operationalShortcutsEnabled ? onSelectSpacesTab : undefined
                }
                tabColors={worldTabColors}
              />
            )}
          </OperationalContext.Provider>
          <div
            className={`workspace-surfaces ${annotationsDocked ? "has-annotations" : ""} ${assistantDocked ? "has-assistant" : ""}`}
          >
            <div
              ref={inspectorPortal ? undefined : inspectorStageRef}
              className={`workspace-stage ${
                !hasWorkspaceSurface && inspectorState?.open
                  ? `has-inspector inspector-dock-${inspectorState.dock}`
                  : ""
              } ${
                !hasWorkspaceSurface &&
                inspectorState?.open &&
                inspectorState.expanded
                  ? "is-inspector-expanded"
                  : ""
              }`}
            >
              <div
                className={`workspace-terminal-surface ${onSpacesWindowLayerReady ? "has-window-layer" : ""}`}
              >
                {workspaceSurface !== null ? (
                  <div
                    className={`workspace-surface-owner ${hasWorkspaceSurface ? "is-active" : "is-inactive"}`}
                  >
                    {workspaceSurface}
                  </div>
                ) : null}
                {spacesSurfaceShown ? (
                  <div className="spaces-surface-owner">
                    {spacesSurface!.content}
                  </div>
                ) : null}
                {onSpacesWindowLayerReady &&
                !spacesSurfaceShown &&
                !hasWorkspaceSurface &&
                terminalPresentation === "spaces" ? (
                  <div
                    className="spaces-window-layer"
                    ref={onSpacesWindowLayerReady}
                  />
                ) : null}
                {!hasWorkspaceSurface &&
                !spacesSurfaceShown &&
                terminalPresentation === "spaces" &&
                (!focusedWorkspace || !activeSpacesTabId) ? (
                  <TerminalView
                    terminalTheme={terminalTheme}
                    terminalFontFamily={terminalFontFamily}
                    terminalFontScale={terminalFontScale}
                    mobileShortcuts={mobileTerminalShortcuts}
                    mobileSideShortcuts={mobileTerminalSideShortcuts}
                    composerOpen={terminalComposerOpen}
                    onComposerOpenChange={setTerminalComposerOpen}
                    agentHistoryOpen={agentHistoryOpen}
                    onAgentHistoryOpenChange={setAgentHistoryInspectorOpen}
                    onOpenWorkspaceFile={handleTerminalWorkspaceFile}
                  />
                ) : null}
                {!hasWorkspaceSurface &&
                !spacesSurfaceShown &&
                terminalPresentation === "spaces" &&
                visibleSpacesTabWindows.length === 0 &&
                !spacesWindowsSuspended &&
                focusedWorkspace &&
                activeSpacesTabId ? (
                  <div
                    className="spaces-terminal-portal"
                    ref={setSpacesTerminalPortal}
                  />
                ) : null}
              </div>
              {!hasWorkspaceSurface &&
              !inspectorPortal &&
              inspectorState?.open &&
              !inspectorState.expanded ? (
                <div
                  className="workspace-inspector-resizer"
                  role="separator"
                  aria-label={`Resize ${inspectorState.dock} Inspector`}
                  aria-orientation={
                    inspectorState.dock === "right" ? "vertical" : "horizontal"
                  }
                  tabIndex={0}
                  onKeyDown={resizeInspectorWithKeyboard}
                  onPointerDown={startInspectorResize}
                />
              ) : null}
              {!hasWorkspaceSurface && !inspectorPortal ? inspectorSlot : null}
            </div>
            {!hasWorkspaceSurface && s.activeConnectionId ? (
              <SpacesFileViewerSlot
                connectionId={s.activeConnectionId}
                places={[
                  inspectorViewerPane,
                  focusedWorkspace
                    ? {
                        connectionId: s.activeConnectionId,
                        workspaceId: focusedWorkspace.workspace_id,
                        paneId: spacesViewerPaneId(
                          s.panes,
                          activePaneId,
                          focusedWorkspace.workspace_id,
                        ),
                      }
                    : undefined,
                ]}
                mobile={mobile}
              />
            ) : null}
            <AnnotationPanel
              key={annotationStorageKey}
              open={annotationsOpen && !!annotationScope}
              annotations={annotations}
              floating={annotationsFloating && !mobile && !!annotationScope}
              onToggleFloating={mobile ? undefined : toggleAnnotationsFloating}
              agentPanes={annotationAgentPanes}
              preferredPaneId={annotationPreferredPaneId}
              busy={annotationDeliveryBusy}
              focusedAnnotationId={focusedAnnotationId}
              onClose={closeAnnotations}
              onUpdateComment={(id, comment) =>
                commitAnnotations((current) =>
                  current.map((annotation) =>
                    annotation.id === id
                      ? { ...annotation, comment }
                      : annotation,
                  ),
                )
              }
              onDelete={(id) => {
                commitAnnotations((current) =>
                  current.filter((annotation) => annotation.id !== id),
                );
                if (focusedAnnotationId === id) setFocusedAnnotationId(null);
              }}
              onMove={(id, delta) =>
                commitAnnotations((current) =>
                  moveReviewAnnotation(current, id, delta),
                )
              }
              onGoToAgent={
                deliveredPaneId &&
                annotationAgentPanes.some(
                  (pane) => pane.pane_id === deliveredPaneId,
                )
                  ? goToDeliveredAgent
                  : undefined
              }
              onClear={clearAnnotations}
              onCopy={() => void copyFeedback()}
              onSend={(paneId) => void sendFeedback(paneId)}
            />
            {assistantMounted ? (
              <Suspense
                fallback={
                  assistantVisible ? (
                    <aside
                      className={`assistant-panel ${assistantFloating && !mobile ? "is-floating" : ""} ${mobile ? "is-mobile" : ""}`}
                      aria-label="Ranger"
                    >
                      <div className="assistant-panel-empty">
                        Loading Ranger...
                      </div>
                    </aside>
                  ) : null
                }
              >
                <AssistantPanel
                  open={assistantVisible}
                  floating={assistantFloating && !mobile}
                  mobile={mobile}
                  requestedTask={assistantTaskTarget}
                  onRequestedTaskHandled={consumeAssistantTaskTarget}
                  onClose={closeAssistant}
                  onToggleFloating={toggleAssistantFloating}
                  onOpenSource={(source, file) =>
                    void openAssistantSource(source, file)
                  }
                />
              </Suspense>
            ) : null}
          </div>
        </main>
      </div>
      {/* Before the tooltip layer, which shares the modal z-index. */}
      {shortcutCheatSheetOpen && !mobile ? (
        <Suspense fallback={null}>
          <ShortcutCheatSheet onClose={closeShortcutCheatSheet} />
        </Suspense>
      ) : null}
      <GlobalTooltip />
      {viewportDebugEnabled ? (
        <Suspense fallback={null}>
          <ViewportDebugOverlay />
        </Suspense>
      ) : null}
      {store
        .get()
        .connections.filter((connection) => connection.state === "ready")
        .map((connection) => (
          <OperationalContext.Provider
            key={`${connection.id}:${connection.generation}`}
            value={{
              connectionId: connection.id,
              runtimeGeneration: connection.generation,
            }}
          >
            <PopupOverlay
              terminalTheme={terminalTheme}
              terminalFontFamily={terminalFontFamily}
              terminalFontScale={terminalFontScale}
            />
          </OperationalContext.Provider>
        ))}
      <FloatShellOverlay
        terminalTheme={terminalTheme}
        terminalFontFamily={terminalFontFamily}
        terminalFontScale={terminalFontScale}
      />
      {paneJumpOpen ? (
        <PaneJumpOverlay
          entries={paneJumpOptions}
          selectedIndex={paneJumpIndex}
          search={paneJumpSearch}
          onSearchChange={changePaneJumpSearch}
          onSelectIndex={selectPaneJumpIndex}
          onCommit={commitPaneJump}
          onClose={closePaneJump}
        />
      ) : null}
      <WorkspaceInspectorPortal
        target={inspectorPortal}
        stageRef={inspectorStageRef}
        dock={inspectorState?.dock ?? "right"}
        expanded={inspectorState?.expanded ?? false}
      >
        {inspectorSlot}
      </WorkspaceInspectorPortal>
      {worldPresentationsForView.length > 0 ? (
        <Suspense fallback={null}>
          <WorldTerminalPortalList
            presentations={worldPresentationsForView}
            panes={s.panes}
            activeConnectionId={s.activeConnectionId}
            connectionGeneration={s.connectionGeneration}
            runtimeGeneration={s.serverRuntimeGeneration}
            terminalTheme={terminalTheme}
            terminalFontFamily={terminalFontFamily}
            terminalFontScale={terminalFontScale}
            mobileShortcuts={mobileTerminalShortcuts}
            mobileSideShortcuts={mobileTerminalSideShortcuts}
            spacesControls={{
              composerOpen: terminalComposerOpen,
              onComposerOpenChange: setTerminalComposerOpen,
              agentHistoryOpen,
              onAgentHistoryOpenChange: setAgentHistoryInspectorOpen,
              onOpenWorkspaceFile: handleTerminalWorkspaceFile,
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
