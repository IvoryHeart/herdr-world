import { useState } from "react";
import { useBinSecondClock } from "./binSecondClock";
import { binEntryOf } from "./binStore";
import { binLeaves, binPutInBy } from "./binWords";
import { useWorldBin, worldBinStore } from "./useWorldBin";
import "./bin.css";

/**
 * An agent's window, in every view, while the agent is in the bin (owner
 * try 6, item 15): when it leaves, counting down live, who put it in, and
 * one press to take it out again. Once its close is under way there is
 * nothing to take back, and the window says so.
 */
export function AgentBinNotice({
  connectionId,
  generation,
  terminalId,
}: {
  connectionId: string;
  generation: number;
  terminalId: string | undefined;
}) {
  const bin = useWorldBin();
  const held = terminalId
    ? binEntryOf(bin, { connectionId, generation, terminalId })
    : null;
  const now = useBinSecondClock(held !== null && !held.closing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!held) return null;
  const { entry, closing } = held;
  const by = binPutInBy(entry);
  if (closing)
    return (
      <div className="agent-bin-notice" role="status" data-closing="">
        <strong>Leaving: the bin is closing it.</strong>
        {by ? <small>{by}</small> : null}
      </div>
    );
  const leaves = binLeaves(bin, entry, now);
  const when = `${leaves[0]!.toUpperCase()}${leaves.slice(1)}.`;
  const takeOut = () => {
    setBusy(true);
    void worldBinStore()
      .restore(entry.id)
      .then((failed) => {
        setBusy(false);
        setError(failed);
      });
  };
  return (
    <div className="agent-bin-notice" role="status">
      <span>
        <strong>In the bin.</strong> <span data-bin-countdown="">{when}</span>
        {by ? <small>{by}</small> : null}
      </span>
      <button type="button" disabled={busy} onClick={takeOut}>
        Take out of the bin
      </button>
      {error ? (
        <p className="agent-bin-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
