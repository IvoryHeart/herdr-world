import { clock } from "./clock";
import {
  emptyActiveDiffSelection,
  emptyActiveFilePreviewSelection,
} from "./appSettings";
import { worldLocalStorage } from "./browserStorage";
import { useCallback, useEffect, useLayoutEffect } from "react";
import { focusIfUnchanged } from "./components/dialogFocus";
import { prefetchDiffViewerWorkspace } from "./components/DiffViewerPanel";
import { prefetchFileExplorerWorkspace } from "./components/fileExplorerResources";
import { paneJumpTargetId } from "./paneJump";
import { openServerSession } from "./useAllServerAgentSessions";
import { store } from "./store";
import {
  resolveWorkspaceForScope,
  resourceOwnerKey,
  resourceScopeForWorkspace,
  sameResourceOwner,
  writeResourceFileSelection,
} from "./workspaceResource";
import type { useAppShellEvents } from "./appShellEvents";

export type AppSessionSyncScope = ReturnType<typeof useAppShellEvents>;

export function useAppSessionSync(ctx: AppSessionSyncScope) {
  const {
    operationalShortcutsEnabled,
    operations,
    hasWorkspaceSurface,
    s,
    connectionClient,
    mobile,
    mobileView,
    setMobileView,
    assistantOpen,
    setMobileControlsCollapsed,
    paneJumpOpen,
    setPaneJumpOpen,
    setPaneJumpIndex,
    paneJumpSearch,
    setPaneJumpSearch,
    paneJumpModifierRef,
    paneJumpIndexRef,
    paneJumpReturnFocusRef,
    inspectorState,
    inspectorStateRef,
    resourceUiKey,
    annotationScope,
    annotationScopeRef,
    selectAnnotationDraft,
    annotationsOpen,
    setAnnotationsOpen,
    setFocusedAnnotationId,
    setAnnotationPreferredPaneId,
    setDeliveredPaneId,
    setAnnotationDeliveryBusy,
    annotationAwaitingFocusRef,
    inspectorReturnFocusRef,
    pendingInspectorRequestRef,
    setActiveDiff,
    activeFilePreview,
    setActiveFilePreview,
    fileQuickOpenRequestRef,
    resourceRuntimeKeyRef,
    focusedWorkspace,
    paneJumpOptions,
    inspectorResourceStateKey,
    annotationSnapshot,
    annotationWorkspace,
    commitAnnotations,
    setAnnotationDraftScope,
    commitInspectorState,
    loadInspectorFilePreview,
    keepInspectorForWorkspace,
  } = ctx;
  const closePaneJump = useCallback((restoreFocus = false) => {
    const target = paneJumpReturnFocusRef.current;
    const source = document.activeElement;
    paneJumpReturnFocusRef.current = null;
    paneJumpModifierRef.current = null;
    setPaneJumpSearch(null);
    setPaneJumpOpen(false);
    if (restoreFocus && target) {
      clock.requestAnimationFrame(() => {
        if (target.isConnected) focusIfUnchanged(target, source);
      });
    }
  }, []);
  const selectPaneJumpIndex = useCallback(
    (index: number) => {
      const length = paneJumpOptions.length;
      const next = length > 0 ? ((index % length) + length) % length : 0;
      paneJumpIndexRef.current = next;
      setPaneJumpIndex(next);
    },
    [paneJumpOptions.length],
  );
  const commitPaneJump = useCallback(
    (index = paneJumpIndexRef.current) => {
      const targetPaneId = paneJumpTargetId(paneJumpOptions, index);
      const source = paneJumpOptions[index]?.source;
      closePaneJump(!targetPaneId);
      if (!targetPaneId) return;
      if (!inspectorStateRef.current?.open) setMobileView("session");
      if (source)
        void openServerSession(source, source.workspaceId, targetPaneId);
      else void operations.focusPane(targetPaneId);
    },
    [closePaneJump, paneJumpOptions, operations],
  );
  const movePaneJumpSelection = useCallback(
    (delta: number) => {
      selectPaneJumpIndex(paneJumpIndexRef.current + delta);
    },
    [selectPaneJumpIndex],
  );
  const defaultPaneJumpIndex = useCallback(() => {
    const previousPaneIndex = paneJumpOptions.findIndex(
      (entry) => !entry.current,
    );
    return previousPaneIndex >= 0 ? previousPaneIndex : 0;
  }, [paneJumpOptions]);
  // Typed search drops the held modifier: releasing it must keep the list open
  // instead of committing the recent switcher.
  const openPaneJumpSearch = useCallback(() => {
    if (operations.get().panes.length === 0) return;
    paneJumpReturnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    paneJumpModifierRef.current = null;
    paneJumpIndexRef.current = 0;
    setPaneJumpIndex(0);
    setPaneJumpSearch("");
    setPaneJumpOpen(true);
  }, [operations]);
  const changePaneJumpSearch = useCallback((value: string) => {
    paneJumpIndexRef.current = 0;
    setPaneJumpIndex(0);
    setPaneJumpSearch(value);
  }, []);

  useLayoutEffect(() => {
    if (resourceRuntimeKeyRef.current === resourceUiKey) return;
    resourceRuntimeKeyRef.current = resourceUiKey;
    fileQuickOpenRequestRef.current += 1;
    pendingInspectorRequestRef.current?.onAdmission?.(false);
    pendingInspectorRequestRef.current = null;
    inspectorReturnFocusRef.current = null;
    commitInspectorState(null);
    setActiveDiff(emptyActiveDiffSelection());
    setActiveFilePreview(emptyActiveFilePreviewSelection());
    paneJumpReturnFocusRef.current = null;
    setPaneJumpOpen(false);
    setPaneJumpIndex(0);
    setPaneJumpSearch(null);
    setMobileView((current) => (current === "assistant" ? current : "session"));
  }, [commitInspectorState, resourceUiKey, setActiveFilePreview]);

  useEffect(() => {
    store.init();
  }, []);
  useEffect(() => {
    if (mobile && mobileView === "annotations")
      setMobileControlsCollapsed(false);
  }, [mobile, mobileView]);
  useEffect(() => {
    if (!mobile) return;
    const current = inspectorStateRef.current;
    setMobileView(
      annotationsOpen
        ? "annotations"
        : assistantOpen
          ? "assistant"
          : current?.open
            ? current.view
            : "session",
    );
  }, [annotationsOpen, assistantOpen, mobile]);
  useLayoutEffect(() => {
    if (!annotationScope || annotationWorkspace) return;
    selectAnnotationDraft(null);
    annotationAwaitingFocusRef.current = null;
    setAnnotationsOpen(false);
    setFocusedAnnotationId(null);
    setAnnotationPreferredPaneId(undefined);
    setDeliveredPaneId(null);
    setAnnotationDeliveryBusy(false);
    if (mobileView === "annotations") setMobileView("session");
  }, [annotationScope, annotationWorkspace, mobileView, selectAnnotationDraft]);
  useEffect(() => {
    if (!focusedWorkspace || (annotationsOpen && annotationScopeRef.current))
      return;
    const scope = resourceScopeForWorkspace(
      connectionClient.connectionId,
      focusedWorkspace,
    );
    const pending = annotationAwaitingFocusRef.current;
    if (
      pending &&
      (pending.workspaceId !== scope.workspaceId ||
        !sameResourceOwner(pending, scope)) &&
      s.pendingFocusWorkspaceId === pending.workspaceId
    )
      return;
    annotationAwaitingFocusRef.current = null;
    const current = annotationScopeRef.current;
    const sameOwner = current && sameResourceOwner(current, scope);
    if (sameOwner && current.workspaceId === scope.workspaceId) return;
    setAnnotationDraftScope(scope, !!sameOwner && annotationsOpen);
  }, [
    annotationsOpen,
    annotationScopeRef,
    connectionClient.connectionId,
    focusedWorkspace,
    s.pendingFocusWorkspaceId,
    resourceUiKey,
    setAnnotationDraftScope,
  ]);
  useEffect(() => {
    if (!annotationScope || !annotationWorkspace) return;
    commitAnnotations((current) =>
      current.map((annotation) => {
        if (annotation.source !== "terminal") return annotation;
        const stale = !annotationSnapshot.panes.some(
          (pane) => pane.pane_id === annotation.paneId,
        );
        return stale === !!annotation.stale
          ? annotation
          : { ...annotation, stale };
      }),
    );
  }, [
    annotationScope,
    annotationWorkspace,
    commitAnnotations,
    annotationSnapshot.panes,
  ]);
  useLayoutEffect(() => {
    const current = inspectorStateRef.current;
    if (!current?.open || !focusedWorkspace || s.pendingFocusWorkspaceId) {
      return;
    }
    const routedWorkspace = resolveWorkspaceForScope(
      current.scope,
      s.workspaces,
    );
    if (routedWorkspace?.workspace_id === focusedWorkspace.workspace_id) return;
    keepInspectorForWorkspace(focusedWorkspace.workspace_id);
  }, [
    focusedWorkspace,
    keepInspectorForWorkspace,
    s.pendingFocusWorkspaceId,
    s.workspaces,
  ]);
  // The Spaces Inspector is one workspace resource surface. Its pane context
  // follows the active tab, including sibling focus inside a split.
  useLayoutEffect(() => {
    if (!operationalShortcutsEnabled || hasWorkspaceSurface) return;
    const current = inspectorStateRef.current;
    const workspace = current?.open
      ? resolveWorkspaceForScope(current.scope, s.workspaces)
      : undefined;
    if (!current?.open || !workspace || s.pendingFocusWorkspaceId) return;
    const tabId =
      workspace.active_tab_id ??
      s.tabs.find(
        (tab) => tab.workspace_id === workspace.workspace_id && tab.focused,
      )?.tab_id;
    const tabPanes = s.panes.filter(
      (pane) =>
        pane.workspace_id === workspace.workspace_id && pane.tab_id === tabId,
    );
    const layoutFocusedPaneId =
      s.layout?.tab_id === tabId ? s.layout?.focused_pane_id : null;
    const pane =
      tabPanes.find((candidate) => candidate.pane_id === s.selectedPaneId) ??
      tabPanes.find((candidate) => candidate.pane_id === layoutFocusedPaneId) ??
      tabPanes.find((candidate) => candidate.focused) ??
      tabPanes[0];
    if (!pane || pane.pane_id === current.originPaneId) return;
    commitInspectorState({ ...current, originPaneId: pane.pane_id });
  }, [
    commitInspectorState,
    hasWorkspaceSurface,
    operationalShortcutsEnabled,
    s,
  ]);
  // Search keeps the current pane listed for context, but focusing it is a
  // no-op, so selection lands on the first entry a jump can actually reach.
  useEffect(() => {
    if (!paneJumpOpen || paneJumpSearch === null) return;
    if (!paneJumpOptions[paneJumpIndexRef.current]?.current) return;
    const target = paneJumpOptions.findIndex((entry) => !entry.current);
    if (target >= 0) selectPaneJumpIndex(target);
  }, [paneJumpOpen, paneJumpOptions, paneJumpSearch, selectPaneJumpIndex]);
  useEffect(() => {
    if (paneJumpOpen && paneJumpSearch === null && paneJumpOptions.length === 0)
      closePaneJump();
    if (paneJumpIndexRef.current >= paneJumpOptions.length) {
      selectPaneJumpIndex(paneJumpOptions.length - 1);
    }
  }, [
    closePaneJump,
    paneJumpOpen,
    paneJumpOptions.length,
    paneJumpSearch,
    selectPaneJumpIndex,
  ]);
  useLayoutEffect(() => {
    const current = inspectorStateRef.current;
    if (!current) return;
    const workspace = resolveWorkspaceForScope(current.scope, s.workspaces);
    if (!workspace) {
      if (s.status === "connected" && s.lastRefresh > 0) {
        fileQuickOpenRequestRef.current += 1;
        inspectorReturnFocusRef.current = null;
        commitInspectorState(null);
        setActiveDiff(emptyActiveDiffSelection());
        setActiveFilePreview(emptyActiveFilePreviewSelection());
        setMobileView("session");
      }
      return;
    }
    if (workspace.workspace_id === current.scope.workspaceId) return;
    const scope = resourceScopeForWorkspace(
      connectionClient.connectionId,
      workspace,
    );
    commitInspectorState({ ...current, scope });
    if (current.view === "files" && activeFilePreview.entry) {
      loadInspectorFilePreview(workspace.workspace_id, activeFilePreview.entry);
    }
  }, [
    activeFilePreview.entry,
    commitInspectorState,
    connectionClient,
    loadInspectorFilePreview,
    setActiveFilePreview,
    s.lastRefresh,
    s.status,
    s.workspaces,
  ]);
  useEffect(() => {
    const current = inspectorStateRef.current;
    if (!current || !activeFilePreview.entry?.path) return;
    writeResourceFileSelection(
      worldLocalStorage,
      current.scope,
      activeFilePreview.entry.path,
    );
  }, [activeFilePreview.entry?.path, inspectorResourceStateKey]);
  useEffect(() => {
    if (!operationalShortcutsEnabled || !focusedWorkspace) return;
    const scope = resourceScopeForWorkspace(
      connectionClient.connectionId,
      focusedWorkspace,
    );
    const resourceKey = resourceOwnerKey(scope);
    if (
      !inspectorState?.open ||
      !sameResourceOwner(inspectorState.scope, scope)
    ) {
      void prefetchFileExplorerWorkspace(
        focusedWorkspace.workspace_id,
        connectionClient,
        resourceKey,
      );
    }
    if (
      !inspectorState?.open ||
      !sameResourceOwner(inspectorState.scope, scope)
    ) {
      void prefetchDiffViewerWorkspace(
        focusedWorkspace.workspace_id,
        connectionClient,
        resourceKey,
      );
    }
  }, [
    connectionClient,
    focusedWorkspace,
    inspectorState,
    operationalShortcutsEnabled,
  ]);
  return {
    ...ctx,
    closePaneJump,
    selectPaneJumpIndex,
    commitPaneJump,
    movePaneJumpSelection,
    defaultPaneJumpIndex,
    openPaneJumpSearch,
    changePaneJumpSearch,
  };
}
