import { inspectorFileEntry } from "../components/inspectorCheckout";
import { useInspectorFileIntent } from "./useInspectorFileIntent";
import { watchConversation } from "../conversationWatch";
import { harnessLabel } from "./agentProfiles";
import { WorldLoader } from "./WorldLoader";
import { useCoreRuntimeConnection } from "./runtimeHooks";
import { worldRuntimeStore } from "./runtimeStore";
import { useCoreSeen } from "./coreSeen";
import { coreSharedOf } from "./coreShared";
import { useEffectCallback } from "../useEffectCallback";
import type { Conversation } from "../components/chat/types";
import { TerminalAppearanceEditor } from "./TerminalAppearanceEditor";
import { terminalAppearance, usePublishedTerminals } from "./appearance";
import { useAgentWorktree } from "../useAgentWorktree";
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
import type { ActiveFilePreviewSelection } from "../components/FilePreviewContent";
import { lazyWithReload } from "../lazyWithReload";
import { InspectorLoadingShell } from "../components/InspectorLoadingShell";
import { ThemeScope } from "../themeScope";
import { AgentIdentityChoices } from "./AgentIdentityChoices";
import { AgentProfileLink } from "./AgentProfileLink";
import { AgentMemoryLink } from "./memory/AgentMemoryLink";
import { InspectorPaneMap } from "../components/InspectorPaneMap";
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
  chatOpeningPane,
  worldInspectorWindowId,
  type WorldInspectorConversation,
} from "./worldTerminalPresentation";
import { useArtefactFileRequests } from "./artefactOpen";
import {
  INSPECTOR_TERMINAL_FILE_EVENT,
  inspectorTerminalFileAdmitted,
  type InspectorTerminalFileRequest,
} from "./inspectorTerminalHandoff";
import { townTerminalPortrait } from "./town/townAppearance";
import { useAgentContextFill } from "./agentContextFill";
import {
  loadedWorkspaceInspector,
  registerWorkspaceInspectorLoader,
  workspaceInspectorLoaded,
} from "./inspectorPreload";

/**
 * Town's portrait of the agent for the Inspector header, shown 32 × 44: 2.2
 * CSS pixels per pixel of today's character (town/townAppearance.ts).
 */
function inspectorPortrait(at: Parameters<typeof townTerminalPortrait>[0]) {
  const { src, closeup } = townTerminalPortrait(at, 2.2);
  return { portrait: src, portraitSmooth: closeup };
}

const loadWorkspaceInspector = () =>
  import("../components/WorkspaceInspectorHost").then((module) => {
    workspaceInspectorLoaded(module.WorkspaceInspectorHost);
    return module;
  });
registerWorkspaceInspectorLoader(loadWorkspaceInspector);

const WorkspaceInspectorHost = lazyWithReload("workspace-inspector", () =>
  loadWorkspaceInspector().then((module) => ({
    default: module.WorkspaceInspectorHost,
  })),
);

const emptyDiff = (): ActiveDiffSelection => ({
  entry: null,
  file: null,
  loading: false,
  error: null,
  entries: [],
  files: {},
  fileErrors: {},
  summaryLoading: false,
});

const emptyFile = (): ActiveFilePreviewSelection => ({
  entry: null,
  preview: null,
  loading: false,
  error: null,
});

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
  onResourceFocus,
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
  onChange(change: Partial<WorldInspectorConversation>): void;
  onClose(): void;
  onDockOut?(): void;
  onDockIn?(): void;
  onFocus?(): void;
  onResourceFocus(): void;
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
  const tabLabel = tabs.find((tab) => tab.tab_id === conversation.tabId)?.label;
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
  const worktree = useAgentWorktree(baseConnectionClient, {
    enabled: conversation.context.kind === "agent",
    active: ["files", "changes", "commits"].includes(conversation.view),
    paneId: conversation.paneId,
    terminalId: historyPane?.terminal_id,
    sessionFingerprint: conversation.agentSessionFingerprint,
    foregroundCwd: historyPane?.foreground_cwd,
  });
  const connectionClient = worktree.client;
  const cancelChatOpen = useRef(() => {});
  const updateChatOpening = useEffectCallback(patchConversation);
  const openingReplaced =
    historyPane &&
    (historyPane.terminal_id !== conversation.terminalId ||
      historyPane.agent !== conversation.context.agent);
  const awaitingChat =
    Boolean(target) &&
    conversation.awaitChatSession === true &&
    conversation.view === "terminal" &&
    conversation.availableViews.includes("history") &&
    Boolean(historyPane) &&
    !openingReplaced;
  const reportedSession = historyPane?.agent_session?.value ?? null;
  // When this window began waiting for its Chat (presentation only).
  const [awaitSince, setAwaitSince] = useState(0);
  if (awaitingChat && !awaitSince) setAwaitSince(Date.now());
  if (!awaitingChat && awaitSince) setAwaitSince(0);
  const waitingName =
    harnessLabel(conversation.context.agent ?? "") || "The agent";
  useLayoutEffect(() => {
    if (conversation.awaitChatSession && openingReplaced) {
      updateChatOpening({ awaitChatSession: false });
      return;
    }
    if (!awaitingChat || !conversation.paneId) return;
    let current = true,
      pending = false,
      again = false;
    cancelChatOpen.current = () => {
      current = false;
    };
    const currentPane = () =>
      chatOpeningPane(
        conversation,
        connectionSnapshot(store.get(), conversation.connectionId).panes,
        worldRuntimeStore.get().connections,
      );
    const read = async () => {
      if (!current || !baseConnectionClient.isCurrent() || !currentPane())
        return;
      if (pending) {
        again = true;
        return;
      }
      pending = true;
      try {
        const reply = (await baseConnectionClient.call(
          "agent_conversation.latest",
          { pane_id: conversation.paneId },
        )) as Conversation | null;
        const pane = currentPane();
        if (
          current &&
          !again &&
          baseConnectionClient.isCurrent() &&
          pane &&
          reply?.conversation_version === 1 &&
          reply.pane_id === conversation.paneId &&
          reply.status === "ok" &&
          reply.unavailable === null &&
          // A Codex title that names no thread yet reads "ok", but Chat has no
          // conversation to show and cannot tell where a message would go.
          !(reply.session_binding === "title" && !reply.session_fingerprint) &&
          (reply.session_binding !== "reported" ||
            !conversation.agentSessionFingerprint ||
            reply.session_fingerprint === conversation.agentSessionFingerprint)
        ) {
          current = false;
          updateChatOpening({ view: "history", awaitChatSession: undefined });
        }
      } catch {
        /* Stay on Terminal; manual Chat owns its error presentation. */
      } finally {
        pending = false;
        if (again) {
          again = false;
          void read();
        }
      }
    };
    const stop = watchConversation(
      baseConnectionClient,
      conversation.paneId,
      () => void read(),
    );
    void read();
    return () => {
      current = false;
      stop();
    };
  }, [
    awaitingChat,
    openingReplaced,
    conversation.awaitChatSession,
    baseConnectionClient,
    conversation.connectionId,
    conversation.runtimeGeneration,
    conversation.workspaceId,
    conversation.tabId,
    conversation.paneId,
    conversation.terminalId,
    conversation.context.agent,
    conversation.agentSessionFingerprint,
    reportedSession,
    updateChatOpening,
  ]);
  const onChange = (change: Partial<WorldInspectorConversation>) => {
    if (change.view) {
      cancelChatOpen.current();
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
              repoKey: worktree.view.selected.gitCommonDir,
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
      if (
        !workspace ||
        !connectionClient.isCurrent() ||
        resourceBindingRef.current !== resourceBinding
      )
        return;
      const requestId = previewRequestRef.current + 1;
      previewRequestRef.current = requestId;
      setFileSelection({
        entry,
        fragment,
        line,
        preview: null,
        loading: true,
        error: null,
      });
      void requestFilePreview(workspace.workspace_id, entry.path, {
        client: connectionClient,
        refresh: true,
      })
        .then((preview) => {
          if (
            !connectionClient.isCurrent() ||
            previewRequestRef.current !== requestId
          ) {
            return;
          }
          setFileSelection({
            entry,
            fragment,
            line,
            preview,
            loading: false,
            error: null,
          });
        })
        .catch((cause) => {
          if (
            !connectionClient.isCurrent() ||
            previewRequestRef.current !== requestId
          ) {
            return;
          }
          setFileSelection({
            entry,
            fragment,
            line,
            preview: null,
            loading: false,
            error: cause instanceof Error ? cause.message : String(cause),
          });
        });
    },
    [connectionClient, workspace, resourceBinding],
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
      onChange({ view: "files" });
      onResourceFocus();
      loadFile(inspectorFileEntry(request.path), undefined, request.line);
    };
    window.addEventListener(INSPECTOR_TERMINAL_FILE_EVENT, openTerminalFile);
    return () =>
      window.removeEventListener(
        INSPECTOR_TERMINAL_FILE_EVENT,
        openTerminalFile,
      );
  }, [
    connectionClient,
    conversation,
    loadFile,
    onChange,
    onResourceFocus,
    target,
    workspace,
  ]);

  useInspectorFileIntent(conversation.fileIntent, connectionClient, {
    root:
      worktree.view?.selected?.canonicalRoot ??
      workspace?.worktree?.checkout_path ??
      workspace?.cwd,
    ready: !!(scope && workspace),
    consume: () => onChange({ fileIntent: undefined }),
    open: loadFile,
  });

  useArtefactFileRequests(conversation, !!(scope && workspace), (entry) => {
    onChange({ view: "files" });
    onResourceFocus();
    loadFile(entry);
  });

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
    if (!scope || !fileSelection.entry?.path) return;
    writeResourceFileSelection(
      worldLocalStorage,
      scope,
      fileSelection.entry.path,
    );
  }, [fileSelection.entry?.path, scope]);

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

  if (!scope)
    return createPortal(
      <p className="world-inspector-loading" role="status">
        Loading {conversation.label}…
      </p>,
      portalOwner,
      worldInspectorWindowId(conversation),
    );

  const inspectorState: WorkspaceInspectorState = {
    scope,
    open: true,
    view: conversation.view,
    availableViews: conversation.availableViews,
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
  const openFile = (path: string, fragment?: string) => {
    changeView("files");
    loadFile(inspectorFileEntry(path), fragment);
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
      dock={conversation.dock}
      floating={floating}
      windowControls={windowControls}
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
                notice={
                  awaitingChat && awaitSince ? (
                    <WorldLoader
                      className="world-inspector-chat-wait"
                      since={awaitSince}
                      label="Chat is not available yet: showing Terminal"
                      longerLabel="Still showing Terminal: Chat is not available yet"
                      detail={`Chat opens here when ${waitingName}'s conversation can be read.`}
                      actions={
                        <button
                          type="button"
                          onClick={() => onChange({ view: "terminal" })}
                        >
                          Stay on Terminal
                        </button>
                      }
                    />
                  ) : undefined
                }
                chatFocusIntent={conversation.chatFocusIntent}
                fileSelection={fileSelection}
                previewRequestRef={previewRequestRef}
                diffSelection={diffSelection}
                connectionClient={connectionClient}
                onFileSelectionChange={(selection) => {
                  if (
                    connectionClient.isCurrent() &&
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
                onSelectFileTab={openFile}
                onOpenDocument={openFile}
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
                  conversation.tabId && onSelectPane ? (
                    <InspectorPaneMap
                      connectionId={conversation.connectionId}
                      workspaceId={conversation.workspaceId}
                      tabId={conversation.tabId}
                      tabLabel={tabLabel}
                      tabPanes={panes.filter(
                        (pane) =>
                          pane.workspace_id === conversation.workspaceId &&
                          pane.tab_id === conversation.tabId,
                      )}
                      workspace={workspace}
                      selectedPaneId={conversation.paneId}
                      onSelect={onSelectPane}
                    />
                  ) : undefined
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
                        ...inspectorPortrait(conversation),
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
    // Town's window is always the dark panel, so its code viewers are too.
    // The provider stays in the tree in every view, so switching views does
    // not remount the Inspector.
    <ThemeScope.Provider value={townSkin ? "dark" : null}>
      {content}
    </ThemeScope.Provider>,
    portalOwner,
    worldInspectorWindowId(conversation),
  );
}
