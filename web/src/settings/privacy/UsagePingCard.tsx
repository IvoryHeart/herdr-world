import { useState } from "react";
import type { UsagePingChoice } from "../../../../shared/usagePing";
import { setUsagePing, useWorldUsagePing } from "./usagePingCommands";
import {
  USAGE_PING_NOTICE,
  UsagePingPreview,
  usagePingDestination,
} from "./UsagePingPreview";
import "./usagePing.css";

/**
 * The one-time question at the top of Settings (#1936): shown while World
 * publishes `ask` (never asked, or "Ask later" chosen before World last
 * started). Yes, No and Ask later all go through World, so every browser
 * stops asking at once.
 */
export function UsagePingCard() {
  const status = useWorldUsagePing();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!status?.ask) return null;
  const choose = async (value: UsagePingChoice) => {
    setSaving(true);
    setError(null);
    const failed = await setUsagePing(status.choice, value);
    setSaving(false);
    if (failed) setError(failed);
  };
  return (
    <section className="usage-ping-card" aria-label="Usage ping">
      <h3>Tell the World authors it is running?</h3>
      <p>{USAGE_PING_NOTICE}</p>
      <p className="usage-ping-hint">{usagePingDestination(status)}</p>
      <UsagePingPreview status={status} />
      <div className="usage-ping-actions">
        <button
          type="button"
          disabled={saving}
          onClick={() => void choose("on")}
        >
          Yes
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void choose("off")}
        >
          No
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void choose("later")}
        >
          Ask later
        </button>
      </div>
      <p className="usage-ping-hint">
        Change it any time in Settings → This World → Privacy.
      </p>
      {error ? (
        <p className="usage-ping-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
