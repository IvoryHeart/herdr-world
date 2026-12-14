import { useState } from "react";
import { CloseButton } from "../../components/CloseButton";
import type { ContainersClient } from "./containersClient";
import type { SharedContainer } from "./containersReply";
import { Field } from "./CopyInParts";
import {
  checkUpdate,
  EMPTY_UPDATE_DRAFT,
  toUpdateRequest,
  type UpdateDraft,
  type UpdateKind,
  updateFields,
} from "./updateForm";
import type { UpdateDirection } from "./updateReply";
import { UpdateStageView } from "./UpdateStageView";
import { useModalDialog } from "./useModalDialog";
import { useUpdateFlow } from "./useUpdateFlow";
import "./ShareDialog.css";

const WORDS = {
  push: {
    title: "Push into",
    note: "Sends a newer version of an item you already copied in. You see what would change first, and nothing changes until you confirm.",
  },
  pull: {
    title: "Pull from",
    note: "Brings an item from the container back to this computer, as a new branch or a new file. You see what would change first, and nothing changes until you confirm.",
  },
} as const;

const KINDS: { kind: UpdateKind; label: string }[] = [
  { kind: "repository", label: "Repository branch" },
  { kind: "file", label: "File" },
];

/**
 * Push… and Pull…: one item moves between this computer and one running
 * shared container. What is typed lives here only; the service reads both
 * sides, answers with a preview, and refuses an apply when anything moved
 * since the preview.
 */
export function UpdateDialog({
  container,
  direction,
  client,
  onClose,
}: {
  container: SharedContainer;
  direction: UpdateDirection;
  client: ContainersClient;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<UpdateKind>("repository");
  const [draft, setDraft] = useState<UpdateDraft>(EMPTY_UPDATE_DRAFT);
  const [touched, setTouched] = useState(false);
  const flow = useUpdateFlow(container, client);
  const dialog = useModalDialog<HTMLFormElement>(onClose);
  const editing = flow.stage.step === "edit";
  const problems = checkUpdate(direction, kind, draft, touched);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!editing || flow.busy) return;
    if (Object.keys(checkUpdate(direction, kind, draft, true)).length) return;
    void flow.preview(toUpdateRequest(direction, kind, draft));
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        ref={dialog}
        className="modal share-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`${WORDS[direction].title} a container`}
        tabIndex={-1}
        onSubmit={submit}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2>
            {WORDS[direction].title} {container.shareId}
          </h2>
          <CloseButton onClick={onClose} />
        </div>
        <p className="share-note">{WORDS[direction].note}</p>
        <fieldset className="update-kind" disabled={!editing}>
          {KINDS.map((option) => (
            <label key={option.kind}>
              <input
                type="radio"
                name="update-kind"
                checked={kind === option.kind}
                onChange={() => {
                  setKind(option.kind);
                  setTouched(false);
                }}
              />{" "}
              {option.label}
            </label>
          ))}
        </fieldset>
        {updateFields(direction, kind).map((field) => (
          <Field
            key={`${kind}:${field.key}`}
            label={field.label}
            value={draft[field.key]}
            placeholder={field.placeholder}
            problem={problems[field.key]}
            disabled={!editing || flow.busy}
            onChange={(value) =>
              setDraft((current) => ({ ...current, [field.key]: value }))
            }
          />
        ))}
        <UpdateStageView direction={direction} flow={flow} />
        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onClose}>
            {flow.stage.step === "applied" ? "Done" : "Cancel"}
          </button>
          {editing ? (
            <button type="submit" disabled={flow.busy}>
              {flow.busy ? "Reading both sides…" : "Preview"}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
