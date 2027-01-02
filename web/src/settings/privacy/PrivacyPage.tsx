import { useState } from "react";
import type { UsagePingStatus } from "../../../../shared/usagePing";
import { setUsagePing, useWorldUsagePing } from "./usagePingCommands";
import {
  USAGE_PING_NOTICE,
  UsagePingPreview,
  usagePingDestination,
} from "./UsagePingPreview";
import "./usagePing.css";

/** The ping's state in one line. */
function stateText(status: UsagePingStatus): string {
  if (status.sending) return "On: World sends the note below once a day.";
  if (status.choice === "on")
    return "On, but World sends nothing: see below why.";
  if (status.choice === "off") return "Off: World sends nothing.";
  return "Not chosen yet: World sends nothing.";
}

/**
 * Settings → This World → Privacy (#1936): the usage-ping choice, the exact
 * payload and the last attempt. Everything shown is World's published
 * status; the switch changes the choice through World.
 */
export default function PrivacyPage() {
  const status = useWorldUsagePing();
  const [error, setError] = useState<string | null>(null);
  if (!status)
    return (
      <div className="usage-ping-page">
        <p>World has not published its privacy settings yet.</p>
      </div>
    );
  const switchPing = async (on: boolean) => {
    setError(null);
    const failed = await setUsagePing(status.choice, on ? "on" : "off");
    if (failed) setError(failed);
  };
  return (
    <div className="usage-ping-page">
      <p className="usage-ping-state">{stateText(status)}</p>
      <p>{USAGE_PING_NOTICE}</p>
      <label className="usage-ping-switch">
        <input
          type="checkbox"
          checked={status.choice === "on"}
          disabled={status.forced_off}
          onChange={(event) => void switchPing(event.target.checked)}
        />
        <span>Send the daily “I'm running” note</span>
      </label>
      <p className="usage-ping-hint">{usagePingDestination(status)}</p>
      <UsagePingPreview status={status} open />
      <p className="usage-ping-hint">
        {status.last_attempt_at === null
          ? "Nothing has been sent from this World."
          : `Last sent ${new Date(status.last_attempt_at).toLocaleString()}.`}
      </p>
      {error ? (
        <p className="usage-ping-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
