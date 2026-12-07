/**
 * A shared container's task list as the navigator shows it (openspec
 * share-world, task 2.6): read only from World's published `share_tasks` and
 * this World's published person, never derived here (shared/shareTaskRows.ts).
 */

import {
  type ShareTaskRow,
  shareTaskRows,
  shareTasksNotice,
} from "../../../../shared/shareTaskRows";
import {
  shareTasksOf,
  type WorldShareTasks,
} from "../../../../shared/shareTasks";

/** What a host shows under it: the notice and rows, or null when not shared. */
export type ShareTaskList = { notice: string | null; rows: ShareTaskRow[] };

/** The list World published for a connection, for this World's person. */
export function shareTaskListOf(
  published: WorldShareTasks | undefined,
  connectionId: string,
): ShareTaskList | null {
  const list = shareTasksOf(published, connectionId);
  if (!published || !list) return null;
  return {
    notice: shareTasksNotice(list),
    rows: shareTaskRows(list, published.me),
  };
}
