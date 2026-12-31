import { useState } from "react";
import type { UsagePingStatus } from "../../../../shared/usagePing";

/** What the note is, in plain words, for the card and the Privacy page. */
export const USAGE_PING_NOTICE =
  "Once a day World can send one short note saying it is running: its version, the system type, how it was installed and how many days it ran this week. It sends no name, address, path, agent or project, and nothing at all unless you say yes.";

/** Where the note goes, or why nothing is sent. */
export function usagePingDestination(status: UsagePingStatus): string {
  if (status.forced_off)
    return "HERDR_WORLD_USAGE_PING=off on the service turns it off, so nothing is sent.";
  if (!status.endpoint)
    return "No collector address is set in this World, so nothing is sent even with a yes.";
  return `It goes to ${status.endpoint}.`;
}

/** "See what would be sent": the exact payload World would send now. */
export function UsagePingPreview({
  status,
  open: startOpen = false,
}: {
  status: UsagePingStatus;
  open?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div className="usage-ping-preview">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Hide what would be sent" : "See what would be sent"}
      </button>
      {open ? (
        <pre aria-label="What would be sent">
          {JSON.stringify(status.payload, null, 2)}
        </pre>
      ) : null}
    </div>
  );
}
