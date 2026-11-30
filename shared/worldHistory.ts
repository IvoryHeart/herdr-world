/**
 * World's history as the History panel reads it (world-one-object 13.2),
 * shared by the service (server/src/world/world-history.ts) and the page.
 */

/** One entry as the panel shows it, newest first. */
export type HistoryEntry = {
  id: string;
  at: number;
  /** Who made the change, as World recorded the caller. */
  by: string;
  command: string;
  summary: string;
  undone_by?: string;
  /** Null when Undo may be tried; otherwise why World cannot take it back. */
  refusal: string | null;
};

/** The newest entries and how many World holds in all. */
export type HistoryPage = { total: number; entries: HistoryEntry[] };

/** The clears the panel offers: entries older than this many days; 0 is all. */
export const HISTORY_CLEAR_DAYS = [0, 1, 7, 30] as const;
export type HistoryClearDays = (typeof HISTORY_CLEAR_DAYS)[number];
