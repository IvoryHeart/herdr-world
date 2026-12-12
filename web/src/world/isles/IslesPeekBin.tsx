import { Trash2 } from "lucide-react";
import { binnableAgent, putInBin } from "../bin/putInBin";
import type { WorldLeafObject } from "../worldObject";

/**
 * The World view's Put in bin on an agent's peek (port-58): an agent the
 * shared rule admits (bin/putInBin.ts `binnableAgent`, a herdr-core one
 * too) goes in World's bin, as its window's More menu and a drag onto a
 * bus stop put it; nothing for any other.
 */
export function IslesPeekBin({
  leaf,
  label,
  onDone,
}: {
  leaf: WorldLeafObject | null;
  label: string;
  onDone(): void;
}) {
  if (!binnableAgent(leaf)) return null;
  return (
    <button
      type="button"
      className="town-peek-terminal town-peek-bin"
      aria-label={`Put ${label} in the bin`}
      title="Put in bin: it waits at its bus stop until the bus comes"
      onClick={() => {
        onDone();
        void putInBin(leaf, "world");
      }}
    >
      <Trash2 size={15} aria-hidden="true" />
      <span>Put in bin</span>
    </button>
  );
}
