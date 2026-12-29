import type { AttachmentUpload } from "../attachmentUploads";
import { plainError } from "../plainErrors";

const IMAGE = /\.(png|jpe?g|gif|webp|avif|heic|bmp|svg)$/i;

/**
 * Failed uploads, one group per plain reason, in the order they failed
 * (#1847): four files that failed for the same reason are one row, not four
 * rows repeating it.
 */
export function attachmentFailureGroups(
  uploads: readonly AttachmentUpload[],
): { reason: string; uploads: AttachmentUpload[] }[] {
  const groups = new Map<string, AttachmentUpload[]>();
  for (const upload of uploads) {
    if (upload.status !== "failed") continue;
    const reason = plainError(upload.error ?? "").text || "It failed.";
    groups.set(reason, [...(groups.get(reason) ?? []), upload]);
  }
  return [...groups].map(([reason, grouped]) => ({ reason, uploads: grouped }));
}

/** "lead.png didn't upload." or "4 images didn't upload." */
export function attachmentFailureTitle(uploads: readonly AttachmentUpload[]) {
  if (uploads.length === 1) return `${uploads[0]!.name} didn't upload.`;
  const noun = uploads.every((upload) => IMAGE.test(upload.name))
    ? "images"
    : "files";
  return `${uploads.length} ${noun} didn't upload.`;
}
