import { renderAppShell } from "./appShellLayout";
import { useAppShellChrome } from "./appShellChrome";
import { useAppLayoutControls } from "./appLayoutControls";
import { useAppKeyboardShortcuts } from "./appKeyboardShortcuts";
import { useAppSessionSync } from "./appSessionSync";
import { useAppShellEvents } from "./appShellEvents";
import { useAppPanelActions } from "./appPanelActions";
import { useAppInspectorActions } from "./appInspectorActions";
import { useAppShellState } from "./appShellState";
import type { AppProps } from "./appProps";
export {
  appShouldHandleGlobalShortcut,
  focusExplicitSpacesTab,
  terminalPresentationTarget,
} from "./appSurface";
export type { Theme } from "./appSettings";
export type { WorkspaceSurfaceSelection } from "./appSurface";
import { openProfileEditor } from "./world/agentProfiles";
import { shortcutTitle } from "./shortcutPreferences";
import { Command } from "lucide-react";
import { useEffect } from "react";
import { APP_VERSION } from "./version";
import { normalizeTerminalFontFamily } from "./appearance";
import { CommandCombobox } from "./components/CommandCombobox";
import { ConfigMenu } from "./components/ConfigMenu";
import { ConnectionSwitcher } from "./components/ConnectionSwitcher";
import {
  type MobileControls,
  MobileTerminalAppBar,
  usePublishMobileControls,
} from "./components/MobileControls";
import { useSystemBack } from "./systemBack";
import { useLayer } from "./layerStack";
import { WindowArrangementMenu } from "./components/WindowArrangementMenu";
import { MinimizedWindowDock } from "./world/windows/MinimizedWindowDock";
import { OperationalContext } from "./store";
import { terminalPresentationTarget } from "./appSurface";
import { useState } from "react";
import { connectionSnapshot, store, useStoreSelector } from "./store";
import { agentStateKind } from "./components/agentSession";
import {
  worldInspectorWindowId,
  type WorldTerminalPresentation,
} from "./world/worldTerminalPresentation";
import { paneAgentTitle } from "./agentName";
import "./styles/layout/app.css";
import "./styles/layout/topbar.css";
import "./styles/layout/sidebar.css";
import "./styles/layout/toast.css";
import "./styles/layout/mobile-nav.css";

import "./components/AssistantPanel.css";
import "./components/markdown.css";

type AppTerminalPresentationsScope = ReturnType<typeof useAppShellState>;

export function useAppTerminalPresentations(
  ctx: AppTerminalPresentationsScope,
) {
  const {
    operationalShortcutsEnabled,
    worldTerminalPresentations,
    onFocusSpacesTabWindow,
    spacesWindowsSuspended,
    operations,
    creationSources,
    s,
    inspectorState,
    inspectorTerminalPortal,
    focusedWorkspace,
    activeSpacesTabId,
    visibleSpacesTabWindows,
    inspectorWorkspace,
    inspectorTerminalPane,
    inspectorFloatingTerminal,
  } = ctx;
  const terminalPresentation = terminalPresentationTarget(
    operationalShortcutsEnabled,
    inspectorState,
    Boolean(inspectorFloatingTerminal),
  );
  const browserCreationPresentation: WorldTerminalPresentation | null = (() => {
    if (
      terminalPresentation === "spaces" ||
      s.navigationMode !== "browser-local" ||
      s.serverRuntimeGeneration === null
    ) {
      return null;
    }
    const workspaceId = s.browserNavigation.workspaceId;
    const tabId = workspaceId
      ? s.browserNavigation.tabIds[workspaceId]
      : undefined;
    const paneId = tabId ? s.browserNavigation.paneIds[tabId] : undefined;
    const workspace = workspaceId
      ? s.workspaces.find((candidate) => candidate.workspace_id === workspaceId)
      : undefined;
    const pane = paneId
      ? s.panes.find(
          (candidate) =>
            candidate.pane_id === paneId &&
            candidate.workspace_id === workspaceId &&
            candidate.tab_id === tabId,
        )
      : undefined;
    if (!workspace || !tabId || !pane) return null;
    return {
      nodeId: JSON.stringify([s.activeConnectionId, "pane", pane.pane_id]),
      connectionId: s.activeConnectionId,
      runtimeGeneration: s.serverRuntimeGeneration,
      workspaceId: workspace.workspace_id,
      tabId,
      paneId: pane.pane_id,
      terminalId: pane.terminal_id,
      label:
        paneAgentTitle(pane, pane.display_agent ?? pane.agent) || "Terminal",
      hostLabel: s.activeConnectionId,
      spaceLabel: workspace.label ?? `Workspace ${workspace.number}`,
      portal: null,
      endpointReadiness: true,
    };
  })();
  const matchingPresentedCreationOwner = browserCreationPresentation
    ? worldTerminalPresentations.find(
        (presentation) =>
          presentation.connectionId ===
            browserCreationPresentation.connectionId &&
          presentation.runtimeGeneration ===
            browserCreationPresentation.runtimeGeneration &&
          presentation.workspaceId ===
            browserCreationPresentation.workspaceId &&
          presentation.tabId === browserCreationPresentation.tabId &&
          Boolean(presentation.portal),
      )
    : undefined;
  const [spacesTerminalPortal, setSpacesTerminalPortal] =
    useState<HTMLDivElement | null>(null);
  const baseWorldPresentationsForView =
    terminalPresentation === "spaces"
      ? []
      : browserCreationPresentation && !matchingPresentedCreationOwner
        ? [
            ...worldTerminalPresentations.filter(
              (presentation) =>
                presentation.connectionId !==
                  browserCreationPresentation.connectionId ||
                presentation.runtimeGeneration !==
                  browserCreationPresentation.runtimeGeneration ||
                presentation.workspaceId !==
                  browserCreationPresentation.workspaceId ||
                presentation.tabId !== browserCreationPresentation.tabId,
            ),
            browserCreationPresentation,
          ]
        : worldTerminalPresentations;
  const spacesPresentations: WorldTerminalPresentation[] = [];
  if (
    terminalPresentation === "spaces" &&
    focusedWorkspace &&
    s.serverRuntimeGeneration !== null
  ) {
    const destinations = visibleSpacesTabWindows.length
      ? visibleSpacesTabWindows.map((window) => ({
          tabId: window.tabId,
          portal: window.portal,
        }))
      : !spacesWindowsSuspended && activeSpacesTabId
        ? [{ tabId: activeSpacesTabId, portal: spacesTerminalPortal }]
        : [];
    for (const destination of destinations) {
      const tabPanes = s.panes.filter(
        (pane) =>
          pane.workspace_id === focusedWorkspace.workspace_id &&
          pane.tab_id === destination.tabId,
      );
      const pane =
        tabPanes.find((pane) => pane.pane_id === s.selectedPaneId) ??
        tabPanes.find(
          (pane) =>
            pane.pane_id === s.browserNavigation.paneIds[destination.tabId],
        ) ??
        tabPanes[0];
      if (!pane) continue;
      spacesPresentations.push({
        nodeId: JSON.stringify([s.activeConnectionId, "pane", pane.pane_id]),
        connectionId: s.activeConnectionId,
        runtimeGeneration: s.serverRuntimeGeneration,
        workspaceId: focusedWorkspace.workspace_id,
        tabId: destination.tabId,
        paneId: pane.pane_id,
        terminalId: pane.terminal_id,
        label: "Terminal",
        hostLabel: s.activeConnectionId,
        spaceLabel: focusedWorkspace.label ?? "Workspace",
        portal: destination.portal,
        endpointReadiness: true,
        presentationKind: "spaces",
        onFocusPane: (paneId) => {
          onFocusSpacesTabWindow?.(destination.tabId, paneId);
          void operations.focusPane(paneId);
        },
      });
    }
  }
  if (
    terminalPresentation === "inspector" &&
    inspectorTerminalPane &&
    inspectorWorkspace &&
    s.serverRuntimeGeneration !== null
  ) {
    spacesPresentations.push({
      nodeId: JSON.stringify([
        s.activeConnectionId,
        "pane",
        inspectorTerminalPane.pane_id,
      ]),
      connectionId: s.activeConnectionId,
      runtimeGeneration: s.serverRuntimeGeneration,
      workspaceId: inspectorWorkspace.workspace_id,
      tabId: inspectorTerminalPane.tab_id,
      paneId: inspectorTerminalPane.pane_id,
      terminalId: inspectorTerminalPane.terminal_id,
      label: "Terminal",
      hostLabel: s.activeConnectionId,
      spaceLabel: inspectorWorkspace.label ?? "Workspace",
      portal: inspectorTerminalPortal,
      endpointReadiness: true,
      presentationKind: "spaces",
      onFocusPane: (paneId) => {
        void operations.focusPane(paneId);
      },
    });
  }
  const initialPresentations = [...baseWorldPresentationsForView];
  for (const presentation of spacesPresentations) {
    const existing = initialPresentations.findIndex(
      (item) =>
        worldInspectorWindowId(item) === worldInspectorWindowId(presentation),
    );
    if (existing >= 0) initialPresentations[existing] = presentation;
    else initialPresentations.push(presentation);
  }
  const worldPresentationsForView = creationSources.reduce<
    WorldTerminalPresentation[]
  >((presentations, source) => {
    const existing = presentations.findIndex(
      (presentation) =>
        presentation.connectionId === source.connectionId &&
        presentation.runtimeGeneration === source.runtimeGeneration &&
        presentation.workspaceId === source.workspace_id &&
        presentation.tabId === source.tab_id,
    );
    if (existing >= 0) {
      const presentation = presentations[existing]!;
      const session = connectionSnapshot(store.get(), source.connectionId);
      const selectedStillExists = session.panes.some(
        (pane) =>
          pane.pane_id === presentation.paneId &&
          pane.terminal_id === presentation.terminalId &&
          pane.tab_id === source.tab_id &&
          pane.workspace_id === source.workspace_id,
      );
      presentations[existing] = {
        ...presentation,
        endpointReadiness: true,
        retainedPanes: [
          ...(presentation.retainedPanes ?? []),
          { paneId: source.pane_id, terminalId: source.terminal_id },
        ],
        ...(selectedStillExists
          ? {}
          : { paneId: source.pane_id, terminalId: source.terminal_id }),
      };
      return presentations;
    }
    presentations.push({
      nodeId: JSON.stringify([source.connectionId, "pane", source.pane_id]),
      connectionId: source.connectionId,
      runtimeGeneration: source.runtimeGeneration,
      workspaceId: source.workspace_id,
      tabId: source.tab_id,
      paneId: source.pane_id,
      terminalId: source.terminal_id,
      label: "Terminal",
      hostLabel: source.connectionId,
      spaceLabel: source.workspace_id,
      portal: null,
      endpointReadiness: true,
      retainedPanes: [
        { paneId: source.pane_id, terminalId: source.terminal_id },
      ],
    });
    return presentations;
  }, initialPresentations);
  return {
    ...ctx,
    terminalPresentation,
    setSpacesTerminalPortal,
    worldPresentationsForView,
  };
}

export default function App(props: AppProps = {}) {
  const scope1 = useAppShellState(props);
  const scope2 = useAppTerminalPresentations(scope1);
  const scope3 = useAppInspectorActions(scope2);
  const scope4 = useAppPanelActions(scope3);
  const scope5 = useAppShellEvents(scope4);
  const scope6 = useAppSessionSync(scope5);
  const scope7 = useAppKeyboardShortcuts(scope6);
  const scope8 = useAppLayoutControls(scope7);
  const scope9 = useAppShellChrome(scope8);
  const {
    operationalShortcutsEnabled,
    shellActionsEnabled,
    visualActionExtension,
    primaryViewControl,
    connectionControl,
    arrangementControl,
    topbarHidden,
    zenOnMobile,
    zenOnMobileList,
    hasWorkspaceSurface,
    focusExplicitTab,
    s,
    mobile,
    mobileView,
    theme,
    setTheme,
    blackBackground,
    setBlackBackground,
    accentColor,
    setAccentColor,
    uiScale,
    setUiScale,
    terminalFontScale,
    setTerminalFontScale,
    terminalFontName,
    setTerminalFontName,
    mobileTerminalShortcuts,
    setMobileTerminalShortcuts,
    mobileTerminalSideShortcuts,
    setMobileTerminalSideShortcuts,
    terminalThemeSelection,
    setTerminalThemeSelection,
    customTerminalThemes,
    setCustomTerminalThemes,
    zenMode,
    shortcutCheatSheetOpen,
    openShortcutCheatSheet,
    appRef,
    mobileTabSheetOpen,
    setMobileTabSheetOpen,
    mobileMoreOpen,
    setMobileMoreOpen,
    workspacesOverTerminal,
    setWorkspacesOverTerminal,
    resourceUiKey,
    tabWorkspace,
    focusedWorkspaceTabCount,
    workspaceSurfaceContext,
    activateTerminalSurface,
    chooseZenMode,
    openWorkspaces,
    worldTabColors,
    worldTabPin,
    openFileExplorer,
    openFileExplorerFile,
    openDiffViewer,
    zenActive,
    assistantEntry,
  } = scope9;
  // Another pane in the focused workspace is blocked on the user.
  const focusedWorkspaceAttention = useStoreSelector((state) => {
    const snapshot =
      hasWorkspaceSurface && workspaceSurfaceContext
        ? connectionSnapshot(state, workspaceSurfaceContext.connectionId)
        : state;
    return snapshot.panes.some(
      (pane) =>
        pane.workspace_id === tabWorkspace?.workspace_id &&
        !pane.focused &&
        agentStateKind(pane.agent_status) === "blocked",
    );
  });
  const topbar = (
    <header className={`topbar ${zenActive || topbarHidden ? "is-zen" : ""}`}>
      <div className="topbar-start">
        {!mobile ? (
          <div className="brand">
            <img
              className="logo"
              src="/herdr-world-logo.svg"
              width={24}
              height={24}
              alt=""
            />
            <span className="brand-title">Herdr World</span>
            <span className="brand-version" title={`Version ${APP_VERSION}`}>
              v{APP_VERSION}
            </span>
          </div>
        ) : null}
        {primaryViewControl}
        {connectionControl === undefined ? (
          <ConnectionSwitcher />
        ) : (
          connectionControl
        )}
      </div>
      <div className="topbar-actions">
        {mobile ? <MobileTerminalAppBar /> : null}
        {mobile ? (
          <MinimizedWindowDock entries={arrangementControl?.windows} />
        ) : arrangementControl ? (
          <WindowArrangementMenu control={arrangementControl} />
        ) : null}
        {mobile ? null : (
          <div className="topbar-command-group">
            <button
              type="button"
              className={`topbar-button icon-button ${shortcutCheatSheetOpen ? "is-active" : ""}`}
              aria-label="Show shortcut cheat sheet"
              title={shortcutTitle(
                "Show shortcut cheat sheet",
                "shortcuts.show",
              )}
              onClick={openShortcutCheatSheet}
            >
              <Command size={15} aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="topbar-command-group">
          {!mobile ? assistantEntry : null}
          <CommandCombobox
            key={`${resourceUiKey}:commands`}
            operationalShortcutsEnabled={shellActionsEnabled}
            arrangementControl={arrangementControl}
            onSelectTab={focusExplicitTab}
            extension={
              operationalShortcutsEnabled ? undefined : visualActionExtension
            }
            // World's one search in every view, Spaces included (#1329,
            // #1355): its finds and the search it shares with the view.
            find={visualActionExtension?.find}
            finderSearch={visualActionExtension?.finderSearch}
            onOpenFileExplorer={openFileExplorer}
            onOpenFile={openFileExplorerFile}
            onOpenDiffViewer={openDiffViewer}
            onShowShortcuts={mobile ? undefined : openShortcutCheatSheet}
          />
          <OperationalContext.Provider
            value={
              operationalShortcutsEnabled
                ? {
                    connectionId: s.activeConnectionId,
                    runtimeGeneration: s.serverRuntimeGeneration ?? -1,
                  }
                : (visualActionExtension?.context ?? {
                    connectionId: "",
                    runtimeGeneration: -1,
                  })
            }
          >
            <ConfigMenu
              key={`${resourceUiKey}:config`}
              theme={theme}
              accentColor={accentColor}
              mobileTerminalShortcuts={mobileTerminalShortcuts}
              mobileTerminalSideShortcuts={mobileTerminalSideShortcuts}
              terminalThemeSelection={terminalThemeSelection}
              customTerminalThemes={customTerminalThemes}
              onThemeChange={setTheme}
              blackBackground={blackBackground}
              onBlackBackgroundChange={setBlackBackground}
              onAccentColorChange={setAccentColor}
              uiScale={uiScale}
              onUiScaleChange={setUiScale}
              terminalFontScale={terminalFontScale}
              onTerminalFontScaleChange={setTerminalFontScale}
              terminalFontName={terminalFontName}
              onTerminalFontNameChange={(name) =>
                setTerminalFontName(normalizeTerminalFontFamily(name))
              }
              zenMode={zenMode}
              zenAvailable={!mobile || zenOnMobile || zenOnMobileList}
              onZenModeChange={chooseZenMode}
              onShowShortcuts={openShortcutCheatSheet}
              onMobileTerminalShortcutsChange={setMobileTerminalShortcuts}
              onMobileTerminalSideShortcutsChange={
                setMobileTerminalSideShortcuts
              }
              onTerminalThemeSelectionChange={setTerminalThemeSelection}
              onCustomTerminalThemesChange={setCustomTerminalThemes}
              onOpenAgentProfiles={() => openProfileEditor()}
            />
          </OperationalContext.Provider>
        </div>
      </div>
    </header>
  );
  const mobileControls: MobileControls | null = mobile
    ? {
        tabCount: focusedWorkspaceTabCount,
        attention: focusedWorkspaceAttention,
        tabsDisabled: !tabWorkspace && !arrangementControl?.windows?.length,
        tabsOpen: mobileTabSheetOpen,
        showTabs: () => {
          setMobileMoreOpen(false);
          setMobileTabSheetOpen((open) => !open);
        },
        moreOpen: mobileMoreOpen,
        toggleMore: () => {
          setMobileTabSheetOpen(false);
          setMobileMoreOpen((open) => !open);
        },
        tabColors: worldTabColors,
        tabPin: hasWorkspaceSurface ? worldTabPin : undefined,
        workspacesOpen: mobileView === "workspaces",
        toggleWorkspaces: () => {
          setMobileMoreOpen(false);
          setMobileTabSheetOpen(false);
          if (mobileView === "workspaces") activateTerminalSurface();
          else {
            openWorkspaces();
            setWorkspacesOverTerminal(true);
          }
        },
      }
    : null;
  usePublishMobileControls(mobileControls);
  useLayer(mobileMoreOpen, () => setMobileMoreOpen(false), {
    element: () =>
      appRef.current?.querySelector(".mobile-controls-stack") ?? null,
    anchors: () =>
      document.querySelectorAll('button[aria-label="More options"]'),
  });
  useSystemBack(
    mobileTabSheetOpen,
    () => setMobileTabSheetOpen(false),
    "popup",
  );
  // The workspace list opened from the terminal's title covers the terminal:
  // a layer, so Escape, Back, a press outside or the title close it before
  // anything below. Opened as a destination, it is a panel for Back only.
  const workspaceList = mobile && mobileView === "workspaces";
  useEffect(() => {
    if (!workspaceList) setWorkspacesOverTerminal(false);
  }, [workspaceList]);
  useSystemBack(
    workspaceList && !workspacesOverTerminal,
    activateTerminalSurface,
    "panel",
  );
  useLayer(workspaceList && workspacesOverTerminal, activateTerminalSurface, {
    element: () => document.getElementById("workspace-navigator"),
    anchors: () =>
      document.querySelectorAll(
        ".mobile-terminal-title, .mobile-workspace-shortcut",
      ),
  });
  return renderAppShell({ ...scope9, topbar });
}
