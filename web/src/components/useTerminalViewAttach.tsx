import { clock } from "../clock";
import { bindTerminalPointer } from "./bindTerminalPointer";
import { bindTerminalInput } from "./bindTerminalInput";
import { bindTerminalOutput } from "./bindTerminalOutput";
import { terminalDensity } from "./terminalViewState";
import {
  uploadTerminalFile,
  type UploadProgress,
} from "../terminalImageUpload";
import { focusTerminalEndpoint } from "../terminalInput";
import { useEffect, useLayoutEffect } from "react";
import { mobileTerminalShortcutExecution } from "../mobileTerminalShortcutAction";
import { type MobileTerminalShortcut } from "../mobileTerminalShortcuts";
import { activePaneIdForSnapshot } from "../paneJump";
import { sendTerminalComposerText } from "../terminalComposerSend";
import { uploadTerminalImage } from "../terminalImageUpload";
import { TERMINAL_NO_FRAME_MESSAGE } from "../terminalRecovery";
import {
  terminalAttachWatchdogMs,
  terminalEndpointViewportSize,
} from "../terminalResize";
import { logLatency } from "../latencyDebug";
import { applyTerminalTheme } from "../terminalThemes";
import type { useTerminalViewSession } from "./useTerminalViewSession";

export type TerminalViewAttachScope = ReturnType<typeof useTerminalViewSession>;

export function useTerminalViewAttach(ctx: TerminalViewAttachScope) {
  const {
    visible,
    terminalTheme,
    terminalFontFamily,
    terminalFontScale,
    mobileShortcuts,
    mobileSideShortcuts,
    store,
    s,
    terminalIdentity,
    attachRetry,
    setAttachRetry,
    connectionClient,
    creationDemand,
    container,
    setFileLinkMenu,
    setWorkspaceDirectory,
    linkRevisionRef,
    setTerminalLoading,
    setTerminalAttachError,
    touchSelectionRef,
    setMobileKeysOpen,
    composerShortcutsOpen,
    termRef,
    endpointPresentationRef,
    termInstance,
    terminalThemeRef,
    terminalFontFamilyRef,
    terminalFontScaleRef,
    historySelectionRef,
    attachedRef,
    attachingRef,
    desiredTerminalRef,
    ownedAttachmentRef,
    detachOwnedTerminal,
    renderedTerminalRef,
    resizeSyncRef,
    terminalAttachEpochRef,
    attachWatchdogRef,
    recoveryBudgetRef,
    attachTimeoutTerminalRef,
    pane,
    composerOpen,
    closeTerminalInput,
    paneIdRef,
    sizeRead,
    attachSize,
    focusTerminalSoon,
    fitVisibleTerminal,
    relayViewportFor,
    sendControl,
    scrollPage,
    openPathInInspector,
    resolveTerminalFilePaths,
  } = ctx;
  // Rebind transport work and input handlers to one captured client at a time.
  useEffect(() => {
    const term = termInstance;
    const endpointPresentation = endpointPresentationRef.current;
    const historySelection = historySelectionRef.current;
    // Renderer state can still hold the disposed predecessor for this commit.
    if (!term || term !== termRef.current) return;
    if (!container || !endpointPresentation || !historySelection) return;
    const bindScope0 = {
      ...ctx,
      term,
      endpointPresentation,
      historySelection,
      container,
    };
    const bindScope1 = bindTerminalOutput(bindScope0);
    const bindScope2 = bindTerminalInput(bindScope1);
    return bindTerminalPointer(bindScope2);
  }, [
    termInstance,
    attachSize,
    detachOwnedTerminal,
    closeTerminalInput,
    store,
    connectionClient,
    container,
    fitVisibleTerminal,
    focusTerminalSoon,
    openPathInInspector,
    relayViewportFor,
    resolveTerminalFilePaths,
    scrollPage,
    terminalIdentity,
  ]);

  // attach / re-attach when the rendered pane changes
  useEffect(() => {
    const term = termInstance;
    const paneTerminalId = pane?.terminal_id ?? null;
    if (
      desiredTerminalRef.current !== paneTerminalId ||
      s.status !== "connected"
    ) {
      endpointPresentationRef.current?.reset(
        true,
        desiredTerminalRef.current === paneTerminalId,
      );
    }
    if (terminalAttachEpochRef.current !== s.terminalAttachEpoch) {
      endpointPresentationRef.current?.reset(true, true);
      terminalAttachEpochRef.current = s.terminalAttachEpoch;
      attachedRef.current = null;
      attachingRef.current = null;
      recoveryBudgetRef.current.reset();
      attachTimeoutTerminalRef.current = null;
      attachWatchdogRef.current?.cancel();
    }
    if (!paneTerminalId) {
      desiredTerminalRef.current = null;
      attachWatchdogRef.current?.cancel();
      setTerminalLoading(false);
      setTerminalAttachError("");
      return;
    }
    desiredTerminalRef.current = paneTerminalId;
    if (s.status !== "connected" || !connectionClient.isCurrent()) {
      attachedRef.current = null;
      attachingRef.current = null;
      attachWatchdogRef.current?.cancel();
      setTerminalLoading(false);
      setTerminalAttachError("");
      return;
    }
    if (!term || term !== termRef.current) return;
    focusTerminalSoon();
    if (attachedRef.current === paneTerminalId) return;
    if (attachingRef.current === paneTerminalId) return;
    const terminalId = paneTerminalId;
    const staleTerminalIds = [attachedRef.current, attachingRef.current].filter(
      (id, index, ids): id is string =>
        !!id && id !== terminalId && ids.indexOf(id) === index,
    );
    for (const staleTerminalId of staleTerminalIds) {
      detachOwnedTerminal(staleTerminalId);
    }
    if (staleTerminalIds.length > 0) {
      attachedRef.current = null;
      attachingRef.current = null;
    }
    // An attach carries this viewport and resizes the terminal for every
    // other viewer. A hidden page can still reconnect (iOS resumes a Home
    // Screen app in the background, a backgrounded tab's socket drops), so
    // defer the attach until the page is shown; the visibility recovery below
    // retries the desired terminal when it is neither attached nor attaching.
    if (document.visibilityState === "hidden") return;
    const size = attachSize.resolve(terminalId, fitVisibleTerminal(), term);
    if (!size) return;
    const { cols, rows } = size;
    if (attachTimeoutTerminalRef.current !== terminalId) {
      attachTimeoutTerminalRef.current = terminalId;
      recoveryBudgetRef.current.reset();
    }
    attachingRef.current = terminalId;
    setTerminalLoading(true);
    setTerminalAttachError("");
    const attachAttempt = attachWatchdogRef.current!.begin();
    const relaySize = relayViewportFor({ cols, rows }, size.relayLayout);
    const surfaceSize = terminalEndpointViewportSize(
      { cols, rows },
      size.layout,
      paneIdRef.current,
    );
    // Keep the current buffer when re-attaching the same terminal (watchdog
    // retry, reconnect): the server repaints a full frame anyway, and keeping
    // the buffer avoids a blank flash plus losing local scrollback.
    if (renderedTerminalRef.current !== terminalId) {
      term.reset();
      renderedTerminalRef.current = terminalId;
    }
    resizeSyncRef.current?.markAttached({ cols, rows });
    const ownershipAttempt = store.beginTerminalAttachment(
      connectionClient,
      terminalId,
    );
    ownedAttachmentRef.current = { terminalId, attempt: ownershipAttempt };
    const attachStartedAt = clock.monotonic();
    connectionClient
      .call("terminal.attach", {
        terminal_id: terminalId,
        cols,
        rows,
        ...(surfaceSize
          ? { surface_cols: surfaceSize.cols, surface_rows: surfaceSize.rows }
          : {}),
        relay_active: relaySize !== null,
        ...(relaySize
          ? { relay_cols: relaySize.cols, relay_rows: relaySize.rows }
          : {}),
      })
      .then(
        (result) => {
          if (
            !connectionClient.isCurrent() ||
            !attachWatchdogRef.current?.isCurrent(attachAttempt)
          )
            return;
          if (desiredTerminalRef.current === terminalId)
            store.completeTerminalAttachment(
              connectionClient,
              terminalId,
              ownershipAttempt,
              result?.endpoint,
            );
          if (attachingRef.current === terminalId) attachingRef.current = null;
          if (desiredTerminalRef.current === terminalId) {
            attachedRef.current = terminalId;
            // Attaching a split focuses it in Herdr, even in the background.
            // Restore the current selection after each completed attach; use
            // current state so a late response cannot revive an old selection.
            const current = store.get();
            const selectedPaneId = activePaneIdForSnapshot(current);
            focusTerminalEndpoint(
              connectionClient,
              current.panes.find((p) => p.pane_id === selectedPaneId)
                ?.terminal_id,
            );
            focusTerminalSoon();
            // Resizes observed while the attach was in flight are dropped by
            // the sync's send guard; push the settled size now (deduped).
            const settledSize = fitVisibleTerminal();
            if (settledSize) resizeSyncRef.current?.sendNow(settledSize);
            const watchdogMs = terminalAttachWatchdogMs(
              clock.monotonic() - attachStartedAt,
            );
            attachWatchdogRef.current?.arm(attachAttempt, watchdogMs, () => {
              if (
                !connectionClient.isCurrent() ||
                desiredTerminalRef.current !== terminalId
              ) {
                return;
              }
              const recovery = recoveryBudgetRef.current.fail();
              logLatency("attach watchdog fired", {
                terminal: terminalId,
                watchdog_ms: watchdogMs,
                recovery,
              });
              attachedRef.current = null;
              attachingRef.current = null;
              detachOwnedTerminal(terminalId);
              if (recovery === "unavailable") {
                setTerminalLoading(false);
                setTerminalAttachError(TERMINAL_NO_FRAME_MESSAGE);
                return;
              }
              setAttachRetry((value) => value + 1);
            });
          }
        },
        (e) => {
          if (
            !connectionClient.isCurrent() ||
            !attachWatchdogRef.current?.isCurrent(attachAttempt)
          )
            return;
          attachWatchdogRef.current?.cancel(attachAttempt);
          if (attachingRef.current === terminalId) attachingRef.current = null;
          if (desiredTerminalRef.current === terminalId) {
            detachOwnedTerminal(terminalId);
            attachedRef.current = null;
            setTerminalLoading(false);
            setTerminalAttachError(e instanceof Error ? e.message : String(e));
          }
          console.error("[term] attach failed", e);
        },
      );
  }, [
    detachOwnedTerminal,
    container,
    store,
    fitVisibleTerminal,
    focusTerminalSoon,
    pane?.terminal_id,
    relayViewportFor,
    s.status,
    s.terminalAttachEpoch,
    attachRetry,
    creationDemand,
    connectionClient,
    termInstance,
    attachSize,
    sizeRead,
  ]);

  useEffect(() => {
    terminalFontScaleRef.current = terminalFontScale;
    if (!termInstance || termInstance !== termRef.current) return;
    // Font geometry invalidates hit targets, not the current input session.
    linkRevisionRef.current++;
    termInstance.refresh(0, termInstance.rows - 1);
    setFileLinkMenu(null);
    setWorkspaceDirectory(null);
    touchSelectionRef.current?.reset();
    termInstance.options = terminalDensity(terminalFontScale);
    const size = fitVisibleTerminal();
    if (size) resizeSyncRef.current?.sendNow(size);
  }, [terminalFontScale, termInstance, fitVisibleTerminal]);

  useEffect(() => {
    terminalFontFamilyRef.current = terminalFontFamily;
    if (!termInstance || termInstance !== termRef.current) return;
    termInstance.options.fontFamily = terminalFontFamily;
    const size = fitVisibleTerminal();
    if (size) resizeSyncRef.current?.sendNow(size);
  }, [terminalFontFamily, termInstance, fitVisibleTerminal]);

  useEffect(() => {
    terminalThemeRef.current = terminalTheme;
    if (termInstance && termInstance === termRef.current)
      applyTerminalTheme(termInstance, terminalTheme);
  }, [terminalTheme, termInstance]);

  // Mobile browsers freeze the page while hidden: the socket can die
  // silently, rendering pauses, and composited content may come back blank.
  // On return, force a repaint and re-arm a stuck attach so the terminal
  // recovers without a full-page reload. A dead socket is handled by the
  // store-level probe, which flips the status and re-arms the attach epoch.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const recoverTerminal = () => {
      if (document.visibilityState !== "visible") return;
      recoveryBudgetRef.current.reset();
      const term = termRef.current;
      if (term) {
        try {
          term.refresh(0, term.rows - 1);
        } catch {
          // The attach recovery below still applies.
        }
      }
      const desiredTerminalId = desiredTerminalRef.current;
      if (!desiredTerminalId) return;
      if (store.get().status !== "connected") return;
      // A live attach keeps streaming on its own; only a terminal that lost
      // its attach (watchdog give-up, failed attach) or whose attach was
      // deferred while hidden needs a nudge.
      if (
        attachedRef.current === desiredTerminalId ||
        attachingRef.current === desiredTerminalId
      )
        return;
      setAttachRetry((value) => value + 1);
    };
    const onVisibilityChange = recoverTerminal;
    const onForegroundEvent = recoverTerminal;
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onForegroundEvent);
    window.addEventListener("focus", onForegroundEvent);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onForegroundEvent);
      window.removeEventListener("focus", onForegroundEvent);
    };
  }, [store]);

  const submitTerminalComposer = (text: string, submit: boolean) => {
    const targetPaneId = paneIdRef.current ?? "";
    const agent = store
      .get()
      .panes.find((candidate) => candidate.pane_id === targetPaneId)?.agent;
    return sendTerminalComposerText(
      connectionClient,
      { paneId: targetPaneId, agent },
      text,
      submit,
    );
  };
  const uploadComposerImage = (file: File, onProgress?: UploadProgress) =>
    uploadTerminalImage(connectionClient, file, onProgress);
  const uploadComposerFile = (file: File, onProgress?: UploadProgress) =>
    uploadTerminalFile(connectionClient, file, onProgress);
  const notifyComposerError = (message: string) => {
    store.notify({
      kind: "error",
      message: "Terminal composer failed",
      detail: message,
    });
  };
  const mobileShortcutReason = (shortcut: MobileTerminalShortcut) => {
    const execution = mobileTerminalShortcutExecution(shortcut.action);
    if (execution?.type === "scroll" && pane?.terminal_id)
      return store.terminalScrollReason(pane.terminal_id);
    if (
      execution?.type === "input" &&
      endpointPresentationRef.current?.mouseReporting === undefined &&
      !mobileTerminalShortcutExecution(shortcut.action, false)
    )
      return "This key combination requires an endpoint terminal.";
    return null;
  };
  const runMobileShortcut = (shortcut: MobileTerminalShortcut) => {
    const execution = mobileTerminalShortcutExecution(
      shortcut.action,
      endpointPresentationRef.current?.mouseReporting !== undefined,
    );
    if (!execution) return;
    if (execution.type === "scroll") {
      scrollPage(execution.direction, execution.amount);
    } else {
      sendControl(execution.bytes);
    }
  };
  const hasMobileShortcuts = mobileShortcuts.some((row) =>
    row.some((shortcut) => shortcut !== null),
  );
  const hasMobileSideShortcuts = mobileSideShortcuts.some(
    (shortcut) => shortcut !== null,
  );
  const mobileShortcutColumns = Math.max(
    1,
    ...mobileShortcuts.map((row) => row.length),
  );
  const composerShortcutsVisible =
    composerOpen && visible && hasMobileShortcuts && composerShortcutsOpen;
  useLayoutEffect(() => {
    if (composerShortcutsVisible) setMobileKeysOpen(false);
  }, [composerShortcutsVisible]);
  return {
    ...ctx,
    submitTerminalComposer,
    uploadComposerImage,
    uploadComposerFile,
    notifyComposerError,
    mobileShortcutReason,
    runMobileShortcut,
    hasMobileShortcuts,
    hasMobileSideShortcuts,
    mobileShortcutColumns,
    composerShortcutsVisible,
  };
}
