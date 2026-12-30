import { useTerminalAutoFocus } from "./useTerminalAutoFocus";
import { useTerminalChatFocus } from "./useTerminalChatFocus";
import {
  terminalDensity,
  shouldAvoidVirtualKeyboard,
  isEditableElement,
} from "./terminalViewState";
import { togglePaneView } from "../paneView";
import {
  focusTerminalEndpoint,
  sendTerminalInput as sendBytes,
} from "../terminalInput";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { isMobileLayout } from "../layoutPreferences";
import { shortcutMatches } from "../shortcutPreferences";
import { activePaneIdForSnapshot } from "../paneJump";
import { store as applicationStore } from "../store";
import {
  retainTerminalComposerUploadPaths,
  terminalComposerSubmissionPending,
  terminalComposerDraftKeyIsActive,
  insertIntoTerminalComposerDraft,
  terminalComposerDraftKey,
  terminalComposerScopeGeneration,
} from "../terminalComposer";
import { watchTerminalOverlayPointer } from "../terminalFocus";
import { createTerminalRenderer } from "../terminalRenderer";
import {
  rememberTerminalRelayViewport,
  terminalRelayViewportSize,
} from "../terminalResize";
import { terminalPageScroll } from "../terminalScroll";
import { logEchoSample } from "../latencyDebug";
import { TerminalAttachSize } from "../terminalAttachSize";
import type { useTerminalViewState } from "./TerminalView";
import { resolveTerminalFileCandidates } from "../terminalFileLinks";
import type { SourceFileFolders } from "../sourceFileLinks";

export type TerminalViewSessionScope = ReturnType<typeof useTerminalViewState>;

export function useTerminalViewSession(ctx: TerminalViewSessionScope) {
  const {
    visible,
    autoFocus,
    controlledAgentHistoryOpen,
    onAgentHistoryOpenChange,
    onOpenWorkspaceFile,
    store,
    s,
    terminalIdentity,
    connectionClient,
    currentClientRef,
    connectionScopeKey,
    terminalFileResolutionCache,
    container,
    setFileLinkMenu,
    linkRevisionRef,
    terminalAttachError,
    setInputActive,
    inputActiveRef,
    touchSelectionRef,
    localAgentHistoryOpen,
    setLocalAgentHistoryOpen,
    termRef,
    endpointPresentationRef,
    setTermInstance,
    terminalThemeRef,
    optionAsMetaRef,
    terminalFontFamilyRef,
    terminalFontScaleRef,
    fitRef,
    historySelectionRef,
    desiredTerminalRef,
    echoProbeRef,
    renderedTerminalRef,
    pane,
    isActivePane,
    canShowAgentHistory,
    chatAvailable,
    chatShown,
    chatShownRef,
    composerOpen,
    composerMode,
    composerModeRef,
    composerEditingRef,
  } = ctx;
  const agentHistoryOpen = controlledAgentHistoryOpen ?? localAgentHistoryOpen;
  const setAgentHistoryOpen = useCallback(
    (open: boolean) => {
      if (controlledAgentHistoryOpen === undefined) {
        setLocalAgentHistoryOpen(open);
      }
      onAgentHistoryOpenChange?.(open);
    },
    [controlledAgentHistoryOpen, onAgentHistoryOpenChange],
  );
  const isActivePaneRef = useRef(isActivePane);
  const restoreFocusOnForegroundRef = useRef(false);
  const previewWorkspaceIdRef = useRef(pane?.workspace_id);
  const onOpenWorkspaceFileRef = useRef(onOpenWorkspaceFile);
  useLayoutEffect(() => {
    onOpenWorkspaceFileRef.current = onOpenWorkspaceFile;
  }, [onOpenWorkspaceFile]);
  const paneTerminalIdRef = useRef(pane?.terminal_id);
  const paneIdRef = useRef(pane?.pane_id);
  const paneFoldersRef = useRef<SourceFileFolders>({});
  paneFoldersRef.current = {
    cwd: pane?.foreground_cwd || pane?.cwd,
    startCwd: pane?.cwd,
  };
  const paneTabIdRef = useRef(pane?.tab_id);
  const paneLayoutRef = useRef(s.layout);
  const [sizeRead, setSizeRead] = useState(0);
  const [attachSize] = useState(
    () =>
      new TerminalAttachSize({
        paneIdRef,
        paneTabIdRef,
        paneLayoutRef,
        isActivePaneRef,
        currentClientRef,
        desiredTerminalRef,
        retry: setSizeRead,
      }),
  );
  useLayoutEffect(() => {
    isActivePaneRef.current = isActivePane;
  }, [isActivePane]);
  useLayoutEffect(() => {
    previewWorkspaceIdRef.current = pane?.workspace_id;
  }, [pane?.workspace_id]);
  useLayoutEffect(() => {
    paneTerminalIdRef.current = pane?.terminal_id;
  }, [pane?.terminal_id]);
  useLayoutEffect(() => {
    paneIdRef.current = pane?.pane_id;
  }, [pane?.pane_id]);
  useLayoutEffect(() => {
    paneTabIdRef.current = pane?.tab_id;
  }, [pane?.tab_id]);
  useLayoutEffect(() => {
    paneLayoutRef.current = s.layout;
  }, [s.layout]);
  // Invalidate across mode/target/lifecycle transitions, including away-and-back.
  // Native picker blur alone is deliberately not an invalidation.
  const pathInsertionEpochRef = useRef(0);
  const pasteUploadedPathRef = useRef<
    ((text: string, paneId: string) => Promise<boolean>) | null
  >(null);
  useLayoutEffect(() => {
    pathInsertionEpochRef.current++;
    return () => {
      pathInsertionEpochRef.current++;
    };
  }, [
    connectionClient,
    pane?.pane_id,
    pane?.terminal_id,
    isActivePane,
    visible,
    composerMode,
    composerOpen,
  ]);
  useEffect(() => {
    const targetSnapshot = () => {
      const state = store.get();
      const active = activePaneIdForSnapshot(state);
      return JSON.stringify([
        active,
        state.panes.find((p) => p.pane_id === active)?.terminal_id,
        state.activeConnectionId,
        state.connectionGeneration,
        state.status,
        state.connectionPaused,
        state.terminalAttachEpoch,
      ]);
    };
    let active = targetSnapshot();
    const unsubscribe = store.subscribe(() => {
      const next = targetSnapshot();
      if (
        next !== active ||
        store.get().status !== "connected" ||
        store.get().connectionPaused
      )
        pathInsertionEpochRef.current++;
      active = next;
    });
    return () => {
      unsubscribe();
    };
  }, []);
  const preparePathInsertion = (fromComposer = false) => {
    const destinationPaneId = paneIdRef.current;
    const terminalId = paneTerminalIdRef.current;
    const state = store.get();
    const key = terminalComposerDraftKey(
      state.activeConnectionId,
      terminalComposerScopeGeneration(state),
      destinationPaneId ?? "",
    );
    // Desktop terminal output stays Direct; the shared editor owns its mode.
    const mode =
      fromComposer || isMobileLayout() ? composerModeRef.current : "direct";
    const epoch = pathInsertionEpochRef.current;
    return async (text: string) => {
      if (!text) return;
      try {
        if (mode === "composer") {
          if (
            !terminalComposerDraftKeyIsActive(key) ||
            !connectionClient.isCurrent()
          )
            throw new Error("The original draft is no longer active");
          insertIntoTerminalComposerDraft(key, text);
          return;
        }
        const current = store.get();
        if (
          !visible ||
          !destinationPaneId ||
          !terminalId ||
          epoch !== pathInsertionEpochRef.current ||
          !connectionClient.isCurrent() ||
          !isActivePaneRef.current ||
          activePaneIdForSnapshot(current) !== destinationPaneId ||
          current.panes.find((p) => p.pane_id === destinationPaneId)
            ?.terminal_id !== terminalId ||
          (isMobileLayout() && composerModeRef.current !== "direct") ||
          terminalComposerSubmissionPending(key) ||
          !(await pasteUploadedPathRef.current?.(text, destinationPaneId))
        ) {
          throw new Error(
            "The original terminal or input mode is no longer available",
          );
        }
      } catch (error) {
        retainTerminalComposerUploadPaths(key, text);
        store.notify({
          kind: "error",
          message: "Path insertion failed",
          detail: `${error instanceof Error ? error.message : "Input failed"}. Path retained in the original pane's Message draft (not sent again). ${text}`,
        });
      }
    };
  };
  const preparePathInsertionRef = useRef(preparePathInsertion);
  preparePathInsertionRef.current = preparePathInsertion;
  const focusTerminalSoon = useTerminalAutoFocus(
    connectionClient,
    container,
    autoFocus,
    isActivePaneRef,
    chatShownRef,
    composerEditingRef,
    touchSelectionRef,
    termRef,
  );
  const { chatLayerRef, paneToolbarRef, focusChatSoon } = useTerminalChatFocus(
    connectionClient,
    isActivePaneRef,
    chatShownRef,
  );
  const focusEndpoint = useCallback(() => {
    focusTerminalEndpoint(connectionClient, paneTerminalIdRef.current);
  }, [connectionClient]);
  useEffect(() => {
    if (isActivePane) focusEndpoint();
  }, [focusEndpoint, isActivePane, pane?.terminal_id]);
  useEffect(() => {
    if (!container) return;
    // Clicking the already-selected pane must also reclaim its cursor after
    // another client has changed the shared same-tab focus.
    container.addEventListener("pointerdown", focusEndpoint);
    return () => container.removeEventListener("pointerdown", focusEndpoint);
  }, [container, focusEndpoint]);
  // Fits the xterm to its container, unless the container is hidden or
  // unmounted (e.g. the diff/files view covers it with display:none). Fitting
  // a hidden container would collapse the terminal to a 2x1 minimum and leak a
  // bogus resize to the server, so callers must treat null as "keep the last
  // known size everywhere".
  const fitVisibleTerminal = useCallback(() => {
    const term = termRef.current;
    const fit = fitRef.current;
    if (!term || !fit) return null;
    if (!container || !container.isConnected) return null;
    if (container.clientWidth === 0 || container.clientHeight === 0) {
      return null;
    }
    try {
      fit.fit();
    } catch {
      // A hidden or detaching terminal can reject a transient fit.
    }
    return { cols: term.cols, rows: term.rows };
  }, [container]);
  const relayViewportFor = useCallback(
    (size: { cols: number; rows: number }, layout = paneLayoutRef.current) => {
      if (!isActivePaneRef.current) return null;
      const relaySize = terminalRelayViewportSize(
        size,
        layout,
        paneIdRef.current,
      );
      const tabId = paneTabIdRef.current;
      if (tabId) {
        rememberTerminalRelayViewport(
          terminalIdentity.connectionId,
          terminalIdentity.generation,
          tabId,
          relaySize,
        );
      }
      return relaySize;
    },
    [terminalIdentity],
  );
  useEffect(() => {
    if (!autoFocus || !isActivePane) return;
    if (chatShown) focusChatSoon();
    else focusTerminalSoon();
  }, [autoFocus, focusChatSoon, focusTerminalSoon, isActivePane, chatShown]);
  useEffect(() => watchTerminalOverlayPointer(document), []);
  useEffect(() => {
    const rememberTerminalFocus = () => {
      restoreFocusOnForegroundRef.current =
        isActivePaneRef.current &&
        document.activeElement === termRef.current?.textarea;
    };
    const restoreTerminalFocus = () => {
      if (!restoreFocusOnForegroundRef.current) return;
      restoreFocusOnForegroundRef.current = false;
      focusTerminalSoon();
    };
    window.addEventListener("blur", rememberTerminalFocus);
    window.addEventListener("focus", restoreTerminalFocus);
    return () => {
      window.removeEventListener("blur", rememberTerminalFocus);
      window.removeEventListener("focus", restoreTerminalFocus);
    };
  }, [focusTerminalSoon]);
  useEffect(() => {
    if (!canShowAgentHistory && agentHistoryOpen) setAgentHistoryOpen(false);
  }, [agentHistoryOpen, canShowAgentHistory, setAgentHistoryOpen]);
  useEffect(() => {
    if (!isActivePane || !canShowAgentHistory) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        document.querySelector(".modal-backdrop, .command-popover")
      )
        return;
      const isHistoryShortcut = shortcutMatches(e, "terminal.history");
      if (!isHistoryShortcut) return;
      if (
        isEditableElement(e.target) &&
        !(e.target as HTMLElement).closest(".xterm")
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      setAgentHistoryOpen(!agentHistoryOpen);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKey, { capture: true });
  }, [
    agentHistoryOpen,
    canShowAgentHistory,
    isActivePane,
    setAgentHistoryOpen,
  ]);

  useEffect(() => {
    if (!isActivePane || !chatAvailable || !pane) return;
    const paneId = pane.pane_id;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        !shortcutMatches(e, "pane.chat") ||
        document.querySelector(".modal-backdrop, .command-popover")
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      togglePaneView(s.activeConnectionId, paneId);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKey, { capture: true });
  }, [chatAvailable, isActivePane, pane, s.activeConnectionId]);

  const blurTerminalInput = () => {
    termRef.current?.textarea?.blur();
  };

  const focusTerminalInput = () => {
    const term = termRef.current;
    if (
      !term ||
      chatShownRef.current ||
      composerEditingRef.current ||
      !connectionClient.isCurrent() ||
      !isActivePaneRef.current ||
      s.status !== "connected" ||
      s.connectionPaused ||
      terminalAttachError ||
      desiredTerminalRef.current !== paneTerminalIdRef.current
    )
      return;
    touchSelectionRef.current?.reset();
    inputActiveRef.current = true;
    setInputActive(true);
    term.options.disableStdin = false;
    if (term.textarea) term.textarea.readOnly = false;
    term.focus();
  };
  const focusTerminalInputRef = useRef(focusTerminalInput);
  focusTerminalInputRef.current = focusTerminalInput;

  const sendControl = (bytes: number[]) => {
    if (shouldAvoidVirtualKeyboard() && composerModeRef.current !== "direct")
      blurTerminalInput();
    const terminalId = desiredTerminalRef.current ?? pane?.terminal_id;
    if (!terminalId) return;
    sendBytes(connectionClient, new Uint8Array(bytes), terminalId).catch(
      () => {},
    );
  };

  const scrollPage = useCallback(
    (direction: "up" | "down", amount: "full" | "half" = "full") => {
      const term = termRef.current;
      if (!term) return;
      if (shouldAvoidVirtualKeyboard() && composerModeRef.current !== "direct")
        blurTerminalInput();
      const targetTerminalId =
        desiredTerminalRef.current ?? paneTerminalIdRef.current;
      if (
        !targetTerminalId ||
        (amount === "half" && store.terminalScrollReason(targetTerminalId))
      )
        return;
      linkRevisionRef.current++;
      term.refresh(0, term.rows - 1);
      setFileLinkMenu(null);
      connectionClient
        .call("terminal.scroll", {
          terminal_id: targetTerminalId,
          ...terminalPageScroll(direction, term.rows, amount),
        })
        .catch(() => {});
    },
    [connectionClient, store],
  );
  const preventShortcutFocus = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (shouldAvoidVirtualKeyboard() && composerModeRef.current !== "direct")
      blurTerminalInput();
    e.currentTarget.blur();
  };
  const preventPaneActionFocus = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.blur();
  };

  const openPathInInspector = useCallback(
    (path: string, line?: number) => {
      if (!connectionClient.isCurrent()) return;
      const workspaceId = previewWorkspaceIdRef.current;
      if (!workspaceId) {
        store.notify({
          kind: "error",
          message: "Cannot browse file",
          detail: "No active workspace is available.",
        });
        return;
      }
      onOpenWorkspaceFileRef.current?.({
        connectionId: terminalIdentity.connectionId,
        connectionGeneration: terminalIdentity.generation,
        workspaceId,
        paneId: paneIdRef.current ?? undefined,
        path,
        line,
      });
    },
    [connectionClient, terminalIdentity, store],
  );

  const resolveTerminalFilePaths = useCallback(
    async (paths: string[]) => {
      const workspaceId = previewWorkspaceIdRef.current;
      if (!workspaceId) return new Map<string, string>();
      // The checkout `file.resolve` reads under (the server's checkoutPath).
      const workspace = applicationStore
        .getConnection(connectionClient.connectionId)
        .workspaces.find((item) => item.workspace_id === workspaceId);
      const resolved = await resolveTerminalFileCandidates(
        paths,
        {
          ...paneFoldersRef.current,
          root: workspace?.worktree?.checkout_path || workspace?.cwd,
        },
        (candidates) =>
          terminalFileResolutionCache.resolve(
            connectionScopeKey,
            workspaceId,
            candidates,
          ),
      );
      return connectionClient.isCurrent() &&
        previewWorkspaceIdRef.current === workspaceId
        ? resolved
        : new Map<string, string>();
    },
    [connectionClient, connectionScopeKey, terminalFileResolutionCache],
  );

  // The renderer belongs to the resource; client-bound effects below may rebind.
  useEffect(() => {
    if (!container) return;
    const renderer = createTerminalRenderer(
      container,
      {
        macOptionIsMeta: optionAsMetaRef.current,
        fontFamily: terminalFontFamilyRef.current,
        ...terminalDensity(terminalFontScaleRef.current),
        theme: terminalThemeRef.current,
        disableStdin:
          composerEditingRef.current || shouldAvoidVirtualKeyboard(),
      },
      {
        scroll: (direction, lines) => {
          const client = currentClientRef.current;
          return client.call("terminal.scroll", {
            terminal_id: desiredTerminalRef.current,
            direction,
            lines,
            source: "history",
          });
        },
        changed: (message) =>
          applicationStore.notify({
            kind: "info",
            message,
            autoDismissMs: 8000,
          }),
      },
      {
        written: () =>
          logEchoSample(echoProbeRef.current, desiredTerminalRef.current),
      },
    );
    termRef.current = renderer.term;
    fitRef.current = renderer.fit;
    endpointPresentationRef.current = renderer.presentation;
    historySelectionRef.current = renderer.historySelection;
    setTermInstance(renderer.term);
    return () => {
      renderer.dispose();
      termRef.current = null;
      fitRef.current = null;
      endpointPresentationRef.current = null;
      historySelectionRef.current = null;
      renderedTerminalRef.current = null;
      setTermInstance(null);
    };
  }, [container, terminalIdentity, pane?.terminal_id, optionAsMetaRef]);

  return {
    ...ctx,
    isActivePaneRef,
    previewWorkspaceIdRef,
    paneTerminalIdRef,
    paneIdRef,
    sizeRead,
    setSizeRead,
    attachSize,
    pasteUploadedPathRef,
    preparePathInsertion,
    preparePathInsertionRef,
    focusTerminalSoon,
    chatLayerRef,
    paneToolbarRef,
    fitVisibleTerminal,
    relayViewportFor,
    focusTerminalInput,
    focusTerminalInputRef,
    sendControl,
    scrollPage,
    preventShortcutFocus,
    preventPaneActionFocus,
    openPathInInspector,
    resolveTerminalFilePaths,
  };
}
