/**
 * One change to the share's tasks file, with compare-and-swap: World re-reads
 * the file, applies the change to what it just read, and writes only if the
 * file is still that version. When another World wrote in between, World
 * reads again and re-applies the change to the new version (whose checks may
 * now refuse it), a bounded number of times.
 */

import type { ShareTasksFile } from "../../../../shared/shareTasks";
import {
  readShareTasks,
  type ShareTasksHost,
  type ShareTasksVersion,
  writeShareTasks,
} from "./file";

/** A change: the next file and what to report, or why it is refused. */
export type ShareTasksChange<T> = (
  file: ShareTasksFile,
) => { file: ShareTasksFile; result: T } | { refused: string };

export type ShareTasksUpdate<T> =
  | { status: "written"; version: ShareTasksVersion; result: T }
  | { status: "refused"; detail: string; version: ShareTasksVersion }
  /** Every attempt met a newer file; nothing was written. */
  | { status: "conflict" };

/** How many times World re-reads after a conflict before it gives up. */
const ATTEMPTS = 3;

/** Read, change and compare-and-swap the tasks file; see the module note. */
export async function updateShareTasks<T>(
  host: ShareTasksHost,
  change: ShareTasksChange<T>,
): Promise<ShareTasksUpdate<T>> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const read = await readShareTasks(host);
    const outcome = change(read.file);
    if ("refused" in outcome)
      return { status: "refused", detail: outcome.refused, version: read };
    const file = { ...outcome.file, revision: read.file.revision + 1 };
    const written = await writeShareTasks(host, read.digest, file);
    if (written.status === "written")
      return {
        status: "written",
        version: { digest: written.digest, file },
        result: outcome.result,
      };
  }
  return { status: "conflict" };
}
