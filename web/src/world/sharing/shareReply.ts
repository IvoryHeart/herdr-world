/**
 * The reply of a share `world.command` (a task, server/src/share/tasks/commands.ts
 * `ShareTaskResult`, a driver, server/src/share/drivers/commands.ts
 * `ShareDriverResult`, or a share, server/src/share/grants/commands.ts
 * `ShareCommandResult`: all are a `ShareChangeOutcome`), read into a typed
 * value; a reply of another shape is refused with a plain sentence.
 */

import { ReplyError, fields, text } from "./replyReading";

export type ShareReply = {
  state: "stored" | "refused" | "failed";
  /** The service's own sentence for a refusal or failure. */
  detail?: string;
  /** The task a command made. */
  taskId?: string;
  /** The share a command made or changed. */
  uid?: string;
  /** What the sharer gives the other person; it opens nothing by itself. */
  invite?: string;
};

export function parseShareReply(reply: unknown): ShareReply {
  const body = fields(reply);
  const { state } = body;
  if (state !== "stored" && state !== "refused" && state !== "failed")
    throw new ReplyError();
  return {
    state,
    ...(body.detail === undefined ? {} : { detail: text(body.detail) }),
    ...(body.task_id === undefined ? {} : { taskId: text(body.task_id) }),
    ...(body.uid === undefined ? {} : { uid: text(body.uid) }),
    ...(body.invite === undefined ? {} : { invite: text(body.invite) }),
  };
}
