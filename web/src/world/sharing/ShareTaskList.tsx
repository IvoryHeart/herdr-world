import { useSyncExternalStore } from "react";
import { shareTaskLine } from "../../../../shared/shareTaskRows";
import { worldRuntimeStore } from "../runtimeStore";
import { shareTaskListOf } from "./shareTaskRowsModel";
import "./ShareTaskList.css";

const publishedTasks = () => worldRuntimeStore.get().shareTasks;

/**
 * A shared container's tasks under its host, read-only: each task's owner,
 * handover, helpers and run, and which are yours, as World published them.
 * Renders nothing for a host that is not a shared container.
 */
export function ShareTaskList({ connectionId }: { connectionId: string }) {
  const published = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedTasks,
    publishedTasks,
  );
  const list = shareTaskListOf(published, connectionId);
  if (!list) return null;
  return (
    <section className="world-share-tasks" aria-label="Shared tasks">
      {list.notice ? <p className="muted">{list.notice}</p> : null}
      {list.rows.length ? (
        <ul>
          {list.rows.map((row) => (
            <li
              key={row.id}
              data-share-task={row.id}
              data-share-task-mine={row.mine ? "true" : undefined}
            >
              {shareTaskLine(row)}
            </li>
          ))}
        </ul>
      ) : list.notice ? null : (
        <p className="muted">No shared tasks yet.</p>
      )}
    </section>
  );
}
