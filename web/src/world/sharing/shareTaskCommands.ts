import type { ShareTaskUserAction } from "../../../../shared/shareTaskRules";
import type { Person } from "../../../../shared/shareTasks";
import { worldRuntimeStore } from "../runtimeStore";
import {
  holdShareTaskPending,
  pendingKey,
  type PublishedShareTasks,
} from "./shareTaskPending";
import {
  bridgeShareCall,
  type ShareCall,
  sendShareCommand,
} from "./shareCommand";
import type { ShareTaskRow } from "../../../../shared/shareTaskRows";
import type { ShareTasksTarget } from "./shareTaskRowsModel";

/** What a new task is made from. */
export type NewShareTask = { title: string; body: string; repository: string };

/** The words shown while a change waits for World's publication. */
const PENDING_WORDS: Record<ShareTaskUserAction | "create", string> = {
  create: "Creating…",
  offer: "Offering…",
  accept: "Accepting…",
  decline: "Declining…",
  withdraw: "Withdrawing…",
  help: "Joining…",
  remove: "Removing…",
};

/**
 * Sends one share task command and answers why it did not go through, or null.
 * The command names the container and generation the list showed and, for a
 * task, the revision it showed; World refuses a container that reconnected and
 * a task that changed since, in its own sentence.
 */
function send(
  call: ShareCall,
  source: PublishedShareTasks,
  target: ShareTasksTarget,
  taskId: string | null,
  field: ShareTaskUserAction | "create",
  expected: string,
  value: unknown,
): Promise<string | null> {
  return sendShareCommand(
    call,
    holdShareTaskPending(
      pendingKey(target.connection_id, taskId),
      PENDING_WORDS[field],
      source,
    ),
    {
      entity: taskId
        ? { kind: "share_task", ...target, task_id: taskId }
        : { kind: "share_tasks", ...target },
      field,
      expected,
      value,
    },
  );
}

/** The share task changes, over one `call`. @internal Tests inject the call. */
export function shareTaskCommandsOver(
  call: ShareCall,
  source: PublishedShareTasks = worldRuntimeStore,
) {
  return {
    /** Make a task owned by this World's person, with its branch and worktree. */
    create: (target: ShareTasksTarget, task: NewShareTask) =>
      send(call, source, target, null, "create", "", task),
    /** Hand a task to a person the share already names. */
    offer: (target: ShareTasksTarget, row: ShareTaskRow, to: Person) =>
      send(call, source, target, row.id, "offer", String(row.revision), to),
    /** Accept, decline, withdraw, help or remove: a change with no value. */
    change: (
      target: ShareTasksTarget,
      row: ShareTaskRow,
      field: Exclude<ShareTaskUserAction, "offer">,
    ) => send(call, source, target, row.id, field, String(row.revision), ""),
  };
}

export const shareTaskCommands = shareTaskCommandsOver(bridgeShareCall);
export type ShareTaskCommands = ReturnType<typeof shareTaskCommandsOver>;
