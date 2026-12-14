/**
 * The new-task form's checks. They catch what a person can fix while typing,
 * with the same rules the service uses (shared/shareTasks.ts); World still
 * refuses anything else in its own words.
 */

import {
  SHARE_TASK_LIMITS,
  shareTaskBody,
  shareTaskTitle,
} from "../../../../shared/shareTasks";
import { shareRepositoryName } from "../../../../shared/shareRepository";
import type { NewShareTask } from "./shareTaskCommands";

export type NewTaskDraft = { title: string; body: string; repository: string };
export const EMPTY_NEW_TASK: NewTaskDraft = {
  title: "",
  body: "",
  repository: "",
};

export type NewTaskProblems = Partial<Record<keyof NewTaskDraft, string>>;

/** The task to send, or what is wrong with each field. */
export function checkNewTask(
  draft: NewTaskDraft,
): { task: NewShareTask } | { problems: NewTaskProblems } {
  const title = shareTaskTitle(draft.title);
  const body = shareTaskBody(draft.body);
  const repository = shareRepositoryName(draft.repository.trim());
  if (title && body !== null && repository)
    return { task: { title, body, repository } };
  return {
    problems: {
      ...(title
        ? {}
        : {
            title: `Give the task a title: one line, up to ${SHARE_TASK_LIMITS.title} characters.`,
          }),
      ...(body === null
        ? {
            body: `Keep the description to ${SHARE_TASK_LIMITS.body} characters, with no control characters.`,
          }
        : {}),
      ...(repository
        ? {}
        : {
            repository:
              "Name the repository folder copied into the container, such as app.",
          }),
    },
  };
}
