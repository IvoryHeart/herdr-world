import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ColorSwatches } from "./ColorSwatch";
import { WorkspaceColorContext } from "./workspaceColor";
import type { Workspace } from "../types";
import { useOperationalStore, useStoreSelector } from "../store";
import {
  renameRoom,
  type RoomRenameCloseTarget,
} from "../world/roomRenameClose";
import type { PullRequestSummary } from "../../../shared/pullRequest";
import {
  clearTerminalComposerDrafts,
  terminalComposerCloseWarning,
  terminalComposerDraftPaneIds,
} from "../terminalComposer";
import { luckyWorktreeBranchName } from "../luckyName";
import { ConfirmDialog, TextInputDialog } from "./ModalDialogs";
import { WorktreeHooksDialog } from "./WorktreeHooksDialog";
import { WorktreeLocationDialog } from "./WorktreeLocationDialog";
import { WorktreeOpenDialog } from "./WorktreeOpenDialog";
import { WorkspaceAutoSyncDialog } from "./WorkspaceAutoSyncDialog";
import { worktreeCreationSource } from "../worktree";
import { LazyWorktreeLifecycleDialog } from "./LazyWorktreeLifecycleDialog";
import { isWorkspacePinned } from "../workspacePins";
import {
  workspaceDisplayName,
  workspacePullRequest,
} from "../workspaceTreeBadges";
import { copyTextFromUserGesture } from "../terminalClipboard";
import { useLayer } from "../layerStack";
import { observeClampedContextMenu } from "./contextMenuPosition";
import {
  isServerSourceAvailable,
  openServerSession,
  type ServerSessionSource,
} from "../useAllServerAgentSessions";
import "./ContextMenu.css";

export interface ContextMenuState {
  x: number;
  y: number;
  workspace: Workspace;
  source?: ServerSessionSource;
}

interface Item {
  label: string;
  danger?: boolean;
  action: () => void;
}

interface ItemGroup {
  label: string;
  items: Item[];
  danger?: boolean;
}

type DialogState =
  | {
      type: "new-worktree";
      workspaceId: string;
    }
  | {
      type: "rename-workspace";
      room: RoomRenameCloseTarget;
      label: string;
    }
  | {
      type: "remove-worktree";
      workspaceId: string;
      label: string;
    }
  | {
      type: "close-workspace";
      workspaceId: string;
      label: string;
    };

export function ContextMenu({
  state,
  reviewStatus,
  pinnedWorkspaceKeys,
  onPinnedChange,
  onBrowseFiles,
  onOpenInCode,
  onReviewChanges,
  onClose,
  workspaces: hostWorkspaces,
  codeOnly = false,
}: {
  state: ContextMenuState | null;
  reviewStatus?: PullRequestSummary;
  pinnedWorkspaceKeys: ReadonlySet<string>;
  onPinnedChange: (workspace: Workspace, pinned: boolean) => void;
  onBrowseFiles?: (workspace: Workspace) => void;
  onOpenInCode?: (workspace: Workspace) => void;
  onReviewChanges?: (workspace: Workspace) => void;
  onClose: () => void;
  /**
   * The tree's own host topology, in World's navigator: the menu resolves its
   * workspace and worktree creation source there, never in whichever
   * connection's session is focused.
   */
  workspaces?: Workspace[];
  /**
   * A room World can't change through this tree (a herdr-core room in the
   * navigator): the menu offers only Open in Code, no runtime change.
   */
  codeOnly?: boolean;
}) {
  const store = useOperationalStore();
  const workspaceColors = useContext(WorkspaceColorContext);
  const sessionWorkspaces = useStoreSelector((state) => state.workspaces);
  const workspaces = hostWorkspaces ?? sessionWorkspaces;
  const activeConnectionId = useStoreSelector(
    (state) => state.activeConnectionId,
  );
  const connectionGeneration = useStoreSelector(
    (state) => state.connectionGeneration,
  );
  const panes = useStoreSelector((state) => state.panes);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const ref = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [openWorktreeWorkspaceId, setOpenWorktreeWorkspaceId] = useState<
    string | null
  >(null);
  const [locationWorkspaceId, setLocationWorkspaceId] = useState<string | null>(
    null,
  );
  const [worktreeHooksWorkspaceId, setWorktreeHooksWorkspaceId] = useState<
    string | null
  >(null);
  const [autoSyncWorkspaceId, setAutoSyncWorkspaceId] = useState<string | null>(
    null,
  );
  const [lifecycleWorkspaceId, setLifecycleWorkspaceId] = useState<
    string | null
  >(null);

  useEffect(() => {
    setDialog(null);
    setOpenWorktreeWorkspaceId(null);
    setWorktreeHooksWorkspaceId(null);
    setAutoSyncWorkspaceId(null);
    setLifecycleWorkspaceId(null);
    closeRef.current();
  }, [activeConnectionId, connectionGeneration]);

  useLayer(state !== null, () => closeRef.current(), {
    element: () => ref.current,
  });
  useEffect(() => {
    if (!state) return;
    const onScroll = (e: Event) => {
      const target = e.target;
      if (target instanceof Node && ref.current?.contains(target)) return;
      onClose();
    };
    // Defer so the triggering contextmenu event doesn't immediately close it.
    const t = setTimeout(() => {
      window.addEventListener("scroll", onScroll, true);
    }, 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [state, onClose]);

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!state || !menu) return;
    return observeClampedContextMenu(menu, {
      left: state.x,
      top: state.y,
    });
  }, [state]);

  const dialogs = (
    <>
      <TextInputDialog
        open={dialog?.type === "new-worktree"}
        title="New Worktree"
        label="Branch"
        initialValue={luckyWorktreeBranchName}
        placeholder="Branch name"
        submitLabel="Create"
        onClose={() => setDialog(null)}
        onSubmit={(branch) => {
          const value = branch.trim();
          if (dialog?.type === "new-worktree" && value) {
            store.createWorktree(dialog.workspaceId, value);
            setDialog(null);
          }
        }}
      />
      <TextInputDialog
        open={dialog?.type === "rename-workspace"}
        title="Rename Workspace"
        label="Name"
        initialValue={dialog?.type === "rename-workspace" ? dialog.label : ""}
        submitLabel="Rename"
        onClose={() => setDialog(null)}
        onSubmit={(label) => {
          const value = label.trim();
          if (dialog?.type === "rename-workspace" && value) {
            void renameRoom(dialog.room, dialog.label, value);
            setDialog(null);
          }
        }}
      />
      <ConfirmDialog
        open={dialog?.type === "remove-worktree"}
        title="Remove Worktree"
        message={
          dialog?.type === "remove-worktree"
            ? `Remove worktree "${dialog.label}"?`
            : ""
        }
        confirmLabel="Remove"
        danger
        onClose={() => setDialog(null)}
        onConfirm={() => {
          if (dialog?.type === "remove-worktree") {
            store.removeWorktree(dialog.workspaceId, false);
          }
        }}
      />
      <ConfirmDialog
        open={dialog?.type === "close-workspace"}
        title="Close Workspace"
        message={
          dialog?.type === "close-workspace"
            ? `Close workspace "${dialog.label}"?${terminalComposerCloseWarning(
                terminalComposerDraftPaneIds(
                  activeConnectionId,
                  connectionGeneration,
                  panes
                    .filter((pane) => pane.workspace_id === dialog.workspaceId)
                    .map((pane) => pane.pane_id),
                ).length,
              )}`
            : ""
        }
        confirmLabel="Close"
        danger
        onClose={() => setDialog(null)}
        onConfirm={() => {
          if (dialog?.type === "close-workspace") {
            clearTerminalComposerDrafts(
              activeConnectionId,
              connectionGeneration,
              panes
                .filter((pane) => pane.workspace_id === dialog.workspaceId)
                .map((pane) => pane.pane_id),
            );
            store.closeWorkspace(dialog.workspaceId);
          }
        }}
      />
    </>
  );

  const openWorktreeDialog = (
    <WorktreeOpenDialog
      open={!!openWorktreeWorkspaceId}
      workspaceId={openWorktreeWorkspaceId}
      onClose={() => setOpenWorktreeWorkspaceId(null)}
    />
  );
  const worktreeHooksDialog = (
    <WorktreeHooksDialog
      open={!!worktreeHooksWorkspaceId}
      workspaceId={worktreeHooksWorkspaceId ?? undefined}
      onClose={() => setWorktreeHooksWorkspaceId(null)}
    />
  );
  const autoSyncDialog = (
    <WorkspaceAutoSyncDialog
      open={!!autoSyncWorkspaceId}
      workspaceId={autoSyncWorkspaceId ?? undefined}
      onClose={() => setAutoSyncWorkspaceId(null)}
    />
  );
  const locationDialog = (
    <WorktreeLocationDialog
      open={!!locationWorkspaceId}
      workspaceId={locationWorkspaceId}
      onClose={() => setLocationWorkspaceId(null)}
    />
  );
  const lifecycleDialog = (
    <LazyWorktreeLifecycleDialog
      open={!!lifecycleWorkspaceId}
      workspaceId={lifecycleWorkspaceId}
      onClose={() => setLifecycleWorkspaceId(null)}
    />
  );
  if (!state || (state.source && !isServerSourceAvailable(state.source))) {
    return (
      <>
        {dialogs}
        {openWorktreeDialog}
        {worktreeHooksDialog}
        {autoSyncDialog}
        {lifecycleDialog}
        {locationDialog}
      </>
    );
  }
  const remote =
    !!state.source && state.source.connectionId !== activeConnectionId;
  const w = remote
    ? state.workspace
    : (workspaces.find(
        (workspace) => workspace.workspace_id === state.workspace.workspace_id,
      ) ?? state.workspace);
  const isLinked = !!w.worktree?.is_linked_worktree;
  const displayName = workspaceDisplayName(w);
  const pinned = isWorkspacePinned(pinnedWorkspaceKeys, w);
  const creationSource = worktreeCreationSource(workspaces, w);

  const inspectItems: Item[] = [
    {
      label: "Browse files",
      action: () => onBrowseFiles?.(w),
    },
    {
      label: "Review changes",
      action: () => onReviewChanges?.(w),
    },
  ];
  const openInCodeItems: Item[] = onOpenInCode
    ? [{ label: "Open in Code", action: () => onOpenInCode(w) }]
    : [];
  inspectItems.push(...openInCodeItems);
  const review = workspacePullRequest(reviewStatus);
  if (review) {
    inspectItems.push({
      label: review.openLabel,
      action: () =>
        window.open(review.request.url, "_blank", "noopener,noreferrer"),
    });
  }
  const organizeItems: Item[] = [
    {
      label: `${pinned ? "Unpin" : "Pin"} ${isLinked ? "worktree" : "workspace"}`,
      action: () => onPinnedChange(w, !pinned),
    },
    {
      label: "Rename workspace…",
      action: () => {
        setDialog({
          type: "rename-workspace",
          room: store.room(w.workspace_id),
          label: w.name ?? "",
        });
      },
    },
  ];
  // Herdr only reports `worktree` metadata for workspaces it opened as
  // worktrees, so a plain workspace whose cwd is a Git checkout carries none.
  // worktree.list resolves the repository from the workspace's pane on
  // demand, and the dialog shows Herdr's error for a non-Git workspace, so
  // opening an existing worktree is offered everywhere, like creating one.
  const worktreeItems: Item[] = [
    {
      label: "Open worktree…",
      action: () => setOpenWorktreeWorkspaceId(w.workspace_id),
    },
    {
      label: "Worktree location…",
      action: () => setLocationWorkspaceId(w.workspace_id),
    },
  ];
  if (w.worktree) {
    organizeItems.push({
      label: "Copy checkout path",
      action: () => {
        const path = w.worktree?.checkout_path;
        if (!path) return;
        void copyTextFromUserGesture(path).then(
          () =>
            store.notify({
              kind: "success",
              message: "Checkout path copied",
              detail: path,
              autoDismissMs: 5000,
            }),
          (error) =>
            store.notify({
              kind: "error",
              message: "Failed to copy checkout path",
              detail: error instanceof Error ? error.message : String(error),
            }),
        );
      },
    });
    worktreeItems.push(
      {
        label: "Worktree lifecycle…",
        action: () => setLifecycleWorkspaceId(w.workspace_id),
      },
      {
        label: "Configure worktree hooks…",
        action: () => setWorktreeHooksWorkspaceId(w.workspace_id),
      },
    );
  }
  if (creationSource) {
    worktreeItems.unshift({
      label: "New worktree…",
      action: () => {
        setDialog({
          type: "new-worktree",
          workspaceId: creationSource.workspace_id,
        });
      },
    });
  }
  const sourceControlItems: Item[] = [
    {
      label: "Pull from Git",
      action: () => {
        void store.gitPullWorkspace(w.workspace_id);
      },
    },
    {
      label: "Configure branch auto-update…",
      action: () => setAutoSyncWorkspaceId(w.workspace_id),
    },
  ];
  const closeItems: Item[] = [];
  if (isLinked) {
    closeItems.push({
      label: "Remove worktree",
      danger: true,
      action: () => {
        setDialog({
          type: "remove-worktree",
          workspaceId: w.workspace_id,
          label: w.name ?? "",
        });
      },
    });
  }
  closeItems.push({
    label: "Close workspace",
    danger: true,
    action: () => {
      setDialog({
        type: "close-workspace",
        workspaceId: w.workspace_id,
        label: w.name ?? "",
      });
    },
  });
  const groups: ItemGroup[] = codeOnly
    ? [
        {
          label: "Inspect",
          items: openInCodeItems,
        },
      ]
    : remote
      ? [
          {
            label: state.source!.serverLabel,
            items: [
              {
                label: "Open workspace",
                action: () => {
                  void openServerSession(state.source!, w.workspace_id);
                },
              },
            ],
          },
        ]
      : [
          { label: "Inspect", items: inspectItems },
          { label: "Organize", items: organizeItems },
          { label: "Worktrees", items: worktreeItems },
          { label: "Source control", items: sourceControlItems },
          { label: "Close", items: closeItems, danger: true },
        ].filter((group) => group.items.length > 0);

  const style: React.CSSProperties = {
    position: "fixed",
    left: state.x,
    top: state.y,
    zIndex: 1000,
  };

  return (
    <>
      <div
        ref={ref}
        className="context-menu context-menu--grouped"
        style={style}
      >
        <div className="context-menu-header">
          <span>Workspace</span>
          <strong title={displayName}>{displayName}</strong>
          <small>
            {isLinked
              ? "Linked worktree"
              : w.worktree
                ? "Git workspace"
                : "Workspace"}
          </small>
        </div>
        {groups.map((group) => (
          <div
            key={group.label}
            className={`context-menu-group ${group.danger ? "is-danger" : ""}`}
          >
            <div className="context-menu-group-title">{group.label}</div>
            {group.items.map((item) => (
              <button
                key={item.label}
                className={`context-menu-item ${item.danger ? "is-danger" : ""}`}
                onClick={() => {
                  onClose();
                  if (
                    state.source &&
                    (!isServerSourceAvailable(state.source) ||
                      (!remote &&
                        store.get().activeConnectionId !==
                          state.source.connectionId))
                  )
                    return;
                  item.action();
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        ))}
        {workspaceColors && !codeOnly ? (
          <div className="context-menu-colors">
            <ColorSwatches
              palette={workspaceColors.palette}
              current={workspaceColors.colorOf(w.workspace_id)}
              label="Workspace colour"
              onColor={(id) => {
                onClose();
                workspaceColors.onColor(w.workspace_id, id);
              }}
            />
          </div>
        ) : null}
      </div>
      {dialogs}
      {openWorktreeDialog}
      {worktreeHooksDialog}
      {autoSyncDialog}
      {lifecycleDialog}
      {locationDialog}
    </>
  );
}
