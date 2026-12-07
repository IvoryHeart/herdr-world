import { useEffect, useRef, useState } from "react";
import {
  fetchHarnessToken,
  harnessOfTokenSecret,
  type HarnessTokenKind,
  type HarnessTokenStatus,
  saveHarnessToken,
} from "../integrations";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const KIND_LABELS: Record<HarnessTokenKind, string> = {
  oauth: "Login token",
  api_key: "API key",
};

const isKind = (value: string): value is HarnessTokenKind =>
  Object.hasOwn(KIND_LABELS, value);

const errorText = (cause: unknown, fallback: string) =>
  cause instanceof Error ? cause.message : fallback;

/** The token field for a Vault secret name, or nothing for any other secret. */
export function SecretTokenField({ secretName }: { secretName: string }) {
  const harness = harnessOfTokenSecret(secretName);
  return harness ? <HarnessTokenField harness={harness} /> : null;
}

/**
 * @internal Rendered through `SecretTokenField`; exported for its test.
 * A person's harness token for shared runs. Write-only: the input is never
 * pre-filled, the value lives in the input only until the save is sent, and
 * the service answers only whether one is set and of what kind.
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
    if (element) element.value = "";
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
        {status?.set && status.kind ? ` (${KIND_LABELS[status.kind]})` : ""}.
        Used only for runs you start in a shared container; never shared with
        your teammate.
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
            const next = event.currentTarget.value;
            if (isKind(next)) setKind(next);
          }}
        >
          <option value="oauth">{KIND_LABELS.oauth}</option>
          <option value="api_key">{KIND_LABELS.api_key}</option>
        </select>
      </label>
      <div className="modal-actions integration-field-actions">
        <span role="status" aria-live="polite">
          {message}
        </span>
        <button
          type="button"
          className="ghost"
          disabled={busy || !status?.set}
          onClick={() => void submit(true)}
        >
          Clear
        </button>
        <button type="submit" disabled={busy}>
          Save
        </button>
      </div>
    </form>
  );
}
