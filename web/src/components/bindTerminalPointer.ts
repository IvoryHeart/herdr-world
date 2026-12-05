import { TERMINAL_TOUCH_TAP_SLOP_PX } from "./terminalViewConstants";
import {
  shouldAvoidVirtualKeyboard,
  isEditableElement,
} from "./terminalViewState";
import { MAX_QUOTE_LENGTH, terminalAnnotationTitle } from "../annotations";
import { LAYOUT_CHANGE_EVENT } from "../layoutPreferences";
import { terminalLinkModifierMatches } from "../shortcutPreferences";
import { terminalMouseUsesSelection } from "../terminalEndpointPresentation";
import {
  terminalPointerShouldBlurInput,
  terminalTouchInputAction,
} from "../terminalFocus";
import { type TerminalTouchLink } from "../terminalLinkProvider";
import {
  terminalCellAt,
  terminalCellAtPoint,
  terminalWheelScroll,
} from "../terminalScroll";
import { TerminalSelectionDragGuard } from "../terminalSelectionGuard";
import {
  TerminalTouchSelection,
  terminalSelectedText,
} from "../terminalTouchSelection";
import type { bindTerminalInput } from "./bindTerminalInput";

export type TerminalPointerBindingScope = ReturnType<typeof bindTerminalInput>;

export function bindTerminalPointer(ctx: TerminalPointerBindingScope) {
  const {
    store,
    connectionClient,
    container,
    setReviewSelection,
    setFileLinkMenu,
    setTouchLink,
    touchLinkIntentRef,
    touchSelectionRef,
    attachedRef,
    attachingRef,
    desiredTerminalRef,
    detachOwnedTerminal,
    resizeSyncRef,
    attachWatchdogRef,
    composerModeRef,
    composerEditingRef,
    closeTerminalInput,
    isActivePaneRef,
    paneIdRef,
    pasteUploadedPathRef,
    inputActiveRef,
    setInputActive,
    touchLinkRef,
    setTouchHandles,
    focusTerminalInputRef,
    term,
    endpointPresentation,
    historySelection,
    cancelImeTextareaFallback,
    cancelCompositionSettle,
    cancelNativePasteFallback,
    cancelPasteTextareaClear,
    disposePasteOperations,
    applePlatform,
    onTerminalKeyDown,
    onTerminalKeyUp,
    onTerminalCompositionStart,
    onTerminalCompositionEnd,
    onTerminalBlur,
    onTerminalBeforeInput,
    onTerminalTextInput,
    onPaste,
    onTerminalDragOver,
    onTerminalDrop,
    onCopy,
    onClick,
    replayingSelection,
    terminalEffectDisposed,
    acceptsSelection,
    linkState,
    linkProvider,
    retireTouchLink,
    lateBound,
    replayingWheel,
    invalidateLinks,
    acceptsInput,
    acceptsEndpointInput,
    off,
    cancelRepaint,
    selectionChange,
    selectionResize,
    offClipboard,
    offClosed,
    unregisterConnectionDisposer,
    applyDensity,
    ro,
    resizeSync,
    imeFallback,
    imeCommitGuard,
    linkRender,
    disposedByConnectionLease,
    compositionRepair,
    inputData,
    writeParsed,
    clipboard,
  } = ctx;
  // xterm only disarms its document-level drag listeners on mouseup. When
  // the release is lost (released outside the window, or the browser drops
  // the mouseup after the mousedown target was re-rendered mid-gesture),
  // every later move keeps growing the selection without a button pressed.
  // Detect the lost release on the first button-less move and force it.
  const selectionDragGuard = new TerminalSelectionDragGuard();
  let deferredMove: MouseEvent | null = null;
  let deferredUp: MouseEvent | null = null;
  const replayMouse = (target: EventTarget, event: MouseEvent) => {
    // The reporting mode may have changed while parsing. Preserve the
    // original modifiers and add only xterm's local selection escape.
    const forceSelection = term.modes.mouseTrackingMode !== "none";
    target.dispatchEvent(
      new MouseEvent(event.type, {
        bubbles: true,
        cancelable: true,
        view: window,
        button: event.button,
        buttons: event.buttons,
        detail: event.detail,
        clientX: event.clientX,
        clientY: event.clientY,
        screenX: event.screenX,
        screenY: event.screenY,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey || (forceSelection && applePlatform),
        shiftKey: event.shiftKey || (forceSelection && !applePlatform),
      }),
    );
  };
  let reviewSelectionDrag = false;
  let lastPointerType = "";
  // WebKit lacks sourceCapabilities. Compatibility mouse events retain the
  // touch pointer type until a genuine mouse pointerdown replaces it.
  const isTouchMouse = (e: MouseEvent) => {
    const capabilities = (
      e as MouseEvent & { sourceCapabilities?: { firesTouchEvents: boolean } }
    ).sourceCapabilities;
    return capabilities?.firesTouchEvents ?? lastPointerType === "touch";
  };
  const onTerminalMouseDown = (e: MouseEvent) => {
    if (replayingSelection.current) return;
    if (touchSelection.active && !isTouchMouse(e)) touchSelection.reset();
    if (
      (lastPointerType !== "mouse" &&
        window.matchMedia("(pointer: coarse)").matches) ||
      isTouchMouse(e)
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!isTouchMouse(e)) closeTerminalInput();
      return;
    }
    // A physical mouse on a hybrid desktop retains normal xterm input.
    inputActiveRef.current = true;
    setInputActive(true);
    term.options.disableStdin =
      composerEditingRef.current || touchSelectionRef.current?.active === true;
    if (term.textarea)
      term.textarea.readOnly = term.options.disableStdin === true;
    if (
      !terminalMouseUsesSelection(
        endpointPresentation.mouseReporting,
        e,
        applePlatform,
      )
    )
      return;
    selectionDragGuard.mouseDown(e.button);
    if (e.button !== 0) return;
    reviewSelectionDrag = true;
    setReviewSelection(null);
    historySelection.reset();
    if (
      endpointPresentation.mouseReporting === undefined &&
      !endpointPresentation.writePending
    ) {
      endpointPresentation.selectionDrag = true;
      return;
    }
    const terminalId = desiredTerminalRef.current;
    deferredMove = deferredUp = null;
    if (
      !endpointPresentation.beginSelection(() => {
        if (
          terminalEffectDisposed.current ||
          !connectionClient.isCurrent() ||
          terminalId !== desiredTerminalRef.current ||
          !(e.target instanceof Node) ||
          !e.target.isConnected
        )
          return;
        replayingSelection.current = true;
        try {
          replayMouse(e.target, e);
          if (deferredMove) replayMouse(container.ownerDocument, deferredMove);
          if (deferredUp) replayMouse(container.ownerDocument, deferredUp);
        } finally {
          replayingSelection.current = false;
          deferredMove = deferredUp = null;
        }
      })
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };
  const onDeferredMouseMove = (e: MouseEvent) => {
    if (
      !endpointPresentation.selectionPending &&
      historySelection.move(
        e,
        endpointPresentation.selectionDrag && !(e.altKey && !applePlatform),
      )
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!endpointPresentation.selectionPending || deferredUp) return;
    if (e.buttons === 0) {
      // A lost release finalizes at the last held-button move, not this hover.
      deferredUp = new MouseEvent("mouseup", e);
      selectionDragGuard.mouseUp();
    } else {
      deferredMove = e;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const offerReviewSelection = (quote: string, x: number, y: number) => {
    const source = store
      .get()
      .panes.find((candidate) => candidate.pane_id === paneIdRef.current);
    if (source && quote.trim() && quote.length <= MAX_QUOTE_LENGTH) {
      setReviewSelection({
        x: Math.max(8, Math.min(x, window.innerWidth - 140)),
        y: Math.max(8, Math.min(y + 8, window.innerHeight - 48)),
        quote,
        title: terminalAnnotationTitle(source),
        paneId: source.pane_id,
        workspaceId: source.workspace_id,
        tabId: source.tab_id,
        terminalId: source.terminal_id,
        composing: false,
      });
    } else setReviewSelection(null);
  };
  let touchMoved = false;
  const touchSelection = new TerminalTouchSelection(term, {
    begin: (activate) => {
      // Even a long press on blank output must not open the keyboard.
      touchMoved = true;
      if (!acceptsSelection() || !isActivePaneRef.current) return;
      closeTerminalInput();
      historySelection.reset();
      if (endpointPresentation.beginSelection(activate)) activate();
    },
    selected: ({ row, col }) => {
      const intent = touchLinkIntentRef.current;
      const state = linkState();
      // Still this press: the selection is up and nothing withdrew it.
      const pressed = () =>
        touchSelection.active && intent === touchLinkIntentRef.current;
      // A link found in the row's text holds while that text is displayed;
      // one Herdr identified holds only for the frame it was found in.
      const sameFrame = () => !!state && state === linkState();
      let found: TerminalTouchLink | null = null;
      const current = () =>
        pressed() && (found?.displayed ? found.displayed() : sameFrame());
      // While it resolves, a frame leaves it be; the check below decides.
      const entry = { keep: () => (found ? current() : pressed()) };
      touchLinkRef.current = entry;
      void linkProvider.resolveTouch(row, col, pressed).then((target) => {
        found = target;
        if (target && current()) setTouchLink({ ...target, current });
        else if (touchLinkRef.current === entry) touchLinkRef.current = null;
      });
    },
    changed: () => {
      retireTouchLink();
      setTouchHandles(touchSelection.handles);
      if (!touchSelection.active) {
        setReviewSelection((current) => (current?.composing ? current : null));
        return;
      }
      term.options.disableStdin = true;
      if (term.textarea) term.textarea.readOnly = true;
      const handle = touchSelection.handles[0];
      offerReviewSelection(
        terminalSelectedText(term),
        handle?.x ?? 8,
        handle?.y ?? 8,
      );
    },
    release: () => endpointPresentation.cancelSelection(),
  });
  lateBound.touchSelection = touchSelection;
  touchSelectionRef.current = touchSelection;
  const onTouchSelectionEscape = (event: KeyboardEvent) => {
    if (
      event.key !== "Escape" ||
      !touchSelection.active ||
      (event.target instanceof Element &&
        event.target.closest(".annotation-composer-popover"))
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    touchSelection.reset();
    setReviewSelection(null);
  };
  document.addEventListener("keydown", onTouchSelectionEscape, true);
  const onDocumentMouseUp = (e: MouseEvent) => {
    if (historySelection.releasingNative) return;
    historySelection.finish();
    if (endpointPresentation.selectionPending) {
      if (deferredUp) return; // the first release froze this gesture
      deferredUp = e;
      selectionDragGuard.mouseUp();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const offerReview =
      reviewSelectionDrag && e.button === 0 && !terminalLinkModifierMatches(e);
    reviewSelectionDrag = false;
    selectionDragGuard.mouseUp();
    endpointPresentation.selectionDrag = false;
    queueMicrotask(() => {
      if (
        offerReview &&
        !terminalEffectDisposed.current &&
        connectionClient.isCurrent()
      ) {
        offerReviewSelection(
          historySelection.text ?? term.getSelection(),
          e.clientX,
          e.clientY,
        );
      }
      if (!terminalEffectDisposed.current) endpointPresentation.flush();
    });
  };
  const onNativeMouseDown = (e: MouseEvent) => {
    // A new physical gesture anywhere owns document listeners now. Cancel
    // this deferred replay before a sibling terminal can start an app drag.
    // Synthetic selection replay must not cancel another pane's intent.
    if (!e.isTrusted) return;
    const target = e.target instanceof Element ? e.target : null;
    if (
      !target?.closest(
        ".terminal-annotation-action, .terminal-touch-selection-actions, .terminal-selection-handle, .annotation-composer-popover",
      )
    )
      setReviewSelection(null);
    if (historySelection.active) {
      historySelection.finish();
      selectionDragGuard.reset();
      endpointPresentation.selectionDrag = false;
    }
    if (!endpointPresentation.selectionPending) return;
    deferredMove = deferredUp = null;
    selectionDragGuard.reset();
    endpointPresentation.cancelSelection();
  };
  const onSelectionBlur = () => {
    touchSelection.cancelPending();
    historySelection.finish();
    if (endpointPresentation.selectionPending) {
      deferredMove = deferredUp = null;
      selectionDragGuard.reset();
      endpointPresentation.cancelSelection();
      return;
    }
    if (
      endpointPresentation.mouseReporting === undefined ||
      !endpointPresentation.selectionDrag
    )
      return;
    // End xterm's document listeners too; merely resetting our guard would
    // leave a lost native release extending the selection on later moves.
    container.ownerDocument.dispatchEvent(
      new MouseEvent("mouseup", {
        bubbles: true,
        cancelable: true,
        view: window,
        button: 0,
        buttons: 0,
      }),
    );
  };
  lateBound.onSelectionBlur = onSelectionBlur;
  const onDocumentMouseMove = (e: MouseEvent) => {
    if (!selectionDragGuard.mouseMoveNeedsRelease(e.buttons)) return;
    container.ownerDocument.dispatchEvent(
      new MouseEvent("mouseup", {
        bubbles: true,
        cancelable: true,
        view: window,
        button: 0,
        buttons: 0,
        clientX: e.clientX,
        clientY: e.clientY,
        screenX: e.screenX,
        screenY: e.screenY,
      }),
    );
  };
  container.addEventListener("mousedown", onTerminalMouseDown, {
    capture: true,
  });
  window.addEventListener("blur", onSelectionBlur);
  document.addEventListener("mousedown", onNativeMouseDown, {
    capture: true,
  });
  document.addEventListener("mouseup", onDocumentMouseUp, { capture: true });
  document.addEventListener("mousemove", onDeferredMouseMove, {
    capture: true,
  });
  document.addEventListener("mousemove", onDocumentMouseMove);

  const onWheel = (e: WheelEvent) => {
    if (replayingWheel.current) return;
    invalidateLinks();
    setFileLinkMenu(null);
    touchSelection.cancelPending();
    if (touchSelection.active) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    const selectionScroll = terminalWheelScroll(
      e.deltaY,
      e.deltaMode,
      term.rows,
    );
    if (
      selectionScroll &&
      historySelection.wheel(selectionScroll.direction, selectionScroll.lines)
    ) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (endpointPresentation.mouseReporting !== undefined) {
      if (
        term.hasSelection() ||
        endpointPresentation.selectionDrag ||
        composerEditingRef.current
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      // Let xterm produce pane-local SGR coordinates and modifiers only on
      // endpoint streams. Legacy AttachScroll routing stays unchanged.
      if (
        endpointPresentation.mouseReporting &&
        term.modes.mouseTrackingMode !== "none"
      ) {
        if (acceptsInput()) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!acceptsEndpointInput()) return;
        // Let xterm encode only this wheel event without authorizing keyboard input.
        const disabled = term.options.disableStdin;
        replayingWheel.current = true;
        try {
          term.options.disableStdin = false;
          e.target?.dispatchEvent(new WheelEvent("wheel", e));
        } finally {
          term.options.disableStdin = disabled;
          replayingWheel.current = false;
        }
        return;
      }
    }
    const scroll = terminalWheelScroll(e.deltaY, e.deltaMode, term.rows);
    const terminalId = desiredTerminalRef.current;
    if (
      !scroll ||
      !terminalId ||
      store.terminalScrollReason(
        terminalId,
        endpointPresentation.mouseReporting,
      )
    )
      return;
    connectionClient
      .call("terminal.scroll", {
        terminal_id: terminalId,
        ...scroll,
        ...terminalCellAt(term, e),
      })
      .catch(() => {});
    e.preventDefault();
    e.stopPropagation();
  };
  container.addEventListener("wheel", onWheel, {
    capture: true,
    passive: false,
  });

  let touchStartX: number | null = null;
  let touchStartY: number | null = null;
  let touchLastY: number | null = null;
  let touchRemainder = 0;
  const onTouchStart = (e: TouchEvent) => {
    lastPointerType = "touch";
    if (e.touches.length !== 1) {
      retireTouchLink();
      touchMoved = true;
      touchSelection.cancelPending();
      if (!touchSelection.active) endpointPresentation.cancelSelection();
      return;
    }
    e.stopPropagation();
    const touch = e.touches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    touchLastY = touch.clientY;
    touchMoved = false;
    touchRemainder = 0;
    touchSelection.start({ x: touch.clientX, y: touch.clientY });
  };
  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length !== 1 || touchLastY === null) return;
    invalidateLinks();
    setFileLinkMenu(null);
    const touch = e.touches[0];
    touchSelection.move({ x: touch.clientX, y: touch.clientY });
    if (
      touchStartX !== null &&
      touchStartY !== null &&
      Math.hypot(touch.clientX - touchStartX, touch.clientY - touchStartY) >
        TERMINAL_TOUCH_TAP_SLOP_PX
    ) {
      touchMoved = true;
      if (!touchSelection.active) endpointPresentation.cancelSelection();
    }
    // Swiping output uses terminal.scroll independently of keyboard input.
    // Keep Composer's stdin/focus lock, but only selection blocks this gesture.
    if (
      endpointPresentation.mouseReporting !== undefined &&
      (term.hasSelection() || endpointPresentation.selectionDrag)
    ) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const deltaY = touchLastY - touch.clientY;
    touchLastY = touch.clientY;
    touchRemainder += deltaY;

    const lines = Math.trunc(touchRemainder / 24);
    if (lines !== 0) {
      touchRemainder -= lines * 24;
      const terminalId = desiredTerminalRef.current;
      if (
        terminalId &&
        !store.terminalScrollReason(
          terminalId,
          endpointPresentation.mouseReporting,
        )
      ) {
        connectionClient
          .call("terminal.scroll", {
            terminal_id: terminalId,
            direction: lines < 0 ? "up" : "down",
            lines: Math.min(term.rows, Math.abs(lines)),
            source: "wheel",
            ...terminalCellAtPoint(term, touch.clientX, touch.clientY),
          })
          .catch(() => {});
      }
    }

    e.preventDefault();
    e.stopPropagation();
  };
  const onTouchEnd = (e: TouchEvent) => {
    touchSelection.cancelPending();
    if (!touchSelection.active) endpointPresentation.cancelSelection();
    const inputAction = terminalTouchInputAction(
      touchStartX !== null && touchStartY !== null,
      touchMoved,
      composerModeRef.current === "direct",
      inputActiveRef.current,
      touchSelection.active,
    );
    touchStartX = null;
    touchStartY = null;
    touchLastY = null;
    touchMoved = false;
    touchRemainder = 0;
    // Cancel compatibility mouse events before xterm can focus or report them.
    e.preventDefault();
    e.stopImmediatePropagation();
    if (inputAction === "focus") focusTerminalInputRef.current();
    else if (inputAction === "dismiss") closeTerminalInput();
  };
  const onTouchCancel = () => {
    retireTouchLink();
    touchSelection.cancelPending();
    if (!touchSelection.active) endpointPresentation.cancelSelection();
    touchStartX = null;
    touchStartY = null;
    touchLastY = null;
    touchMoved = false;
    touchRemainder = 0;
  };
  const onDocumentPointerDown = (e: PointerEvent) => {
    if (e.pointerType) lastPointerType = e.pointerType;
    const targetInsideTerminal =
      e.target instanceof Node && container.contains(e.target);
    if (
      !targetInsideTerminal &&
      !(
        e.target instanceof Element &&
        e.target.closest(
          ".terminal-touch-selection-ui, .annotation-composer-popover",
        )
      )
    ) {
      touchSelection.cancelPending();
      if (touchSelection.active) {
        touchSelection.reset();
        setReviewSelection((current) => (current?.composing ? current : null));
      }
    }
    // Folding/dragging controls or panning their compact row must not
    // dismiss Direct input. A compact navigation click blurs in the row.
    if (
      e.target instanceof Element &&
      e.target.closest(
        ".mobile-controls-toggle, .app[data-mobile-controls-compact] .mobile-controls-stack",
      )
    )
      return;
    if (
      composerModeRef.current === "direct" &&
      e.target instanceof Element &&
      e.target.closest(
        ".terminal-composer, .terminal-mobile-keys, .terminal-mobile-side-shortcuts",
      )
    )
      return;
    if (
      !terminalPointerShouldBlurInput(
        shouldAvoidVirtualKeyboard(),
        isEditableElement(e.target),
        targetInsideTerminal,
      )
    )
      return;
    term.textarea?.blur();
  };
  const onTerminalFocus = () => {
    if (touchSelection.active) {
      term.blur();
      return;
    }
    if (!shouldAvoidVirtualKeyboard() || inputActiveRef.current) return;
    // Fine-mouse/physical-keyboard focus restoration also works in a narrow layout.
    if (
      lastPointerType === "mouse" ||
      (!window.matchMedia("(any-pointer: coarse)").matches &&
        lastPointerType !== "touch")
    ) {
      inputActiveRef.current = true;
      setInputActive(true);
      term.options.disableStdin =
        composerEditingRef.current ||
        touchSelectionRef.current?.active === true;
      if (term.textarea)
        term.textarea.readOnly = term.options.disableStdin === true;
    } else {
      term.blur();
    }
  };
  const blockMobileMouse = (e: MouseEvent) => {
    if (
      (lastPointerType === "mouse" ||
        !window.matchMedia("(pointer: coarse)").matches) &&
      !isTouchMouse(e)
    )
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  term.textarea?.addEventListener("focus", onTerminalFocus);
  for (const event of ["mouseup", "click", "dblclick", "contextmenu"] as const)
    container.addEventListener(event, blockMobileMouse, true);
  container.addEventListener("touchstart", onTouchStart, {
    capture: true,
    passive: true,
  });
  container.addEventListener("touchmove", onTouchMove, {
    capture: true,
    passive: false,
  });
  container.addEventListener("touchend", onTouchEnd, {
    capture: true,
    passive: false,
  });
  container.addEventListener("touchcancel", onTouchCancel, { capture: true });
  document.addEventListener("pointerdown", onDocumentPointerDown, {
    capture: true,
  });

  return () => {
    touchSelection.cancelPending();
    document.removeEventListener("keydown", onTouchSelectionEscape, true);
    touchSelectionRef.current = null;
    terminalEffectDisposed.current = true;
    term.textarea?.removeEventListener("focus", onTerminalFocus);
    for (const event of [
      "mouseup",
      "click",
      "dblclick",
      "contextmenu",
    ] as const)
      container.removeEventListener(event, blockMobileMouse, true);
    off();
    cancelRepaint();
    selectionChange.dispose();
    selectionResize.dispose();
    endpointPresentation.reset(true, true);
    offClipboard();
    offClosed();
    unregisterConnectionDisposer();
    window.removeEventListener(LAYOUT_CHANGE_EVENT, applyDensity);
    ro.disconnect();
    resizeSync.dispose();
    resizeSyncRef.current = null;
    attachWatchdogRef.current?.cancel();
    cancelImeTextareaFallback();
    cancelCompositionSettle();
    cancelNativePasteFallback();
    cancelPasteTextareaClear();
    disposePasteOperations();
    pasteUploadedPathRef.current = null;
    term.textarea?.removeEventListener("keydown", onTerminalKeyDown, {
      capture: true,
    });
    term.textarea?.removeEventListener("keyup", onTerminalKeyUp, {
      capture: true,
    });
    term.textarea?.removeEventListener(
      "compositionstart",
      onTerminalCompositionStart,
      { capture: true },
    );
    term.textarea?.removeEventListener(
      "compositionend",
      onTerminalCompositionEnd,
    );
    term.textarea?.removeEventListener("blur", onTerminalBlur, {
      capture: true,
    });
    term.textarea?.removeEventListener("input", onTerminalTextInput, {
      capture: true,
    });
    term.textarea?.removeEventListener("beforeinput", onTerminalBeforeInput, {
      capture: true,
    });
    container.removeEventListener("paste", onPaste);
    document.removeEventListener("paste", onPaste, { capture: true });
    container.removeEventListener("dragover", onTerminalDragOver, {
      capture: true,
    });
    container.removeEventListener("drop", onTerminalDrop, { capture: true });
    container.removeEventListener("copy", onCopy, { capture: true });
    container.removeEventListener("click", onClick);
    container.removeEventListener("mousedown", onTerminalMouseDown, {
      capture: true,
    });
    window.removeEventListener("blur", onSelectionBlur);
    document.removeEventListener("mousedown", onNativeMouseDown, {
      capture: true,
    });
    document.removeEventListener("mouseup", onDocumentMouseUp, {
      capture: true,
    });
    document.removeEventListener("mousemove", onDeferredMouseMove, {
      capture: true,
    });
    document.removeEventListener("mousemove", onDocumentMouseMove);
    container.removeEventListener("wheel", onWheel, { capture: true });
    container.removeEventListener("touchstart", onTouchStart, {
      capture: true,
    });
    container.removeEventListener("touchmove", onTouchMove, {
      capture: true,
    });
    container.removeEventListener("touchend", onTouchEnd, { capture: true });
    container.removeEventListener("touchcancel", onTouchCancel, {
      capture: true,
    });
    document.removeEventListener("pointerdown", onDocumentPointerDown, {
      capture: true,
    });
    imeFallback.dispose();
    imeCommitGuard.dispose();
    linkRender.dispose();
    linkProvider.dispose();
    const terminalId = attachedRef.current ?? desiredTerminalRef.current;
    if (
      terminalId &&
      !disposedByConnectionLease.current &&
      connectionClient.isCurrent()
    ) {
      detachOwnedTerminal(terminalId);
    }
    compositionRepair.dispose();
    inputData.dispose();
    writeParsed.dispose();
    clipboard.dispose();
    attachedRef.current = null;
    attachingRef.current = null;
    desiredTerminalRef.current = null;
  };
}
