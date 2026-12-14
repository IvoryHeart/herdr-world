import { useState, useSyncExternalStore } from "react";
import { ConfirmDialog } from "../../components/ModalDialogs";
import type { Person, WorldShareTasks } from "../../../../shared/shareTasks";
import { worldRuntimeStore } from "../runtimeStore";
import { ShareTaskItemRow } from "./ShareTaskItemRow";
import { ShareTaskNew } from "./ShareTaskNew";
import { type ShareTaskCommands, shareTaskCommands } from "./shareTaskCommands";
import { pendingKey, usePendingShareTasks } from "./shareTaskPending";
import type { ShareTaskRow } from "../../../../shared/shareTaskRows";
import { shareMembers } from "./shareMembers";
import { shareTaskListOf } from "./shareTaskRowsModel";
import "./ShareTaskList.css";

const publishedTasks = () => worldRuntimeStore.get().shareTasks;
const publishedShares = () => worldRuntimeStore.get().shares;

/**
 * A shared container's tasks under its host: each task's owner, handover,
 * helpers and run as World published them, with the changes this World's
 * person may make. Every change goes to World as a command naming the
 * revision shown; the list changes only when World publishes the result.
 * Renders nothing for a host that is not a shared container.
 */
export function ShareTaskList({
  connectionId,
  shareId,
}: {
  connectionId: string;
  /** The container's share id: its shares' people can be offered a task. */
  shareId: string;
}) {
  const published = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedTasks,
    publishedTasks,
  );
  const shares = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedShares,
    publishedShares,
  );
  return (
    <ShareTaskListView
      published={published}
      connectionId={connectionId}
      members={shareMembers(shares, shareId)}
      commands={shareTaskCommands}
      pending={usePendingShareTasks()}
    />
  );
}

/**
 * The list for what World published; the commands and pending words are given.
 * @internal Tests render it with their own commands.
 */
export function ShareTaskListView({
  published,
  connectionId,
  members = [],
  commands,
  pending,
}: {
  published: WorldShareTasks | undefined;
  connectionId: string;
  /** The people the container's shares name (`shareMembers`). */
  members?: readonly Person[];
  commands: ShareTaskCommands;
  pending: ReadonlyMap<string, string>;
}) {
  const [failure, setFailure] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ShareTaskRow | null>(null);
  const list = shareTaskListOf(published, connectionId, members);
  if (!list) return null;
  const { target } = list;
  const run = async (change: Promise<string | null>) => {
    setFailure(null);
    const why = await change;
    setFailure(why);
    return why;
  };
  const newPending = pending.get(pendingKey(connectionId, null));
  return (
    <section className="world-share-tasks" aria-label="Shared tasks">
      {list.notice ? <p className="muted">{list.notice}</p> : null}
      {list.rows.length ? (
        <ul>
          {list.rows.map((row) => (
            <ShareTaskItemRow
              key={row.id}
              row={row}
              actions={list.actions.get(row.id) ?? []}
              people={list.people}
              pending={pending.get(pendingKey(connectionId, row.id))}
              onChange={(field) =>
                void run(commands.change(target, row, field))
              }
              onOffer={(to) => void run(commands.offer(target, row, to))}
              onRemove={() => setRemoving(row)}
            />
          ))}
        </ul>
      ) : list.notice ? null : (
        <p className="muted">No shared tasks yet.</p>
      )}
      {newPending ? (
        <p className="muted" role="status">
          {newPending}
        </p>
      ) : null}
      {failure ? (
        <p className="modal-error" role="alert">
          {failure}
        </p>
      ) : null}
      {list.ready ? (
        <ShareTaskNew
          busy={newPending !== undefined}
          onCreate={(task) => run(commands.create(target, task))}
        />
      ) : null}
      <ConfirmDialog
        open={!!removing}
        title="Remove shared task"
        message={`Remove “${removing?.title ?? "this task"}” from the share's task list? Its branch and worktree stay in the container.`}
        confirmLabel="Remove"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const row = removing;
          setRemoving(null);
          if (row) void run(commands.change(target, row, "remove"));
        }}
      />
    </section>
  );
}
