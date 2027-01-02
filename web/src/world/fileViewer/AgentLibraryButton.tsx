import { LibraryBig } from "lucide-react";
import { memoryHarness } from "../../../../shared/memory";
import { libraryHosts, useMemoryStore } from "../memory/memoryClient";
import {
  memoryFixtureHasMemory,
  memoryFixtureOn,
} from "../memory/memoryFixture";
import { useFileViewerStore } from "./fileViewerState";

/**
 * The agent window's Library button (#2035): one press opens the file
 * viewer beside the window at the agent's project's rules on one page, with
 * the Library side of the navigator showing. Shown only where the host's
 * Library reads this harness's files.
 */
export function AgentLibraryButton({
  connectionId,
  paneId,
  workspaceId,
  harness,
  besideId,
}: {
  connectionId: string;
  /** The agent's pane ID, the Library's agent ID. */
  paneId: string;
  workspaceId: string;
  harness?: string;
  /** The agent window the viewer opens beside. */
  besideId: string;
}) {
  useMemoryStore();
  const store = useFileViewerStore();
  if (
    !memoryHarness(harness) ||
    (memoryFixtureOn() && !memoryFixtureHasMemory()) ||
    !libraryHosts().some((host) => host.connection_id === connectionId)
  )
    return null;
  return (
    <button
      type="button"
      className="interest-button agent-library-button"
      aria-label="Library"
      title="Library: this project's rules"
      onClick={() =>
        store.openRules({ connectionId, paneId, workspaceId, besideId })
      }
    >
      <LibraryBig size={15} aria-hidden="true" />
    </button>
  );
}
