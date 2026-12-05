import { clock } from "../clock";
import {
  SYSTEM_CLIPBOARD,
  TERMINAL_EVICTION_WINDOW_MS,
  TERMINAL_EVICTION_MAX_RETRIES,
} from "./terminalViewConstants";
import {
  b64toText,
  terminalDensity,
  shouldAvoidVirtualKeyboard,
} from "./terminalViewState";
import {
  focusTerminalEndpoint,
  sendTerminalInput as sendBytes,
} from "../terminalInput";
import { ClipboardAddon } from "@xterm/addon-clipboard";
import { installTerminalCompositionRepair } from "../terminalComposition";
import { LAYOUT_CHANGE_EVENT } from "../layoutPreferences";
import { terminalLinkModifierMatches } from "../shortcutPreferences";
import { bridge, type TerminalPush } from "../api";
import {
  createTerminalClipboardProvider,
  decodeTerminalClipboard,
} from "../terminalClipboard";
import {
  registerTerminalConnectionDisposer,
  terminalPushMatches,
} from "../terminalConnection";
import {
  TerminalImeCommitGuard,
  TerminalImeFallbackTracker,
  TerminalImeKeyEventTracker,
  TerminalImeTextareaFallbackTracker,
} from "../terminalIme";
import {
  registerTerminalLinkProvider,
  nextTerminalOscHover,
  type TerminalOscLinkHover,
  type TerminalResolvedLink,
} from "../terminalLinkProvider";
import { sanitizeTerminalHttpUrl, terminalFileUriPath } from "../terminalLinks";
import { type TerminalPasteTextareaSnapshot } from "../terminalPaste";
import { TerminalResizeSync } from "../terminalResize";
import { TerminalTouchSelection } from "../terminalTouchSelection";
import { terminalFileMenuState } from "./TerminalFileLinkMenu";
import type { useTerminalViewSession } from "./useTerminalViewSession";
import type { Terminal } from "@xterm/xterm";
import type { TerminalEndpointPresentation } from "../terminalEndpointPresentation";
import type { TerminalHistorySelection } from "../terminalHistorySelection";

export type TerminalOutputBindingScope = ReturnType<
  typeof useTerminalViewSession
> & {
  term: Terminal;
  endpointPresentation: TerminalEndpointPresentation;
  historySelection: TerminalHistorySelection;
  container: HTMLDivElement;
};

export function bindTerminalOutput(ctx: TerminalOutputBindingScope) {
  const {
    store,
    terminalIdentity,
    setAttachRetry,
    connectionClient,
    container,
    setReviewSelection,
    setFileLinkMenu,
    setTouchLink,
    touchLinkIntentRef,
    touchLinkRef,
    linkRevisionRef,
    linkReadyRef,
    setTerminalLoading,
    setTerminalAttachError,
    inputActiveRef,
    touchSelectionRef,
    endpointPresentationRef,
    terminalFontScaleRef,
    attachedRef,
    attachingRef,
    desiredTerminalRef,
    echoProbeRef,
    detachOwnedTerminal,
    attachEvictionsRef,
    resizeSyncRef,
    attachWatchdogRef,
    recoveryBudgetRef,
    composerEditingRef,
    closeTerminalInput,
    isActivePaneRef,
    previewWorkspaceIdRef,
    paneTerminalIdRef,
    setSizeRead,
    attachSize,
    focusTerminalSoon,
    fitVisibleTerminal,
    relayViewportFor,
    resolveTerminalFilePaths,
    term,
    endpointPresentation,
    historySelection,
  } = ctx;
  const terminalEffectDisposed = { current: false };
  const lateBound = {} as {
    touchSelection: TerminalTouchSelection;
    onSelectionBlur: () => void;
  };
  const retireTouchLink = () => {
    touchLinkIntentRef.current++;
    touchLinkRef.current = null;
    setTouchLink(null);
  };
  let latestLinkFrame: string | undefined;
  let latestEndpointText: string | undefined;
  let oscHover: TerminalOscLinkHover | null = null;
  let verifiedOscHover: TerminalOscLinkHover | null = null;
  let oscRefreshRange: TerminalOscLinkHover["range"] | null = null;
  const linkState = () => {
    const presentation = endpointPresentationRef.current;
    if (
      terminalEffectDisposed.current ||
      !connectionClient.isCurrent() ||
      !linkReadyRef.current ||
      !desiredTerminalRef.current ||
      presentation?.linkWritePending ||
      (!latestLinkFrame &&
        latestEndpointText !== undefined &&
        presentation?.displayedFrame?.text !== latestEndpointText) ||
      (latestLinkFrame &&
        presentation?.displayedFrame?.linkFrame !== latestLinkFrame)
    )
      return null;
    return `${linkRevisionRef.current}:${desiredTerminalRef.current}:${term.cols}:${term.rows}:${term.buffer.active.viewportY}`;
  };
  // Callers verify the link first: text links against the displayed row,
  // OSC 8 links against the hovered frame.
  const showFileLinkMenu = (path: string, event: MouseEvent, line?: number) => {
    const workspaceId = previewWorkspaceIdRef.current;
    if (workspaceId)
      setFileLinkMenu(terminalFileMenuState(path, workspaceId, event, line));
  };
  term.options.linkHandler = {
    // Opt in only to route local file URIs below; all other schemes stay inert.
    allowNonHttpProtocols: true,
    hover(_event, text, range) {
      oscHover = nextTerminalOscHover(
        verifiedOscHover,
        text,
        range,
        linkState(),
      );
      if (oscHover.ready) return;
      // Native hover can reuse an inactive line cache. A new range object
      // after a full refresh proves xterm actually reread the OSC8 target.
      if (!oscRefreshRange) {
        oscRefreshRange = range;
        queueMicrotask(() => {
          if (!terminalEffectDisposed.current) term.refresh(0, term.rows - 1);
        });
      }
    },
    leave() {
      oscHover = null;
    },
    activate(event, text) {
      event.preventDefault();
      if (
        !terminalLinkModifierMatches(event) ||
        !oscHover?.ready ||
        !oscHover.state ||
        oscHover.text !== text ||
        oscHover.state !== linkState()
      )
        return;
      const path = terminalFileUriPath(text);
      if (path) {
        term.clearSelection();
        showFileLinkMenu(path, event);
        return;
      }
      const url = sanitizeTerminalHttpUrl(text);
      if (url) {
        term.clearSelection();
        window.open(url, "_blank", "noopener,noreferrer");
      }
    },
  };
  const linkRender = term.onRender(({ start, end }) => {
    // Public onRender fires before xterm's active-link invalidation listener.
    queueMicrotask(() => {
      if (!oscHover) oscRefreshRange = null;
      if (
        !terminalEffectDisposed.current &&
        start === 0 &&
        end === term.rows - 1 &&
        oscHover &&
        oscRefreshRange &&
        oscHover.range !== oscRefreshRange &&
        oscHover.state === linkState()
      ) {
        oscHover.ready = true;
        verifiedOscHover = oscHover;
        oscRefreshRange = null;
      }
    });
  });
  const invalidateLinks = (redraw = true, frame = false) => {
    linkRevisionRef.current++;
    // A new frame keeps a touch link (or one being resolved) that is still
    // what the screen shows: agents repaint their spinners several times a
    // second, which would otherwise withdraw Open link before it appears.
    // Input, resizes, scrolling and retirement always withdraw it.
    if (!frame || (touchLinkRef.current && !touchLinkRef.current.keep()))
      retireTouchLink();
    // Missing native link identity still retires every action token. An
    // identical self-contained surface needs no DOM repaint unless a visible
    // link decoration must be invalidated.
    if (redraw || oscHover !== null) term.refresh(0, term.rows - 1);
  };
  const clipboardProvider = createTerminalClipboardProvider({
    onWriteStart() {
      if (terminalEffectDisposed.current || !connectionClient.isCurrent())
        return;
      if (store.get().notice?.actionClipboardText !== undefined) {
        store.clearNotice();
      }
    },
    onWriteError(error, text) {
      if (terminalEffectDisposed.current || !connectionClient.isCurrent())
        return;
      store.notify({
        kind: "error",
        message: "Browser blocked terminal copy",
        detail: text
          ? `${error.message}. Use Copy to approve this clipboard write.`
          : error.message,
        ...(text ? { actionLabel: "Copy", actionClipboardText: text } : {}),
        autoDismissMs: 60_000,
      });
    },
  });
  const clipboard = new ClipboardAddon(undefined, clipboardProvider);
  term.loadAddon(clipboard);
  const compositionRepair = installTerminalCompositionRepair(term);
  const writeParsed = term.onWriteParsed(() => {
    if (touchLinkRef.current && !touchLinkRef.current.keep()) retireTouchLink();
  });
  const linkProvider = registerTerminalLinkProvider(
    term,
    showFileLinkMenu,
    resolveTerminalFilePaths,
    () => endpointPresentationRef.current?.displayedFrame != null,
    {
      state: linkState,
      resolve: async (row, col, touch) => {
        const terminalId = desiredTerminalRef.current;
        if (
          !latestLinkFrame ||
          !terminalId ||
          !linkState() ||
          (!touch &&
            !store
              .get()
              .endpointAvailability[terminalId]?.methods.includes(
                "pane.link.resolve",
              ))
        )
          return null;
        return connectionClient.call("terminal.link.resolve", {
          terminal_id: terminalId,
          frame: latestLinkFrame,
          row,
          col,
        }) as Promise<TerminalResolvedLink>;
      },
    },
  );

  const imeFallback = new TerminalImeFallbackTracker();
  const imeKeyEvent = new TerminalImeKeyEventTracker();
  const imeTextareaFallback = new TerminalImeTextareaFallbackTracker();
  const imeCommitGuard = new TerminalImeCommitGuard();
  const readTerminalTextareaSnapshot = (): TerminalPasteTextareaSnapshot => {
    const textarea = term.textarea;
    const value = textarea?.value ?? "";
    const selectionStart = textarea?.selectionStart ?? value.length;
    return {
      value,
      selectionStart,
      selectionEnd: textarea?.selectionEnd ?? selectionStart,
    };
  };
  const replayingSelection = { current: false };
  const replayingWheel = { current: false };
  const acceptsEndpointInput = () =>
    !terminalEffectDisposed.current &&
    connectionClient.isCurrent() &&
    !composerEditingRef.current &&
    !touchSelectionRef.current?.active &&
    desiredTerminalRef.current === paneTerminalIdRef.current &&
    store.get().status === "connected" &&
    !store.get().connectionPaused;
  // Selecting output (to copy it or open a link) sends nothing, so an open
  // Composer, as Town's reply line leaves it, does not prevent it.
  const acceptsSelection = () =>
    !terminalEffectDisposed.current &&
    connectionClient.isCurrent() &&
    desiredTerminalRef.current === paneTerminalIdRef.current &&
    store.get().status === "connected" &&
    !store.get().connectionPaused;
  const acceptsInput = () =>
    acceptsEndpointInput() &&
    isActivePaneRef.current &&
    (!shouldAvoidVirtualKeyboard() || inputActiveRef.current);
  const echoProbe = echoProbeRef.current;

  const inputData = term.onData((data) => {
    invalidateLinks();
    if (replayingWheel.current && acceptsEndpointInput()) {
      sendBytes(
        connectionClient,
        new TextEncoder().encode(data),
        desiredTerminalRef.current!,
      ).catch(() => {});
      return;
    }
    // Replaying a delayed local selection must never synthesize pane input.
    if (!acceptsInput() || replayingSelection.current) return;
    if (historySelection.active) {
      historySelection.reset();
      term.clearSelection();
      endpointPresentation.cancelSelection();
    }
    const unsuppressedData = imeTextareaFallback.recordXtermData(data);
    if (!unsuppressedData) return;
    const dataAt = clock.monotonic();
    if (!imeCommitGuard.filterXtermData(unsuppressedData, dataAt)) {
      return;
    }
    const shouldSend = imeFallback.recordXtermData(unsuppressedData, dataAt);
    if (!shouldSend) return;
    const terminalId = desiredTerminalRef.current;
    if (!terminalId) return;
    imeKeyEvent.recordXtermData(unsuppressedData);
    const bytes = new TextEncoder().encode(unsuppressedData);
    echoProbe?.sent(unsuppressedData);
    sendBytes(connectionClient, bytes, terminalId).catch(() => {});
  });

  const selectionChange = term.onSelectionChange(() => {
    if (
      !endpointPresentation.selectionDrag &&
      !endpointPresentation.writePending &&
      !term.hasSelection()
    )
      historySelection.reset();
    endpointPresentation.flush();
  });
  const selectionResize = term.onResize(() => {
    invalidateLinks();
    linkReadyRef.current = false;
    latestLinkFrame = undefined;
    setFileLinkMenu(null);
    lateBound.touchSelection.reset();
    setReviewSelection((current) => (current?.composing ? current : null));
    historySelection.reset();
    if (endpointPresentation.selectionDrag) lateBound.onSelectionBlur();
    term.clearSelection();
    endpointPresentation.cancelSelection();
  });
  let repaint: TerminalPush | null = null;
  let repaintTask: number | null = null;
  const cancelRepaint = () => {
    if (repaintTask !== null) clock.cancelAnimationFrame(repaintTask);
    repaintTask = null;
    repaint = null;
  };
  const presentFrame = (t: TerminalPush) => {
    // A mount owns exactly one connection generation. Drop frames from an
    // inactive connection or a prior terminal attach before touching xterm.
    if (
      !terminalPushMatches(
        terminalIdentity,
        connectionClient,
        desiredTerminalRef.current,
        t,
      )
    ) {
      return;
    }
    const text = b64toText(t.bytes);
    if (text === null) return;
    if (!t.link_frame || t.link_frame !== latestLinkFrame)
      invalidateLinks(endpointPresentation.displayedFrame?.text !== text, true);
    linkReadyRef.current = true;
    latestEndpointText =
      typeof t.mouse_reporting === "boolean" ? text : undefined;
    latestLinkFrame = t.link_frame;
    // An explicitly chosen path is a stable action target, even as a TUI repaints.
    attachWatchdogRef.current?.markFrame();
    recoveryBudgetRef.current.reset();
    setTerminalLoading(false);
    setTerminalAttachError("");
    if (typeof t.mouse_reporting === "boolean") {
      term.options.macOptionClickForcesSelection = true;
      endpointPresentation.update(
        text,
        t.mouse_reporting,
        {
          cols: t.width,
          rows: t.height,
        },
        t.history,
        t.link_frame,
      );
    } else {
      endpointPresentation.updateIncremental(text, () => {
        lateBound.touchSelection.reset();
        historySelection.reset();
        term.clearSelection();
        endpointPresentation.cancelSelection();
        setReviewSelection((current) => (current?.composing ? current : null));
        store.notify({
          kind: "info",
          message:
            "Selection display resumed: pending output reached the 1 MiB limit. Captured comments are preserved.",
        });
      });
    }
    focusTerminalSoon("output");
  };
  const off = bridge.onTerminal((frame) => {
    if (
      !terminalPushMatches(
        terminalIdentity,
        connectionClient,
        desiredTerminalRef.current,
        frame,
      )
    )
      return;
    attachWatchdogRef.current?.markFrame();
    if (typeof frame.mouse_reporting === "boolean") {
      // Native endpoint repaints replace the whole viewport. Keep one latest
      // repaint per mounted owner, rather than decoding every noisy burst.
      repaint = frame;
      if (repaintTask === null)
        repaintTask = clock.requestAnimationFrame(() => {
          const latest = repaint;
          repaint = null;
          repaintTask = null;
          if (latest) presentFrame(latest);
        });
    } else {
      // Legacy byte streams are ordered increments and cannot be dropped.
      const prior = repaint;
      cancelRepaint();
      if (prior) presentFrame(prior);
      presentFrame(frame);
    }
  });
  const offClipboard = bridge.onTerminalClipboard((clipboard) => {
    if (
      !terminalPushMatches(
        terminalIdentity,
        connectionClient,
        desiredTerminalRef.current,
        clipboard,
      )
    ) {
      return;
    }
    const text = decodeTerminalClipboard(clipboard.data);
    if (text !== null && connectionClient.isCurrent()) {
      clipboardProvider.writeText(SYSTEM_CLIPBOARD, text);
    }
  });
  const offClosed = bridge.onTerminalClosed((closed) => {
    if (
      !terminalPushMatches(
        terminalIdentity,
        connectionClient,
        desiredTerminalRef.current,
        closed,
      )
    ) {
      return;
    }
    invalidateLinks();
    linkReadyRef.current = false;
    setFileLinkMenu(null);
    cancelRepaint();
    detachOwnedTerminal(closed.terminal_id, false);
    // Herdr closes the direct attach when another client takes the
    // terminal over (or its stream dies). Re-attach, but bound takeover
    // wars between two clients so they cannot evict each other forever.
    lateBound.touchSelection.reset();
    endpointPresentation.reset();
    attachWatchdogRef.current?.cancel();
    attachedRef.current = null;
    attachingRef.current = null;
    if (closed.reason === "terminal_configuration_changed") {
      setAttachRetry((value) => value + 1);
      return;
    }
    const now = clock.now();
    attachEvictionsRef.current = attachEvictionsRef.current.filter(
      (at) => now - at < TERMINAL_EVICTION_WINDOW_MS,
    );
    attachEvictionsRef.current.push(now);
    if (attachEvictionsRef.current.length > TERMINAL_EVICTION_MAX_RETRIES) {
      attachWatchdogRef.current?.cancel();
      setTerminalLoading(false);
      setTerminalAttachError(
        typeof closed.reason === "string" &&
          closed.reason.includes("taken over")
          ? "Terminal stream was taken over by another Herdr World client"
          : "Terminal stream closed by the server",
      );
      return;
    }
    setAttachRetry((value) => value + 1);
  });
  const disposedByConnectionLease = { current: false };
  const unregisterConnectionDisposer = registerTerminalConnectionDisposer(
    terminalIdentity,
    (sendRemoteDetach) => {
      disposedByConnectionLease.current = true;
      invalidateLinks();
      linkReadyRef.current = false;
      setFileLinkMenu(null);
      const terminalId = attachedRef.current ?? desiredTerminalRef.current;
      if (terminalId) detachOwnedTerminal(terminalId, sendRemoteDetach);
    },
  );

  const resizeSync = new TerminalResizeSync((size) => {
    const terminalId = attachedRef.current;
    if (!terminalId) return false;
    const relaySize = relayViewportFor(size);
    connectionClient
      .call("terminal.resize", {
        terminal_id: terminalId,
        cols: size.cols,
        rows: size.rows,
        relay_active: relaySize !== null,
        ...(relaySize
          ? { relay_cols: relaySize.cols, relay_rows: relaySize.rows }
          : {}),
      })
      .catch(() => {
        if (
          connectionClient.isCurrent() &&
          attachedRef.current === terminalId
        ) {
          resizeSync.markFailed(size);
        }
      });
    return true;
  });
  resizeSyncRef.current = resizeSync;

  const applyDensity = () => {
    lateBound.touchSelection.reset();
    closeTerminalInput();
    term.options = terminalDensity(terminalFontScaleRef.current);
    const size = fitVisibleTerminal();
    if (size) resizeSync.sendNow(size);
  };
  window.addEventListener(LAYOUT_CHANGE_EVENT, applyDensity);

  let selectionBounds = container.getBoundingClientRect();
  const ro = new ResizeObserver(() => {
    const bounds = container.getBoundingClientRect();
    if (
      bounds.width !== selectionBounds.width ||
      bounds.height !== selectionBounds.height
    ) {
      lateBound.touchSelection.reset();
      setReviewSelection((current) => (current?.composing ? current : null));
    }
    selectionBounds = bounds;
    const size = fitVisibleTerminal();
    if (!size) return attachSize.hide();
    if (attachSize.shown()) return setSizeRead((value) => value + 1);
    if (!attachSize.fitted(size)) return resizeSync.schedule(size);
    // Shown after being hidden: claim the size (Herdr follows the last focus).
    resizeSync.sendNow(size);
    focusTerminalEndpoint(connectionClient, attachedRef.current ?? undefined);
  });
  ro.observe(container);

  return {
    ...ctx,
    terminalEffectDisposed,
    lateBound,
    retireTouchLink,
    linkState,
    linkRender,
    invalidateLinks,
    clipboard,
    compositionRepair,
    writeParsed,
    linkProvider,
    imeFallback,
    imeKeyEvent,
    imeTextareaFallback,
    imeCommitGuard,
    readTerminalTextareaSnapshot,
    replayingSelection,
    replayingWheel,
    acceptsEndpointInput,
    acceptsSelection,
    acceptsInput,
    inputData,
    selectionChange,
    selectionResize,
    cancelRepaint,
    off,
    offClipboard,
    offClosed,
    disposedByConnectionLease,
    unregisterConnectionDisposer,
    resizeSync,
    applyDensity,
    ro,
  };
}
