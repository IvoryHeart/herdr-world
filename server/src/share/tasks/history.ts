/**
 * Share task history (openspec share-world, task 2.6): each accepted task
 * command, and each run World starts on a task, is one entry in the World
 * ledger's change history (`ledger_changes`), recorded before World writes
 * the tasks file and replaced in place by its outcome. The entry's actor
 * names the person and the World that asked, so "Dev B helped" reads the
 * same in both Worlds' history.
 */

import type { Person } from "../../../../shared/shareTasks";
import type { LedgerChange, LedgerStore } from "../../world/world-ledger";
import { personLabel } from "./person";

/** One history entry: created when `id` is absent, replaced in place after. */
export type ShareTaskEntry = {
  /** The change id from the first record; absent on the first. */
  id?: string;
  at: number;
  person: Person;
  connectionId: string;
  /** `share.task.<field>` or `share.task.run`. */
  command: string;
  summary: string;
};

/** Record or settle one entry; resolves with its change id. */
export async function recordShareTask(
  ledger: LedgerStore,
  entry: ShareTaskEntry,
): Promise<string> {
  const id = entry.id ?? (await ledger.nextId("c"));
  await ledger.update((document) => {
    const change: LedgerChange = {
      id,
      at: entry.at,
      actor: {
        label: personLabel(entry.person),
        verified: false,
        connection_id: entry.connectionId,
        person: entry.person,
      },
      command: entry.command,
      summary: entry.summary,
      undo: null,
    };
    const index = document.changes.findIndex((each) => each.id === id);
    if (index >= 0) document.changes[index] = change;
    else document.changes.push(change);
  });
  return id;
}
