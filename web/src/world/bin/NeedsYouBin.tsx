import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useBinSecondClock } from "./binSecondClock";
import { binLeaves, binOutcomeLine, binPutInBy } from "./binWords";
import { takeOutOfBin } from "./putInBin";
import { useWorldBin } from "./useWorldBin";
import "./bin.css";

/** A closed agent's record stays in Needs you this long; History keeps it. */
const RECENT_MS = 60 * 60 * 1000;

/**
 * Needs you's rows for the bin (owner try 6, item 16), in every browser
 * from World's bin: each agent waiting in it, when it leaves and who put
 * it in, with Take out; then, for an hour, each one the bus closed, where
 * it was and who put it there. They are not counted as needing you.
 */
export function NeedsYouBin({ now }: { now: number }) {
  const bin = useWorldBin();
  const ticking = useBinSecondClock(bin.entries.length > 0);
  const [busy, setBusy] = useState<string | null>(null);
  const recent = bin.outcomes
    .filter(
      (outcome) => outcome.at !== undefined && now - outcome.at < RECENT_MS,
    )
    .slice()
    .reverse();
  if (!bin.entries.length && !bin.closing.length && !recent.length) return null;
  return (
    <section className="needs-you-bin" aria-label="In the bin">
      {bin.entries.map((entry) => {
        const by = binPutInBy(entry);
        return (
          <article
            key={entry.id}
            className="needs-you-item needs-you-bin-item"
            data-bin-entry={entry.id}
          >
            <header>
              <Trash2 size={14} aria-hidden="true" />
              <b className="needs-you-name">{entry.label}</b>
              {entry.room ? (
                <small className="needs-you-meta">{entry.room}</small>
              ) : null}
            </header>
            <p>
              {entry.label} is in the bin,{" "}
              <span data-bin-countdown="">
                {binLeaves(bin, entry, ticking)}
              </span>
              .{by ? ` ${by}` : ""}
            </p>
            <button
              type="button"
              disabled={busy === entry.id}
              onClick={() => {
                setBusy(entry.id);
                void takeOutOfBin(entry.id).finally(() => setBusy(null));
              }}
            >
              Take out
            </button>
          </article>
        );
      })}
      {bin.closing.map((entry) => (
        <article
          key={entry.id}
          className="needs-you-item needs-you-bin-item is-answered"
        >
          <p>{entry.label} is leaving: the bin is closing it.</p>
        </article>
      ))}
      {recent.map((outcome) => (
        <article
          key={outcome.id}
          className="needs-you-item needs-you-bin-item is-answered"
          data-bin-outcome={outcome.result}
        >
          <p>{binOutcomeLine(outcome)}</p>
        </article>
      ))}
    </section>
  );
}
