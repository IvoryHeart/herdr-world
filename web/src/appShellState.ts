import {
  type Theme,
  type MobileView,
  loadSidebarWidth,
  loadTheme,
  loadSystemTheme,
  loadAccentColor,
  loadUiScale,
  loadTerminalFontScale,
  loadTerminalFontFamily,
  loadBlackBackground,
  loadTerminalThemeSelection,
  loadCustomTerminalThemes,
  loadMobileTerminalShortcuts,
  loadMobileTerminalSideShortcuts,
  emptyActiveDiffSelection,
  emptyActiveFilePreviewSelection,
} from "./appSettings";
import { useVisualViewportCssVars } from "./appViewport";
import { focusExplicitSpacesTab } from "./appSurface";
import { useTerminalComposerDraftScopes } from "./useTerminalComposerDraftScopes";
import { useMobileControlsDrag } from "./components/useMobileControlsDrag";
import {
  readMobileControlsPlacement,
  writeMobileControlsPlacement,
  type MobileControlsPlacement,
} from "./mobileControlsPlacement";
import { type RangerTaskNotificationTarget } from "./taskNotifications";
import { useCreationSources } from "./creationRequests";
import { useReviewAnnotationDraft } from "./useReviewAnnotationDraft";
import { worldLocalStorage } from "./browserStorage";
import { useLayoutPreferences } from "./layoutPreferences";
import { usePaneView } from "./paneView";
import { useShortcutPreferences } from "./shortcutPreferences";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AccentColor,
  terminalFontFamilyStack,
  loadZenMode,
  zenModeKey,
  serializeZenMode,
  type ResolvedTheme,
} from "./appearance";
import { paneHasAgentHistory } from "./components/agentSession";
import { focusIfUnchanged } from "./components/dialogFocus";
import { type ActiveDiffSelection } from "./components/DiffViewerPanel";
import { type ActiveFilePreviewSelection } from "./components/FilePreviewContent";
import { useAssistantState } from "./assistant";
import { useVisibleTerminalWorkspaceId } from "./components/MobileControls";
import {
  type MobileTerminalShortcutRows,
  type MobileTerminalSideShortcuts,
} from "./mobileTerminalShortcuts";
import {
  type CustomTerminalTheme,
  resolveTerminalTheme,
  type TerminalThemeSelection,
} from "./terminalThemes";
import {
  activePaneIdForSnapshot,
  paneJumpEntries,
  paneSearchEntries,
  serverPaneSearchEntries,
} from "./paneJump";
import { sortAgentPanes } from "./agentOrder";
import { useAllServerAgentSessions } from "./useAllServerAgentSessions";
import {
  connectionSnapshot,
  useOperationalStore,
  operationalStore,
  shallowEqual,
  store,
  useStoreSelector,
} from "./store";
import { installTerminalInputFocusFlag } from "./terminalInputFocus";
import {
  readTerminalComposerDraft,
  subscribeTerminalComposerDraft,
  terminalComposerDraftKey,
} from "./terminalComposer";
import {
  connectionClientScopeKey,
  useConnectionClient,
} from "./useConnectionClient";
import {
  resolveWorkspaceForScope,
  type ResourceScope,
  type WorkspaceInspectorRequest,
  type WorkspaceInspectorState,
  writeResourceFileSelection,
} from "./workspaceResource";
import type { AppProps } from "./appProps";
import { useAppShellTopology } from "./appShellTopology";

export type AppShellStateScope = AppProps;

export function useAppShellState(ctx: AppShellStateScope) {
  const {
    operationalShortcutsEnabled = true,
    shellActionsEnabled = operationalShortcutsEnabled,
    inspectorPortal = null,
    topbarPortal = null,
    visualActionExtension,
    primaryViewControl = null,
    connectionControl,
    workspaceNavigator,
    workspaceSurface = null,
    workspaceSurfaceVisible = true,
    workspaceSurfaceInspector = null,
    workspaceSurfaceContext = null,
    onWorkspaceSurfaceSelect,
    worldTerminalPresentations = [],
    spacesTabWindows,
    arrangementControl,
    onFocusSpacesTabWindow,
    spacesWindowsSuspended = false,
    presentedSpacesTabId,
    onSelectSpacesTab,
    onSpacesWindowLayerReady,
    spacesSurface = null,
    revealTerminal = 0,
    onInspectorVisibilityChange,
    onInspectorViewChange,
    onTerminalPopOut,
    inspectorContext = null,
    topbarHidden = false,
    tabBarHidden = false,
    navigatorFold = null,
    zenScope,
    zenDefault = false,
    zenOnMobile = false,
    zenOnMobileList = false,
    renderZenControl,
    onZenActiveChange,
  } = ctx;
  const operations = useOperationalStore();
  const creationSources = useCreationSources();
  const hasWorkspaceSurface =
    workspaceSurface !== null && workspaceSurfaceVisible;
  const spacesSurfaceShown = !hasWorkspaceSurface && spacesSurface !== null;
  // The tab keys' owner while Spaces shows a herdr-core terminal (#1390).
  const spacesSurfaceTabsRef = useRef<
    ((step: "previous" | "next" | number) => void) | undefined
  >(undefined);
  spacesSurfaceTabsRef.current = spacesSurfaceShown
    ? spacesSurface?.selectTab
    : undefined;
  const focusExplicitTab = useCallback(
    async (tabId: string) => {
      if (hasWorkspaceSurface && onWorkspaceSurfaceSelect) {
        // The tab list uses the visual selection's owner when present and the
        // focused connection otherwise, including before any Inspector opens.
        const tabOperations = workspaceSurfaceContext
          ? operationalStore(workspaceSurfaceContext)
          : operations;
        const snapshot = tabOperations.get();
        if (snapshot.serverRuntimeGeneration === null) return false;
        const owner = workspaceSurfaceContext ?? {
          connectionId: snapshot.activeConnectionId,
          runtimeGeneration: snapshot.serverRuntimeGeneration,
        };
        const tab = snapshot.tabs.find(
          (candidate) => candidate.tab_id === tabId,
        );
        if (!tab || !(await tabOperations.focusTab(tabId))) return false;
        // Native tab focus restores its selected pane and loads unobserved
        // panes before the visual surface admits the terminal window.
        const focused = tabOperations.get();
        const pane = focused.panes.find(
          (candidate) =>
            candidate.tab_id === tabId &&
            candidate.workspace_id === tab.workspace_id &&
            candidate.pane_id === focused.selectedPaneId,
        );
        if (!pane) return false;
        return onWorkspaceSurfaceSelect({
          ...owner,
          workspaceId: tab.workspace_id,
          paneId: pane.pane_id,
          view: "terminal",
        });
      }
      return focusExplicitSpacesTab(tabId, onSelectSpacesTab, (id) =>
        operations.focusTab(id),
      );
    },
    [
      hasWorkspaceSurface,
      workspaceSurfaceContext,
      onWorkspaceSurfaceSelect,
      onSelectSpacesTab,
      operations,
    ],
  );
  useShortcutPreferences();
  const { snapshot: assistantSnapshot } = useAssistantState();
  const [paneJumpOpen, setPaneJumpOpen] = useState(false);
  const navigation = useStoreSelector(
    (state) => ({
      activeConnectionId: state.activeConnectionId,
      connections: state.connections,
      catalogueReady: state.catalogueReady,
      connectionGeneration:
        state.serverRuntimeGeneration ?? state.connectionGeneration,
      serverRuntimeGeneration: state.serverRuntimeGeneration,
      navigationMode: state.navigationMode,
      browserNavigation: state.browserNavigation,
      layout: state.layout,
      notice: state.notice,
      pendingFocusWorkspaceId: state.pendingFocusWorkspaceId,
      recentPaneIds: state.recentPaneIds,
      selectedPaneId: state.selectedPaneId,
      status: state.status,
      updateInfo: state.updateInfo,
      dismissedUpdateVersion: state.dismissedUpdateVersion,
      updateInstalling: state.updateInstalling,
    }),
    shallowEqual,
  );
  const topology = useAppShellTopology(navigation, paneJumpOpen);
  const s = useMemo(
    () => ({ ...navigation, ...topology }),
    [navigation, topology],
  );
  const connectionClient = useConnectionClient();
  const { mobile, preferences: layoutPreferences } = useLayoutPreferences();
  useTerminalComposerDraftScopes(s);
  const [sidebarWidth, setSidebarWidth] = useState(loadSidebarWidth);
  const [mobileView, setMobileView] = useState<MobileView>("session");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantMounted, setAssistantMounted] = useState(false);
  const [assistantTaskTarget, setAssistantTaskTarget] =
    useState<RangerTaskNotificationTarget | null>(null);
  const consumeAssistantTaskTarget = useCallback(
    () => setAssistantTaskTarget(null),
    [],
  );
  const [assistantFloating, setAssistantFloating] = useState(
    () => worldLocalStorage.getItem("assistantPanelMode") !== "fixed",
  );
  const assistantVisible =
    assistantOpen && (!mobile || mobileView === "assistant");
  const assistantDocked = assistantVisible && (mobile || !assistantFloating);
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() =>
    loadSystemTheme(),
  );
  const resolvedTheme: ResolvedTheme = theme === "system" ? systemTheme : theme;
  const [blackBackground, setBlackBackground] = useState(loadBlackBackground);
  const [accentColor, setAccentColor] = useState<AccentColor>(() =>
    loadAccentColor(),
  );
  const [uiScale, setUiScale] = useState<number>(() => loadUiScale());
  useVisualViewportCssVars(uiScale);
  useEffect(() => installTerminalInputFocusFlag(), []);
  const [terminalFontScale, setTerminalFontScale] = useState<number>(() =>
    loadTerminalFontScale(),
  );
  const [terminalFontName, setTerminalFontName] = useState<string>(() =>
    loadTerminalFontFamily(),
  );
  const terminalFontFamily = terminalFontFamilyStack(terminalFontName);
  const [mobileTerminalShortcuts, setMobileTerminalShortcuts] =
    useState<MobileTerminalShortcutRows>(loadMobileTerminalShortcuts);
  const [mobileTerminalSideShortcuts, setMobileTerminalSideShortcuts] =
    useState<MobileTerminalSideShortcuts>(loadMobileTerminalSideShortcuts);
  const [terminalThemeSelection, setTerminalThemeSelection] =
    useState<TerminalThemeSelection>(loadTerminalThemeSelection);
  const [customTerminalThemes, setCustomTerminalThemes] = useState<
    CustomTerminalTheme[]
  >(loadCustomTerminalThemes);
  const terminalTheme = useMemo(
    () =>
      resolveTerminalTheme(
        resolvedTheme,
        terminalThemeSelection,
        customTerminalThemes,
        blackBackground,
      ),
    [
      resolvedTheme,
      terminalThemeSelection,
      customTerminalThemes,
      blackBackground,
    ],
  );
  const zenKey = zenModeKey(zenScope);
  const zenKeyRef = useRef(zenKey);
  zenKeyRef.current = zenKey;
  const zenDefaultRef = useRef(zenDefault);
  zenDefaultRef.current = zenDefault;
  const [zenMode, setZenMode] = useState(() => loadZenMode(zenKey, zenDefault));
  const [shortcutCheatSheetOpen, setShortcutCheatSheetOpen] = useState(false);
  const openShortcutCheatSheet = useCallback(
    () => setShortcutCheatSheetOpen(true),
    [],
  );
  const closeShortcutCheatSheet = useCallback(
    () => setShortcutCheatSheetOpen(false),
    [],
  );
  // The sheet is desktop-only; do not let it reappear after a mobile layout.
  useEffect(() => {
    if (mobile) setShortcutCheatSheetOpen(false);
  }, [mobile]);
  const [ownSidebarHidden, setOwnSidebarHidden] = useState(() =>
    loadZenMode(zenKey, zenDefault),
  );
  // A view that keeps its own navigator fold (Code) is shown and told.
  const navigatorFoldRef = useRef(navigatorFold);
  navigatorFoldRef.current = navigatorFold;
  const sidebarHidden = navigatorFold ? navigatorFold.hidden : ownSidebarHidden;
  const setSidebarHidden = useCallback(
    (next: boolean | ((hidden: boolean) => boolean)) => {
      const fold = navigatorFoldRef.current;
      if (!fold) return setOwnSidebarHidden(next);
      fold.onChange(typeof next === "function" ? next(fold.hidden) : next);
    },
    [],
  );
  // What the sidebar was doing before Zen hid it, restored when Zen ends.
  const sidebarBeforeZenRef = useRef(false);
  const [mobileControlsCollapsed, setMobileControlsCollapsed] = useState(false);
  const [mobileControlsPlacement, setMobileControlsPlacement] = useState(
    readMobileControlsPlacement,
  );
  const appRef = useRef<HTMLDivElement>(null);
  const mobileControlsToggleRef = useRef<HTMLButtonElement>(null);
  const mobileControlsOffset = useMobileControlsDrag({
    enabled: mobile,
    appRef,
    toggleRef: mobileControlsToggleRef,
    placement: mobileControlsPlacement,
    onPlacementChange: (next: MobileControlsPlacement) => {
      setMobileControlsPlacement(next);
      writeMobileControlsPlacement(next);
    },
  });
  const [mobileTabSheetOpen, setMobileTabSheetOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  // The workspace list was opened from the terminal's title, over it.
  const [workspacesOverTerminal, setWorkspacesOverTerminal] = useState(false);
  const terminalComposerScopeKey = JSON.stringify([
    s.activeConnectionId,
    s.connectionGeneration,
  ]);
  const [openTerminalComposerScopeKey, setOpenTerminalComposerScopeKey] =
    useState<string | null>(null);
  const [terminalComposerHasDraft, setTerminalComposerHasDraft] =
    useState(false);
  const [paneJumpIndex, setPaneJumpIndex] = useState(0);
  const [paneJumpSearch, setPaneJumpSearch] = useState<string | null>(null);
  // Pane search also lists agents on the other ready servers.
  const searchServerPanes = useAllServerAgentSessions(
    paneJumpSearch !== null,
  ).panes;
  const paneJumpModifierRef = useRef<"ctrlKey" | "altKey" | "metaKey" | null>(
    null,
  );
  const paneJumpIndexRef = useRef(0);
  const paneJumpReturnFocusRef = useRef<HTMLElement | null>(null);
  const [inspectorState, setInspectorState] =
    useState<WorkspaceInspectorState | null>(null);
  const inspectorStateRef = useRef<WorkspaceInspectorState | null>(null);
  const resourceUiKey = connectionClientScopeKey(
    connectionClient,
    "resource-ui",
  );
  const {
    annotations,
    scope: annotationScope,
    scopeRef: annotationScopeRef,
    sessionRef: annotationSessionRef,
    read: readAnnotationDraft,
    select: selectAnnotationDraft,
    update: updateAnnotationDraft,
  } = useReviewAnnotationDraft("world-review-drafts");
  const [annotationRuntimeGeneration, setAnnotationRuntimeGeneration] =
    useState<number | null>(null);
  const [annotationsOpen, setAnnotationsOpen] = useState(false);
  useEffect(() => {
    if (annotationsOpen) setAssistantOpen(false);
  }, [annotationsOpen]);
  const [annotationsFloating, setAnnotationsFloating] = useState(
    () => worldLocalStorage.getItem("annotationPanelMode") !== "fixed",
  );
  const annotationsDocked = annotationsOpen && (mobile || !annotationsFloating);
  const toggleAnnotationsFloating = () => {
    const next = !annotationsFloating;
    setAnnotationsFloating(next);
    try {
      worldLocalStorage.setItem(
        "annotationPanelMode",
        next ? "floating" : "fixed",
      );
    } catch {
      store.notify({
        kind: "error",
        message: "Annotation layout could not be saved",
        detail: "The layout applies until this page reloads.",
      });
    }
  };
  const [focusedAnnotationId, setFocusedAnnotationId] = useState<string | null>(
    null,
  );
  const [annotationPreferredPaneId, setAnnotationPreferredPaneId] = useState<
    string | undefined
  >();
  const [deliveredPaneId, setDeliveredPaneId] = useState<string | null>(null);
  const [annotationDeliveryBusy, setAnnotationDeliveryBusy] = useState(false);
  const annotationAwaitingFocusRef = useRef<ResourceScope | null>(null);
  const inspectorFocusRequestRef = useRef<{
    state: WorkspaceInspectorState;
    source: Element | null;
  } | null>(null);
  const finishInspectorFocus = useCallback(() => {
    const request = inspectorFocusRequestRef.current;
    if (!request) return;
    if (inspectorStateRef.current !== request.state || !request.state.open) {
      inspectorFocusRequestRef.current = null;
      return;
    }
    const target = document.querySelector<HTMLElement>(
      '.workspace-inspector-tabs [role="tab"][aria-selected="true"]',
    );
    if (focusIfUnchanged(target, request.source)) {
      inspectorFocusRequestRef.current = null;
    }
  }, []);
  const inspectorReturnFocusRef = useRef<HTMLElement | null>(null);
  const pendingInspectorRequestRef = useRef<WorkspaceInspectorRequest | null>(
    null,
  );
  const inspectorStageRef = useRef<HTMLDivElement | null>(null);
  const [inspectorTerminalPortal, setInspectorTerminalPortal] =
    useState<HTMLDivElement | null>(null);
  const inspectorResizeFrameRef = useRef<number | null>(null);
  const [activeDiff, setActiveDiff] = useState<ActiveDiffSelection>(
    emptyActiveDiffSelection,
  );
  const [activeFilePreview, setActiveFilePreviewState] =
    useState<ActiveFilePreviewSelection>(emptyActiveFilePreviewSelection);
  const setActiveFilePreview = useCallback(
    (selection: ActiveFilePreviewSelection) => {
      const scope = inspectorStateRef.current?.scope;
      if (scope && selection.entry) {
        writeResourceFileSelection(
          worldLocalStorage,
          scope,
          selection.entry.path,
        );
      }
      setActiveFilePreviewState(selection);
    },
    [],
  );
  const fileQuickOpenRequestRef = useRef(0);
  const resourceRuntimeKeyRef = useRef(resourceUiKey);
  const focusedWorkspace = s.workspaces.find((w) => w.focused);
  const activeSpacesTabId =
    (presentedSpacesTabId &&
    s.tabs.some(
      (tab) =>
        tab.tab_id === presentedSpacesTabId &&
        tab.workspace_id === focusedWorkspace?.workspace_id,
    )
      ? presentedSpacesTabId
      : null) ??
    focusedWorkspace?.active_tab_id ??
    s.tabs.find(
      (tab) =>
        tab.workspace_id === focusedWorkspace?.workspace_id && tab.focused,
    )?.tab_id ??
    s.tabs.find((tab) => tab.workspace_id === focusedWorkspace?.workspace_id)
      ?.tab_id ??
    null;
  const visibleSpacesTabWindows = (spacesTabWindows ?? []).filter(
    (window, index, entries) =>
      Boolean(window.portal) &&
      entries.findIndex((entry) => entry.tabId === window.tabId) === index &&
      s.tabs.some(
        (tab) =>
          tab.tab_id === window.tabId &&
          tab.workspace_id === focusedWorkspace?.workspace_id,
      ),
  );
  const visibleTerminalWorkspaceId = useVisibleTerminalWorkspaceId();
  const tabNavigation = useStoreSelector((state) => {
    const snapshot =
      hasWorkspaceSurface && workspaceSurfaceContext
        ? connectionSnapshot(state, workspaceSurfaceContext.connectionId)
        : state;
    return {
      activeConnectionId: snapshot.activeConnectionId,
      serverRuntimeGeneration: snapshot.serverRuntimeGeneration,
      navigationMode: snapshot.navigationMode,
      browserNavigation: snapshot.browserNavigation,
    };
  }, shallowEqual);
  const tabTopology = useAppShellTopology(tabNavigation);
  const tabWorkspace =
    (visibleTerminalWorkspaceId &&
      tabTopology.workspaces.find(
        (candidate) => candidate.workspace_id === visibleTerminalWorkspaceId,
      )) ||
    tabTopology.workspaces.find((candidate) => candidate.focused);
  const focusedWorkspaceTabCount = tabTopology.tabs.filter(
    (tab) => tab.workspace_id === tabWorkspace?.workspace_id,
  ).length;
  useEffect(() => {
    // Drop mobile-only controls when their context disappears so they cannot
    // stay active invisibly or resurface when the mobile layout returns.
    if (!mobile || !tabWorkspace) setMobileTabSheetOpen(false);
    if (!mobile) setMobileMoreOpen(false);
    if (!mobile) setOpenTerminalComposerScopeKey(null);
  }, [mobile, tabWorkspace]);
  useEffect(() => {
    setOpenTerminalComposerScopeKey(null);
  }, [terminalComposerScopeKey]);
  const activePaneId = activePaneIdForSnapshot(s);
  const activePane = activePaneId
    ? s.panes.find((pane) => pane.pane_id === activePaneId)
    : undefined;
  const activeTerminalComposerDraftKey =
    activePaneId && activePane?.terminal_id
      ? terminalComposerDraftKey(
          s.activeConnectionId,
          s.connectionGeneration,
          activePaneId,
        )
      : null;
  const terminalComposerOpen =
    mobile &&
    !mobileTabSheetOpen &&
    openTerminalComposerScopeKey === terminalComposerScopeKey &&
    activeTerminalComposerDraftKey !== null;
  const setTerminalComposerOpen = useCallback(
    (open: boolean) => {
      setOpenTerminalComposerScopeKey(open ? terminalComposerScopeKey : null);
    },
    [terminalComposerScopeKey],
  );
  useEffect(() => {
    if (!activeTerminalComposerDraftKey) {
      setTerminalComposerHasDraft(false);
      return;
    }
    const update = (draft: string) => setTerminalComposerHasDraft(draft !== "");
    update(readTerminalComposerDraft(activeTerminalComposerDraftKey));
    return subscribeTerminalComposerDraft(
      activeTerminalComposerDraftKey,
      update,
    );
  }, [activeTerminalComposerDraftKey]);
  const paneJumpOptions = useMemo(() => {
    const snapshot = {
      layout: s.layout,
      panes: s.panes,
      recentPaneIds: s.recentPaneIds,
      tabs: s.tabs,
      workspaces: s.workspaces,
    };
    if (paneJumpSearch === null) return paneJumpEntries(snapshot, activePaneId);
    const multiServer = searchServerPanes.some(
      (pane) => pane.connectionId !== s.activeConnectionId,
    );
    const activeServerLabel = multiServer
      ? s.connections.find(
          (connection) => connection.id === s.activeConnectionId,
        )?.label
      : undefined;
    return [
      ...paneSearchEntries(
        snapshot,
        paneJumpSearch,
        activePaneId,
        activeServerLabel,
      ),
      ...serverPaneSearchEntries(
        sortAgentPanes(searchServerPanes, [], "attention"),
        paneJumpSearch,
        s.activeConnectionId,
      ),
    ];
  }, [
    activePaneId,
    paneJumpSearch,
    searchServerPanes,
    s.activeConnectionId,
    s.connections,
    s.layout,
    s.panes,
    s.recentPaneIds,
    s.tabs,
    s.workspaces,
  ]);
  const activePaneHasAgent = paneHasAgentHistory(activePane);
  const activePaneChat =
    usePaneView(s.activeConnectionId, activePane?.pane_id) === "chat";
  const historyInspectorOpen =
    inspectorState?.open === true && inspectorState.view === "history";
  const agentHistoryOpen =
    historyInspectorOpen &&
    (!inspectorState.originPaneId ||
      inspectorState.originPaneId === activePane?.pane_id);
  const inspectorOriginPane = inspectorState?.originPaneId
    ? s.panes.find((pane) => pane.pane_id === inspectorState.originPaneId)
    : undefined;
  const inspectorHistoryPaneCandidate =
    inspectorOriginPane ??
    (inspectorState?.view === "history" && inspectorState.originPaneId
      ? undefined
      : activePane);
  const inspectorWorkspace = inspectorState
    ? resolveWorkspaceForScope(inspectorState.scope, s.workspaces)
    : undefined;
  const inspectorHistoryPane =
    inspectorHistoryPaneCandidate?.workspace_id ===
    inspectorWorkspace?.workspace_id
      ? inspectorHistoryPaneCandidate
      : undefined;
  const inspectorTerminalPane =
    inspectorState?.view === "terminal" &&
    inspectorOriginPane?.workspace_id === inspectorWorkspace?.workspace_id
      ? inspectorOriginPane
      : undefined;
  const inspectorFloatingTerminal = inspectorTerminalPane
    ? worldTerminalPresentations.some(
        (presentation) =>
          presentation.connectionId === s.activeConnectionId &&
          presentation.runtimeGeneration === s.serverRuntimeGeneration &&
          presentation.paneId === inspectorTerminalPane.pane_id &&
          presentation.terminalId === inspectorTerminalPane.terminal_id &&
          Boolean(presentation.portal),
      )
    : false;
  // Entering Zen hides the sidebar; leaving Zen puts it back as it was. In
  // between, the sidebar toggles on its own without disturbing Zen.
  const applyZenMode = useCallback(
    (next: boolean) => {
      if (next === zenMode) return;
      if (next) sidebarBeforeZenRef.current = ownSidebarHidden;
      setOwnSidebarHidden(next ? true : sidebarBeforeZenRef.current);
      setZenMode(next);
    },
    [ownSidebarHidden, zenMode],
  );
  // Only a choice the user makes is stored, so a scope's default stays a
  // default until someone picks otherwise.
  const chooseZenMode = useCallback(
    (next: boolean) => {
      worldLocalStorage.setItem(zenKeyRef.current, serializeZenMode(next));
      applyZenMode(next);
    },
    [applyZenMode],
  );
  const toggleZenMode = useCallback(
    () => chooseZenMode(!zenMode),
    [chooseZenMode, zenMode],
  );
  const exitZen = useCallback(() => chooseZenMode(false), [chooseZenMode]);
  return {
    applyZenMode,
    chooseZenMode,
    toggleZenMode,
    exitZen,
    ...ctx,
    operationalShortcutsEnabled,
    shellActionsEnabled,
    inspectorPortal,
    topbarPortal,
    visualActionExtension,
    primaryViewControl,
    connectionControl,
    workspaceNavigator,
    workspaceSurface,
    workspaceSurfaceInspector,
    workspaceSurfaceContext,
    onWorkspaceSurfaceSelect,
    worldTerminalPresentations,
    arrangementControl,
    onFocusSpacesTabWindow,
    spacesWindowsSuspended,
    onSelectSpacesTab,
    onSpacesWindowLayerReady,
    spacesSurface,
    revealTerminal,
    onInspectorVisibilityChange,
    onInspectorViewChange,
    onTerminalPopOut,
    inspectorContext,
    topbarHidden,
    tabBarHidden,
    zenOnMobile,
    zenOnMobileList,
    renderZenControl,
    onZenActiveChange,
    operations,
    creationSources,
    hasWorkspaceSurface,
    spacesSurfaceShown,
    spacesSurfaceTabsRef,
    focusExplicitTab,
    assistantSnapshot,
    s,
    connectionClient,
    mobile,
    layoutPreferences,
    sidebarWidth,
    setSidebarWidth,
    mobileView,
    setMobileView,
    assistantOpen,
    setAssistantOpen,
    assistantMounted,
    setAssistantMounted,
    assistantTaskTarget,
    setAssistantTaskTarget,
    consumeAssistantTaskTarget,
    assistantFloating,
    setAssistantFloating,
    assistantVisible,
    assistantDocked,
    theme,
    setTheme,
    setSystemTheme,
    resolvedTheme,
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
    terminalFontFamily,
    mobileTerminalShortcuts,
    setMobileTerminalShortcuts,
    mobileTerminalSideShortcuts,
    setMobileTerminalSideShortcuts,
    terminalThemeSelection,
    setTerminalThemeSelection,
    customTerminalThemes,
    setCustomTerminalThemes,
    terminalTheme,
    zenKey,
    zenKeyRef,
    zenDefaultRef,
    zenMode,
    setZenMode,
    shortcutCheatSheetOpen,
    setShortcutCheatSheetOpen,
    openShortcutCheatSheet,
    closeShortcutCheatSheet,
    sidebarHidden,
    setSidebarHidden,
    sidebarBeforeZenRef,
    mobileControlsCollapsed,
    setMobileControlsCollapsed,
    mobileControlsPlacement,
    setMobileControlsPlacement,
    appRef,
    mobileControlsToggleRef,
    mobileControlsOffset,
    mobileTabSheetOpen,
    setMobileTabSheetOpen,
    mobileMoreOpen,
    setMobileMoreOpen,
    workspacesOverTerminal,
    setWorkspacesOverTerminal,
    terminalComposerHasDraft,
    paneJumpOpen,
    setPaneJumpOpen,
    paneJumpIndex,
    setPaneJumpIndex,
    paneJumpSearch,
    setPaneJumpSearch,
    paneJumpModifierRef,
    paneJumpIndexRef,
    paneJumpReturnFocusRef,
    inspectorState,
    setInspectorState,
    inspectorStateRef,
    resourceUiKey,
    annotations,
    annotationScope,
    annotationScopeRef,
    annotationSessionRef,
    readAnnotationDraft,
    selectAnnotationDraft,
    updateAnnotationDraft,
    annotationRuntimeGeneration,
    setAnnotationRuntimeGeneration,
    annotationsOpen,
    setAnnotationsOpen,
    annotationsFloating,
    setAnnotationsFloating,
    annotationsDocked,
    toggleAnnotationsFloating,
    focusedAnnotationId,
    setFocusedAnnotationId,
    annotationPreferredPaneId,
    setAnnotationPreferredPaneId,
    deliveredPaneId,
    setDeliveredPaneId,
    annotationDeliveryBusy,
    setAnnotationDeliveryBusy,
    annotationAwaitingFocusRef,
    inspectorFocusRequestRef,
    finishInspectorFocus,
    inspectorReturnFocusRef,
    pendingInspectorRequestRef,
    inspectorStageRef,
    inspectorTerminalPortal,
    setInspectorTerminalPortal,
    inspectorResizeFrameRef,
    activeDiff,
    setActiveDiff,
    activeFilePreview,
    setActiveFilePreview,
    fileQuickOpenRequestRef,
    resourceRuntimeKeyRef,
    focusedWorkspace,
    activeSpacesTabId,
    visibleSpacesTabWindows,
    tabWorkspace,
    tabNavigation,
    focusedWorkspaceTabCount,
    activePaneId,
    activePane,
    activeTerminalComposerDraftKey,
    terminalComposerOpen,
    setTerminalComposerOpen,
    paneJumpOptions,
    activePaneHasAgent,
    activePaneChat,
    historyInspectorOpen,
    agentHistoryOpen,
    inspectorWorkspace,
    inspectorHistoryPane,
    inspectorTerminalPane,
    inspectorFloatingTerminal,
  };
}
