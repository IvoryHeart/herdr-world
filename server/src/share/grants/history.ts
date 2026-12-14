/**
 * A share's history (openspec share-world, D15): one `ledger_changes` entry
 * per change, written before anything is changed and replaced in place by
 * its outcome, so a change World can't record is not made.
 */
import type { LedgerStore } from "../../world/world-ledger";

export type ShareHistory = {
  /** Records what is about to happen; the result replaces it with the outcome. */
  begin(entry: {
    /** Who did it: this World, or the other person by their login. */
    by: string;
    command: string;
    summary: string;
    connectionId?: string;
  }): Promise<(summary: string) => Promise<void>>;
};

export function shareHistory(ports: {
  ledger(): LedgerStore;
  now(): number;
  log(message: string): void;
}): ShareHistory {
  return {
    async begin({ by, command, summary, connectionId }) {
      const id = await ports.ledger().nextId("c");
      const at = ports.now();
      const write = async (line: string) => {
        await ports.ledger().update((document) => {
          const change = {
            id,
            at,
            actor: {
              label: by,
              verified: false,
              ...(connectionId ? { connection_id: connectionId } : {}),
            },
            command,
            summary: line,
            undo: null,
          };
          const index = document.changes.findIndex((each) => each.id === id);
          if (index >= 0) document.changes[index] = change;
          else document.changes.push(change);
        });
      };
      await write(summary);
      return async (outcome) => {
        // The change already happened: history that can't settle is logged.
        await write(outcome).catch((error) =>
          ports.log(`Share history not settled: ${String(error)}`),
        );
      };
    },
  };
}
