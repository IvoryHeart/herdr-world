import { clock } from "../clock";
import { CLIPBOARD_READ_TIMEOUT_MS } from "./terminalViewConstants";
import {
  isApplePlatform,
  shouldAvoidVirtualKeyboard,
  isEditableElement,
  isSafariBrowser,
  trimCopiedLinePadding,
} from "./terminalViewState";
import {
  filesFromTerminalDrop,
  isNativeFileDrag,
  terminalUploadedPathsText,
} from "../terminalFileDrop";
import { uploadTerminalFile } from "../terminalImageUpload";
import {
  runTerminalInput,
  sendTerminalInput as sendBytes,
} from "../terminalInput";
import { getShortcutSnapshot, shortcutMatches } from "../shortcutPreferences";
import { copyTextFromUserGesture } from "../terminalClipboard";
import {
  beginTerminalComposerUpload,
  finishTerminalComposerUpload,
  retainTerminalComposerUploadPaths,
  terminalComposerSubmissionPending,
  terminalComposerDraftKey,
} from "../terminalComposer";
import { terminalMouseUsesSelection } from "../terminalEndpointPresentation";
import { uploadTerminalImage } from "../terminalImageUpload";
import {
  isTerminalImeCommittedInputType,
  terminalImeEventTime,
  terminalImeFallbackText,
  terminalImeTextareaDelta,
  terminalMobileTextareaEdit,
} from "../terminalIme";
import {
  terminalDisambiguatedKeySequence,
  terminalShortcutSequence,
} from "../terminalKeys";
import {
  createTerminalPasteRunner,
  isNativeTerminalPasteShortcut,
  type TerminalPasteTextareaSnapshot,
  terminalPasteInputText,
  terminalPasteRequest,
  terminalPasteUnavailableMessage,
} from "../terminalPaste";
import { terminalSelectedText } from "../terminalTouchSelection";
import {
  isWorkspacePathDrag,
  workspacePathFromDrag,
} from "../workspacePathDrag";
import { withTimeout } from "../withTimeout";
import type { bindTerminalOutput } from "./bindTerminalOutput";

export type TerminalInputBindingScope = ReturnType<typeof bindTerminalOutput>;

export function bindTerminalInput(ctx: TerminalInputBindingScope) {
  const {
    store,
    terminalIdentity,
    connectionClient,
    container,
    setUploadError,
    termRef,
    desiredTerminalRef,
    closeTerminalInput,
    isActivePaneRef,
    paneIdRef,
    scrollPage,
    inputSessionRef,
    pasteUploadedPathRef,
    setPasteLoading,
    preparePathInsertionRef,
    term,
    endpointPresentation,
    historySelection,
    lateBound,
    imeFallback,
    imeKeyEvent,
    imeTextareaFallback,
    imeCommitGuard,
    readTerminalTextareaSnapshot,
    acceptsEndpointInput,
    acceptsInput,
  } = ctx;
  let imeTextareaTimer: number | null = null;
  let terminalCompositionActive = false;
  let compositionSettleTimer: number | null = null;
  let compositionStartTextareaValue = "";
  let mobileTextareaBaseline: string | null = null;
  let nativePasteFallbackTimer: number | null = null;
  let pasteTextareaClearTimer: number | null = null;
  let pasteTextareaBeforeInput: TerminalPasteTextareaSnapshot | null = null;
  let pastePaneIdBeforeInput: string | null = null;
  let lastTerminalTextareaSnapshot = readTerminalTextareaSnapshot();
  const sendText = (text: string) => {
    if (!acceptsInput()) return;
    const terminalId = desiredTerminalRef.current;
    if (!terminalId) return;
    const bytes = new TextEncoder().encode(text);
    sendBytes(connectionClient, bytes, terminalId).catch(() => {});
  };
  const pasteText = async (
    text: string,
    destinationPaneId: string | null = paneIdRef.current ?? null,
    inputSession = inputSessionRef.current,
    fromDrop = false,
  ) => {
    if (
      !text ||
      !(fromDrop ? acceptsEndpointInput() : acceptsInput()) ||
      inputSession !== inputSessionRef.current ||
      destinationPaneId !== (paneIdRef.current ?? null)
    )
      return false;
    imeCommitGuard.beginIndependentInput();
    if (destinationPaneId) {
      const request = terminalPasteRequest(destinationPaneId, text);
      await runTerminalInput(connectionClient, () =>
        connectionClient.call(request.method, request.params),
      );
      return true;
    }
    const activeTerm = termRef.current;
    if (activeTerm) {
      activeTerm.paste(text);
      return true;
    }
    sendText(text);
    return true;
  };
  pasteUploadedPathRef.current = (text, destination) => {
    if (terminalCompositionActive)
      return Promise.reject(new Error("Terminal text composition is active"));
    return pasteText(text, destination, inputSessionRef.current, true);
  };
  const sendMissingImeText = (
    text: string,
    eventTime: number,
    observedAt: number,
  ) => {
    if (imeCommitGuard.consumeSuppressedDuplicate(text, observedAt)) return;
    const shouldSend = imeFallback.recordInput(text, eventTime, observedAt);
    if (!shouldSend) return;
    sendText(text);
  };
  const cancelImeTextareaFallback = () => {
    if (imeTextareaTimer !== null) {
      clock.clearTimeout(imeTextareaTimer);
      imeTextareaTimer = null;
    }
    imeTextareaFallback.cancel();
    imeCommitGuard.completeRecoveryCycle();
  };
  const cancelMobileTextareaReconciliation = () => {
    mobileTextareaBaseline = null;
  };
  const cancelCompositionSettle = () => {
    if (compositionSettleTimer === null) return;
    clock.clearTimeout(compositionSettleTimer);
    compositionSettleTimer = null;
  };
  const cancelNativePasteFallback = () => {
    if (nativePasteFallbackTimer === null) return;
    clock.clearTimeout(nativePasteFallbackTimer);
    nativePasteFallbackTimer = null;
  };
  const cancelPasteTextareaClear = () => {
    if (pasteTextareaClearTimer === null) return;
    clock.clearTimeout(pasteTextareaClearTimer);
    pasteTextareaClearTimer = null;
  };
  const { run: runPasteOperation, dispose: disposePasteOperations } =
    createTerminalPasteRunner(
      () => connectionClient.isCurrent(),
      setPasteLoading,
    );
  const uploadFilesAndInsert = async (
    files: File[],
    upload: (file: File) => Promise<string>,
    insert = preparePathInsertionRef.current(),
    uploadKey?: string,
  ) => {
    const destination = paneIdRef.current;
    if (!destination) return;
    const key =
      uploadKey ??
      terminalComposerDraftKey(
        terminalIdentity.connectionId,
        terminalIdentity.generation,
        destination,
      );
    if (
      terminalComposerSubmissionPending(key) ||
      !beginTerminalComposerUpload(key)
    )
      return;
    const paths: string[] = [];
    try {
      for (const file of files) paths.push(await upload(file));
      await insert(terminalUploadedPathsText(paths));
      paths.length = 0;
    } catch (error) {
      if (paths.length) {
        const retained = terminalUploadedPathsText(paths);
        retainTerminalComposerUploadPaths(key, retained);
        store.notify({
          kind: "error",
          message: "File upload incomplete",
          detail: `Successful paths retained in the original pane's Message draft: ${retained}`,
        });
      }
      throw error;
    } finally {
      finishTerminalComposerUpload(key);
    }
  };
  const pasteImage = async (
    blob: Blob,
    insert = preparePathInsertionRef.current(),
    uploadKey?: string,
  ) => {
    const file =
      blob instanceof File
        ? blob
        : new File([blob], "clipboard-image.png", {
            type: blob.type || "image/png",
          });
    await uploadFilesAndInsert(
      [file],
      (file) => uploadTerminalImage(connectionClient, file),
      insert,
      uploadKey,
    );
  };
  let clipboardPasteInFlight = false;
  const pasteFromBrowserClipboard = async () => {
    if (!acceptsInput() || clipboardPasteInFlight) return;
    const inputSession = inputSessionRef.current;
    clipboardPasteInFlight = true;
    const insertImage = preparePathInsertionRef.current();
    const uploadKey = terminalComposerDraftKey(
      terminalIdentity.connectionId,
      terminalIdentity.generation,
      paneIdRef.current ?? "",
    );
    const destinationPaneId = paneIdRef.current ?? null;
    try {
      await runPasteOperation(async () => {
        const clipboard = navigator.clipboard;
        if (!clipboard?.read && !clipboard?.readText) {
          throw new Error(terminalPasteUnavailableMessage(applePlatform));
        }
        if (clipboard.read) {
          const items = await withTimeout(
            clipboard.read(),
            CLIPBOARD_READ_TIMEOUT_MS,
            "Clipboard read timed out",
          );
          for (const item of items) {
            const imageType = item.types.find((type) =>
              type.startsWith("image/"),
            );
            if (imageType) {
              const blob = await withTimeout(
                item.getType(imageType),
                CLIPBOARD_READ_TIMEOUT_MS,
                "Clipboard image read timed out",
              );
              await pasteImage(blob, insertImage, uploadKey);
              return;
            }
          }
          for (const item of items) {
            if (item.types.includes("text/plain")) {
              const blob = await withTimeout(
                item.getType("text/plain"),
                CLIPBOARD_READ_TIMEOUT_MS,
                "Clipboard text read timed out",
              );
              const text = await withTimeout(
                blob.text(),
                CLIPBOARD_READ_TIMEOUT_MS,
                "Clipboard text read timed out",
              );
              await pasteText(text, destinationPaneId, inputSession);
              return;
            }
          }
          return;
        }
        const text = await withTimeout(
          clipboard.readText(),
          CLIPBOARD_READ_TIMEOUT_MS,
          "Clipboard text read timed out",
        );
        await pasteText(text, destinationPaneId, inputSession);
      });
    } finally {
      clipboardPasteInFlight = false;
    }
  };
  const applePlatform = isApplePlatform();
  const appleTouchPlatform = applePlatform && navigator.maxTouchPoints > 0;
  const mobileTextareaReconciliation =
    !applePlatform && shouldAvoidVirtualKeyboard();
  const shouldRecoverCommittedImeInput = (input: InputEvent) =>
    applePlatform &&
    !terminalCompositionActive &&
    isTerminalImeCommittedInputType(input.inputType);

  term.attachCustomKeyEventHandler((e) => {
    if (!acceptsInput()) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }
    // xterm's capture listener runs before our textarea keydown listener.
    // Its custom handler is the boundary before any synchronous onData.
    if (e.type === "keydown") {
      imeCommitGuard.beginIndependentInput();
      if (applePlatform) imeKeyEvent.begin();
      if (
        mobileTextareaReconciliation &&
        e.keyCode === 229 &&
        !terminalCompositionActive
      ) {
        imeKeyEvent.begin();
        const snapshot = readTerminalTextareaSnapshot();
        mobileTextareaBaseline ??= snapshot.value;
        lastTerminalTextareaSnapshot = snapshot;
        // Own this Android-style mutation instead of allowing xterm's
        // keyCode-229 timer to resend the complete helper textarea.
        return false;
      }
      cancelMobileTextareaReconciliation();
    }
    if (e.type === "keydown" && e.keyCode !== 229) {
      imeTextareaFallback.cancelPending();
    }
    const sequence = terminalShortcutSequence(
      e,
      getShortcutSnapshot().preset.bindings,
    );
    if (sequence) {
      e.preventDefault();
      e.stopPropagation();
      sendText(sequence);
      return false;
    }
    if (e.type === "keydown" && shortcutMatches(e, "terminal.copy")) {
      // Keep native copy on the terminal textarea so Safari's IME focus is
      // not interrupted by the clipboard fallback's temporary readonly input.
      const nativeCopy =
        !e.altKey &&
        !e.shiftKey &&
        (e.key.toLowerCase() === "c" || e.code === "KeyC") &&
        (applePlatform ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);
      if (nativeCopy) return false;
      e.preventDefault();
      e.stopPropagation();
      const text = trimCopiedLinePadding(
        historySelection.text ?? term.getSelection(),
      );
      if (text) {
        void copyTextFromUserGesture(text).catch((error) => {
          setUploadError(`Copy failed: ${(error as Error).message}`);
        });
      }
      return false;
    }
    if (e.type === "keydown" && shortcutMatches(e, "terminal.paste")) {
      // Preserve async image reads for Ctrl+Shift+V on secure origins; its
      // native plain-text fallback works when HTTP LAN clipboard reads do not.
      if (
        isNativeTerminalPasteShortcut(e, applePlatform) &&
        (!e.shiftKey ||
          (!navigator.clipboard?.read && !navigator.clipboard?.readText))
      )
        return false;
      e.preventDefault();
      e.stopPropagation();
      pasteFromBrowserClipboard().catch((err) => {
        setUploadError(`Paste failed: ${(err as Error).message}`);
      });
      return false;
    }
    if (e.type === "keydown") {
      for (const [id, direction, amount] of [
        ["terminal.pageUp", "up", "full"],
        ["terminal.pageDown", "down", "full"],
        ["terminal.halfPageUp", "up", "half"],
        ["terminal.halfPageDown", "down", "half"],
      ] as const) {
        if (!shortcutMatches(e, id)) continue;
        e.preventDefault();
        e.stopPropagation();
        scrollPage(direction, amount);
        return false;
      }
    }

    // User-configured terminal actions above take precedence over raw keys.
    // Legacy/shared attachments forward raw PTY bytes and cannot decode
    // this private frontend-to-endpoint disambiguation contract.
    const disambiguatedSequence =
      endpointPresentation.mouseReporting !== undefined
        ? terminalDisambiguatedKeySequence(e, applePlatform)
        : null;
    if (disambiguatedSequence) {
      e.preventDefault();
      e.stopPropagation();
      sendText(disambiguatedSequence);
      return false;
    }
    return true;
  });

  const flushTextareaImeFallback = (
    event: Event,
    final = false,
  ): "pending" | "unhandled" | "handled" => {
    const result = imeTextareaFallback.flush(term.textarea?.value ?? "", final);
    if (result.status === "handled" && result.text) {
      const observedAt = clock.monotonic();
      const eventAt = terminalImeEventTime(event, observedAt);
      sendMissingImeText(result.text, eventAt, observedAt);
    }
    if (result.status === "handled") {
      imeCommitGuard.completeRecoveryCycle();
    }
    return result.status;
  };
  const scheduleImeTextareaFinal = (event: Event) => {
    if (imeTextareaTimer !== null) clock.clearTimeout(imeTextareaTimer);
    imeTextareaTimer = clock.setTimeout(() => {
      imeTextareaTimer = null;
      flushTextareaImeFallback(event, true);
      imeTextareaFallback.complete();
      imeCommitGuard.completeRecoveryCycle();
    }, 0);
  };
  const onTerminalKeyDown = (event: KeyboardEvent) => {
    lastTerminalTextareaSnapshot = readTerminalTextareaSnapshot();
    if (!applePlatform || event.keyCode !== 229 || terminalCompositionActive) {
      return;
    }
    // Do not trust event.isComposing here. Third-party iOS keyboards can set
    // it without dispatching a real composition lifecycle.
    imeTextareaFallback.begin(lastTerminalTextareaSnapshot.value);
  };
  const onTerminalKeyUp = (event: KeyboardEvent) => {
    imeKeyEvent.end();
    if (!applePlatform || !imeTextareaFallback.hasPending()) return;

    // A keydown reported as 229 can have a keyup reported as 0 or as the
    // concrete key code. Flush the pending cycle regardless of keyup code.
    // If the value is not visible yet, keep it for one final task, matching
    // xterm's upstream fallback.
    flushTextareaImeFallback(event);
    scheduleImeTextareaFinal(event);
  };
  const onTerminalCompositionStart = () => {
    imeCommitGuard.beginIndependentInput();
    imeKeyEvent.end();
    cancelCompositionSettle();
    terminalCompositionActive = true;
    cancelNativePasteFallback();
    cancelPasteTextareaClear();
    pasteTextareaBeforeInput = null;
    pastePaneIdBeforeInput = null;
    lastTerminalTextareaSnapshot = readTerminalTextareaSnapshot();
    compositionStartTextareaValue = lastTerminalTextareaSnapshot.value;
    cancelMobileTextareaReconciliation();
    cancelImeTextareaFallback();
  };
  const onTerminalCompositionEnd = () => {
    lastTerminalTextareaSnapshot = readTerminalTextareaSnapshot();
    // Only arm the guard when the composition actually committed text. A
    // canceled composition leaves no delta, so a stray emission right
    // after Escape can never be captured as a commit.
    imeCommitGuard.endComposition(
      clock.monotonic(),
      terminalImeTextareaDelta(
        compositionStartTextareaValue,
        lastTerminalTextareaSnapshot.value,
      ),
    );
    cancelImeTextareaFallback();
    cancelCompositionSettle();
    // This listener runs after xterm's compositionend listener. Keep fallback
    // disabled until xterm's queued composition finalization has completed.
    compositionSettleTimer = clock.setTimeout(() => {
      compositionSettleTimer = null;
      terminalCompositionActive = false;
    }, 0);
  };
  const onTerminalBlur = () => {
    // Desktop window blur retains activeElement for native focus restoration.
    // Explicitly blurring it would discard that target when switching apps.
    closeTerminalInput(shouldAvoidVirtualKeyboard());
    imeCommitGuard.beginIndependentInput();
    imeKeyEvent.end();
    cancelCompositionSettle();
    terminalCompositionActive = false;
    cancelNativePasteFallback();
    cancelPasteTextareaClear();
    pasteTextareaBeforeInput = null;
    pastePaneIdBeforeInput = null;
    lastTerminalTextareaSnapshot = readTerminalTextareaSnapshot();
    cancelMobileTextareaReconciliation();
    cancelImeTextareaFallback();
  };
  const onTerminalBeforeInput = (e: Event) => {
    if (!acceptsInput()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    // A new native mutation cannot recover the preceding input's duplicate.
    // Do not disarm commit capture: OS replay can also have beforeinput.
    imeCommitGuard.completeRecoveryCycle();
    const input = e as InputEvent;
    if (input.inputType === "insertFromPaste" && !input.isComposing) {
      imeCommitGuard.beginIndependentInput();
      if (!pasteTextareaBeforeInput) {
        pasteTextareaBeforeInput = readTerminalTextareaSnapshot();
        pastePaneIdBeforeInput = paneIdRef.current ?? null;
      }
      return;
    }
    if (shouldRecoverCommittedImeInput(input)) {
      // Some third-party keyboards emit beforeinput/input without a preceding
      // keydown, or emit input before keydown 229. Capture the pre-mutation
      // value here so the input/keyup path can recover arbitrary committed
      // text rather than punctuation only.
      imeTextareaFallback.begin(readTerminalTextareaSnapshot().value);
      scheduleImeTextareaFinal(input);
      return;
    }

    const fallbackText = terminalCompositionActive
      ? null
      : terminalImeFallbackText(input);
    if (!fallbackText || !input.cancelable) return;
    const observedAt = clock.monotonic();
    const eventAt = terminalImeEventTime(input, observedAt);

    // xterm reads IME textarea mutations from a timer. Sending the committed
    // punctuation before that mutation keeps rapid input ordered and avoids
    // relying on the bridge round trip before the next key is processed.
    input.preventDefault();
    input.stopPropagation();
    cancelMobileTextareaReconciliation();
    sendMissingImeText(fallbackText, eventAt, observedAt);
  };
  const handleTerminalTextInput = (e: Event) => {
    const input = e as InputEvent;
    const xtermHandledCurrentInput = imeKeyEvent.consumeInput(input);
    const textareaSnapshot = readTerminalTextareaSnapshot();
    const textareaBeforeInput = lastTerminalTextareaSnapshot;
    const hadPasteSnapshot = pasteTextareaBeforeInput !== null;
    const beforePaste = pasteTextareaBeforeInput ?? textareaBeforeInput;
    const destinationPaneId = hadPasteSnapshot
      ? pastePaneIdBeforeInput
      : (paneIdRef.current ?? null);
    const pastedText = terminalPasteInputText(
      input,
      beforePaste,
      textareaSnapshot.value,
    );
    if (pastedText !== null) {
      cancelNativePasteFallback();
      cancelPasteTextareaClear();
      cancelImeTextareaFallback();
      pasteTextareaBeforeInput = null;
      pastePaneIdBeforeInput = null;
      cancelMobileTextareaReconciliation();
      const textarea = term.textarea;
      if (textarea) {
        // Restore xterm's keydown baseline until its queued 229 timer runs.
        // Clearing immediately makes xterm emit a spurious DEL.
        textarea.value = beforePaste.value;
        textarea.setSelectionRange(
          beforePaste.selectionStart,
          beforePaste.selectionEnd,
        );
        lastTerminalTextareaSnapshot = beforePaste;
        pasteTextareaClearTimer = clock.setTimeout(() => {
          pasteTextareaClearTimer = null;
          if (
            term.textarea === textarea &&
            textarea.value === beforePaste.value
          ) {
            textarea.value = "";
            lastTerminalTextareaSnapshot = {
              value: "",
              selectionStart: 0,
              selectionEnd: 0,
            };
          }
        }, 0);
      }
      input.stopPropagation();
      void runPasteOperation(() =>
        pasteText(pastedText, destinationPaneId),
      ).catch((error) => {
        setUploadError(`Text paste failed: ${(error as Error).message}`);
      });
      return;
    }

    lastTerminalTextareaSnapshot = textareaSnapshot;
    if (input.inputType === "insertFromPaste") {
      cancelMobileTextareaReconciliation();
      input.stopPropagation();
      if (nativePasteFallbackTimer === null) {
        pasteTextareaBeforeInput = null;
        pastePaneIdBeforeInput = null;
      }
      return;
    }
    cancelNativePasteFallback();
    cancelPasteTextareaClear();
    pasteTextareaBeforeInput = null;
    pastePaneIdBeforeInput = null;

    if (
      mobileTextareaReconciliation &&
      mobileTextareaBaseline !== null &&
      !terminalCompositionActive
    ) {
      const before = mobileTextareaBaseline;
      cancelMobileTextareaReconciliation();
      // A non-composed InputEvent can make xterm emit input.data before this
      // listener runs. Reconcile from that already-sent state so the same
      // characters are not submitted twice.
      const sentState =
        xtermHandledCurrentInput && input.data ? before + input.data : before;
      const edit = terminalMobileTextareaEdit(
        sentState,
        textareaSnapshot.value,
      );
      if (edit) sendText(edit);
      input.stopImmediatePropagation();
      return;
    }

    if (xtermHandledCurrentInput) {
      // Safari still mutates the helper textarea after xterm handles some
      // printable keys in keypress. Do not replay that same committed text.
      imeTextareaFallback.cancelPending();
      return;
    }

    if (shouldRecoverCommittedImeInput(input)) {
      // beforeinput is not guaranteed on every WebKit keyboard. The previous
      // observed textarea value is the best safe append-only baseline when it
      // is absent; begin() preserves an earlier keydown/beforeinput baseline.
      imeTextareaFallback.begin(textareaBeforeInput.value);
      const flushStatus = flushTextareaImeFallback(input);
      scheduleImeTextareaFinal(input);
      if (flushStatus === "handled") return;
    }

    const fallbackText = terminalCompositionActive
      ? null
      : terminalImeFallbackText(input);
    if (!fallbackText) return;
    const observedAt = clock.monotonic();
    const eventAt = terminalImeEventTime(input, observedAt);
    sendMissingImeText(fallbackText, eventAt, observedAt);
  };
  const onTerminalTextInput = (e: Event) => {
    if (!acceptsInput()) {
      e.stopImmediatePropagation();
      return;
    }
    try {
      handleTerminalTextInput(e);
    } finally {
      // Without beforeinput, xterm has already emitted before this listener.
      // Keep its tombstone through recovery, but never into the next input.
      if (!imeTextareaFallback.hasPending()) {
        imeCommitGuard.completeRecoveryCycle();
      }
    }
  };
  term.textarea?.addEventListener("keydown", onTerminalKeyDown, {
    capture: true,
  });
  term.textarea?.addEventListener("keyup", onTerminalKeyUp, {
    capture: true,
  });
  term.textarea?.addEventListener(
    "compositionstart",
    onTerminalCompositionStart,
    { capture: true },
  );
  term.textarea?.addEventListener("compositionend", onTerminalCompositionEnd);
  term.textarea?.addEventListener("blur", onTerminalBlur, {
    capture: true,
  });
  term.textarea?.addEventListener("beforeinput", onTerminalBeforeInput, {
    capture: true,
  });
  term.textarea?.addEventListener("input", onTerminalTextInput, {
    capture: true,
  });

  const onPaste = async (e: ClipboardEvent) => {
    if (!acceptsInput()) {
      if (container.contains(e.target as Node | null)) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    const items = Array.from(e.clipboardData?.items ?? []);
    const files = items
      .filter((it) => it.kind === "file")
      .map((it) => it.getAsFile())
      .filter((file): file is File => file !== null);
    const img = files.length > 0;
    const text = img ? "" : (e.clipboardData?.getData("text/plain") ?? "");
    const active = document.activeElement;
    const target = e.target;
    const isTerminalPaste =
      target === document ||
      container.contains(target as Node | null) ||
      (active ? container.contains(active) : false);
    if (!isTerminalPaste && isEditableElement(target)) return;
    imeCommitGuard.beginIndependentInput();
    const destinationPaneId = paneIdRef.current ?? null;
    if (!img && appleTouchPlatform && isTerminalPaste) {
      cancelImeTextareaFallback();
      cancelNativePasteFallback();
      cancelPasteTextareaClear();
      const beforePaste = readTerminalTextareaSnapshot();
      pasteTextareaBeforeInput = beforePaste;
      pastePaneIdBeforeInput = destinationPaneId;
      lastTerminalTextareaSnapshot = beforePaste;

      // Keep WebKit's native insertion so insertFromPaste can expose the full
      // text, but stop xterm's target listener from consuming truncated
      // ClipboardEvent data and clearing the textarea first.
      e.stopPropagation();
      if (text) {
        nativePasteFallbackTimer = clock.setTimeout(() => {
          nativePasteFallbackTimer = null;
          if (pasteTextareaBeforeInput !== beforePaste) return;
          pasteTextareaBeforeInput = null;
          pastePaneIdBeforeInput = null;
          void runPasteOperation(() =>
            pasteText(text, destinationPaneId),
          ).catch((error) => {
            setUploadError(`Text paste failed: ${(error as Error).message}`);
          });
        }, 0);
      }
      return;
    }
    if (!img && !text) return;
    cancelImeTextareaFallback();
    cancelNativePasteFallback();
    cancelPasteTextareaClear();
    pasteTextareaBeforeInput = null;
    pastePaneIdBeforeInput = null;
    e.preventDefault();
    e.stopPropagation();
    try {
      await runPasteOperation(async () => {
        await (img
          ? uploadFilesAndInsert(files, (file) =>
              file.type.startsWith("image/")
                ? uploadTerminalImage(connectionClient, file)
                : uploadTerminalFile(connectionClient, file),
            )
          : pasteText(text, destinationPaneId));
      });
    } catch (err) {
      setUploadError(
        `${img ? "Image upload" : "Text paste"} failed: ${(err as Error).message}`,
      );
    }
  };
  container.addEventListener("paste", onPaste);
  document.addEventListener("paste", onPaste, { capture: true });

  const onTerminalDragOver = (e: DragEvent) => {
    if (
      !e.dataTransfer ||
      (!isWorkspacePathDrag(e.dataTransfer) &&
        !isNativeFileDrag(e.dataTransfer))
    )
      return;
    if (!connectionClient.isCurrent() || !isActivePaneRef.current) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onTerminalDrop = (e: DragEvent) => {
    if (
      !e.dataTransfer ||
      (!isWorkspacePathDrag(e.dataTransfer) &&
        !isNativeFileDrag(e.dataTransfer))
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    if (!connectionClient.isCurrent() || !isActivePaneRef.current) return;
    const insert = preparePathInsertionRef.current();
    if (isWorkspacePathDrag(e.dataTransfer)) {
      const path = workspacePathFromDrag(e.dataTransfer);
      if (path) void insert(path);
      return;
    }
    const files = filesFromTerminalDrop(e.dataTransfer);
    if (files === "directory") {
      setUploadError("Drop files only; directories are not supported.");
      return;
    }
    if (!files?.length) return;
    void runPasteOperation(() =>
      uploadFilesAndInsert(
        files,
        (file) => uploadTerminalFile(connectionClient, file),
        insert,
      ),
    ).catch((err) => {
      setUploadError(`File upload failed: ${(err as Error).message}`);
    });
  };
  container.addEventListener("dragover", onTerminalDragOver, {
    capture: true,
  });
  container.addEventListener("drop", onTerminalDrop, { capture: true });

  const onCopy = (e: ClipboardEvent) => {
    if ((!term.hasSelection() && !historySelection.active) || !e.clipboardData)
      return;
    const selectedText =
      historySelection.text ??
      (lateBound.touchSelection.active
        ? terminalSelectedText(term)
        : term.getSelection());
    if (!selectedText) return;
    e.preventDefault();
    e.stopPropagation();
    e.clipboardData.setData("text/plain", trimCopiedLinePadding(selectedText));
  };
  container.addEventListener("copy", onCopy, { capture: true });

  const onClick = (e: MouseEvent) => {
    if (
      !terminalMouseUsesSelection(
        endpointPresentation.mouseReporting,
        e,
        applePlatform,
      )
    )
      return;
    if (!isSafariBrowser() || term.hasSelection()) return;
    term.clearSelection();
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
  container.addEventListener("click", onClick);

  return {
    ...ctx,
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
  };
}
