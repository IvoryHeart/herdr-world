import { useState } from "react";
import type { UsagePingChoice } from "../../../../shared/usagePing";
import { setUsagePing, useWorldUsagePing } from "./usagePingCommands";
import {
  USAGE_PING_NOTICE,
  UsagePingPayload,
  UsagePingPreviewToggle,
  usagePingDestination,
} from "./UsagePingPreview";
import "./usagePing.css";

/**
 * The one-time question at the top of Settings (#1936): shown while World
 * publishes `ask` (never asked, or "Ask later" chosen before World last
 * started). Yes, No and Ask later all go through World, so every browser
 * stops asking at once. Condensed (#1998): the notice, then one row with the
 * three choices and the preview, then one footnote; still at the top.
 */
export function UsagePingCard() {
  const status = useWorldUsagePing();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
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
          title="Ask again after World restarts"
          onClick={() => void choose("later")}
        >
          Ask later
        </button>
        <UsagePingPreviewToggle
          open={previewing}
          onToggle={() => setPreviewing((value) => !value)}
        />
      </div>
      {previewing ? <UsagePingPayload status={status} /> : null}
      <p className="usage-ping-hint">
        {usagePingDestination(status)} Change it any time in Settings → This
        World → Privacy.
      </p>
      {error ? (
        <p className="usage-ping-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
