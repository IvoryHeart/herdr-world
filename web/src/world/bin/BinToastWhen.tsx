import { useBinSecondClock } from "./binSecondClock";
import { useWorldBin } from "./useWorldBin";
import { binLeaves, binPutInBy } from "./binWords";

/**
 * A bin toast's live line (owner try 6, item 16): when the agent leaves,
 * counting down, and who put it in; once the bus has it, that it is
 * leaving; nothing once it is out of the bin.
 */
export function BinToastWhen({ entryId }: { entryId: string }) {
  const bin = useWorldBin();
  const entry = bin.entries.find((each) => each.id === entryId);
  const now = useBinSecondClock(entry !== undefined);
  if (!entry)
    return bin.closing.some((each) => each.id === entryId) ? (
      <p>Leaving: the bin is closing it.</p>
    ) : null;
  const leaves = binLeaves(bin, entry, now);
  const by = binPutInBy(entry);
  return (
    <p data-bin-countdown="">
      {leaves[0]!.toUpperCase() + leaves.slice(1)}.{by ? ` ${by}` : ""}
    </p>
  );
}
