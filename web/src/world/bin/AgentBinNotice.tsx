import { useState } from "react";
import { binActorLabel } from "../../../../shared/bin";
import { useBinSecondClock } from "./binSecondClock";
import { binClockLabel, binEntryCloses, binEntryOf } from "./binStore";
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
  const by = entry.by ? `Put in from ${binActorLabel(entry.by)}.` : null;
  if (closing)
    return (
      <div className="agent-bin-notice" role="status" data-closing="">
        <strong>Leaving: the bin is closing it.</strong>
        {by ? <small>{by}</small> : null}
      </div>
    );
  const closes = binEntryCloses(bin, entry, now);
  const when =
    closes === "stopped"
      ? "The bus is stopped."
      : closes === null
        ? "Waiting for the bus."
        : `Leaves in ${binClockLabel(closes)}.`;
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
