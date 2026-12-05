import { renderTerminalView } from "./TerminalViewLayout";
import { useTerminalViewAttach } from "./useTerminalViewAttach";
import { useTerminalViewSession } from "./useTerminalViewSession";
import type { TerminalViewProps } from "./terminalViewProps";
import { TERMINAL_LOADING_SPINNER_DELAY_MS } from "./terminalViewConstants";
import { connectionClientScopeKey } from "../useConnectionClient";
import {
  useDelayedFlag,
  shouldAvoidVirtualKeyboard,
  useTerminalChatState,
} from "./terminalViewState";
import { usePaneView } from "../paneView";
import { readTerminalInputMode } from "../terminalInputMode";
import { subscribeTerminalComposerRequest } from "../world/terminalComposerRequest";
import type { TerminalInputMode } from "./TerminalComposer";
import { isNativeFileDrag } from "../terminalFileDrop";
import { useSystemBack } from "../systemBack";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { TERMINAL_FONT_FAMILY } from "../appearance";
import { isMobileLayout } from "../layoutPreferences";
import { type AnnotationComposerDraft } from "./AnnotationComposerPopover";
import { bridge } from "../api";
import { useCreationSources } from "../creationRequests";
import {
  defaultMobileTerminalShortcutRows,
  defaultMobileTerminalSideShortcuts,
} from "../mobileTerminalShortcuts";
import { paneCanClose } from "../paneJump";
import {
  shallowEqual,
  terminalNavigationLoading,
  useOperationalStore,
  useStoreSelector,
} from "../store";
import {
  type TerminalConnectionIdentity,
  terminalConnectionKey,
} from "../terminalConnection";
import { TerminalEndpointPresentation } from "../terminalEndpointPresentation";
import {
  type ResolvedTerminalFile,
  TerminalFileResolutionCache,
} from "../terminalFileLinks";
import type { TerminalHistorySelection } from "../terminalHistorySelection";
import { type TerminalTouchLink } from "../terminalLinkProvider";
import { TerminalRecoveryBudget } from "../terminalRecovery";
import {
  TerminalAttachFrameWatchdog,
  TerminalResizeSync,
} from "../terminalResize";
import { createEchoProbe, latencyDebugEnabled } from "../latencyDebug";
import { useTerminalOptionAsMetaRef } from "../terminalOptionKey";
import { TerminalTouchSelection } from "../terminalTouchSelection";
import { agentStateKind, paneHasAgentHistory } from "./agentSession";
import { type TerminalFileLinkMenuState } from "./TerminalFileLinkMenu";

import "@xterm/xterm/css/xterm.css";
import "./TerminalView.css";

export type { TerminalWorkspaceFileRequest } from "../sourceFileLinks";

type TerminalViewStateScope = TerminalViewProps;

export function useTerminalViewState(ctx: TerminalViewStateScope) {
  const {
    paneId,
    visible = true,
    autoFocus = true,
    mobileInputTarget,
    onActivateTerminalSurface,
    terminalTheme,
    terminalFontFamily = TERMINAL_FONT_FAMILY,
    terminalFontScale,
    showMobileKeys = true,
    mobileShortcuts = defaultMobileTerminalShortcutRows(),
    mobileSideShortcuts = defaultMobileTerminalSideShortcuts(),
    composerOpen: controlledComposerOpen,
    onComposerOpenChange,
    agentHistoryOpen: controlledAgentHistoryOpen,
    onAgentHistoryOpenChange,
    onOpenWorkspaceFile,
  } = ctx;
  const store = useOperationalStore();
  const s = useStoreSelector(
    (state) => ({
      activeConnectionId: state.activeConnectionId,
      defaultConnectionId: state.defaultConnectionId,
      connectionGeneration:
        state.serverRuntimeGeneration ?? state.connectionGeneration,
      connectionPaused: state.connectionPaused,
      connections: state.connections,
      layout: state.layout,
      panes: state.panes,
      selectedPaneId: state.selectedPaneId,
      status: state.status,
      terminalAttachEpoch: state.terminalAttachEpoch,
      endpointAvailability: state.endpointAvailability,
      navigationLoading: terminalNavigationLoading(state),
      error: state.error,
    }),
    shallowEqual,
  );
  const terminalIdentity = useMemo<TerminalConnectionIdentity>(
    () => ({
      connectionId: s.activeConnectionId,
      generation: s.connectionGeneration,
    }),
    [s.activeConnectionId, s.connectionGeneration],
  );
  const serverRuntimeGeneration =
    s.connections.find(
      (connection) => connection.id === terminalIdentity.connectionId,
    )?.generation ?? null;
  const [attachRetry, setAttachRetry] = useState(0);
  const connectionClient = useMemo(() => {
    void attachRetry;
    void s.status;
    void s.terminalAttachEpoch;
    return bridge.connection(
      terminalIdentity.connectionId,
      serverRuntimeGeneration,
    );
  }, [
    serverRuntimeGeneration,
    terminalIdentity,
    s.status,
    s.terminalAttachEpoch,
    attachRetry,
  ]);
  const currentClientRef = useRef(connectionClient);
  currentClientRef.current = connectionClient;
  const connectionScopeKey = terminalConnectionKey(terminalIdentity);
  const creationSources = useCreationSources();
  const creationDemand = creationSources.find(
    (source) =>
      source.connectionId === terminalIdentity.connectionId &&
      source.runtimeGeneration === terminalIdentity.generation &&
      source.pane_id === paneId,
  );
  const terminalFileResolutionCache = useMemo(
    () =>
      new TerminalFileResolutionCache(
        async (_scopeId, workspaceId, candidates) => {
          const result = (await connectionClient.call("file.resolve", {
            workspace_id: workspaceId,
            paths: candidates,
          })) as { files?: unknown };
          if (!connectionClient.isCurrent() || !Array.isArray(result?.files)) {
            return [];
          }
          return result.files.flatMap((value): ResolvedTerminalFile[] => {
            if (!value || typeof value !== "object") return [];
            const file = value as Record<string, unknown>;
            return typeof file.candidate === "string" &&
              typeof file.path === "string"
              ? [{ candidate: file.candidate, path: file.path }]
              : [];
          });
        },
        { isScopeCurrent: () => connectionClient.isCurrent() },
      ),
    [connectionClient],
  );
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [reviewSelection, setReviewSelection] = useState<
    | (AnnotationComposerDraft & {
        paneId: string;
        workspaceId: string;
        tabId: string;
        terminalId: string;
        composing: boolean;
      })
    | null
  >(null);
  const [uploadError, setUploadError] = useState("");
  const [fileLinkMenu, setFileLinkMenu] =
    useState<TerminalFileLinkMenuState | null>(null);
  const [touchLink, setTouchLink] = useState<
    (TerminalTouchLink & { current: () => boolean }) | null
  >(null);
  const [workspaceDirectory, setWorkspaceDirectory] = useState<string | null>(
    null,
  );
  const touchLinkIntentRef = useRef(0);
  /** The touch link offered or being resolved, checked when a frame arrives. */
  const touchLinkRef = useRef<{ keep: () => boolean } | null>(null);
  const linkRevisionRef = useRef(0);
  const linkReadyRef = useRef(false);
  const [terminalLoading, setTerminalLoading] = useState(
    s.status === "connected" && !s.connectionPaused,
  );
  const [terminalAttachError, setTerminalAttachError] = useState("");
  const [pasteLoading, setPasteLoading] = useState(false);
  const terminalLoadingSpinner = useDelayedFlag(
    terminalLoading,
    TERMINAL_LOADING_SPINNER_DELAY_MS,
  );
  const navigationLoadingSpinner = useDelayedFlag(
    s.navigationLoading,
    TERMINAL_LOADING_SPINNER_DELAY_MS,
  );
  const [inputActive, setInputActive] = useState(false);
  const inputActiveRef = useRef(false);
  const inputSessionRef = useRef(0);
  const touchHandleOffsetRef = useRef({ x: 0, y: 0 });
  const touchSelectionRef = useRef<TerminalTouchSelection | null>(null);
  const [touchHandles, setTouchHandles] = useState<
    TerminalTouchSelection["handles"]
  >([]);
  const [mobileKeysOpen, setMobileKeysOpen] = useState(false);
  const [composerShortcutsOpen, setComposerShortcutsOpen] = useState(false);
  const [localComposerOpen, setLocalComposerOpen] = useState(false);
  const [closePaneRequested, setClosePaneRequested] = useState(false);
  const [localAgentHistoryOpen, setLocalAgentHistoryOpen] = useState(false);
  const containerRef = useCallback(
    (el: HTMLDivElement | null) => setContainer(el),
    [],
  );
  useEffect(() => {
    const guardFileDrop = (event: DragEvent) => {
      if (event.dataTransfer && isNativeFileDrag(event.dataTransfer)) {
        event.preventDefault();
      }
    };
    window.addEventListener("drop", guardFileDrop, { capture: true });
    return () =>
      window.removeEventListener("drop", guardFileDrop, { capture: true });
  }, []);
  const termRef = useRef<Terminal | null>(null);
  const endpointPresentationRef = useRef<TerminalEndpointPresentation | null>(
    null,
  );
  // Bind clients after the resource renderer is available.
  const [termInstance, setTermInstance] = useState<Terminal | null>(null);
  // Theme changes update xterm in place without recreating the terminal.
  const terminalThemeRef = useRef(terminalTheme);
  const optionAsMetaRef = useTerminalOptionAsMetaRef(termInstance);
  const terminalFontFamilyRef = useRef(terminalFontFamily);
  const terminalFontScaleRef = useRef(terminalFontScale);
  const fitRef = useRef<FitAddon | null>(null);
  const historySelectionRef = useRef<TerminalHistorySelection | null>(null);
  const attachedRef = useRef<string | null>(null);
  const attachingRef = useRef<string | null>(null);
  const desiredTerminalRef = useRef<string | null>(null);
  // Opt-in latency samples: input to the next written frame (?debugLatency).
  const echoProbeRef = useRef(latencyDebugEnabled ? createEchoProbe() : null);
  const ownedAttachmentRef = useRef<{
    terminalId: string;
    attempt: number;
  } | null>(null);
  const detachOwnedTerminal = useCallback(
    (terminalId: string, sendRemote = true) => {
      const owned = ownedAttachmentRef.current;
      if (!owned || owned.terminalId !== terminalId) return;
      ownedAttachmentRef.current = null;
      if (
        !store.revokeTerminalAttachment(
          connectionClient,
          terminalId,
          owned.attempt,
        )
      )
        return;
      if (sendRemote && connectionClient.isCurrent())
        void connectionClient
          .call("terminal.detach", { terminal_id: terminalId })
          .catch(() => null);
    },
    [store, connectionClient],
  );
  const renderedTerminalRef = useRef<string | null>(null);
  const attachEvictionsRef = useRef<number[]>([]);
  const resizeSyncRef = useRef<TerminalResizeSync | null>(null);
  const terminalAttachEpochRef = useRef(s.terminalAttachEpoch);
  const attachWatchdogRef = useRef<TerminalAttachFrameWatchdog | null>(null);
  if (attachWatchdogRef.current === null) {
    attachWatchdogRef.current = new TerminalAttachFrameWatchdog();
  }
  const recoveryBudgetRef = useRef(new TerminalRecoveryBudget());
  const attachTimeoutTerminalRef = useRef<string | null>(null);
  const selectedPaneInLayout =
    s.selectedPaneId &&
    s.layout?.panes.some((p) => p.pane_id === s.selectedPaneId)
      ? s.selectedPaneId
      : null;
  const pane = paneId
    ? (s.panes.find((p) => p.pane_id === paneId) ?? null)
    : (s.panes.find((p) => p.pane_id === selectedPaneInLayout) ??
      s.panes.find((p) => p.pane_id === s.layout?.focused_pane_id) ??
      null);
  useEffect(() => {
    setReviewSelection(null);
  }, [
    connectionClient,
    pane?.pane_id,
    pane?.terminal_id,
    pane?.workspace_id,
    pane?.tab_id,
    s.layout?.tab_id,
  ]);
  const activePaneId =
    selectedPaneInLayout ?? s.layout?.focused_pane_id ?? null;
  const isActivePane = !!pane && (!paneId || pane.pane_id === activePaneId);
  const canShowAgentHistory = isActivePane && paneHasAgentHistory(pane);
  // An agent pane can show its conversation as a chat instead of its
  // terminal, which keeps running underneath.
  const chatAvailable = !!pane && paneHasAgentHistory(pane);
  const chatShown =
    usePaneView(s.activeConnectionId, pane?.pane_id) === "chat" &&
    chatAvailable;
  const { agentPrompt, agentActivity, chatShownRef } = useTerminalChatState(
    termRef,
    chatShown,
    pane ? agentStateKind(pane.status) : undefined, // World's, stale-aware
    connectionClientScopeKey(connectionClient, pane?.pane_id),
  );
  const canClosePane = !!pane && paneCanClose(s.panes, pane.pane_id);
  const paneZoomed =
    s.layout?.zoomed === true && s.layout.focused_pane_id === pane?.pane_id;
  const composerOpen = controlledComposerOpen ?? localComposerOpen;
  const directDisabled =
    s.status !== "connected" || s.connectionPaused || !!terminalAttachError;
  const [composerMode, setComposerMode] =
    useState<TerminalInputMode>("composer");
  const composerModeRef = useRef(composerMode);
  composerModeRef.current = composerMode;
  const composerEditingRef = useRef(false);
  composerEditingRef.current =
    isMobileLayout() && composerOpen && composerMode === "composer";
  const pendingExplicitModeRef = useRef<TerminalInputMode | null>(null);
  const closeTerminalInput = useCallback((blurInput = true) => {
    inputActiveRef.current = false;
    setInputActive(false);
    inputSessionRef.current++;
    const term = termRef.current;
    if (!term) return;
    term.options.disableStdin =
      shouldAvoidVirtualKeyboard() ||
      composerEditingRef.current ||
      touchSelectionRef.current?.active === true;
    if (term.textarea)
      term.textarea.readOnly = term.options.disableStdin === true;
    if (blurInput) term.blur();
  }, []);
  useLayoutEffect(() => {
    linkRevisionRef.current++;
    termRef.current?.refresh(0, termRef.current.rows - 1);
    setFileLinkMenu(null);
    setWorkspaceDirectory(null);
    if (desiredTerminalRef.current !== (pane?.terminal_id ?? null))
      endpointPresentationRef.current?.reset(true);
    touchSelectionRef.current?.reset();
    setComposerMode("composer");
    composerModeRef.current = "composer";
    composerEditingRef.current = isMobileLayout() && composerOpen;
    closeTerminalInput();
  }, [
    closeTerminalInput,
    composerOpen,
    connectionClient,
    pane?.pane_id,
    pane?.terminal_id,
    pane?.workspace_id,
    pane?.tab_id,
    s.layout?.tab_id,
    s.status,
    s.connectionPaused,
    s.terminalAttachEpoch,
    attachRetry,
    termInstance,
  ]);
  useLayoutEffect(() => {
    // Reset mobile input on split focus changes without invalidating its link.
    setFileLinkMenu(null);
    setWorkspaceDirectory(null);
    touchSelectionRef.current?.reset();
    setComposerMode("composer");
    composerModeRef.current = "composer";
    composerEditingRef.current = isMobileLayout() && composerOpen;
    closeTerminalInput();
  }, [closeTerminalInput, isActivePane, composerOpen]);
  const previousComposerOpenRef = useRef(false);
  useLayoutEffect(() => {
    const opening = composerOpen && !previousComposerOpenRef.current;
    // Keep an initial opening pending until xterm exists: its first instance
    // also runs the safety reset above. Once opened, replacing that instance
    // is a safety reset, not another request to restore the preference.
    previousComposerOpenRef.current =
      composerOpen && (previousComposerOpenRef.current || !!termInstance);
    if (!opening || directDisabled) {
      if (!composerOpen) pendingExplicitModeRef.current = null;
      return;
    }
    const explicitMode = pendingExplicitModeRef.current;
    if (previousComposerOpenRef.current) {
      pendingExplicitModeRef.current = null;
    }
    // Restore only on opening, after the safety effects retire the old input
    // session. Reconnects and pane changes must not activate Direct input or
    // overwrite the saved choice. Only a fresh input gesture may enable stdin.
    const mode = explicitMode ?? readTerminalInputMode();
    setComposerMode(mode);
    composerModeRef.current = mode;
    composerEditingRef.current = isMobileLayout() && mode === "composer";
  }, [composerOpen, directDisabled, termInstance]);
  const setComposerOpen = useCallback(
    (open: boolean) => {
      if (controlledComposerOpen === undefined) setLocalComposerOpen(open);
      onComposerOpenChange?.(open);
    },
    [controlledComposerOpen, onComposerOpenChange],
  );
  useSystemBack(
    visible && composerOpen && isActivePane,
    () => setComposerOpen(false),
    "panel",
    // Above an agent window on a desktop, Back closes Composer first (#1636).
    { desktop: "stacked" },
  );
  // World seam: a World view may ask this pane's terminal to open its composer.
  // Requests are qualified by owner, so another host's pane with the same ID
  // never takes them.
  useEffect(() => {
    if (!paneId || !isActivePane) return;
    return subscribeTerminalComposerRequest(
      {
        connectionId: s.activeConnectionId,
        generation: s.connectionGeneration,
        paneId,
      },
      () => {
        pendingExplicitModeRef.current = "composer";
        setComposerMode("composer");
        setComposerOpen(true);
      },
    );
  }, [
    paneId,
    isActivePane,
    setComposerOpen,
    s.activeConnectionId,
    s.connectionGeneration,
  ]);
  return {
    ...ctx,
    paneId,
    visible,
    autoFocus,
    mobileInputTarget,
    onActivateTerminalSurface,
    terminalTheme,
    terminalFontFamily,
    terminalFontScale,
    showMobileKeys,
    mobileShortcuts,
    mobileSideShortcuts,
    controlledAgentHistoryOpen,
    onAgentHistoryOpenChange,
    onOpenWorkspaceFile,
    store,
    s,
    terminalIdentity,
    attachRetry,
    setAttachRetry,
    connectionClient,
    currentClientRef,
    connectionScopeKey,
    creationDemand,
    terminalFileResolutionCache,
    container,
    reviewSelection,
    setReviewSelection,
    uploadError,
    setUploadError,
    fileLinkMenu,
    setFileLinkMenu,
    touchLink,
    setTouchLink,
    workspaceDirectory,
    setWorkspaceDirectory,
    touchLinkIntentRef,
    touchLinkRef,
    linkRevisionRef,
    linkReadyRef,
    setTerminalLoading,
    terminalAttachError,
    setTerminalAttachError,
    pasteLoading,
    setPasteLoading,
    terminalLoadingSpinner,
    navigationLoadingSpinner,
    inputActive,
    setInputActive,
    inputActiveRef,
    inputSessionRef,
    touchHandleOffsetRef,
    touchSelectionRef,
    touchHandles,
    setTouchHandles,
    mobileKeysOpen,
    setMobileKeysOpen,
    composerShortcutsOpen,
    setComposerShortcutsOpen,
    closePaneRequested,
    setClosePaneRequested,
    localAgentHistoryOpen,
    setLocalAgentHistoryOpen,
    containerRef,
    termRef,
    endpointPresentationRef,
    termInstance,
    setTermInstance,
    terminalThemeRef,
    optionAsMetaRef,
    terminalFontFamilyRef,
    terminalFontScaleRef,
    fitRef,
    historySelectionRef,
    attachedRef,
    attachingRef,
    desiredTerminalRef,
    echoProbeRef,
    ownedAttachmentRef,
    detachOwnedTerminal,
    renderedTerminalRef,
    attachEvictionsRef,
    resizeSyncRef,
    terminalAttachEpochRef,
    attachWatchdogRef,
    recoveryBudgetRef,
    attachTimeoutTerminalRef,
    pane,
    isActivePane,
    canShowAgentHistory,
    chatAvailable,
    chatShown,
    agentPrompt,
    agentActivity,
    chatShownRef,
    canClosePane,
    paneZoomed,
    composerOpen,
    directDisabled,
    composerMode,
    setComposerMode,
    composerModeRef,
    composerEditingRef,
    pendingExplicitModeRef,
    closeTerminalInput,
    setComposerOpen,
  };
}

export function TerminalView(props: TerminalViewProps) {
  const scope1 = useTerminalViewState(props);
  const scope2 = useTerminalViewSession(scope1);
  const scope3 = useTerminalViewAttach(scope2);
  return renderTerminalView(scope3);
}
