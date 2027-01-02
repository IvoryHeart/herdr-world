import { useState } from "react";
import type { UsagePingStatus } from "../../../../shared/usagePing";

/** What the note is, in plain words, for the card and the Privacy page. */
export const USAGE_PING_NOTICE =
  "Once a day World can send one short note that it is running: its version, system type, how it was installed and the days it ran this week. No name, address, path, agent or project, and nothing at all without a yes.";

/** Where the note goes, or why nothing is sent. */
export function usagePingDestination(status: UsagePingStatus): string {
  if (status.forced_off)
    return "HERDR_WORLD_USAGE_PING=off on the service turns it off, so nothing is sent.";
  if (!status.endpoint)
    return "No collector address is set in this World, so nothing is sent even with a yes.";
  return `It goes to ${status.endpoint}.`;
}

/** The exact payload World would send now. */
export function UsagePingPayload({ status }: { status: UsagePingStatus }) {
  return (
    <pre aria-label="What would be sent">
      {JSON.stringify(status.payload, null, 2)}
    </pre>
  );
}

/** "See what would be sent": opens or hides the payload. */
export function UsagePingPreviewToggle({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle(): void;
}) {
  return (
    <button
      type="button"
      className="usage-ping-preview-toggle"
      aria-expanded={open}
      onClick={onToggle}
    >
      {open ? "Hide what would be sent" : "See what would be sent"}
    </button>
  );
}

/** The toggle with the payload under it, for the Privacy page. */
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
      <UsagePingPreviewToggle
        open={open}
        onToggle={() => setOpen((value) => !value)}
      />
      {open ? <UsagePingPayload status={status} /> : null}
    </div>
  );
}
