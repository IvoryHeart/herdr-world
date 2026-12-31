/** Setting changes and runtime renames, recorded in the World ledger's history. */
import {
  settingCommandSummary,
  type SettingCommandRecord,
} from "../world/setting-commands";
import type {
  CliActor,
  LedgerChange,
  LedgerStore,
} from "../world/world-ledger";
import { recordOf } from "./world-command-history";
export type RuntimeRename = {
  agent: string;
  from: string;
  to: string;
  connectionId: string;
  runtime: string;
};

export async function recordRuntimeRename(
  ledger: LedgerStore,
  change: RuntimeRename,
  at: number,
) {
  const id = await ledger.nextId("c");
  await ledger.update((document) => {
    document.changes.push({
      id,
      at,
      actor: {
        label: change.runtime === "herdr-core" ? "herdr-core" : "Herdr",
        verified: false,
        connection_id: change.connectionId,
      },
      command: "agent rename",
      summary: `Renamed agent “${change.from}” to “${change.to}” in ${change.runtime === "herdr-core" ? "herdr-core" : "Herdr"}`,
      undo: null,
    });
  });
}

/**
 * A setting command's one record in the ledger's change history, created
 * when it is accepted and replaced in place by its outcome.
 */
export async function recordSettingCommand(
  ledger: LedgerStore,
  record: SettingCommandRecord,
  actor?: CliActor,
) {
  const existing = recordOf(ledger.get().changes, record.id);
  const id = existing?.id ?? (await ledger.nextId("c"));
  await ledger.update((document) => {
    const change: LedgerChange = {
      id,
      at: existing?.at ?? record.at,
      actor: existing?.actor ?? actor ?? { label: "World", verified: false },
      command: "setting change",
      summary: settingCommandSummary(record),
      undo: null,
      world_command: record,
    };
    const index = document.changes.findIndex((each) => each.id === id);
    if (index >= 0) document.changes[index] = change;
    else document.changes.push(change);
  });
}
