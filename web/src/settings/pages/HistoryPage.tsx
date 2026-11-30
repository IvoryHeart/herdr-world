import { useMemo, useState } from "react";
import {
  HISTORY_CLEAR_DAYS,
  type HistoryClearDays,
} from "../../../../shared/worldHistory";
import { bridge } from "../../api";
import {
  useWorldHistory,
  WorldHistoryStore,
  type HistoryClient,
} from "../../world/worldHistory";
import "./HistoryPage.css";

const CLEAR_LABELS: Record<HistoryClearDays, string> = {
  0: "everything",
  1: "older than a day",
  7: "older than a week",
  30: "older than a month",
};

/**
 * Settings → This World → History (world-one-object 13.2): the changes
 * `herdr-world history` lists, newest first, each with Undo through World.
 * History is kept until the user clears it here.
 */
export function HistoryPanel({ client = bridge }: { client?: HistoryClient }) {
  const store = useMemo(() => new WorldHistoryStore(client), [client]);
  const { page, error, undoing } = useWorldHistory(store);
  const [refused, setRefused] = useState<{ id: string; reason: string }>();
  const [clearing, setClearing] = useState<HistoryClearDays>(30);
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState<string>();

  const undo = async (id: string) => {
    setRefused(undefined);
    const reason = await store.undo(id);
    if (reason) setRefused({ id, reason });
  };
  const clear = async () => {
    setConfirming(false);
    const before = page?.total ?? 0;
    const failed = await store.clear(clearing);
    const after = store.get().page?.total ?? before;
    setCleared(failed ? undefined : `Cleared ${before - after} entries.`);
  };

  return (
    <div className="world-history">
      <p className="world-history-hint">
        Every change made through World, newest first, from every view and the
        CLI (<code>herdr-world history</code>). Undo takes one back through
        World; it is refused if that thing changed since.
      </p>
      {error && !refused ? (
        <p className="world-history-error" role="alert">
          {error}
        </p>
      ) : null}
      {!page ? (
        <p className="world-history-hint">Reading World's history…</p>
      ) : page.entries.length === 0 ? (
        <p className="world-history-hint">No changes recorded.</p>
      ) : (
        <ol className="world-history-list" aria-label="World history">
          {page.entries.map((entry) => (
            <li key={entry.id} className="world-history-entry">
              <div className="world-history-summary">{entry.summary}</div>
              <div className="world-history-meta">
                {new Date(entry.at).toLocaleString()} · {entry.by} · {entry.id}
              </div>
              {entry.undone_by ? (
                <span className="world-history-undone">
                  Undone by {entry.undone_by}
                </span>
              ) : (
                <button
                  type="button"
                  className="world-history-undo"
                  disabled={entry.refusal !== null || undoing !== null}
                  title={entry.refusal ?? "Undo this change through World"}
                  onClick={() => void undo(entry.id)}
                >
                  {undoing === entry.id ? "Undoing…" : "Undo"}
                </button>
              )}
              {refused?.id === entry.id ? (
                <p className="world-history-error" role="alert">
                  {refused.reason}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {page && page.total > page.entries.length ? (
        <p className="world-history-hint">
          Showing the newest {page.entries.length} of {page.total}.
        </p>
      ) : null}
      <div className="world-history-clear">
        <label>
          Clear history{" "}
          <select
            value={clearing}
            onChange={(event) => {
              setConfirming(false);
              setClearing(Number(event.target.value) as HistoryClearDays);
            }}
          >
            {HISTORY_CLEAR_DAYS.map((days) => (
              <option key={days} value={days}>
                {CLEAR_LABELS[days]}
              </option>
            ))}
          </select>
        </label>
        {confirming ? (
          <>
            <span>Cleared history cannot be brought back.</span>
            <button
              type="button"
              className="danger"
              onClick={() => void clear()}
            >
              Clear
            </button>
            <button type="button" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={!page?.total}
            onClick={() => {
              setCleared(undefined);
              setConfirming(true);
            }}
          >
            Clear…
          </button>
        )}
      </div>
      {cleared ? <p className="world-history-hint">{cleared}</p> : null}
    </div>
  );
}

/** The page Settings loads; it needs none of the page props. */
export default function HistoryPage() {
  return <HistoryPanel />;
}
