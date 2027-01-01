import { inspectorFileEntry } from "../components/inspectorCheckout";
import { useHostConnectionNotice } from "./HostConnectionNotice";
import { emptyDiff, emptyFile } from "./inspectorEmptySelections";
import { useInspectorFileIntent } from "./useInspectorFileIntent";
import { useChatOpening } from "./useChatOpening";
import { useCoreRuntimeConnection } from "./runtimeHooks";
import { useCoreSeen } from "./coreSeen";
import { coreSharedOf } from "./coreShared";
import { TerminalAppearanceEditor } from "./TerminalAppearanceEditor";
import { terminalAppearance, usePublishedTerminals } from "./appearance";
import { agentHasNoWorktree, useAgentWorktree } from "../useAgentWorktree";
import { requestChatInputFocus } from "../chatFocus";
import type { ManagedWindowControls } from "./windows/WindowControls";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  createReviewAnnotation,
  reanchorDiffReviewAnnotations,
  reanchorFileReviewAnnotations,
  type NewReviewAnnotation,
  type ReviewAnnotation,
} from "../annotations";
import { worldLocalStorage } from "../browserStorage";
import { type ActiveDiffSelection } from "../components/DiffViewerPanel";
import { requestFilePreview } from "../components/fileExplorerResources";
import {
  fileViewerPath,
  useFileViewerStore,
  useViewerTreeFolders,
} from "./fileViewer/fileViewerState";
import type { ActiveFilePreviewSelection } from "../components/FilePreviewContent";
import { lazyWithReload } from "../lazyWithReload";
import { InspectorLoadingShell } from "../components/InspectorLoadingShell";
import { ThemeScope } from "../themeScope";
import { AgentIdentityChoices } from "./AgentIdentityChoices";
import { AgentProfileLink } from "./AgentProfileLink";
import { AgentMemoryLink } from "./memory/AgentMemoryLink";
import { InspectorPaneSelector } from "./InspectorPaneSelector";
import {
  OperationalContext,
  connectionSnapshot,
  shallowEqual,
  store,
  useStoreSelector,
} from "../store";
import type { FileExplorerEntry, GitDiffEntry } from "../types";
import {
  connectionClientScopeKey,
  ResourceConnectionClientContext,
  useConnectionClient,
} from "../useConnectionClient";
import { useReviewAnnotationDraft } from "../useReviewAnnotationDraft";
import {
  readResourceFileSelection,
  resourceScopeForWorkspace,
  resourceStateKey,
  writeInspectorPreferences,
  writeResourceFileSelection,
  type InspectorDock,
  type InspectorView,
  type WorkspaceInspectorState,
  WORKSPACE_ANNOTATION_REQUEST_EVENT,
  type WorkspaceAnnotationRequest,
} from "../workspaceResource";
import {
  worldInspectorWindowId,
  type WorldInspectorConversation,
} from "./worldTerminalPresentation";
import { useArtefactFileRequests } from "./artefactOpen";
import {
  INSPECTOR_TERMINAL_FILE_EVENT,
  inspectorTerminalFileAdmitted,
  type InspectorTerminalFileRequest,
} from "./inspectorTerminalHandoff";
import { townInspectorPortrait } from "./town/townAppearance";
import { useAgentContextFill } from "./agentContextFill";
import {
  loadedWorkspaceInspector,
  loadWorkspaceInspector,
  registerWorkspaceInspectorLoader,
} from "./inspectorPreload";

registerWorkspaceInspectorLoader(loadWorkspaceInspector);
const WorkspaceInspectorHost = lazyWithReload("workspace-inspector", () =>
  loadWorkspaceInspector().then((module) => ({
    default: module.WorkspaceInspectorHost,
  })),
);

export default function WorldInspectorConversationView(
  props: Parameters<typeof InspectorResources>[0],
) {
  const core = useCoreRuntimeConnection(props.conversation.connectionId);
  return (
    <OperationalContext.Provider
      value={{
        connectionId: props.conversation.connectionId,
        runtimeGeneration: props.conversation.runtimeGeneration,
        ...(core
          ? {
              resourceTopology: {
                workspaces: core.snapshot?.workspaces ?? [],
                tabs: core.snapshot?.tabs ?? [],
                panes: core.snapshot?.panes ?? [],
              },
            }
          : {}),
      }}
    >
      <InspectorResources {...props} />
    </OperationalContext.Provider>
  );
}

function InspectorResources({
  conversation,
  target,
  floating,
  terminalActive,
  embedded = false,
  onChange: patchConversation,
  onClose,
  onDockOut,
  onDockIn,
  onFocus,
  windowControls,
  terminalColor,
  townSkin = false,
  onWindowMaximize,
  windowMaximized = false,
  onTerminalPortalChange,
  onBind,
  onSelectPane,
  terminal,
}: {
  /** Terminal for a runtime World does not show through Herdr (herdr-core). */
  terminal?: ReactNode;
  /**
   * The window is shown but its host's session has not loaded this
   * workspace yet (a window restored on page load, on a host not yet opened):
   * load that host's session, without focusing anything there.
   */
  onBind?(): void;
  conversation: WorldInspectorConversation;
  target: Element | null;
  floating: boolean;
  terminalActive: boolean;
  embedded?: boolean;
  onChange(
    change: Partial<WorldInspectorConversation>,
    options?: { preserveFocus: boolean },
  ): void;
  onClose(): void;
  onDockOut?(): void;
  onDockIn?(): void;
  onFocus?(): void;
  windowControls?: ManagedWindowControls;
  terminalColor?: ManagedWindowControls["color"];
  /** Town draws the agent with its Town portrait, as the town shows it. */
  townSkin?: boolean;
  onWindowMaximize?(): void;
  windowMaximized?: boolean;
  onTerminalPortalChange(element: HTMLDivElement | null): void;
  /** Show another pane of this window's tab (World-only, from the title map). */
  onSelectPane?(paneId: string): void;
}) {
  const baseConnectionClient = useConnectionClient();
  const portalOwnerRef = useRef<HTMLDivElement | null>(null);
  if (!portalOwnerRef.current) {
    portalOwnerRef.current = document.createElement("div");
    portalOwnerRef.current.className = "world-inspector-transfer-owner";
  }
  const portalOwner = portalOwnerRef.current;
  useLayoutEffect(() => {
    const destination = target ?? document.body;
    if (portalOwner.parentElement !== destination) {
      destination.appendChild(portalOwner);
    }
    portalOwner.style.display = target ? "contents" : "none";
  }, [portalOwner, target]);
  useLayoutEffect(
    () => () => {
      portalOwner.remove();
    },
    [portalOwner],
  );
  const runtimeKey = connectionClientScopeKey(
    baseConnectionClient,
    "world-inspector",
  );
  const appearance = usePublishedTerminals();
  // An agent window's context fill, under its icon in the bar.
  const contextFill = useAgentContextFill(
    conversation.context.kind === "agent" && conversation.paneId
      ? {
          connectionId: conversation.connectionId,
          generation: conversation.runtimeGeneration,
          paneId: conversation.paneId,
        }
      : null,
  );
  const hostTopology = useStoreSelector(
    (snapshot) => ({
      workspaces: snapshot.workspaces,
      tabs: snapshot.tabs,
      panes: snapshot.panes,
      status: snapshot.status,
      catalogueReady: snapshot.catalogueReady,
    }),
    shallowEqual,
  );
  // A herdr-core window (Files and Changes) reads World's observation of
  // its core: there is no Herdr session for it.
  const core = useCoreRuntimeConnection(conversation.connectionId);
  const coreLive =
    core !== null &&
    core.state === "ready" &&
    !core.stale &&
    core.generation === conversation.runtimeGeneration;
  const { workspaces, panes, tabs, status, catalogueReady } = core
    ? {
        workspaces: core.snapshot?.workspaces ?? [],
        tabs: core.snapshot?.tabs ?? [],
        panes: core.snapshot?.panes ?? [],
        status: coreLive ? ("connected" as const) : ("disconnected" as const), // its core's, not Herdr's
        catalogueReady: coreLive,
      }
    : hostTopology;
  const tabLabel = tabs.find((tab) => tab.tab_id === conversation.tabId)?.name;
  const workspace = workspaces.find(
    (candidate) => candidate.workspace_id === conversation.workspaceId,
  );
  const historyPane = conversation.paneId
    ? panes.find(
        (candidate) =>
          candidate.pane_id === conversation.paneId &&
          candidate.workspace_id === conversation.workspaceId &&
          candidate.tab_id === conversation.tabId,
      )
    : undefined;
  // An open, drawn agent window is a look like a peek: Herdr's apps see the
  // core agent's turn as seen (generation- and turn-qualified, coreSeen.ts).
  const coreShared =
    core && target && historyPane && conversation.context.kind === "agent"
      ? coreSharedOf(conversation.connectionId, core.generation, historyPane)
      : null;
  useCoreSeen(coreShared ? { ...coreShared, stale: !coreLive } : null);
  // The pane's viewer keeps its files, folders and checkout in page memory (#1988).
  const fileViewerStore = useFileViewerStore();
  const viewerPane = {
    connectionId: conversation.connectionId,
    paneId: conversation.paneId,
    workspaceId: conversation.workspaceId,
  };
  const treeFolders = useViewerTreeFolders(viewerPane);
  const worktree = useAgentWorktree(baseConnectionClient, {
    enabled: conversation.context.kind === "agent",
    active: ["files", "changes", "commits"].includes(conversation.view),
    paneId: conversation.paneId,
    terminalId: historyPane?.terminal_id,
    sessionFingerprint: conversation.agentSessionFingerprint,
    foregroundCwd: historyPane?.foreground_cwd,
    pageChoice: fileViewerStore.pane(viewerPane)?.worktree,
    onSelect: (id) => fileViewerStore.chooseWorktree(viewerPane, id),
  });
  const connectionClient = worktree.client;
  // With no worktree selected, absolute paths read on the host's Files rules.
  const hostClient = agentHasNoWorktree(worktree.view)
    ? baseConnectionClient
    : undefined;
  const { awaitingChat, chatPending, waitingName, cancelChatOpen } =
    useChatOpening({
      conversation,
      historyPane,
      target,
      client: baseConnectionClient,
      patchConversation,
    });
  const onChange = (change: Partial<WorldInspectorConversation>) => {
    if (change.view) {
      cancelChatOpen();
      patchConversation({
        ...change,
        ...(conversation.awaitChatSession !== undefined
          ? { awaitChatSession: false }
          : {}),
      });
    } else patchConversation(change);
  };
  const scope = useMemo(
    () =>
      workspace
        ? worktree.view?.selected
          ? {
              kind: "worktree" as const,
              connectionId: conversation.connectionId,
              workspaceId: workspace.workspace_id,
              repoKey:
                worktree.view.selected.gitCommonDir ??
                worktree.view.selected.canonicalRoot,
              checkoutKey: JSON.stringify([
                worktree.view.selected.gitCommonDir,
                worktree.view.selected.canonicalRoot,
              ]),
              checkoutPath: worktree.view.selected.canonicalRoot,
            }
          : resourceScopeForWorkspace(conversation.connectionId, workspace)
        : null,
    [conversation.connectionId, workspace, worktree.view?.selected],
  );
  // The Inspector itself when its code is already loaded (no loading shell);
  // chosen once per window, so the window never swaps component types.
  const [InspectorHost] = useState(
    () => loadedWorkspaceInspector() ?? WorkspaceInspectorHost,
  );
  // A preloaded Inspector still mounts one commit after its window, as the
  // lazy component does, so the window's Back layer registers before the
  // Inspector's own; that commit runs before paint, so no shell shows.
  const [hostReady, setHostReady] = useState(
    InspectorHost === WorkspaceInspectorHost,
  );
  useLayoutEffect(() => {
    if (!hostReady) setHostReady(true);
  }, [hostReady]);
  const [fileSelection, setFileSelection] =
    useState<ActiveFilePreviewSelection>(emptyFile);
  const [diffSelection, setDiffSelection] =
    useState<ActiveDiffSelection>(emptyDiff);
  const previewRequestRef = useRef(0);
  useEffect(
    () => () => {
      previewRequestRef.current += 1;
    },
    [],
  );
  const resourceClientKey = connectionClientScopeKey(connectionClient);
  const retainedResourceClientKey = useRef(resourceClientKey);
  // An absent binding during transport recovery cannot replace the displayed resource.
  if (connectionClient.agentWorktree !== null)
    retainedResourceClientKey.current = resourceClientKey;
  const resourceKey = JSON.stringify([
    scope ? resourceStateKey(scope) : null,
    retainedResourceClientKey.current,
    conversation.resourceIdentity,
  ]);
  const resourceBinding = useMemo(() => Symbol(resourceKey), [resourceKey]);
  const resourceBindingRef = useRef(resourceBinding);
  useLayoutEffect(() => {
    if (resourceBindingRef.current === resourceBinding) return;
    resourceBindingRef.current = resourceBinding;
    previewRequestRef.current += 1;
    setFileSelection(emptyFile());
    setDiffSelection(emptyDiff());
  }, [resourceBinding]);
  const terminalPortalChangeRef = useRef(onTerminalPortalChange);
  const focusRef = useRef(onFocus);
  terminalPortalChangeRef.current = onTerminalPortalChange;
  focusRef.current = onFocus;
  const setTerminalPortal = useCallback(
    (element: HTMLDivElement | null) =>
      terminalPortalChangeRef.current(element),
    [],
  );

  useEffect(() => {
    if (!target || !onFocus) return;
    const focusConversation = (event: Event) => {
      const clickedPaneId =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(
              ".pane-layout-cell, .pane-layout-single, .pane-switcher-button",
            )?.dataset.paneId
          : null;
      if (clickedPaneId && clickedPaneId !== conversation.paneId) return;
      if (
        event.target instanceof Element &&
        event.target.closest(".workspace-inspector-head.is-window-drag-handle")
      ) {
        return;
      }
      focusRef.current?.();
    };
    target.addEventListener("pointerdown", focusConversation, true);
    return () =>
      target.removeEventListener("pointerdown", focusConversation, true);
  }, [conversation.paneId, onFocus, target]);
  const {
    read: readAnnotationDraft,
    select: selectAnnotationDraft,
    update: updateAnnotationDraft,
  } = useReviewAnnotationDraft(runtimeKey);

  useEffect(() => {
    selectAnnotationDraft(scope);
  }, [scope, selectAnnotationDraft]);

  const loadFile = useCallback(
    (entry: FileExplorerEntry, fragment?: string, line?: number) => {
      const host = !!hostClient && entry.path.startsWith("/");
      const reader = (host && hostClient) || connectionClient;
      if (
        !workspace ||
        !reader.isCurrent() ||
        resourceBindingRef.current !== resourceBinding
      )
        return;
      const requestId = previewRequestRef.current + 1;
      previewRequestRef.current = requestId;
      const shown = { entry, fragment, line, ...(host ? { host } : {}) };
      setFileSelection({
        ...shown,
        preview: null,
        loading: true,
        error: null,
      });
      void requestFilePreview(workspace.workspace_id, entry.path, {
        client: reader,
        refresh: true,
      })
        .then((preview) => {
          if (!reader.isCurrent() || previewRequestRef.current !== requestId) {
            return;
          }
          setFileSelection({
            ...shown,
            preview,
            loading: false,
            error: null,
          });
        })
        .catch((cause) => {
          if (!reader.isCurrent() || previewRequestRef.current !== requestId) {
            return;
          }
          setFileSelection({
            ...shown,
            preview: null,
            loading: false,
            error: cause instanceof Error ? cause.message : String(cause),
          });
        });
    },
    [connectionClient, hostClient, workspace, resourceBinding],
  );

  // Files open in the room's file viewer beside this window, each held by
  // its absolute path on this connection, so Chat and Terminal stay here.
  const fileRoot =
    worktree.view?.selected?.canonicalRoot ??
    workspace?.worktree?.checkout_path ??
    workspace?.cwd;
  const agentWindowId = worldInspectorWindowId(conversation);
  const openInViewer = useCallback(
    (
      path: string,
      options: { line?: number; fragment?: string; error?: string } = {},
    ) => {
      if (!workspace) return;
      fileViewerStore.open({
        connectionId: conversation.connectionId,
        paneId: conversation.paneId,
        workspaceId: workspace.workspace_id,
        line: options.line,
        fragment: options.fragment,
        error: options.error,
        path: fileViewerPath(path, fileRoot),
        besideId: agentWindowId,
      });
    },
    [
      workspace,
      fileRoot,
      conversation.connectionId,
      conversation.paneId,
      agentWindowId,
      fileViewerStore,
    ],
  );

  useEffect(() => {
    const openTerminalFile = (event: Event) => {
      const request = (event as CustomEvent<InspectorTerminalFileRequest>)
        .detail;
      if (
        !request ||
        !target ||
        !workspace ||
        !conversation.availableViews.includes("files") ||
        !store
          .getConnection(conversation.connectionId)
          .workspaces.some(
            (candidate) => candidate.workspace_id === request.workspaceId,
          ) ||
        !inspectorTerminalFileAdmitted(
          request,
          conversation,
          connectionClient,
          connectionSnapshot(store.get(), conversation.connectionId).panes,
        )
      )
        return;
      event.preventDefault();
      openInViewer(request.path, { line: request.line });
    };
    window.addEventListener(INSPECTOR_TERMINAL_FILE_EVENT, openTerminalFile);
    return () =>
      window.removeEventListener(
        INSPECTOR_TERMINAL_FILE_EVENT,
        openTerminalFile,
      );
  }, [connectionClient, conversation, openInViewer, target, workspace]);

  useInspectorFileIntent(conversation.fileIntent, connectionClient, {
    root: fileRoot,
    worktreeRoot: worktree.view?.selected?.canonicalRoot,
    ready: !!(scope && workspace),
    consume: () => onChange({ fileIntent: undefined }),
    open: (entry, fragment, line) =>
      openInViewer(entry.path, { fragment, line }),
  });

  useArtefactFileRequests(conversation, !!(scope && workspace), (entry, line) =>
    openInViewer(entry.path, { line }),
  );

  useEffect(() => {
    if (conversation.view !== "files" || !scope || fileSelection.entry) return;
    const path = readResourceFileSelection(worldLocalStorage, scope);
    if (!path) return;
    const name = path.split("/").filter(Boolean).pop() ?? path;
    loadFile({
      name,
      path,
      type: "file",
      size: 0,
      mtime_ms: 0,
      hidden: name.startsWith("."),
    });
  }, [conversation.view, fileSelection.entry, loadFile, scope]);

  useEffect(() => {
    if (!scope || !fileSelection.entry?.path || fileSelection.unopened) return;
    writeResourceFileSelection(
      worldLocalStorage,
      scope,
      fileSelection.entry.path,
    );
  }, [fileSelection.entry?.path, fileSelection.unopened, scope]);

  // A shown window waiting for its host's session binds once that host is
  // connected (a reload may mount it first), and says it is loading,
  // instead of an empty frame until the agent is clicked.
  const connectionStatus = useStoreSelector((snapshot) => snapshot.status);
  const bindRequested = useRef(false);
  useEffect(() => {
    if (connectionStatus !== "connected") {
      bindRequested.current = false;
      return;
    }
    if (scope || !target || !onBind || bindRequested.current) return;
    bindRequested.current = true;
    onBind();
  }, [connectionStatus, onBind, scope, target]);

  const hostNotice = useHostConnectionNotice(conversation.connectionId);
  const focusNotice = conversation.focusError ? (
    <p className="agent-chat-error" role="alert">
      Could not focus this agent. {conversation.focusError}
    </p>
  ) : undefined;
  if (!scope)
    return createPortal(
      <InspectorLoadingShell
        title={conversation.label}
        context={conversation.context}
        chat={
          conversation.view === "history" ||
          conversation.awaitChatSession === true
        }
        dock={conversation.dock}
        floating={floating}
        windowControls={windowControls}
        onClose={onClose}
        notice={focusNotice}
      />,
      portalOwner,
      worldInspectorWindowId(conversation),
    );

  // A plain folder, not in Git, has no Changes or history (#2025): Files
  // shows it, and its tabs are simply absent.
  const plainFolder = worktree.view?.selected?.gitCommonDir === null;
  const availableViews = plainFolder
    ? conversation.availableViews.filter(
        (view) => view !== "changes" && view !== "commits",
      )
    : conversation.availableViews;
  const shownView =
    plainFolder &&
    (conversation.view === "changes" || conversation.view === "commits")
      ? "files"
      : conversation.view;
  const inspectorState: WorkspaceInspectorState = {
    scope,
    open: true,
    // While it learns whether Chat can open, the window is Chat's.
    view: chatPending ? "history" : shownView,
    availableViews,
    dock: conversation.dock,
    size: conversation.size,
    expanded: floating ? false : conversation.expanded,
    ...(conversation.paneId ? { originPaneId: conversation.paneId } : {}),
  };

  const changeView = (view: InspectorView) => {
    const next = { ...inspectorState, view };
    onChange({
      view,
      chatFocusIntent: view === "history" ? requestChatInputFocus() : null,
    });
    writeInspectorPreferences(worldLocalStorage, next);
  };
  const changeDock = (dock: InspectorDock) => {
    const next = { ...inspectorState, dock, expanded: false };
    onChange({ dock, expanded: false });
    writeInspectorPreferences(worldLocalStorage, next);
  };
  const changeExpanded = (expanded: boolean) => {
    const next = { ...inspectorState, expanded };
    onChange({ expanded });
    writeInspectorPreferences(worldLocalStorage, next);
  };
  const openFile = (path: string, fragment?: string) =>
    openInViewer(path, { fragment });
  // The Inspector's own file tabs (shown only without the viewer) still load
  // in place.
  const selectFileTab = (path: string) => {
    changeView("files");
    loadFile(inspectorFileEntry(path));
  };

  const openAnnotation = (annotation: ReviewAnnotation) => {
    window.dispatchEvent(
      new CustomEvent<WorkspaceAnnotationRequest>(
        WORKSPACE_ANNOTATION_REQUEST_EVENT,
        {
          detail: {
            connectionId: connectionClient.connectionId,
            generation: connectionClient.generation,
            runtimeGeneration: conversation.runtimeGeneration,
            workspaceId: scope.workspaceId,
            annotation,
          },
        },
      ),
    );
  };
  const createAnnotation = (input: NewReviewAnnotation) => {
    if (!connectionClient.isCurrent()) return;
    const annotation = createReviewAnnotation(input);
    updateAnnotationDraft(scope, (current) => [...current, annotation]);
    openAnnotation(annotation);
  };

  const presentationStale =
    status !== "connected" ||
    !catalogueReady ||
    (!core && !baseConnectionClient.isCurrent());
  // A worktree being re-read (its binding changed) holds only the views that
  // read it: Files, Changes and Commits. Chat and Terminal stay live; on Chat
  // nothing re-reads the worktree until one of those views opens.
  const worktreeStale = Boolean(
    worktree.view?.selected && !worktree.view.target,
  );
  const loadingShell = (
    <InspectorLoadingShell
      title={conversation.label}
      context={conversation.context}
      chat={conversation.view === "history" || chatPending}
      dock={conversation.dock}
      floating={floating}
      windowControls={windowControls}
      notice={focusNotice}
      onClose={onClose}
    />
  );
  const content = (
    <div
      tabIndex={
        !floating && target && conversation.view === "terminal" ? 0 : undefined
      }
      onFocus={(event) => {
        if (event.target === event.currentTarget) focusRef.current?.();
      }}
      className={
        floating
          ? "world-floating-inspector-content"
          : `workspace-stage world-inspector-stage inspector-dock-${conversation.dock} ${
              conversation.expanded ? "is-inspector-expanded" : ""
            }`
      }
    >
      <ResourceConnectionClientContext.Provider value={connectionClient}>
        <div
          className="workspace-inspector-slot"
          data-stale={presentationStale || undefined}
        >
          <Suspense fallback={loadingShell}>
            {hostReady ? (
              <InspectorHost
                state={inspectorState}
                visible={Boolean(target)}
                workspace={workspace}
                historyPane={historyPane}
                terminal={terminal}
                historySessionFingerprint={conversation.agentSessionFingerprint}
                chatPending={chatPending}
                notice={
                  focusNotice ??
                  hostNotice ??
                  (awaitingChat && !chatPending ? (
                    // One plain line; the bar's Chat and Terminal buttons
                    // are the choice, so it asks nothing.
                    <p className="world-inspector-chat-wait" role="status">
                      Showing Terminal until Chat can read {waitingName}
                      &apos;s conversation. Chat opens here then.
                    </p>
                  ) : undefined)
                }
                chatFocusIntent={conversation.chatFocusIntent}
                fileSelection={fileSelection}
                previewRequestRef={previewRequestRef}
                diffSelection={diffSelection}
                connectionClient={connectionClient}
                hostConnectionClient={hostClient}
                onFileSelectionChange={(selection) => {
                  // A link that could not open carries only its reason.
                  if (
                    (selection.unopened ||
                      (selection.host
                        ? baseConnectionClient
                        : connectionClient
                      ).isCurrent()) &&
                    resourceBindingRef.current === resourceBinding
                  )
                    setFileSelection(selection);
                }}
                onDiffSelectionChange={(selection) => {
                  if (
                    connectionClient.isCurrent() &&
                    resourceBindingRef.current === resourceBinding
                  )
                    setDiffSelection(selection);
                }}
                onOpenDiffFile={(entry) => entry && openFile(entry.path)}
                annotations={readAnnotationDraft(scope)}
                onCreateAnnotation={createAnnotation}
                onReanchorFileAnnotations={(path, text) =>
                  updateAnnotationDraft(scope, (current) =>
                    reanchorFileReviewAnnotations(current, path, text),
                  )
                }
                onReanchorDiffAnnotations={(
                  path: string,
                  kind: GitDiffEntry["kind"],
                  patch: string,
                ) =>
                  updateAnnotationDraft(scope, (current) =>
                    reanchorDiffReviewAnnotations(current, path, kind, patch),
                  )
                }
                onEditAnnotation={(id) => {
                  const annotation = readAnnotationDraft(scope).find(
                    (candidate) => candidate.id === id,
                  );
                  if (annotation) openAnnotation(annotation);
                }}
                onSelectFileTab={selectFileTab}
                onOpenDocument={openFile}
                onOpenFileInViewer={openInViewer}
                treeFolders={treeFolders}
                onRefreshFile={() => {
                  if (fileSelection.entry) {
                    loadFile(
                      fileSelection.entry,
                      fileSelection.fragment,
                      fileSelection.line,
                    );
                  }
                }}
                onTerminalPortalChange={
                  terminalActive ? setTerminalPortal : undefined
                }
                onViewChange={changeView}
                onDockChange={changeDock}
                onExpandedChange={changeExpanded}
                windowControls={windowControls}
                terminalColor={terminalColor}
                agentSettings={
                  conversation.tabId &&
                  conversation.paneId &&
                  conversation.terminalId &&
                  terminalColor ? (
                    <TerminalAppearanceEditor
                      key={JSON.stringify([
                        conversation.connectionId,
                        conversation.runtimeGeneration,
                        conversation.tabId,
                        conversation.paneId,
                        conversation.terminalId,
                      ])}
                      connectionId={conversation.connectionId}
                      generation={conversation.runtimeGeneration}
                      tabId={conversation.tabId}
                      paneId={conversation.paneId}
                      terminalId={conversation.terminalId}
                      tabTerminals={
                        panes.some((pane) => pane.tab_id === conversation.tabId)
                          ? panes
                              .filter(
                                (pane) => pane.tab_id === conversation.tabId,
                              )
                              .map((pane) => pane.terminal_id)
                          : [conversation.terminalId]
                      }
                      workspaceIds={workspaces.map(
                        (workspace) => workspace.workspace_id,
                      )}
                      tabName={
                        tabLabel ?? conversation.context.tabName ?? "Terminal"
                      }
                      color={terminalColor}
                      disabled={presentationStale}
                    >
                      {conversation.context.kind === "agent" ? (
                        <>
                          <AgentProfileLink
                            connectionId={conversation.connectionId}
                            terminalId={conversation.terminalId}
                          />
                          <AgentMemoryLink
                            harness={conversation.context.agent}
                            connectionId={conversation.connectionId}
                            agentId={conversation.paneId}
                          />
                          <AgentIdentityChoices
                            connectionId={conversation.connectionId}
                            terminalId={conversation.terminalId}
                          />
                        </>
                      ) : null}
                    </TerminalAppearanceEditor>
                  ) : undefined
                }
                paneMap={
                  <InspectorPaneSelector
                    conversation={conversation}
                    tabs={tabs}
                    panes={panes}
                    onSelect={onSelectPane}
                  />
                }
                onWindowMaximize={onWindowMaximize}
                windowMaximized={windowMaximized}
                onDockOut={floating ? undefined : onDockOut}
                onDockIn={floating ? onDockIn : undefined}
                controlMode={floating ? "floating" : "docked"}
                windowMovable={!floating && !embedded}
                onClose={onClose}
                onBack={() => {
                  if (conversation.view === "files") {
                    previewRequestRef.current += 1;
                    setFileSelection(emptyFile());
                    writeResourceFileSelection(worldLocalStorage, scope, null);
                  } else {
                    setDiffSelection(emptyDiff());
                  }
                }}
                context={{
                  ...(townSkin && conversation.context.kind === "agent"
                    ? {
                        ...conversation.context,
                        ...townInspectorPortrait(conversation),
                      }
                    : conversation.context),
                  contextFill: presentationStale ? null : contextFill,
                  tabName:
                    tabLabel ?? conversation.context.tabName ?? "Terminal",
                  appearanceAvatar:
                    conversation.paneId &&
                    conversation.terminalId &&
                    conversation.tabId
                      ? presentationStale
                        ? undefined
                        : terminalAppearance(
                            appearance,
                            conversation.connectionId,
                            conversation.terminalId,
                          )?.avatar
                      : undefined,
                }}
                agentWorktree={worktree.view}
                presentationStale={presentationStale}
                worktreeStale={worktreeStale}
              />
            ) : (
              loadingShell
            )}
          </Suspense>
        </div>
      </ResourceConnectionClientContext.Provider>
    </div>
  );

  return createPortal(
    // Town's dark theme also covers code viewers. Keep the provider mounted
    // across resource changes to preserve the Inspector.
    <ThemeScope.Provider value={townSkin ? "dark" : null}>
      {content}
    </ThemeScope.Provider>,
    portalOwner,
    worldInspectorWindowId(conversation),
  );
}
