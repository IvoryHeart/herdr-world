import { useEffect, useRef, useState } from "react";
import {
  HARNESS_TOKEN_KIND_LABELS,
  HARNESS_TOKEN_KINDS,
  type HarnessTokenKind,
  parseHarnessTokenKind,
  SHARED_RUN_TOKEN_NOTE,
} from "../../../shared/harnessToken";
import {
  fetchHarnessToken,
  type HarnessTokenStatus,
  saveHarnessToken,
} from "../harnessTokenClient";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const errorText = (cause: unknown, fallback: string) =>
  cause instanceof Error ? cause.message : fallback;

/**
 * A person's harness token for shared runs. Write-only: the input is never
 * pre-filled, the value lives in the input only until the save is sent, and
 * the service answers only whether one is set and of what kind. Clear
 * deletes it only after a second, explicit choice.
 */
export function HarnessTokenField({
  harness,
  fetchImpl,
}: {
  harness: string;
  fetchImpl?: FetchLike;
}) {
  const [status, setStatus] = useState<HarnessTokenStatus | null>(null);
  const [kind, setKind] = useState<HarnessTokenKind>("oauth");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Clear removes the stored token: it asks once before it does.
  const [confirmingClear, setConfirmingClear] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    fetchHarnessToken(harness, fetchImpl)
      .then((next) => live && setStatus(next))
      .catch((cause: unknown) => {
        if (live) setMessage(errorText(cause, "Could not read the token"));
      });
    return () => {
      live = false;
    };
  }, [harness, fetchImpl]);

  const submit = async (clear: boolean) => {
    const element = input.current;
    const token = clear ? null : (element?.value ?? "").trim();
    if (!clear && !token) {
      setMessage("Enter a token to save.");
      return;
    }
    if (element && !clear) element.value = "";
    setConfirmingClear(false);
    setBusy(true);
    setMessage("");
    try {
      const next = await saveHarnessToken(harness, token, kind, fetchImpl);
      setStatus(next);
      if (next.kind) setKind(next.kind);
      setMessage(clear ? "Token cleared." : "Token saved.");
    } catch (cause) {
      setMessage(errorText(cause, "Could not save the token"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="integration-fields harness-token-field"
      aria-label={`${harness} token for shared runs`}
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      <p className="integration-field-help">
        <strong data-token-state={status?.set ? "set" : "unset"}>
          {status === null ? "Checking" : status.set ? "Set" : "Not set"}
        </strong>
        {status?.set && status.kind
          ? ` (${HARNESS_TOKEN_KIND_LABELS[status.kind]})`
          : ""}
        . Used only for runs you start in a shared container.{" "}
        {SHARED_RUN_TOKEN_NOTE}
      </p>
      <label className="form-field">
        <span>Token</span>
        <input
          ref={input}
          type="password"
          aria-label="Token"
          defaultValue=""
          autoComplete="new-password"
          spellCheck={false}
          placeholder={status?.set ? "Saved; type to replace" : "Paste a token"}
        />
      </label>
      <label className="form-field">
        <span>Kind</span>
        <select
          aria-label="Token kind"
          value={kind}
          onChange={(event) => {
            const next = parseHarnessTokenKind(event.currentTarget.value);
            if (next) setKind(next);
          }}
        >
          {HARNESS_TOKEN_KINDS.map((each) => (
            <option key={each} value={each}>
              {HARNESS_TOKEN_KIND_LABELS[each]}
            </option>
          ))}
        </select>
      </label>
      <div className="modal-actions integration-field-actions">
        <span role="status" aria-live="polite">
          {message}
        </span>
        {confirmingClear ? (
          <>
            <span className="integration-field-help" role="alert">
              Delete the saved token? Runs you start stop working until you add
              one again.
            </span>
            <button
              type="button"
              className="ghost"
              onClick={() => setConfirmingClear(false)}
            >
              Keep it
            </button>
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => void submit(true)}
            >
              Delete token
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="ghost"
              disabled={busy || !status?.set}
              onClick={() => setConfirmingClear(true)}
            >
              Clear
            </button>
            <button type="submit" disabled={busy}>
              Save
            </button>
          </>
        )}
      </div>
    </form>
  );
}
