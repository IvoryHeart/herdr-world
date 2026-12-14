/**
 * The reply of a share task `world.command` (server/src/share/tasks/commands.ts
 * `ShareTaskResult`), read into a typed value; a reply of another shape is
 * refused with a plain sentence.
 */

import { ReplyError, fields, text } from "./replyReading";

export type ShareTaskReply = {
  state: "stored" | "refused" | "failed";
  /** The service's own sentence for a refusal or failure. */
  detail?: string;
  /** The task a command made. */
  taskId?: string;
};

export function parseShareTaskReply(reply: unknown): ShareTaskReply {
  const body = fields(reply);
  const { state } = body;
  if (state !== "stored" && state !== "refused" && state !== "failed")
    throw new ReplyError();
  return {
    state,
    ...(body.detail === undefined ? {} : { detail: text(body.detail) }),
    ...(body.task_id === undefined ? {} : { taskId: text(body.task_id) }),
  };
}
