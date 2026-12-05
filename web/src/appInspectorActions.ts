import { clock } from "./clock";
import {
  emptyActiveDiffSelection,
  emptyActiveFilePreviewSelection,
} from "./appSettings";
import { type OpenInspectorOptions } from "./components/inspectorCheckout";
import { bridge } from "./api";
import {
  annotationDraftStorageKey,
  reviewAgentPanes,
  type ReviewAnnotation,
} from "./annotations";
import { worldLocalStorage } from "./browserStorage";
import { activeTerminalInput } from "./activeTerminalInput";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { requestFilePreview } from "./components/fileExplorerResources";
import {
  connectionSnapshot,
  shallowEqual,
  store,
  useStoreSelector,
} from "./store";
import { useAppShellTopology } from "./appShellTopology";
import type { FileExplorerEntry } from "./types";
import {
  type InspectorView,
  inspectorMaximumSize,
  normalizeInspectorViews,
  readInspectorPreferences,
  readResourceFileSelection,
  resolveWorkspaceForScope,
  resourceScopeForWorkspace,
  resourceStateKey,
  sameResourceOwner,
  type ResourceScope,
  type WorkspaceInspectorState,
  writeInspectorPreferences,
} from "./workspaceResource";
import { useWorldTabColors } from "./world/useTerminalColors";
import { useWorldTabPin } from "./world/useDeskPins";
import type { useAppTerminalPresentations } from "./App";

export type AppInspectorActionsScope = ReturnType<
  typeof useAppTerminalPresentations
>;

export function useAppInspectorActions(ctx: AppInspectorActionsScope) {
  const {
    revealTerminal,
    operations,
    connectionClient,
    mobile,
    setMobileView,
    setSidebarHidden,
    inspectorState,
    setInspectorState,
    inspectorStateRef,
    annotationScope,
    annotationScopeRef,
    selectAnnotationDraft,
    updateAnnotationDraft,
    annotationRuntimeGeneration,
    setAnnotationRuntimeGeneration,
    annotationsOpen,
    setAnnotationsOpen,
    setFocusedAnnotationId,
    annotationPreferredPaneId,
    setAnnotationPreferredPaneId,
    setDeliveredPaneId,
    setAnnotationDeliveryBusy,
    annotationAwaitingFocusRef,
    inspectorFocusRequestRef,
    finishInspectorFocus,
    inspectorReturnFocusRef,
    inspectorStageRef,
    setActiveDiff,
    setActiveFilePreview,
    fileQuickOpenRequestRef,
  } = ctx;
  const inspectorResourceStateKey = inspectorState
    ? resourceStateKey(inspectorState.scope)
    : null;
  const annotationStorageKey = annotationScope
    ? annotationDraftStorageKey(annotationScope)
    : null;
  const annotationNavigation = useStoreSelector((state) => {
    const snapshot = annotationScope
      ? connectionSnapshot(state, annotationScope.connectionId)
      : state;
    return {
      activeConnectionId: snapshot.activeConnectionId,
      serverRuntimeGeneration: snapshot.serverRuntimeGeneration,
      navigationMode: snapshot.navigationMode,
      browserNavigation: snapshot.browserNavigation,
      status: snapshot.status,
      terminalAttachEpoch: snapshot.terminalAttachEpoch,
      connections: snapshot.connections,
    };
  }, shallowEqual);
  const annotationTopology = useAppShellTopology(annotationNavigation);
  const annotationSnapshot = useMemo(
    () => ({ ...annotationNavigation, ...annotationTopology }),
    [annotationNavigation, annotationTopology],
  );
  const annotationClient = useMemo(() => {
    void annotationSnapshot.status;
    void annotationSnapshot.terminalAttachEpoch;
    return annotationScope && annotationRuntimeGeneration !== null
      ? bridge.connection(
          annotationScope.connectionId,
          annotationRuntimeGeneration,
        )
      : null;
  }, [
    annotationScope,
    annotationRuntimeGeneration,
    annotationSnapshot.status,
    annotationSnapshot.terminalAttachEpoch,
  ]);
  const annotationWorkspace = annotationScope
    ? resolveWorkspaceForScope(annotationScope, annotationSnapshot.workspaces)
    : undefined;
  useEffect(() => {
    if (!annotationScope || annotationRuntimeGeneration === null) return;
    const owner = annotationSnapshot.connections.find(
      (connection) => connection.id === annotationScope.connectionId,
    );
    if (owner?.generation === annotationRuntimeGeneration) return;
    // Retire the surface, retaining its draft. Reopening is an explicit
    // choice of the replacement runtime; focus changes never retarget it.
    setAnnotationsOpen(false);
    setAnnotationDeliveryBusy(false);
    annotationAwaitingFocusRef.current = null;
  }, [
    annotationScope,
    annotationRuntimeGeneration,
    annotationSnapshot.connections,
  ]);
  const annotationAgentPanes = useMemo(
    () =>
      reviewAgentPanes(
        annotationSnapshot.panes,
        annotationWorkspace?.workspace_id ?? "",
        annotationPreferredPaneId,
      ),
    [
      annotationPreferredPaneId,
      annotationWorkspace?.workspace_id,
      annotationSnapshot.panes,
    ],
  );
  const commitAnnotations = useCallback(
    (
      update:
        | ReviewAnnotation[]
        | ((current: ReviewAnnotation[]) => ReviewAnnotation[]),
    ) => {
      if (!annotationScope) return;
      updateAnnotationDraft(annotationScope, update);
    },
    [annotationScope, updateAnnotationDraft],
  );
  const setAnnotationDraftScope = useCallback(
    (scope: ResourceScope, open = false, preferredPaneId?: string) => {
      setAnnotationRuntimeGeneration(
        store
          .get()
          .connections.find(
            (connection) => connection.id === scope.connectionId,
          )?.generation ?? null,
      );
      const changed = selectAnnotationDraft(scope);
      setAnnotationsOpen(open);
      if (changed) {
        setFocusedAnnotationId(null);
        setAnnotationPreferredPaneId(preferredPaneId);
        setDeliveredPaneId(null);
        setAnnotationDeliveryBusy(false);
      } else if (preferredPaneId !== undefined) {
        setAnnotationPreferredPaneId(preferredPaneId);
      }
    },
    [selectAnnotationDraft],
  );

  const commitInspectorState = useCallback(
    (next: WorkspaceInspectorState | null) => {
      inspectorStateRef.current = next;
      setInspectorState(next);
    },
    [],
  );
  const updateInspectorState = useCallback(
    (
      update: (
        current: WorkspaceInspectorState | null,
      ) => WorkspaceInspectorState | null,
    ) => {
      const next = update(inspectorStateRef.current);
      inspectorStateRef.current = next;
      setInspectorState(next);
    },
    [],
  );
  const activateTerminalSurface = useCallback(() => {
    updateInspectorState((current) =>
      current && (mobile || current.expanded)
        ? { ...current, open: false }
        : current,
    );
    setAnnotationsOpen(false);
    setMobileView("session");
    if (!mobile) {
      clock.requestAnimationFrame(() => {
        activeTerminalInput(document)?.focus({ preventScroll: true });
      });
    }
  }, [mobile, updateInspectorState]);
  // A terminal World opens in Spaces shows, whatever Inspector was open
  // over it: only a new request reveals, never a re-render or a resize.
  const revealedTerminal = useRef(revealTerminal);
  useEffect(() => {
    if (revealTerminal === revealedTerminal.current) return;
    revealedTerminal.current = revealTerminal;
    activateTerminalSurface();
  }, [revealTerminal, activateTerminalSurface]);
  const toggleSidebar = useCallback(() => {
    setMobileView("session");
    setSidebarHidden((value) => !value);
  }, []);
  const openWorkspaces = useCallback(() => {
    setSidebarHidden(false);
    if (mobile) {
      setMobileView("workspaces");
      return;
    }
    clock.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(".workspace-tree-panel")?.focus();
    });
  }, [mobile]);
  const loadInspectorFilePreview = useCallback(
    (
      workspaceId: string,
      entry: FileExplorerEntry,
      fragment?: string,
      line?: number,
    ) => {
      const requestId = fileQuickOpenRequestRef.current + 1;
      fileQuickOpenRequestRef.current = requestId;
      setActiveFilePreview({
        entry,
        fragment,
        line,
        preview: null,
        loading: true,
        error: null,
      });
      void requestFilePreview(workspaceId, entry.path, {
        client: connectionClient,
        refresh: true,
      })
        .then((preview) => {
          if (
            !connectionClient.isCurrent() ||
            fileQuickOpenRequestRef.current !== requestId
          ) {
            return;
          }
          setActiveFilePreview({
            entry,
            fragment,
            line,
            preview,
            loading: false,
            error: null,
          });
        })
        .catch((error) => {
          if (
            !connectionClient.isCurrent() ||
            fileQuickOpenRequestRef.current !== requestId
          ) {
            return;
          }
          setActiveFilePreview({
            entry,
            fragment,
            line,
            preview: null,
            loading: false,
            error: error instanceof Error ? error.message : String(error),
          });
        });
    },
    [connectionClient, setActiveFilePreview],
  );
  const openInspector = useCallback(
    (
      view: InspectorView,
      workspaceId?: string,
      options: OpenInspectorOptions = {},
    ) => {
      const snapshot = operations.get();
      const availableViews = normalizeInspectorViews(options.availableViews);
      const admittedView = availableViews.includes(view)
        ? view
        : availableViews[0];
      const workspace = workspaceId
        ? snapshot.workspaces.find(
            (candidate) => candidate.workspace_id === workspaceId,
          )
        : snapshot.workspaces.find((candidate) => candidate.focused);
      if (!workspace) {
        store.notify({
          kind: "error",
          message: `Cannot open ${
            view === "files"
              ? "Files"
              : view === "changes"
                ? "Changes"
                : view === "commits"
                  ? "Commits"
                  : "History"
          }`,
          detail: "The target workspace is no longer open.",
        });
        return;
      }

      const focusInspector = options.focusInspector ?? true;
      inspectorReturnFocusRef.current =
        focusInspector && document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const scope = resourceScopeForWorkspace(
        connectionClient.connectionId,
        workspace,
      );
      if (
        !annotationScopeRef.current ||
        annotationScopeRef.current.workspaceId !== scope.workspaceId ||
        !sameResourceOwner(annotationScopeRef.current, scope)
      ) {
        setAnnotationDraftScope(scope, annotationsOpen);
      }
      const current = inspectorStateRef.current;
      const sameOwner = !!current && sameResourceOwner(current.scope, scope);
      const stageWidth = inspectorStageRef.current?.clientWidth ?? 0;
      const preferences = readInspectorPreferences(worldLocalStorage, scope, {
        rightSize: stageWidth > 0 ? stageWidth * 0.42 : undefined,
      });
      const dock = sameOwner ? current.dock : preferences.dock;
      const preferredSize = sameOwner
        ? current.size
        : dock === "right"
          ? preferences.rightSize
          : preferences.bottomSize;
      const stageHeight = inspectorStageRef.current?.clientHeight ?? 0;
      const clampToDock =
        (dock === "right" && stageWidth >= 1000) ||
        (dock === "bottom" && stageHeight > 0);
      const size = clampToDock
        ? Math.min(
            preferredSize,
            inspectorMaximumSize(dock, stageWidth, stageHeight),
          )
        : preferredSize;
      const originPane = options.originPaneId
        ? snapshot.panes.find((pane) => pane.pane_id === options.originPaneId)
        : snapshot.panes.find(
            (pane) =>
              pane.workspace_id === workspace.workspace_id && pane.focused,
          );
      const returnTabId =
        originPane?.tab_id ?? workspace.active_tab_id ?? current?.returnTabId;
      const nextState: WorkspaceInspectorState = {
        scope,
        open: true,
        view: admittedView,
        ...(options.availableViews ? { availableViews } : {}),
        dock,
        size,
        expanded: sameOwner ? current.expanded : preferences.expanded,
        returnTabId,
        originPaneId: options.originPaneId,
        initialDirectory: options.initialDirectory,
      };

      if (!workspace.focused)
        void operations.focusWorkspace(workspace.workspace_id);
      if (!sameOwner) {
        fileQuickOpenRequestRef.current += 1;
        setActiveDiff(emptyActiveDiffSelection());
        setActiveFilePreview(emptyActiveFilePreviewSelection());
      }
      inspectorFocusRequestRef.current = focusInspector
        ? { state: nextState, source: document.activeElement }
        : null;
      commitInspectorState(nextState);
      writeInspectorPreferences(worldLocalStorage, nextState);
      if (mobile) setMobileView(admittedView);
      if (focusInspector) clock.requestAnimationFrame(finishInspectorFocus);

      const selectedPath =
        options.path ??
        (admittedView === "files" && options.initialDirectory === undefined
          ? readResourceFileSelection(worldLocalStorage, scope)
          : undefined);
      if (admittedView === "files" && !selectedPath) {
        fileQuickOpenRequestRef.current += 1;
        setActiveFilePreview(emptyActiveFilePreviewSelection());
      }
      if (admittedView !== "files" || !selectedPath) return;
      const entry =
        options.entry ??
        ({
          name: selectedPath.split("/").filter(Boolean).pop() ?? selectedPath,
          path: selectedPath,
          type: "file",
          size: 0,
          mtime_ms: 0,
          hidden:
            selectedPath.split("/").filter(Boolean).pop()?.startsWith(".") ??
            false,
        } satisfies FileExplorerEntry);
      loadInspectorFilePreview(
        workspace.workspace_id,
        entry,
        options.fragment,
        options.line,
      );
    },
    [
      operations,
      commitInspectorState,
      connectionClient.connectionId,
      finishInspectorFocus,
      loadInspectorFilePreview,
      setActiveFilePreview,
      mobile,
      annotationsOpen,
      annotationScopeRef,
      setAnnotationDraftScope,
    ],
  );
  const openAnnotations = useCallback(
    (workspaceId?: string, preferredPaneId?: string) => {
      const snapshot = operations.get();
      const workspace = workspaceId
        ? snapshot.workspaces.find(
            (candidate) => candidate.workspace_id === workspaceId,
          )
        : snapshot.workspaces.find((candidate) => candidate.focused);
      if (!workspace) return;
      const scope = resourceScopeForWorkspace(
        connectionClient.connectionId,
        workspace,
      );
      setAnnotationDraftScope(scope, true, preferredPaneId);
      annotationAwaitingFocusRef.current = workspace.focused ? null : scope;
      if (!workspace.focused)
        void operations.focusWorkspace(workspace.workspace_id);
      if (mobile) setMobileView("annotations");
    },
    [
      connectionClient.connectionId,
      mobile,
      setAnnotationDraftScope,
      operations,
    ],
  );
  const worldTabColors = useWorldTabColors();
  const worldTabPin = useWorldTabPin();
  return {
    ...ctx,
    inspectorResourceStateKey,
    annotationStorageKey,
    annotationSnapshot,
    annotationClient,
    annotationWorkspace,
    annotationAgentPanes,
    commitAnnotations,
    setAnnotationDraftScope,
    commitInspectorState,
    updateInspectorState,
    activateTerminalSurface,
    toggleSidebar,
    openWorkspaces,
    loadInspectorFilePreview,
    openInspector,
    openAnnotations,
    worldTabColors,
    worldTabPin,
  };
}
