/**
 * The share's tasks file in its container (openspec share-world, D2; task
 * 2.5): `/workspace/state/share/tasks.json`, the container's source of record
 * for its tasks, owners, handovers, helpers and runs, read and written with
 * compare-and-swap (`../state-file.ts`).
 */

import {
  emptyShareTasksFile,
  parseShareTasksFile,
  SHARE_TASK_LIMITS,
  type ShareTasksFile,
  serializeShareTasksFile,
} from "../../../../shared/shareTasks";
import { type ShareFileVersion, shareStateFile } from "../state-file";

export type ShareTasksVersion = ShareFileVersion<ShareTasksFile>;

export const shareTasksFile = shareStateFile<ShareTasksFile>({
  name: "tasks",
  limit: SHARE_TASK_LIMITS.fileBytes,
  parse: parseShareTasksFile,
  serialize: serializeShareTasksFile,
  empty: emptyShareTasksFile,
});
