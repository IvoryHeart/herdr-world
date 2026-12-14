import { Trash2 } from "lucide-react";
import type { CopyInOutcome } from "./containersReply";
import type { CopyInRow, ItemProblems } from "./copyInForm";

const KIND_LABELS = { repository: "Repository", file: "File" } as const;

/** How one item ended, in the service's own sentence. */
function OutcomeLine({ outcome }: { outcome: CopyInOutcome }) {
  if (outcome.status === "copied")
    return (
      <p className="copy-in-outcome" data-status="copied" role="status">
        Copied{outcome.destination ? ` to ${outcome.destination}` : ""}.
      </p>
    );
  const label = outcome.status === "refused" ? "Not copied" : "Failed";
  return (
    <p className="modal-error" data-status={outcome.status} role="alert">
      {label}
      {outcome.reason ? `: ${outcome.reason}` : "."}
    </p>
  );
}

export function Field({
  label,
  value,
  placeholder,
  problem,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  problem?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <input
        type="text"
        aria-label={label}
        aria-invalid={problem ? true : undefined}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      {problem ? (
        <small className="modal-error" role="alert">
          {problem}
        </small>
      ) : null}
    </label>
  );
}

/** One item: its path (and branch for a repository), its outcome and Remove. */
export function CopyInItemRow({
  row,
  problems,
  busy,
  onChange,
  onRemove,
}: {
  row: CopyInRow;
  problems: ItemProblems;
  busy: boolean;
  onChange: (patch: { path?: string; branch?: string }) => void;
  onRemove: () => void;
}) {
  const { draft, outcome } = row;
  const label = KIND_LABELS[draft.kind];
  const locked = busy || outcome?.status === "copied";
  return (
    <li className="copy-in-item" data-kind={draft.kind}>
      <div className="copy-in-item-fields">
        <Field
          label={`${label} path`}
          value={draft.path}
          placeholder={
            draft.kind === "repository"
              ? "/home/example/app"
              : "/home/example/notes.txt"
          }
          problem={problems.path}
          disabled={locked}
          onChange={(path) => onChange({ path })}
        />
        {draft.kind === "repository" ? (
          <Field
            label="Branch"
            value={draft.branch}
            placeholder="main"
            problem={problems.branch}
            disabled={locked}
            onChange={(branch) => onChange({ branch })}
          />
        ) : null}
        <button
          type="button"
          className="ghost"
          aria-label={`Remove ${label.toLowerCase()} ${draft.path || "item"}`}
          disabled={busy}
          onClick={onRemove}
        >
          <Trash2 size={12} aria-hidden="true" />
        </button>
      </div>
      {outcome ? <OutcomeLine outcome={outcome} /> : null}
    </li>
  );
}
