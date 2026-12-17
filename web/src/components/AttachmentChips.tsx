import { RotateCw, X } from "lucide-react";
import { useState } from "react";
import {
  dismissAttachmentUpload,
  retryAttachmentUpload,
  useAttachmentUploads,
  type AttachmentUpload,
} from "../attachmentUploads";
import {
  attachmentFailureGroups,
  attachmentFailureTitle,
} from "./attachmentFailures";
import { formatBytes } from "./agentSession";
import "./AttachmentChips.css";

function FailureGroup({
  scope,
  reason,
  uploads,
  retryDraftKey,
}: {
  scope: string;
  reason: string;
  uploads: AttachmentUpload[];
  retryDraftKey: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const many = uploads.length > 1;
  const keep = (event: { preventDefault(): void }) => event.preventDefault();
  return (
    <li
      className={
        many ? "attachment-failure" : "attachment-chip attachment-failure"
      }
      data-status="failed"
    >
      <p className="attachment-failure-text" role="status">
        <b>{attachmentFailureTitle(uploads)}</b> {reason}
      </p>
      <div className="attachment-failure-actions">
        <button
          type="button"
          aria-label={many ? undefined : `Retry ${uploads[0]!.name}`}
          title={many ? "Retry every file" : "Retry"}
          onMouseDown={keep}
          onClick={() => {
            for (const upload of uploads)
              retryAttachmentUpload(scope, upload.id, retryDraftKey);
          }}
        >
          <RotateCw size={12} aria-hidden="true" />
          {many ? "Retry all" : "Retry"}
        </button>
        <button
          type="button"
          aria-label={many ? undefined : `Remove ${uploads[0]!.name}`}
          title={many ? "Remove every file" : "Remove"}
          onMouseDown={keep}
          onClick={() => {
            for (const upload of uploads)
              dismissAttachmentUpload(scope, upload.id);
          }}
        >
          <X size={12} aria-hidden="true" />
          {many ? "Remove all" : "Remove"}
        </button>
        {many ? (
          <button
            type="button"
            className="attachment-failure-more"
            aria-expanded={open}
            onMouseDown={keep}
            onClick={() => setOpen(!open)}
          >
            {open ? "Hide files" : "Show files"}
          </button>
        ) : null}
      </div>
      {many && open ? (
        <ul className="attachment-failure-files" aria-label="Files that failed">
          {uploads.map((upload) => (
            <li key={upload.id}>
              <span title={upload.name}>{upload.name}</span>
              <button
                type="button"
                aria-label={`Retry ${upload.name}`}
                title="Retry"
                onMouseDown={keep}
                onClick={() =>
                  retryAttachmentUpload(scope, upload.id, retryDraftKey)
                }
              >
                <RotateCw size={12} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Remove ${upload.name}`}
                title="Remove"
                onMouseDown={keep}
                onClick={() => dismissAttachmentUpload(scope, upload.id)}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * A chip per file while it uploads and once it is done; failed files as one
 * plain row per reason, whose Retry and Remove always stay in view.
 */
export function AttachmentChips({
  scope,
  retryDraftKey,
}: {
  scope: string | null;
  retryDraftKey?: string;
}) {
  const uploads = useAttachmentUploads(scope, retryDraftKey);
  if (!scope || !uploads.length) return null;
  const failures = attachmentFailureGroups(uploads);
  return (
    <ul className="attachment-chips" aria-label="Attachments">
      {uploads.map((upload) => {
        if (upload.status === "failed") return null;
        const percent = upload.size
          ? Math.min(100, Math.round((upload.loaded / upload.size) * 100))
          : 0;
        const state =
          upload.status === "uploading"
            ? upload.loaded > 0
              ? `Uploading ${percent}% of ${formatBytes(upload.size)}`
              : "Uploading…"
            : "Uploaded";
        return (
          <li
            key={upload.id}
            className="attachment-chip"
            data-status={upload.status}
            title={`${upload.name} · ${state}`}
          >
            <span className="attachment-chip-name">{upload.name}</span>
            <span className="attachment-chip-state" role="status">
              {state}
            </span>
            {upload.status === "uploading" ? (
              <span
                className="attachment-chip-bar"
                role="progressbar"
                aria-label={`Uploading ${upload.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                style={{ width: `${percent}%` }}
              />
            ) : null}
          </li>
        );
      })}
      {failures.map((group) => (
        <FailureGroup
          key={group.reason}
          scope={scope}
          reason={group.reason}
          uploads={group.uploads}
          retryDraftKey={retryDraftKey}
        />
      ))}
    </ul>
  );
}
