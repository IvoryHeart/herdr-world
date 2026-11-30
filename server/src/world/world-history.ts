import {
  HISTORY_CLEAR_DAYS,
  type HistoryEntry,
  type HistoryPage,
} from "../../../shared/worldHistory";
import type { PublishedCommand } from "./commands";
import type { LedgerChange, LedgerStore } from "./world-ledger";

/**
 * World's history as the History panel reads it (world-one-object 13.2):
 * the same `ledger_changes` entries `herdr-world history` prints, whether
 * each can be undone, and the clear the user chooses. World never trims
 * history by itself; only this clear removes entries.
 */

/** The panel's page: at most this many of the newest entries. */
const HISTORY_PAGE = 200;

/**
 * Why World refuses to undo a change, before it looks at the fact again;
 * null when the undo may be tried (it is still refused if the fact changed
 * since). `herdr-world undo` and the panel give the same reasons.
 */
export function undoRefusal(change: LedgerChange): string | null {
  const id = change.id;
  if (change.undone_by)
    return `${id} was already undone by ${change.undone_by}`;
  const world = change.world_command;
  if (world?.entity.kind === "setting")
    return world.state === "stored" ? null : `${id} did not change anything`;
  if (world) {
    const command = world as PublishedCommand;
    if (command.state === "accepted" || command.state === "sent")
      return `World has not seen ${id} take effect yet; look again`;
    if (command.state !== "stored" && command.state !== "observed")
      return `${id} did not change anything`;
    if (command.observed !== undefined && command.observed !== command.value)
      return `${id} did not hold, so there is nothing to take back`;
    // An ended agent never returns (world-agent-identity 9.1).
    if (command.field === "same_as" || command.field === "ended")
      return `${id} ended an agent, which is final; World cannot take it back`;
    return null;
  }
  return change.undo
    ? null
    : `${id} changed Herdr, which World cannot take back; make the opposite change instead`;
}

/** The newest entries, newest first, and how many World holds. */
export function historyPage(changes: readonly LedgerChange[]): HistoryPage {
  return {
    total: changes.length,
    entries: changes
      .slice(-HISTORY_PAGE)
      .reverse()
      .map(
        (change): HistoryEntry => ({
          id: change.id,
          at: change.at,
          by: change.actor.label,
          command: change.command,
          summary: change.summary,
          ...(change.undone_by ? { undone_by: change.undone_by } : {}),
          refusal: undoRefusal(change),
        }),
      ),
  };
}

const DAY = 24 * 60 * 60 * 1000;

/** A command still on its way is kept: its outcome lands on its entry. */
const unsettled = (change: LedgerChange) => {
  const state = change.world_command?.state;
  return state === "accepted" || state === "sent";
};

/**
 * Remove, at the user's choice, every settled entry older than `days` days
 * (all of them for 0). Returns the ledger revision and how many went.
 */
export async function clearHistory(
  ledger: LedgerStore,
  days: unknown,
  now: number,
) {
  if (!HISTORY_CLEAR_DAYS.includes(days as never))
    throw new Error(
      `clear history older than ${HISTORY_CLEAR_DAYS.join(", ")} days`,
    );
  const cutoff = now - (days as number) * DAY;
  let removed = 0;
  const revision = await ledger.update((document) => {
    const before = document.changes.length;
    document.changes = document.changes.filter(
      (change) => change.at > cutoff || unsettled(change),
    );
    removed = before - document.changes.length;
  });
  return { revision, removed };
}
