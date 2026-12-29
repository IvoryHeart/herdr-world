import { terminalScreenLines } from "./terminalViewState";
import { permissionPromptCurrent } from "../agentPrompt";
import { HerdrSetupCard } from "./HerdrSetupCard";
import {
  terminalComposerCloseWarning,
  terminalComposerDraftKey,
  terminalComposerDraftPaneIds,
  terminalComposerScopeGeneration,
} from "../terminalComposer";
import { TerminalPaneToolbar } from "./TerminalPaneToolbar";
import { AgentHistoryDrawer } from "./AgentHistoryDrawer";
import { setPaneView } from "../paneView";
import { rememberTerminalInputMode } from "../terminalInputMode";
import { PaneDragHandle } from "./PaneMoveMenu";
import { MobileMessageLabel, MobileTerminalIdentity } from "./MobileControls";
import { Grid2X2, SquareTerminal } from "lucide-react";
import { type CSSProperties } from "react";
import { createPortal, flushSync } from "react-dom";
import {
  createReviewAnnotation,
  type TerminalReviewAnnotation,
} from "../annotations";
import { isMobileLayout } from "../layoutPreferences";
import {
  WORKSPACE_ANNOTATION_REQUEST_EVENT,
  type WorkspaceAnnotationRequest,
} from "../workspaceResource";
import { AnnotationComposerPopover } from "./AnnotationComposerPopover";
import { directoryPreviewName } from "../filesystemPaths";
import { mobileTerminalShortcutOption } from "../mobileTerminalShortcuts";
import { copyTextFromUserGesture } from "../terminalClipboard";
import { terminalSelectedText } from "../terminalTouchSelection";
import { CreateWorkspaceDialog } from "./CreateWorkspaceDialog";
import { ConfirmDialog, MessageDialog } from "./ModalDialogs";
import { TerminalComposer } from "./TerminalComposer";
import {
  TerminalFileLinkMenu,
  terminalFileMenuState,
} from "./TerminalFileLinkMenu";
import type { useTerminalViewAttach } from "./useTerminalViewAttach";

export type TerminalViewLayoutScope = ReturnType<typeof useTerminalViewAttach>;

export function renderTerminalView(ctx: TerminalViewLayoutScope) {
  const {
    visible,
    mobileInputTarget,
    onActivateTerminalSurface,
    showMobileKeys,
    mobileShortcuts,
    mobileSideShortcuts,
    store,
    s,
    setAttachRetry,
    connectionClient,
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
    terminalAttachError,
    setTerminalAttachError,
    pasteLoading,
    terminalLoadingSpinner,
    inputActive,
    touchHandleOffsetRef,
    touchSelectionRef,
    touchHandles,
    mobileKeysOpen,
    setMobileKeysOpen,
    setComposerShortcutsOpen,
    closePaneRequested,
    setClosePaneRequested,
    containerRef,
    termRef,
    attachEvictionsRef,
    recoveryBudgetRef,
    pane,
    isActivePane,
    chatAvailable,
    chatShown,
    agentPrompt,
    agentActivity,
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
    isActivePaneRef,
    previewWorkspaceIdRef,
    preparePathInsertion,
    focusTerminalSoon,
    chatLayerRef,
    paneToolbarRef,
    focusTerminalInput,
    preventShortcutFocus,
    preventPaneActionFocus,
    openPathInInspector,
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
    connectionScopeKey,
    navigationLoadingSpinner,
  } = ctx;
  if (!pane) {
    return (
      <>
        <div className="terminal-empty">
          <HerdrSetupCard
            key={connectionScopeKey}
            enabled={
              !s.connectionPaused &&
              s.activeConnectionId === s.defaultConnectionId
            }
          >
            {s.error ? (
              <div className="terminal-empty-stack" role="alert">
                <span>{s.error}</span>
                <button type="button" onClick={() => void store.refresh()}>
                  Retry
                </button>
              </div>
            ) : s.navigationLoading ? (
              // Stay blank for the grace window rather than falling through to
              // the prompt below, which would read as "nothing is happening".
              navigationLoadingSpinner ? (
                <div
                  className="terminal-loading"
                  role="status"
                  aria-live="polite"
                >
                  <span className="terminal-loading-dot" />
                  <span>Loading terminal</span>
                </div>
              ) : null
            ) : (
              <span className="muted">
                Select a workspace or agent to open its terminal.
              </span>
            )}
          </HerdrSetupCard>
        </div>
        <MessageDialog
          open={!!uploadError}
          title="Upload Failed"
          message={uploadError}
          onClose={() => setUploadError("")}
        />
      </>
    );
  }

  const composerDraftKey = terminalComposerDraftKey(
    s.activeConnectionId,
    terminalComposerScopeGeneration(s),
    pane.pane_id,
  );
  const composerDraftWarning = terminalComposerCloseWarning(
    terminalComposerDraftPaneIds(
      s.activeConnectionId,
      terminalComposerScopeGeneration(s),
      [pane.pane_id],
    ).length,
  );

  const terminalComposer = (
    <TerminalComposer
      key={composerDraftKey}
      draftKey={composerDraftKey}
      paneId={pane.pane_id}
      workspaceId={pane.workspace_id}
      tabId={pane.tab_id}
      terminalId={pane.terminal_id}
      open={composerOpen}
      accessoriesVisible={visible}
      reserved={visible && touchHandles.length > 0}
      agent={pane.agent}
      mode={composerMode}
      onModeChange={(mode, remember) => {
        if (!connectionClient.isCurrent() || !isActivePaneRef.current) return;
        if (remember) rememberTerminalInputMode(mode);
        if (!composerOpen) pendingExplicitModeRef.current = mode;
        onActivateTerminalSurface?.();
        composerModeRef.current = mode;
        composerEditingRef.current = isMobileLayout() && mode === "composer";
        closeTerminalInput();
        setComposerMode(mode);
        setComposerOpen(true);
      }}
      onFocusDirect={focusTerminalInput}
      directDisabled={directDisabled}
      directInputActive={inputActive}
      shortcutRows={mobileShortcuts}
      onRunShortcut={runMobileShortcut}
      shortcutDisabledReason={mobileShortcutReason}
      onShortcutsVisibleChange={setComposerShortcutsOpen}
      onClose={() => setComposerOpen(false)}
      onSubmit={submitTerminalComposer}
      onPreparePathInsertion={() => preparePathInsertion(true)}
      onUploadImage={uploadComposerImage}
      onUploadFile={uploadComposerFile}
      onError={notifyComposerError}
    />
  );

  return (
    <>
      {fileLinkMenu
        ? createPortal(
            <TerminalFileLinkMenu
              state={fileLinkMenu}
              client={connectionClient}
              onClose={() => setFileLinkMenu(null)}
              onPreview={openPathInInspector}
              onWorkspace={setWorkspaceDirectory}
            />,
            document.body,
          )
        : null}
      <CreateWorkspaceDialog
        open={workspaceDirectory !== null}
        initialCwd={workspaceDirectory ?? ""}
        initialName={directoryPreviewName(workspaceDirectory ?? "")}
        onClose={() => setWorkspaceDirectory(null)}
      />
      {reviewSelection &&
      !reviewSelection.composing &&
      touchHandles.length === 0
        ? createPortal(
            <button
              type="button"
              className="terminal-annotation-action"
              style={{ left: reviewSelection.x, top: reviewSelection.y }}
              onMouseDown={(event) => event.preventDefault()}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setReviewSelection(null);
                  termRef.current?.focus();
                }
              }}
              onClick={() =>
                setReviewSelection((current) =>
                  current ? { ...current, composing: true } : null,
                )
              }
            >
              Add comment
            </button>,
            document.body,
          )
        : null}
      {touchHandles.length > 0 && !reviewSelection?.composing
        ? createPortal(
            <div className="terminal-touch-selection-ui">
              <div
                className="terminal-touch-selection-actions"
                style={{
                  top:
                    Math.max(...touchHandles.map((handle) => handle.y)) + 80 <
                    window.innerHeight
                      ? Math.max(...touchHandles.map((handle) => handle.y)) + 28
                      : Math.max(
                          8,
                          Math.min(...touchHandles.map((handle) => handle.y)) -
                            76,
                        ),
                }}
                role="group"
                aria-label="Selected terminal output"
              >
                <button
                  type="button"
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => {
                    const text = termRef.current
                      ? terminalSelectedText(termRef.current)
                      : "";
                    if (text)
                      void copyTextFromUserGesture(text).catch((error) =>
                        setUploadError(
                          `Copy failed: ${(error as Error).message}`,
                        ),
                      );
                  }}
                >
                  Copy
                </button>
                <button
                  type="button"
                  disabled={!reviewSelection}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => {
                    closeTerminalInput();
                    setReviewSelection((current) =>
                      current ? { ...current, composing: true } : null,
                    );
                  }}
                >
                  Add comment
                </button>
                <button
                  type="button"
                  onClick={() => {
                    touchSelectionRef.current?.reset();
                    setReviewSelection(null);
                  }}
                >
                  Done
                </button>
                {touchLink ? (
                  <button
                    type="button"
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                      if (!touchLink.current()) {
                        setTouchLink(null);
                        return;
                      }
                      if (touchLink.kind === "url") {
                        window.open(
                          touchLink.value,
                          "_blank",
                          "noopener,noreferrer",
                        );
                      } else {
                        const workspaceId = previewWorkspaceIdRef.current;
                        if (workspaceId)
                          setFileLinkMenu(
                            terminalFileMenuState(
                              touchLink.value,
                              workspaceId,
                              event,
                              touchLink.line,
                            ),
                          );
                      }
                      touchSelectionRef.current?.reset();
                    }}
                  >
                    {touchLink.kind === "url" ? "Open link" : "File actions"}
                  </button>
                ) : null}
              </div>
              {touchHandles.map((handle) => (
                <button
                  key={handle.index}
                  type="button"
                  className="terminal-selection-handle"
                  aria-label={handle.label}
                  style={{
                    left: Math.max(
                      22,
                      Math.min(handle.x, window.innerWidth - 22),
                    ),
                    top: Math.max(
                      22,
                      Math.min(handle.y, window.innerHeight - 22),
                    ),
                  }}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    if (!event.isPrimary) return;
                    touchLinkIntentRef.current++;
                    setTouchLink(null);
                    touchHandleOffsetRef.current = {
                      x: event.clientX - handle.x,
                      y: event.clientY - handle.cellY,
                    };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId))
                      touchSelectionRef.current?.drag(handle.index, {
                        x: event.clientX - touchHandleOffsetRef.current.x,
                        y: event.clientY - touchHandleOffsetRef.current.y,
                      });
                  }}
                  onPointerUp={(event) => {
                    event.preventDefault();
                    if (event.currentTarget.hasPointerCapture(event.pointerId))
                      event.currentTarget.releasePointerCapture(
                        event.pointerId,
                      );
                  }}
                  onKeyDown={(event) => {
                    const delta = {
                      ArrowLeft: -1,
                      ArrowRight: 1,
                      ArrowUp: -(termRef.current?.cols ?? 1),
                      ArrowDown: termRef.current?.cols ?? 1,
                    }[event.key];
                    if (delta) {
                      event.preventDefault();
                      touchSelectionRef.current?.nudge(handle.index, delta);
                    }
                  }}
                >
                  <svg aria-hidden="true" width="44" height="44">
                    <line
                      x1="22"
                      y1="22"
                      x2={
                        22 +
                        handle.x -
                        Math.max(22, Math.min(handle.x, window.innerWidth - 22))
                      }
                      y2={
                        22 +
                        handle.markerY -
                        Math.max(
                          22,
                          Math.min(handle.y, window.innerHeight - 22),
                        )
                      }
                    />
                  </svg>
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
      <AnnotationComposerPopover
        draft={reviewSelection?.composing ? reviewSelection : null}
        onClose={() => {
          touchSelectionRef.current?.reset();
          setReviewSelection(null);
        }}
        onSave={(comment) => {
          if (!reviewSelection || !connectionClient.isCurrent()) return;
          const source = store
            .get()
            .panes.find(
              (candidate) =>
                candidate.pane_id === reviewSelection.paneId &&
                candidate.workspace_id === reviewSelection.workspaceId &&
                candidate.tab_id === reviewSelection.tabId &&
                candidate.terminal_id === reviewSelection.terminalId,
            );
          if (!source) {
            setReviewSelection(null);
            return;
          }
          const annotation = createReviewAnnotation({
            source: "terminal",
            anchor: "quote",
            paneId: source.pane_id,
            title: reviewSelection.title,
            quote: reviewSelection.quote,
            comment,
          }) as TerminalReviewAnnotation;
          window.dispatchEvent(
            new CustomEvent<WorkspaceAnnotationRequest>(
              WORKSPACE_ANNOTATION_REQUEST_EVENT,
              {
                detail: {
                  connectionId: connectionClient.connectionId,
                  generation: connectionClient.generation,
                  runtimeGeneration:
                    connectionClient.serverRuntimeGeneration ?? undefined,
                  workspaceId: source.workspace_id,
                  annotation,
                },
              },
            ),
          );
          touchSelectionRef.current?.reset();
          setReviewSelection(null);
        }}
      />
      <div
        className="terminal-shell"
        data-pane-id={pane.pane_id}
        data-terminal-owner={connectionClient.connectionId}
        data-terminal-generation={
          connectionClient.serverRuntimeGeneration ??
          connectionClient.generation
        }
        data-workspace-id={pane.workspace_id}
        data-tab-id={pane.tab_id}
      >
        <PaneDragHandle
          paneId={pane.pane_id}
          layout={s.layout}
          onPointerDown={preventPaneActionFocus}
        />
        <div className={`terminal-main${chatShown ? " is-chat" : ""}`}>
          <div
            ref={containerRef}
            className="terminal-view"
            data-terminal-owner={connectionClient.connectionId}
            // Under a chat, the terminal must never take the keyboard: what
            // is typed would go to the agent unseen.
            inert={chatShown || undefined}
            tabIndex={-1}
            onFocus={(event) => {
              if (event.target === event.currentTarget) focusTerminalInput();
            }}
          />
          <MobileTerminalIdentity
            pane={pane}
            active={isActivePane}
            element={container}
          />
          {chatShown ? (
            <div className="terminal-chat-layer" ref={chatLayerRef}>
              <AgentHistoryDrawer
                pane={pane}
                open
                embedded
                paneChat={{
                  prompt: agentPrompt,
                  activity: agentActivity,
                  active: isActivePane,
                  onShowTerminal: () => {
                    setPaneView(s.activeConnectionId, pane.pane_id, "terminal");
                    focusTerminalSoon();
                  },
                  onKeys: (text) => {
                    if (
                      agentPrompt &&
                      !permissionPromptCurrent(
                        agentPrompt,
                        termRef.current
                          ? terminalScreenLines(termRef.current)
                          : [],
                      )
                    )
                      return;
                    void connectionClient
                      .call("pane.send_text", { pane_id: pane.pane_id, text })
                      .catch((error) =>
                        store.notify({
                          kind: "error",
                          message: "Terminal input failed",
                          detail: String(error),
                        }),
                      );
                  },
                  composerTarget:
                    isMobileLayout() && isActivePane ? mobileInputTarget : null,
                }}
                onOpenChange={() => {}}
              />
            </div>
          ) : null}

          {!isMobileLayout() &&
          touchHandles.length === 0 &&
          isActivePane &&
          !chatShown ? (
            <div
              className="terminal-mobile-input-actions"
              aria-label="Terminal input"
              data-reserved={touchHandles.length > 0 || undefined}
            >
              <button
                type="button"
                className="terminal-mobile-message"
                aria-label="Open terminal input"
                title="Open terminal input"
                aria-haspopup="dialog"
                aria-pressed={inputActive}
                disabled={
                  s.status !== "connected" ||
                  s.connectionPaused ||
                  !!terminalAttachError
                }
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  // On phones this is the Message bar beside a Direct button;
                  // elsewhere it opens the saved mode.
                  if (document.documentElement.dataset.layout === "mobile")
                    rememberTerminalInputMode("composer");
                  flushSync(() => setComposerOpen(true));
                  // The tap is the request to type: focus Composer's editor
                  // inside this gesture so mobile browsers raise the keyboard.
                  // Direct keeps its explicit handoff through the dock focus.
                  const composer = container
                    ?.closest(".terminal-shell")
                    ?.querySelector<HTMLElement>(".terminal-composer");
                  const target =
                    composer?.dataset.inputMode === "composer"
                      ? composer.querySelector<HTMLElement>(
                          ".terminal-composer-input",
                        )
                      : null;
                  (target ?? composer)?.focus({ preventScroll: true });
                }}
              >
                <MobileMessageLabel pane={pane} />
              </button>
              <button
                type="button"
                className="terminal-mobile-direct"
                aria-label="Type directly into the terminal"
                title="Type directly into the terminal"
                aria-pressed={inputActive}
                disabled={
                  directDisabled ||
                  s.status !== "connected" ||
                  s.connectionPaused ||
                  !!terminalAttachError
                }
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  rememberTerminalInputMode("direct");
                  flushSync(() => setComposerOpen(true));
                  // Composer's dock focus hands the keyboard to Direct input.
                  container
                    ?.closest(".terminal-shell")
                    ?.querySelector<HTMLElement>(".terminal-composer")
                    ?.focus({ preventScroll: true });
                }}
              >
                <SquareTerminal size={19} aria-hidden="true" />
              </button>
            </div>
          ) : null}
          {visible &&
          touchHandles.length === 0 &&
          showMobileKeys &&
          hasMobileSideShortcuts ? (
            <div
              className="terminal-mobile-side-shortcuts"
              aria-label="Terminal side shortcuts"
            >
              {mobileSideShortcuts.map((shortcut, slotIndex) => {
                if (!shortcut) {
                  return (
                    <span
                      className="terminal-mobile-side-shortcut-spacer"
                      aria-hidden="true"
                      key={`mobile-side-shortcut-${slotIndex}`}
                    />
                  );
                }
                const option = mobileTerminalShortcutOption(shortcut.action);
                return (
                  <button
                    type="button"
                    disabled={
                      directDisabled || !!mobileShortcutReason(shortcut)
                    }
                    title={
                      mobileShortcutReason(shortcut) ??
                      option?.label ??
                      shortcut.label
                    }
                    aria-label={`Run ${option?.label ?? shortcut.label}`}
                    onPointerDown={preventShortcutFocus}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => runMobileShortcut(shortcut)}
                    key={shortcut.id}
                  >
                    {shortcut.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
        {visible &&
        touchHandles.length === 0 &&
        !composerShortcutsVisible &&
        !chatShown &&
        showMobileKeys &&
        hasMobileShortcuts ? (
          <div
            className={`terminal-mobile-keys ${
              mobileKeysOpen ? "is-open" : ""
            }`}
            aria-label="Terminal shortcuts"
          >
            <button
              type="button"
              className="terminal-mobile-keys-toggle"
              aria-label={
                mobileKeysOpen
                  ? "Hide terminal shortcuts"
                  : "Show terminal shortcuts"
              }
              aria-expanded={mobileKeysOpen}
              onPointerDown={preventShortcutFocus}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setMobileKeysOpen((value) => !value)}
            >
              <Grid2X2 size={17} />
            </button>
            <div className="terminal-mobile-keys-panel">
              <div
                className="terminal-mobile-keys-grid"
                style={
                  {
                    "--mobile-shortcut-columns": mobileShortcutColumns,
                  } as CSSProperties
                }
              >
                {mobileShortcuts.map((row, rowIndex) => (
                  <div
                    className="terminal-mobile-keys-row"
                    key={`mobile-shortcut-row-${rowIndex}`}
                  >
                    {row.map((shortcut, slotIndex) => {
                      if (!shortcut) {
                        return (
                          <span
                            className="terminal-mobile-key-spacer"
                            aria-hidden="true"
                            key={`mobile-shortcut-${rowIndex}-${slotIndex}`}
                          />
                        );
                      }
                      const option = mobileTerminalShortcutOption(
                        shortcut.action,
                      );
                      return (
                        <button
                          type="button"
                          disabled={
                            directDisabled || !!mobileShortcutReason(shortcut)
                          }
                          title={
                            mobileShortcutReason(shortcut) ??
                            option?.label ??
                            shortcut.label
                          }
                          aria-label={`Send ${option?.label ?? shortcut.label}`}
                          onPointerDown={preventShortcutFocus}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => runMobileShortcut(shortcut)}
                          key={shortcut.id}
                        >
                          {shortcut.label}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
        {chatShown
          ? null
          : isMobileLayout() && mobileInputTarget
            ? isActivePane
              ? createPortal(terminalComposer, mobileInputTarget)
              : null
            : visible && isActivePane && (isMobileLayout() || composerOpen)
              ? terminalComposer
              : null}
        <TerminalPaneToolbar
          {...{
            s,
            pane,
            store,
            connectionClient,
            paneZoomed,
            canClosePane,
            preventPaneActionFocus,
            paneToolbarRef,
            chatAvailable,
            chatShown,
            setClosePaneRequested,
          }}
        />
        {s.connectionPaused ? (
          <div className="terminal-loading" role="status" aria-live="polite">
            <span className="terminal-loading-dot" />
            <span>Connection paused</span>
          </div>
        ) : s.status !== "connected" || !connectionClient.isCurrent() ? (
          <div className="terminal-loading" role="status" aria-live="polite">
            <span>Disconnected · Showing last output</span>
          </div>
        ) : terminalAttachError ? (
          <div
            className="terminal-loading is-error"
            role="alert"
            aria-live="assertive"
          >
            <span>{terminalAttachError}</span>
            <button
              type="button"
              onClick={() => {
                recoveryBudgetRef.current.reset();
                attachEvictionsRef.current = [];
                setTerminalAttachError("");
                setAttachRetry((value) => value + 1);
              }}
            >
              Retry terminal
            </button>
            <button type="button" onClick={() => window.location.reload()}>
              Reload app
            </button>
          </div>
        ) : (terminalLoadingSpinner && !chatShown) || pasteLoading ? (
          <div className="terminal-loading" role="status" aria-live="polite">
            <span className="terminal-loading-dot" />
            <span>{pasteLoading ? "Pasting..." : "Loading terminal"}</span>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={closePaneRequested}
        title="Close Pane"
        message={`Close this terminal pane?${composerDraftWarning}`}
        confirmLabel="Close"
        danger
        onClose={() => setClosePaneRequested(false)}
        onConfirm={() => {
          store.closePane(pane.pane_id);
        }}
      />
      <MessageDialog
        open={!!uploadError}
        title="Upload Failed"
        message={uploadError}
        onClose={() => setUploadError("")}
      />
    </>
  );
}
