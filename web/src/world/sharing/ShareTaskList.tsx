import { useState, useSyncExternalStore } from "react";
import { ConfirmDialog } from "../../components/ModalDialogs";
import type { Person, WorldShareTasks } from "../../../../shared/shareTasks";
import { worldRuntimeStore } from "../runtimeStore";
import { type RunPorts, type RunRoom, ShareRunDialog } from "./ShareRunDialog";
import { ShareTaskItemRow } from "./ShareTaskItemRow";
import { ShareTaskNew } from "./ShareTaskNew";
import { type ShareTaskCommands, shareTaskCommands } from "./shareTaskCommands";
import { pendingKey, usePendingShareTasks } from "./shareTaskPending";
import type { ShareTaskRow } from "../../../../shared/shareTaskRows";
import { bridgeContainersClient } from "./containersClient";
import { fetchHarnessToken } from "../../harnessTokenClient";
import { shareRunCommands } from "./shareRunCommands";
import type { RunWay } from "./shareRunModel";
import { shareMembers } from "./shareMembers";
import { type ShareTasksTarget, shareTaskListOf } from "./shareTaskRowsModel";
import "./ShareTaskList.css";

/** What starting a run needs beyond the list: the service's ports and this host's rooms and terminals. */
type RunSetup = {
  ports: RunPorts;
  rooms: readonly RunRoom[];
  /** Each terminal this view can open, by its id. */
  terminals: ReadonlyMap<string, () => void>;
};

/** The ports a run uses in the browser. */
const runPorts: RunPorts = {
  commands: shareRunCommands,
  client: bridgeContainersClient,
  readToken: fetchHarnessToken,
};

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
  rooms,
  terminals,
}: {
  connectionId: string;
  /** The container's rooms, where a run's terminal opens. */
  rooms: readonly RunRoom[];
  /** Each terminal of the container the navigator can open, by its id. */
  terminals: ReadonlyMap<string, () => void>;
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
      members={shareMembers(shares, connectionId)}
      commands={shareTaskCommands}
      pending={usePendingShareTasks()}
      runs={{ ports: runPorts, rooms, terminals }}
    />
  );
}

/** The way to open a run's terminal, when this view shows that terminal. */
const openerOf = (
  runs: RunSetup | undefined,
  terminal: string | null | undefined,
) => (runs && terminal ? runs.terminals.get(terminal) : undefined);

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
  runs,
}: {
  published: WorldShareTasks | undefined;
  connectionId: string;
  /** The people the container's shares name (`shareMembers`). */
  members?: readonly Person[];
  commands: ShareTaskCommands;
  pending: ReadonlyMap<string, string>;
  /** Without it, no run can be started from this list. */
  runs?: RunSetup;
}) {
  const [failure, setFailure] = useState<string | null>(null);
  // What a confirmation was opened on: the run or removal goes only there.
  const [starting, setStarting] = useState<{
    row: ShareTaskRow;
    way: RunWay;
    target: ShareTasksTarget;
  } | null>(null);
  const [removing, setRemoving] = useState<{
    row: ShareTaskRow;
    target: ShareTasksTarget;
  } | null>(null);
  const list = shareTaskListOf(published, connectionId, members);
  if (!list) return null;
  const { target } = list;
  const listed = (id: string) => list.rows.some((row) => row.id === id);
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
              run={runs ? list.runs.get(row.id) : undefined}
              onRun={(way) => setStarting({ row, way, target })}
              onOpenTerminal={openerOf(runs, list.runs.get(row.id)?.terminal)}
              onChange={(field) =>
                void run(commands.change(target, row, field))
              }
              onOffer={(to) => void run(commands.offer(target, row, to))}
              onRemove={() => setRemoving({ row, target })}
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
      {starting && runs ? (
        <ShareRunDialog
          task={{
            id: starting.row.id,
            title: starting.row.title,
            prompt: list.runs.get(starting.row.id)?.prompt ?? "",
          }}
          way={starting.way}
          target={starting.target}
          current={target}
          taskListed={listed(starting.row.id)}
          rooms={runs.rooms}
          ports={runs.ports}
          onClose={() => setStarting(null)}
        />
      ) : null}
      <ConfirmDialog
        open={!!removing}
        title="Remove shared task"
        message={`Remove “${removing?.row.title ?? "this task"}” from the share's task list? Its branch and worktree stay in the container.`}
        confirmLabel="Remove"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const chosen = removing;
          setRemoving(null);
          if (!chosen) return;
          // A restarted container or a task that went since is not removed
          // from: the person looks again and chooses again.
          if (
            chosen.target.connection_id !== target.connection_id ||
            chosen.target.generation !== target.generation ||
            !listed(chosen.row.id)
          )
            return setFailure(
              "The container restarted or the task changed since you chose Remove. Nothing was removed; look again and choose Remove again.",
            );
          void run(commands.change(chosen.target, chosen.row, "remove"));
        }}
      />
    </section>
  );
}
