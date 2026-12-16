import { createSharePending, type PublishedShares } from "./sharePending";

export { pendingKey } from "./sharePending";

/** Share task changes this browser has sent and World has not yet published. */
const tasks = createSharePending("shareTasks");

/** Where World's publications of `share_tasks` arrive (the browser replica). */
export type PublishedShareTasks = PublishedShares;

/**
 * What is pending now, by key.
 * @internal Tests read it without rendering.
 */
export const readPendingShareTasks = tasks.read;

/** What is pending now, by key, in words such as "Offering…". */
export const usePendingShareTasks = tasks.use;

/** Mark a task change pending; see `createSharePending`. */
export const holdShareTaskPending = tasks.hold;
