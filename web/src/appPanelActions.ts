import { clock } from "./clock";
import { openRangerSource } from "./rangerSourceNavigation";
import { inspectorFileEntry } from "./components/inspectorCheckout";
import type { SourceFileLink } from "./sourceFileLinks";
import { useTaskNotificationTarget } from "./useTaskNotificationTarget";
import { type NotificationTarget } from "./taskNotifications";
import { isRangerTaskNotificationTarget } from "./taskNotifications";
import {
  compileReviewFeedback,
  createReviewAnnotation,
  removeDeliveredReviewAnnotations,
  reanchorDiffReviewAnnotations,
  reanchorFileReviewAnnotations,
  type NewReviewAnnotation,
} from "./annotations";
import { worldLocalStorage } from "./browserStorage";
import { activeTerminalInput } from "./activeTerminalInput";
import { useCallback } from "react";
import {
  fileViewerPath,
  spacesViewerPaneId,
  useFileViewerStore,
} from "./world/fileViewer/fileViewerState";
import { paneHasAgentHistory } from "./components/agentSession";
import { focusIfUnchanged } from "./components/dialogFocus";
import { type ActiveDiffSelection } from "./components/DiffViewerPanel";
import { type ActiveFilePreviewSelection } from "./components/FilePreviewContent";
import type { AssistantSource } from "../../shared/assistant";
import type { TerminalWorkspaceFileRequest } from "./components/TerminalView";
import { activePaneIdForSnapshot } from "./paneJump";
import { type Notice, store, taskNotificationTargetFromNotice } from "./store";
import { copyTextFromUserGesture } from "./terminalClipboard";
import { terminalPasteRequest } from "./terminalPaste";
import { appendToPaneComposerDraft } from "./terminalComposer";
import type { FileExplorerEntry, GitDiffEntry, Pane } from "./types";
import {
  readInspectorPreferences,
  relativePathWithinCheckout,
  resolveWorkspaceForScope,
  resourceScopeForWorkspace,
  resourceStateKey,
  sameResourceOwner,
  writeInspectorPreferences,
} from "./workspaceResource";
import type { useAppInspectorActions } from "./appInspectorActions";

export type AppPanelActionsScope = ReturnType<typeof useAppInspectorActions>;

export function useAppPanelActions(ctx: AppPanelActionsScope) {
  const {
    operationalShortcutsEnabled,
    onWorkspaceSurfaceSelect,
    operations,
    connectionClient,
    mobile,
    mobileView,
    setMobileView,
    setAssistantOpen,
    setAssistantMounted,
    setAssistantTaskTarget,
    assistantFloating,
    setAssistantFloating,
    assistantVisible,
    setSidebarHidden,
    mobileControlsCollapsed,
    mobileControlsToggleRef,
    setMobileTabSheetOpen,
    inspectorState,
    inspectorStateRef,
    annotations,
    annotationSessionRef,
    updateAnnotationDraft,
    annotationsOpen,
    setAnnotationsOpen,
    setFocusedAnnotationId,
    deliveredPaneId,
    setDeliveredPaneId,
    setAnnotationDeliveryBusy,
    inspectorFocusRequestRef,
    inspectorReturnFocusRef,
    setActiveDiff,
    setActiveFilePreview,
    annotationClient,
    annotationWorkspace,
    annotationAgentPanes,
    commitAnnotations,
    setAnnotationDraftScope,
    commitInspectorState,
    updateInspectorState,
    activateTerminalSurface,
    openInspector,
    openAnnotations,
  } = ctx;
  const toggleAnnotations = useCallback(() => {
    if (annotationsOpen && (!mobile || mobileView === "annotations")) {
      setAnnotationsOpen(false);
      if (mobile)
        setMobileView(
          inspectorStateRef.current?.open
            ? inspectorStateRef.current.view
            : "session",
        );
      return;
    }
    openAnnotations();
  }, [annotationsOpen, mobile, mobileView, openAnnotations]);
  const toggleAssistant = useCallback(() => {
    if (assistantVisible) {
      setAssistantOpen(false);
      if (mobile) setMobileView("session");
    } else {
      setAnnotationsOpen(false);
      setAssistantOpen(true);
      setAssistantMounted(true);
      if (mobile) {
        setMobileTabSheetOpen(false);
        setMobileView("assistant");
      }
    }
  }, [assistantVisible, mobile]);
  const closeAssistant = () => {
    const source = document.activeElement;
    setAssistantOpen(false);
    if (mobile && mobileView === "assistant") setMobileView("session");
    clock.requestAnimationFrame(() => {
      const terminal = mobile ? null : activeTerminalInput(document);
      focusIfUnchanged(
        mobile && mobileControlsCollapsed
          ? mobileControlsToggleRef.current
          : (terminal ??
              document.querySelector<HTMLElement>(".assistant-entry")),
        source,
      );
    });
  };
  const toggleAssistantFloating = () => {
    const next = !assistantFloating;
    setAssistantFloating(next);
    try {
      worldLocalStorage.setItem(
        "assistantPanelMode",
        next ? "floating" : "fixed",
      );
    } catch {
      store.notify({
        kind: "error",
        message: "Ranger layout could not be saved",
      });
    }
  };
  const openAssistantSource = (
    source: AssistantSource,
    file?: SourceFileLink,
  ) =>
    openRangerSource(source, file, {
      select: onWorkspaceSurfaceSelect,
      preferInspector: !operationalShortcutsEnabled,
      onOpened: () => {
        if (mobile) {
          setAssistantOpen(false);
          setMobileView("session");
        }
      },
    });

  const reanchorFileAnnotations = useCallback(
    (path: string, text: string) => {
      if (!inspectorState || !connectionClient.isCurrent()) return;
      updateAnnotationDraft(inspectorState.scope, (current) =>
        reanchorFileReviewAnnotations(current, path, text),
      );
    },
    [connectionClient, inspectorState, updateAnnotationDraft],
  );
  const reanchorDiffAnnotations = useCallback(
    (path: string, kind: GitDiffEntry["kind"], patch: string) => {
      if (!inspectorState || !connectionClient.isCurrent()) return;
      updateAnnotationDraft(inspectorState.scope, (current) =>
        reanchorDiffReviewAnnotations(current, path, kind, patch),
      );
    },
    [connectionClient, inspectorState, updateAnnotationDraft],
  );
  const addAnnotation = useCallback(
    (input: NewReviewAnnotation) => {
      if (!inspectorState || !connectionClient.isCurrent()) return;
      const annotation = createReviewAnnotation(input);
      setAnnotationDraftScope(inspectorState.scope, true);
      updateAnnotationDraft(inspectorState.scope, (current) => [
        ...current,
        annotation,
      ]);
      setFocusedAnnotationId(annotation.id);
      setAnnotationsOpen(true);
      if (mobile) setMobileView("annotations");
    },
    [
      connectionClient,
      inspectorState,
      mobile,
      setAnnotationDraftScope,
      updateAnnotationDraft,
    ],
  );
  const closeAnnotations = useCallback(() => {
    setAnnotationsOpen(false);
    if (mobile) {
      setMobileView(
        inspectorStateRef.current?.open
          ? inspectorStateRef.current.view
          : "session",
      );
      return;
    }
    activeTerminalInput(document)?.focus({ preventScroll: true });
  }, [mobile]);
  const clearAnnotations = useCallback(() => {
    commitAnnotations([]);
    setFocusedAnnotationId(null);
    closeAnnotations();
  }, [closeAnnotations, commitAnnotations]);
  const copyFeedback = useCallback(
    async (fallback = false) => {
      const message = compileReviewFeedback(annotations);
      if (!message) {
        store.notify({
          kind: "error",
          message: "Add text to a review comment before delivery",
        });
        return;
      }
      const deliverySession = annotationSessionRef.current;
      setAnnotationDeliveryBusy(true);
      try {
        await copyTextFromUserGesture(message);
        store.notify({
          kind: "success",
          message: fallback
            ? "No agent pane found; feedback copied"
            : "Review feedback copied",
          detail: `${annotations.length} comment${annotations.length === 1 ? "" : "s"}`,
          autoDismissMs: 3000,
        });
      } catch (error) {
        store.notify({
          kind: "error",
          message: "Failed to copy review feedback",
          detail: error instanceof Error ? error.message : String(error),
        });
      } finally {
        if (annotationSessionRef.current === deliverySession)
          setAnnotationDeliveryBusy(false);
      }
    },
    [annotations, annotationSessionRef],
  );
  const sendFeedback = useCallback(
    async (paneId: string | null) => {
      if (!annotationClient?.isCurrent()) return;
      const target = annotationAgentPanes.find(
        (pane) => pane.pane_id === paneId,
      );
      if (!target) {
        await copyFeedback(true);
        return;
      }
      const message = compileReviewFeedback(annotations);
      if (!message) {
        store.notify({
          kind: "error",
          message: "Add text to a review comment before delivery",
        });
        return;
      }
      const deliverySession = annotationSessionRef.current;
      setAnnotationDeliveryBusy(true);
      // An agent shown as a chat: pre-filled in its message box, where it
      // shows, rather than in the terminal under it.
      const inChat = !!document.querySelector(
        `.terminal-shell[data-pane-id="${CSS.escape(target.pane_id)}"] .terminal-chat-layer`,
      );
      try {
        if (inChat) {
          appendToPaneComposerDraft(
            annotationClient.connectionId,
            annotationClient.serverRuntimeGeneration ??
              annotationClient.generation,
            target,
            message,
          );
        } else {
          const request = terminalPasteRequest(target.pane_id, message);
          await annotationClient.call(request.method, request.params);
        }
        if (!annotationClient?.isCurrent()) return;
        const draftActive =
          deliverySession !== null &&
          annotationSessionRef.current === deliverySession;
        if (draftActive) {
          setDeliveredPaneId(target.pane_id);
          commitAnnotations((current) =>
            removeDeliveredReviewAnnotations(current, annotations),
          );
        }
        store.notify({
          kind: "success",
          message: inChat
            ? "Feedback pre-filled in the chat's message box"
            : "Feedback pre-filled in the agent pane",
          detail: draftActive
            ? inChat
              ? "Review the message there, then send it."
              : "Review the message there, then press Enter to submit it."
            : inChat
              ? "Original draft retained because its workspace was left or unloaded, or its connection changed. Review the message in the chat's message box, then send it."
              : "Original draft retained because its workspace was left or unloaded, or its connection changed. Review the message in the agent pane, then press Enter.",
          autoDismissMs: 6000,
        });
      } catch (error) {
        if (!annotationClient?.isCurrent()) return;
        store.notify({
          kind: "error",
          message: "Failed to pre-fill review feedback",
          detail: error instanceof Error ? error.message : String(error),
        });
      } finally {
        if (annotationSessionRef.current === deliverySession)
          setAnnotationDeliveryBusy(false);
      }
    },
    [
      annotationAgentPanes,
      annotationSessionRef,
      annotations,
      commitAnnotations,
      annotationClient,
      copyFeedback,
    ],
  );
  const goToDeliveredAgent = useCallback(() => {
    if (!deliveredPaneId || !annotationClient?.isCurrent()) return;
    const pane = store
      .getConnection(annotationClient.connectionId)
      .panes.find((candidate) => candidate.pane_id === deliveredPaneId);
    if (!pane || pane.workspace_id !== annotationWorkspace?.workspace_id)
      return;
    // Explicit destination navigation reveals the terminal even when ordinary
    // desktop terminal activation preserves the docked Inspector.
    updateInspectorState((current) =>
      current ? { ...current, open: false } : current,
    );
    activateTerminalSurface();
    void store.focusQualifiedTarget({
      connectionId: annotationClient.connectionId,
      runtimeGeneration: annotationClient.serverRuntimeGeneration!,
      workspaceId: pane.workspace_id,
      paneId: deliveredPaneId,
    });
  }, [
    activateTerminalSurface,
    annotationWorkspace?.workspace_id,
    annotationClient,
    deliveredPaneId,
    updateInspectorState,
  ]);
  const openFileExplorer = useCallback(
    (workspaceId?: string, focusInspector = true) =>
      openInspector("files", workspaceId, { focusInspector }),
    [openInspector],
  );
  const fileViewerStore = useFileViewerStore();
  // A file opens in its pane's file viewer (#1988), held by its absolute path
  // on this connection; Chat, Terminal and the Inspector's tree stay as
  // they are. Without a pane it is the room's active pane's viewer, the one
  // Spaces shows.
  const openInFileViewer = useCallback(
    (
      workspaceId: string,
      path: string,
      place: { paneId?: string; line?: number; fragment?: string },
    ) => {
      const snapshot = operations.get();
      const workspace = snapshot.workspaces.find(
        (candidate) => candidate.workspace_id === workspaceId,
      );
      fileViewerStore.open({
        connectionId: connectionClient.connectionId,
        paneId:
          place.paneId ??
          spacesViewerPaneId(
            snapshot.panes,
            activePaneIdForSnapshot(snapshot),
            workspaceId,
          ),
        workspaceId,
        path: fileViewerPath(
          path,
          workspace?.worktree?.checkout_path ?? workspace?.cwd,
        ),
        line: place.line,
        fragment: place.fragment,
      });
    },
    [connectionClient, fileViewerStore, operations],
  );
  const openFileExplorerFile = useCallback(
    (
      workspaceId: string,
      entry: FileExplorerEntry,
      _originPaneId?: string,
      fragment?: string,
      line?: number,
    ) => openInFileViewer(workspaceId, entry.path, { fragment, line }),
    [openInFileViewer],
  );
  const openDiffViewer = useCallback(
    (workspaceId?: string, focusInspector = true) =>
      openInspector("changes", workspaceId, { focusInspector }),
    [openInspector],
  );
  const closeInspector = useCallback(() => {
    const current = inspectorStateRef.current;
    if (!current) return;
    const returnFocus = inspectorReturnFocusRef.current;
    inspectorReturnFocusRef.current = null;
    commitInspectorState({ ...current, open: false });
    setMobileView("session");
    const snapshot = operations.get();
    const returnTab = current.returnTabId
      ? snapshot.tabs.find((tab) => tab.tab_id === current.returnTabId)
      : undefined;
    const workspace = resolveWorkspaceForScope(
      current.scope,
      snapshot.workspaces,
    );
    const tabId = returnTab?.tab_id ?? workspace?.active_tab_id;
    const restoreControlFocus = () => {
      if (!returnFocus?.isConnected) return;
      clock.requestAnimationFrame(() => returnFocus.focus());
    };
    if (tabId) {
      void Promise.resolve(operations.focusTab(tabId)).finally(
        restoreControlFocus,
      );
    } else {
      restoreControlFocus();
    }
  }, [commitInspectorState, operations]);
  const setAgentHistoryInspectorOpen = useCallback(
    (open: boolean, pane?: Pane) => {
      const current = inspectorStateRef.current;
      if (!open) {
        if (current?.open && current.view === "history") closeInspector();
        return;
      }
      const snapshot = operations.get();
      const paneId = pane?.pane_id ?? activePaneIdForSnapshot(snapshot);
      const targetPane = paneId
        ? snapshot.panes.find((candidate) => candidate.pane_id === paneId)
        : undefined;
      if (
        !paneHasAgentHistory(targetPane) ||
        !snapshot.workspaces.some(
          (workspace) => workspace.workspace_id === targetPane.workspace_id,
        )
      ) {
        store.notify({
          kind: "error",
          message: "Cannot open History",
          detail: "Select an active agent pane first.",
        });
        return;
      }
      openInspector("history", targetPane.workspace_id, {
        originPaneId: targetPane.pane_id,
      });
    },
    [operations, closeInspector, openInspector],
  );
  const toggleWorkspaceInspector = useCallback(() => {
    const current = inspectorStateRef.current;
    if (current?.open) {
      closeInspector();
      return;
    }
    const snapshot = operations.get();
    const workspace = snapshot.workspaces.find(
      (candidate) => candidate.focused,
    );
    if (!workspace) return;
    const scope = resourceScopeForWorkspace(
      connectionClient.connectionId,
      workspace,
    );
    const sameOwner = !!current && sameResourceOwner(current.scope, scope);
    const view = sameOwner
      ? current.view
      : readInspectorPreferences(worldLocalStorage, scope).view;
    const historyPaneId =
      sameOwner && current.originPaneId
        ? current.originPaneId
        : activePaneIdForSnapshot(snapshot);
    const historyPane = historyPaneId
      ? snapshot.panes.find((pane) => pane.pane_id === historyPaneId)
      : undefined;
    if (
      view === "history" &&
      (!paneHasAgentHistory(historyPane) ||
        historyPane?.workspace_id !== workspace.workspace_id)
    ) {
      openInspector("files", workspace.workspace_id);
      return;
    }
    openInspector(view, workspace.workspace_id, {
      originPaneId: view === "history" ? historyPane?.pane_id : undefined,
    });
  }, [
    operations,
    closeInspector,
    connectionClient.connectionId,
    openInspector,
  ]);
  const setInspectorExpanded = useCallback(
    (expanded: boolean) => {
      const current = inspectorStateRef.current;
      if (!current) return;
      const next = { ...current, expanded };
      if (inspectorFocusRequestRef.current?.state === current)
        inspectorFocusRequestRef.current.state = next;
      commitInspectorState(next);
      writeInspectorPreferences(worldLocalStorage, next);
    },
    [commitInspectorState],
  );
  const keepInspectorForWorkspace = useCallback(
    (workspaceId: string, originPane?: Pane) => {
      const current = inspectorStateRef.current;
      if (!current?.open) {
        activateTerminalSurface();
        return;
      }
      const snapshot = operations.get();
      const explicitPane = originPane
        ? snapshot.panes.find(
            (candidate) => candidate.pane_id === originPane.pane_id,
          )
        : undefined;
      const activePaneId = activePaneIdForSnapshot(snapshot);
      const workspacePanes = snapshot.panes.filter(
        (pane) => pane.workspace_id === workspaceId,
      );
      const routedPane =
        explicitPane ??
        workspacePanes.find((pane) => pane.pane_id === activePaneId) ??
        workspacePanes.find((pane) => pane.focused);
      const historyPane = paneHasAgentHistory(routedPane)
        ? routedPane
        : workspacePanes.find(paneHasAgentHistory);
      const view =
        current.view === "history" && !historyPane ? "files" : current.view;
      openInspector(view, workspaceId, {
        focusInspector: false,
        originPaneId:
          explicitPane?.pane_id ??
          (view === "history" ? historyPane?.pane_id : undefined),
      });
    },
    [operations, activateTerminalSurface, openInspector],
  );
  const toggleFileExplorer = useCallback(() => {
    const snapshot = operations.get();
    const workspace = snapshot.workspaces.find(
      (candidate) => candidate.focused,
    );
    if (!workspace) return;
    const scope = resourceScopeForWorkspace(
      connectionClient.connectionId,
      workspace,
    );
    const current = inspectorStateRef.current;
    if (
      current?.open &&
      current.view === "files" &&
      sameResourceOwner(current.scope, scope)
    ) {
      closeInspector();
      return;
    }
    openFileExplorer(workspace.workspace_id, false);
  }, [
    operations,
    closeInspector,
    connectionClient.connectionId,
    openFileExplorer,
  ]);
  const toggleDiffViewer = useCallback(() => {
    const snapshot = operations.get();
    const workspace = snapshot.workspaces.find(
      (candidate) => candidate.focused,
    );
    if (!workspace) return;
    const scope = resourceScopeForWorkspace(
      connectionClient.connectionId,
      workspace,
    );
    const current = inspectorStateRef.current;
    if (
      current?.open &&
      current.view === "changes" &&
      sameResourceOwner(current.scope, scope)
    ) {
      closeInspector();
      return;
    }
    openDiffViewer(workspace.workspace_id, false);
  }, [
    operations,
    closeInspector,
    connectionClient.connectionId,
    openDiffViewer,
  ]);
  const handleDiffSelectionChange = useCallback(
    (stateKey: string, selection: ActiveDiffSelection) => {
      const current = inspectorStateRef.current;
      if (!current || resourceStateKey(current.scope) !== stateKey) return;
      setActiveDiff(selection);
    },
    [],
  );
  const handleFilePreviewChange = useCallback(
    (stateKey: string, selection: ActiveFilePreviewSelection) => {
      const current = inspectorStateRef.current;
      if (!current || resourceStateKey(current.scope) !== stateKey) return;
      setActiveFilePreview(selection);
    },
    [setActiveFilePreview],
  );
  const openDiffFileInExplorer = useCallback(
    (entry: ActiveDiffSelection["entry"]) => {
      const current = inspectorStateRef.current;
      if (!entry || !current) return;
      const workspace = resolveWorkspaceForScope(
        current.scope,
        operations.get().workspaces,
      );
      if (!workspace) return;
      openFileExplorerFile(
        workspace.workspace_id,
        inspectorFileEntry(entry.path),
      );
    },
    [operations, openFileExplorerFile],
  );
  const browseFilesForPane = useCallback(
    (pane: Pane) => {
      const workspace = store
        .get()
        .workspaces.find(
          (candidate) => candidate.workspace_id === pane.workspace_id,
        );
      if (!workspace) return;
      const root = workspace.worktree?.checkout_path ?? workspace.cwd;
      const initialDirectory = root
        ? relativePathWithinCheckout(root, pane.foreground_cwd ?? pane.cwd)
        : undefined;
      openInspector("files", workspace.workspace_id, {
        originPaneId: pane.pane_id,
        initialDirectory,
      });
    },
    [openInspector],
  );
  const reviewChangesForPane = useCallback(
    (pane: Pane) =>
      openInspector("changes", pane.workspace_id, {
        originPaneId: pane.pane_id,
      }),
    [openInspector],
  );
  const handleTerminalWorkspaceFile = useCallback(
    (request: TerminalWorkspaceFileRequest) => {
      if (
        request.connectionId !== connectionClient.connectionId ||
        request.connectionGeneration !== connectionClient.generation ||
        !connectionClient.isCurrent()
      ) {
        return;
      }
      openInFileViewer(request.workspaceId, request.path, {
        paneId: request.paneId,
        line: request.line,
      });
    },
    [connectionClient, openInFileViewer],
  );
  const openPaneNotification = useTaskNotificationTarget({
    client: connectionClient,
    inspector: inspectorStateRef,
    setInspector: commitInspectorState,
    openChat: (pane) =>
      openInspector("history", pane.workspace_id, {
        originPaneId: pane.pane_id,
      }),
    openTerminal: activateTerminalSurface,
    onOpened: () => setSidebarHidden(false),
  });
  const openNotificationTarget = useCallback(
    (target: NotificationTarget) => {
      if (isRangerTaskNotificationTarget(target)) {
        setAssistantTaskTarget({ ...target });
        setAssistantOpen(true);
        if (mobile) setMobileView("assistant");
        return;
      }
      if (!operationalShortcutsEnabled) {
        window.dispatchEvent(
          new CustomEvent("herdr-world:visual-notification", {
            detail: target,
          }),
        );
        return;
      }
      void openPaneNotification(target);
    },
    [operationalShortcutsEnabled, mobile, openPaneNotification],
  );
  const handleNoticeAction = useCallback(
    (notice: Notice) => {
      if (notice.actionClipboardText !== undefined) {
        const text = notice.actionClipboardText;
        store.clearNotice();
        void copyTextFromUserGesture(text).then(
          () =>
            store.notify({
              kind: "success",
              message: "Copied to clipboard",
              autoDismissMs: 5000,
            }),
          (error) =>
            store.notify({
              kind: "error",
              message: "Terminal copy failed",
              detail: error instanceof Error ? error.message : String(error),
            }),
        );
        return;
      }
      const rangerTarget = {
        type: "ranger_task",
        taskId: notice.actionRangerTaskId,
        runId: notice.actionRangerRunId,
      };
      const target = isRangerTaskNotificationTarget(rangerTarget)
        ? rangerTarget
        : taskNotificationTargetFromNotice(notice);
      store.clearNotice();
      if (target) openNotificationTarget(target);
    },
    [openNotificationTarget],
  );
  return {
    ...ctx,
    toggleAnnotations,
    toggleAssistant,
    closeAssistant,
    toggleAssistantFloating,
    openAssistantSource,
    reanchorFileAnnotations,
    reanchorDiffAnnotations,
    addAnnotation,
    closeAnnotations,
    clearAnnotations,
    copyFeedback,
    sendFeedback,
    goToDeliveredAgent,
    openFileExplorer,
    openFileExplorerFile,
    openDiffViewer,
    closeInspector,
    setAgentHistoryInspectorOpen,
    toggleWorkspaceInspector,
    setInspectorExpanded,
    keepInspectorForWorkspace,
    toggleFileExplorer,
    toggleDiffViewer,
    handleDiffSelectionChange,
    handleFilePreviewChange,
    openDiffFileInExplorer,
    browseFilesForPane,
    reviewChangesForPane,
    handleTerminalWorkspaceFile,
    openNotificationTarget,
    handleNoticeAction,
  };
}
