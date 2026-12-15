import { useState } from "react";
import { UpdateChangeView } from "./UpdateChangeView";
import type {
  UpdateDirection,
  UpdateOutcome,
  UpdatePreview,
} from "./updateReply";
import type { useUpdateFlow } from "./useUpdateFlow";

type Flow = ReturnType<typeof useUpdateFlow>;

const VERBS = { push: "Push", pull: "Pull" } as const;

/** What a pull leaves in the container, when the service names any. */
function LeftBehind({ note }: { note?: string }) {
  return note ? (
    <p className="share-warning" role="note">
      {note}
    </p>
  ) : null;
}

function Outcome({ outcome }: { outcome: UpdateOutcome }) {
  if (outcome.status === "done")
    return (
      <p className="copy-in-outcome" data-status="done" role="status">
        Done{outcome.destination ? `: ${outcome.destination}` : ""}.
      </p>
    );
  if (outcome.status === "unchanged")
    return (
      <p className="copy-in-outcome" data-status="unchanged" role="status">
        {outcome.reason ??
          (outcome.note
            ? "Nothing changed: every commit is already here."
            : "Nothing changed: both sides are already the same.")}
      </p>
    );
  return (
    <p className="modal-error" data-status={outcome.status} role="alert">
      {outcome.status === "refused" ? "Not applied" : "Failed"}
      {outcome.reason ? `: ${outcome.reason}` : "."}
    </p>
  );
}

/** Whether a status's change may be shown: a refused or failed one carries none. */
const showsChange = (status: string) =>
  status === "ready" || status === "unchanged" || status === "done";

/** What the person confirms before this preview applies, as the service listed it. */
const toConfirm = (preview: UpdatePreview) =>
  preview.change?.kind === "repository"
    ? (preview.change.review?.confirm ?? [])
    : [];

/**
 * The acknowledgment a flagged or partly reviewed pull waits for; the box
 * belongs to one preview, so a new preview starts unticked.
 */
function Acknowledge({
  lines,
  checked,
  onChange,
}: {
  lines: string[];
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div
      className="update-acknowledge"
      role="group"
      aria-label="Before you pull"
    >
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <label>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />{" "}
        I have looked at these and want to pull anyway
      </label>
    </div>
  );
}

/**
 * What follows the form: nothing while choosing; the preview with its confirm
 * once read; the outcome, with a fresh preview offered when the apply did not
 * go through (for example because something moved since the preview).
 */
export function UpdateStageView({
  direction,
  flow,
}: {
  direction: UpdateDirection;
  flow: Flow;
}) {
  const { stage, busy, failure } = flow;
  const verb = VERBS[direction];
  // Which preview the person acknowledged; any other preview is unacknowledged.
  const [acknowledged, setAcknowledged] = useState<UpdatePreview | null>(null);
  const confirm = stage.step === "preview" ? toConfirm(stage.preview) : [];
  const waiting =
    stage.step === "preview" &&
    confirm.length > 0 &&
    acknowledged !== stage.preview;
  return (
    <>
      {stage.step === "preview" ? (
        <section aria-label="Preview" className="update-preview">
          {stage.preview.change && showsChange(stage.preview.status) ? (
            <UpdateChangeView change={stage.preview.change} />
          ) : null}
          <LeftBehind note={stage.preview.note} />
          {stage.preview.status === "ready" && confirm.length ? (
            <Acknowledge
              lines={confirm}
              checked={acknowledged === stage.preview}
              onChange={(checked) =>
                setAcknowledged(checked ? stage.preview : null)
              }
            />
          ) : null}
          {stage.preview.status === "ready" ? null : (
            <p
              className={
                stage.preview.status === "unchanged"
                  ? "share-note"
                  : "modal-error"
              }
              role={stage.preview.status === "unchanged" ? "status" : "alert"}
            >
              {stage.preview.reason ??
                (stage.preview.status !== "unchanged"
                  ? "World could not preview this item."
                  : stage.preview.note
                    ? "Nothing to pull: every commit is already here."
                    : "Nothing to change: both sides are already the same.")}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="ghost" onClick={flow.backToEdit}>
              Change item
            </button>
            {stage.preview.status === "ready" ? (
              <button
                type="button"
                disabled={busy || waiting}
                onClick={() => {
                  if (!waiting) void flow.apply(stage.preview);
                }}
              >
                {busy ? "Working…" : `${verb} these changes`}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void flow.preview(stage.preview.request)}
              >
                Preview again
              </button>
            )}
          </div>
        </section>
      ) : null}
      {stage.step === "applied" ? (
        <section aria-label="Result" className="update-preview">
          <Outcome outcome={stage.applied.outcome} />
          <LeftBehind note={stage.applied.outcome.note} />
          {stage.applied.outcome.change &&
          showsChange(stage.applied.outcome.status) ? (
            <UpdateChangeView change={stage.applied.outcome.change} />
          ) : null}
          {stage.applied.historyRecorded ? null : (
            <p className="share-note" role="status">
              World could not record this in its history.
            </p>
          )}
          {stage.applied.outcome.status === "done" ? null : (
            <div className="modal-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => void flow.preview(stage.applied.outcome.request)}
              >
                Preview again
              </button>
            </div>
          )}
        </section>
      ) : null}
      {failure ? (
        <p className="modal-error" role="alert">
          {failure}
        </p>
      ) : null}
    </>
  );
}
