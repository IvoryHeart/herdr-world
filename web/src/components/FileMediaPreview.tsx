import { useState } from "react";
import type { FilePreview } from "../types";
import {
  audioMimeForPath,
  videoMimeForPath,
  AUDIO_INLINE_PREVIEW_MAX_BYTES,
} from "../../../shared/filePreview";
import { isPdfPath } from "./filePreviewDetails";
import { PdfPreview } from "./PdfPreview";

const PDF_INLINE_PREVIEW_MAX_BYTES = 25 * 1024 * 1024;

function mediaOf(preview: FilePreview, path: string) {
  const file = preview.type !== "directory";
  return {
    pdf: isPdfPath(path),
    audio: file && !!audioMimeForPath(path),
    video: file && !!videoMimeForPath(path),
  };
}

/** A PDF, audio or video file: shown by its media preview, not as text. */
export function hasFileMediaPreview(
  preview: FilePreview | null | undefined,
  path: string,
) {
  if (!preview) return false;
  const media = mediaOf(preview, path);
  return media.pdf || media.audio || media.video;
}

/**
 * PDFs, audio and video, and a binary file no preview can show: never an
 * empty viewer (#1790).
 */
export function FileMediaPreview({
  preview,
  path,
  name,
  inlineUrl,
  downloadUrl,
}: {
  preview: FilePreview;
  path: string;
  name: string;
  inlineUrl: string | null;
  downloadUrl: string | null;
}) {
  const media = mediaOf(preview, path);
  const size = preview.size ?? 0;
  if (media.pdf && size > PDF_INLINE_PREVIEW_MAX_BYTES)
    return (
      <div className="file-preview-state">
        PDF is too large to preview. Use Download from the file menu.
      </div>
    );
  if (media.audio && size > AUDIO_INLINE_PREVIEW_MAX_BYTES)
    return (
      <div className="file-preview-state">
        Audio is too large to preview (25 MiB maximum). Use Download from the
        file menu.
      </div>
    );
  if (media.pdf)
    return inlineUrl ? <PdfPreview url={inlineUrl} name={name} /> : null;
  if (media.audio)
    return inlineUrl ? (
      <div className="file-preview-audio">
        <audio
          key={inlineUrl}
          controls
          preload="metadata"
          src={inlineUrl}
          aria-label={`Audio preview: ${name}`}
        />
      </div>
    ) : null;
  if (media.video)
    return inlineUrl ? (
      <VideoPreview src={inlineUrl} downloadUrl={downloadUrl} name={name} />
    ) : null;
  if (preview.binary && !preview.image_data_url)
    return <UnpreviewableFile downloadUrl={downloadUrl} name={name} />;
  return null;
}

/**
 * A video file, streamed inline with byte ranges. When this browser cannot
 * play it, the preview says so and offers Download instead of an empty frame.
 */
function VideoPreview({
  src,
  downloadUrl,
  name,
}: {
  src: string;
  downloadUrl: string | null;
  name: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src)
    return (
      <UnpreviewableFile
        downloadUrl={downloadUrl}
        name={name}
        message="This video can't play in this browser."
      />
    );
  return (
    <div className="file-preview-video">
      <video
        key={src}
        controls
        preload="metadata"
        src={src}
        aria-label={`Video preview: ${name}`}
        onError={() => setFailed(src)}
      />
    </div>
  );
}

/** A file no preview can show: say so plainly and offer Download. */
function UnpreviewableFile({
  downloadUrl,
  name,
  message = "This file type can't be previewed.",
}: {
  downloadUrl: string | null;
  name: string;
  message?: string;
}) {
  return (
    <div className="file-preview-state file-preview-unpreviewable">
      <p>{message}</p>
      {downloadUrl ? (
        <a href={downloadUrl} download={name}>
          Download {name}
        </a>
      ) : null}
    </div>
  );
}
