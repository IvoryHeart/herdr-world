import {
  emptyActiveDiffSelection,
  emptyActiveFilePreviewSelection,
} from "./appSettings";
import { isNotificationTarget } from "./taskNotifications";
import { isRangerTaskNotificationTarget } from "./taskNotifications";
import { bridge } from "./api";
import { parseReviewAnnotation } from "./annotations";
import { worldLocalStorage } from "./browserStorage";
import { useEffect } from "react";
import { clearDiffViewerResourceCache } from "./components/DiffViewerPanel";
import { clearDiffContentResourceState } from "./components/diffContentState";
import { clearFileExplorerResourceCache } from "./components/fileExplorerResources";
import {
  store,
  TASK_NOTIFICATION_ACTIVATE_EVENT,
  WORKTREE_REMOVED_EVENT,
  type WorktreeRemovedTarget,
} from "./store";
import {
  resourceOwnerKey,
  resourceScopeForWorkspace,
  resourceStateKey,
  sameResourceOwner,
  WORKSPACE_INSPECTOR_CLOSE_EVENT,
  WORKSPACE_INSPECTOR_REQUEST_EVENT,
  WORKSPACE_ANNOTATION_REQUEST_EVENT,
  type WorkspaceAnnotationRequest,
  type WorkspaceInspectorRequest,
  writeResourceFileSelection,
} from "./workspaceResource";
import type { useAppPanelActions } from "./appPanelActions";

export type AppShellEventsScope = ReturnType<typeof useAppPanelActions>;

export function useAppShellEvents(ctx: AppShellEventsScope) {
  const {
    onWorkspaceSurfaceSelect,
    onInspectorVisibilityChange,
    operations,
    hasWorkspaceSurface,
    s,
    connectionClient,
    mobile,
    setMobileView,
    inspectorState,
    inspectorStateRef,
    updateAnnotationDraft,
    setFocusedAnnotationId,
    annotationAwaitingFocusRef,
    inspectorReturnFocusRef,
    pendingInspectorRequestRef,
    setActiveDiff,
    setActiveFilePreview,
    fileQuickOpenRequestRef,
    setAnnotationDraftScope,
    commitInspectorState,
    openInspector,
    closeInspector,
    openNotificationTarget,
  } = ctx;
  useEffect(() => {
    const handleSystemNotification = (event: Event) => {
      const target = (event as CustomEvent<unknown>).detail;
      if (!isNotificationTarget(target)) return;
      openNotificationTarget(target);
      const notice = operations.get().notice;
      if (
        notice &&
        (isRangerTaskNotificationTarget(target)
          ? notice.actionRangerTaskId === target.taskId &&
            notice.actionRangerRunId === target.runId
          : notice.actionConnectionId === target.connectionId &&
            notice.actionRuntimeGeneration === target.runtimeGeneration &&
            notice.actionPaneId === target.paneId)
      ) {
        store.clearNotice();
      }
    };
    window.addEventListener(
      TASK_NOTIFICATION_ACTIVATE_EVENT,
      handleSystemNotification,
    );
    return () =>
      window.removeEventListener(
        TASK_NOTIFICATION_ACTIVATE_EVENT,
        handleSystemNotification,
      );
  }, [operations, openNotificationTarget]);
  useEffect(() => {
    const handleInspectorRequest = (event: Event) => {
      const detail = (event as CustomEvent<WorkspaceInspectorRequest>).detail;
      if (detail?.onAdmission) event.preventDefault();
      if (detail?.signal?.aborted) {
        detail.onAdmission?.(false);
        return;
      }
      if (
        detail &&
        hasWorkspaceSurface &&
        onWorkspaceSurfaceSelect &&
        detail.runtimeGeneration !== undefined
      ) {
        if (detail.generation !== bridge.clientGeneration) {
          detail.onAdmission?.(false);
          return;
        }
        void (async () => {
          const accepted = await onWorkspaceSurfaceSelect({
            connectionId: detail.connectionId,
            runtimeGeneration: detail.runtimeGeneration!,
            workspaceId: detail.workspaceId,
            ...(detail.originPaneId ? { paneId: detail.originPaneId } : {}),
            view: detail.view,
            signal: detail.signal,
          });
          detail.onAdmission?.(accepted === true);
        })().catch((error) => {
          detail.onAdmission?.(false);
          store.notify({
            kind: "error",
            message: "Could not open workspace resource",
            detail: error instanceof Error ? error.message : String(error),
          });
        });
        return;
      }

      if (
        !detail ||
        detail.connectionId !== connectionClient.connectionId ||
        detail.generation !== connectionClient.generation ||
        !connectionClient.isCurrent()
      ) {
        detail?.onAdmission?.(false);
        return;
      }
      const workspace = store
        .get()
        .workspaces.find(
          (candidate) => candidate.workspace_id === detail.workspaceId,
        );
      if (!workspace) {
        pendingInspectorRequestRef.current?.onAdmission?.(false);
        pendingInspectorRequestRef.current = detail;
        detail.signal?.addEventListener(
          "abort",
          () => {
            if (pendingInspectorRequestRef.current === detail) {
              pendingInspectorRequestRef.current = null;
              detail.onAdmission?.(false);
            }
          },
          { once: true },
        );
        return;
      }
      pendingInspectorRequestRef.current?.onAdmission?.(false);
      pendingInspectorRequestRef.current = null;
      openInspector(detail.view, detail.workspaceId, {
        originPaneId: detail.originPaneId,
        availableViews: detail.availableViews,
      });
      detail.onAdmission?.(true);
    };
    window.addEventListener(
      WORKSPACE_INSPECTOR_REQUEST_EVENT,
      handleInspectorRequest,
    );
    return () => {
      window.removeEventListener(
        WORKSPACE_INSPECTOR_REQUEST_EVENT,
        handleInspectorRequest,
      );
      pendingInspectorRequestRef.current?.onAdmission?.(false);
      pendingInspectorRequestRef.current = null;
    };
  }, [
    connectionClient,
    openInspector,
    hasWorkspaceSurface,
    onWorkspaceSurfaceSelect,
  ]);
  useEffect(() => {
    const handleInspectorClose = () => closeInspector();
    window.addEventListener(
      WORKSPACE_INSPECTOR_CLOSE_EVENT,
      handleInspectorClose,
    );
    return () =>
      window.removeEventListener(
        WORKSPACE_INSPECTOR_CLOSE_EVENT,
        handleInspectorClose,
      );
  }, [closeInspector]);
  useEffect(() => {
    onInspectorVisibilityChange?.(inspectorState?.open === true);
  }, [inspectorState?.open, onInspectorVisibilityChange]);
  useEffect(() => {
    const handleAnnotationRequest = (event: Event) => {
      const detail = (event as CustomEvent<WorkspaceAnnotationRequest>).detail;
      if (!detail) return;
      const runtimeGeneration =
        detail.runtimeGeneration ??
        (detail.connectionId === connectionClient.connectionId &&
        detail.generation === connectionClient.generation
          ? connectionClient.serverRuntimeGeneration
          : null);
      if (runtimeGeneration === null) return;
      const ownerClient = bridge.connection(
        detail.connectionId,
        runtimeGeneration,
      );
      if (!ownerClient.isCurrent()) return;
      const owner = store.getConnection(detail.connectionId);
      const annotation = parseReviewAnnotation(detail.annotation);
      const workspace = owner.workspaces.find(
        (candidate) => candidate.workspace_id === detail.workspaceId,
      );
      if (
        !annotation ||
        !workspace ||
        (annotation.source === "terminal" &&
          !owner.panes.some(
            (pane) =>
              pane.pane_id === annotation.paneId &&
              pane.workspace_id === detail.workspaceId,
          ))
      )
        return;
      const scope = resourceScopeForWorkspace(detail.connectionId, workspace);
      const preferredPaneId =
        annotation.source === "terminal" ? annotation.paneId : undefined;
      setAnnotationDraftScope(scope, true, preferredPaneId);
      updateAnnotationDraft(scope, (current) =>
        current.some((item) => item.id === annotation.id)
          ? current
          : [...current, annotation],
      );
      setFocusedAnnotationId(annotation.id);
      annotationAwaitingFocusRef.current = workspace.focused ? null : scope;
      if (!workspace.focused)
        void store.focusQualifiedTarget({
          connectionId: detail.connectionId,
          runtimeGeneration,
          workspaceId: workspace.workspace_id,
          paneId: null,
        });
      if (mobile) setMobileView("annotations");
    };
    window.addEventListener(
      WORKSPACE_ANNOTATION_REQUEST_EVENT,
      handleAnnotationRequest,
    );
    return () =>
      window.removeEventListener(
        WORKSPACE_ANNOTATION_REQUEST_EVENT,
        handleAnnotationRequest,
      );
  }, [
    connectionClient,
    mobile,
    setAnnotationDraftScope,
    updateAnnotationDraft,
  ]);
  useEffect(() => {
    const pending = pendingInspectorRequestRef.current;
    if (!pending) return;
    if (
      pending.connectionId !== connectionClient.connectionId ||
      pending.generation !== connectionClient.generation
    ) {
      pendingInspectorRequestRef.current = null;
      pending.onAdmission?.(false);
      return;
    }
    if (
      !s.workspaces.some(
        (workspace) => workspace.workspace_id === pending.workspaceId,
      )
    ) {
      return;
    }
    pendingInspectorRequestRef.current = null;
    openInspector(pending.view, pending.workspaceId, {
      originPaneId: pending.originPaneId,
      availableViews: pending.availableViews,
    });
    pending.onAdmission?.(true);
  }, [connectionClient, openInspector, s.workspaces]);
  useEffect(() => {
    const handleWorktreeRemoved = (event: Event) => {
      const detail = (event as CustomEvent<WorktreeRemovedTarget>).detail;
      if (
        !detail ||
        detail.connectionId !== connectionClient.connectionId ||
        detail.generation !== connectionClient.generation ||
        !connectionClient.isCurrent()
      ) {
        return;
      }
      const scope = resourceScopeForWorkspace(
        detail.connectionId,
        detail.workspace,
      );
      const resourceKey = resourceOwnerKey(scope);
      clearFileExplorerResourceCache(
        connectionClient,
        resourceKey,
        worldLocalStorage,
      );
      clearDiffContentResourceState(resourceStateKey(scope));
      clearDiffViewerResourceCache(
        connectionClient,
        resourceKey,
        worldLocalStorage,
      );
      writeResourceFileSelection(worldLocalStorage, scope, null);
      const current = inspectorStateRef.current;
      if (!current || !sameResourceOwner(current.scope, scope)) return;
      fileQuickOpenRequestRef.current += 1;
      inspectorReturnFocusRef.current = null;
      commitInspectorState(null);
      setActiveDiff(emptyActiveDiffSelection());
      setActiveFilePreview(emptyActiveFilePreviewSelection());
      setMobileView("session");
    };
    window.addEventListener(WORKTREE_REMOVED_EVENT, handleWorktreeRemoved);
    return () =>
      window.removeEventListener(WORKTREE_REMOVED_EVENT, handleWorktreeRemoved);
  }, [commitInspectorState, connectionClient, setActiveFilePreview]);
  return ctx;
}
