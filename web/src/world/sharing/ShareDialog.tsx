import { useState } from "react";
import type { ContainerEngineId } from "../../../../shared/containerEngine";
import { CloseButton } from "../../components/CloseButton";
import type { ContainersClient } from "./containersClient";
import type { ContainersList, SharedContainer } from "./containersReply";
import { NetworkField } from "./NetworkField";
import {
  AccessField,
  EngineField,
  HarnessSupport,
  LimitFields,
  Protections,
  ReachNote,
} from "./ShareDialogParts";
import { checkShare, EMPTY_DRAFT, type ShareDraft } from "./shareForm";
import { useModalDialog } from "./useModalDialog";
import "./ShareDialog.css";

/**
 * Share…: starts one shared container on this computer. Everything typed
 * lives in this component only; the engine is World's published setting,
 * shown here and changed in Settings, and Start names the one shown.
 */
export function ShareDialog({
  engine,
  info,
  client,
  onChooseEngine,
  onStarted,
  onClose,
}: {
  engine: ContainerEngineId | null;
  info: Pick<ContainersList, "hardening" | "harnesses">;
  client: ContainersClient;
  onChooseEngine: (engine: ContainerEngineId) => void;
  onStarted: (container: SharedContainer) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ShareDraft>(EMPTY_DRAFT);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const dialog = useModalDialog<HTMLFormElement>(onClose);
  const check = checkShare(draft, submitted);
  const problems = check.ok ? { limits: {} } : check.problems;

  const set = (patch: Partial<ShareDraft>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!check.ok || !engine || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      // The engine this dialog shows, sent as is: World refuses it if it
      // isn't available rather than using another (R3-12).
      onStarted(await client.start({ ...check.share, engine }));
    } catch (cause) {
      setFailure(
        cause instanceof Error && cause.message
          ? cause.message
          : "World could not start the container.",
      );
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        ref={dialog}
        className="modal share-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Share a container"
        tabIndex={-1}
        onSubmit={(event) => void submit(event)}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2>Share a container</h2>
          <CloseButton onClick={onClose} />
        </div>
        <p className="share-note">
          Starts a locked-down container on this computer that your teammates
          log in to with the keys you list. Removing it later keeps its
          workspace.
        </p>
        <EngineField
          engine={engine}
          disabled={busy}
          onChoose={onChooseEngine}
        />
        <label className="form-field" data-field="share-id">
          <span>Share name</span>
          <input
            type="text"
            aria-label="Share name"
            aria-invalid={problems.shareId ? true : undefined}
            value={draft.shareId}
            placeholder="pair-box"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => set({ shareId: event.target.value })}
          />
          {problems.shareId ? (
            <small className="modal-error" role="alert">
              {problems.shareId}
            </small>
          ) : null}
        </label>
        <AccessField />
        <label className="form-field" data-field="keys">
          <span>SSH public keys, one per line</span>
          <textarea
            aria-label="SSH public keys"
            aria-invalid={problems.keys ? true : undefined}
            rows={4}
            value={draft.keys}
            spellCheck={false}
            placeholder="ssh-ed25519 AAAA… name@example"
            onChange={(event) => set({ keys: event.target.value })}
          />
          <small className="share-note">
            Include one of your own: this World logs in with your SSH keys too.
          </small>
          {problems.keys ? (
            <small className="modal-error" role="alert">
              {problems.keys}
            </small>
          ) : null}
        </label>
        <LimitFields
          draft={draft}
          problems={problems}
          onChange={(key, value) => set({ [key]: value })}
        />
        <NetworkField
          network={draft.network}
          disabled={busy}
          onChange={(network) => set({ network })}
        />
        <HarnessSupport harnesses={info.harnesses} />
        <ReachNote />
        <Protections hardening={info.hardening} />
        {failure ? (
          <p className="modal-error" role="alert">
            {failure}
          </p>
        ) : null}
        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !engine}>
            {busy ? "Starting…" : "Start sharing"}
          </button>
        </div>
      </form>
    </div>
  );
}
