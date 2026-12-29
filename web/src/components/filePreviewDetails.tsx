import type { FileExplorerEntry, FilePreview } from "../types";
import { copyTextFromUserGesture } from "../terminalClipboard";

export function FilePreviewLocation({
  location,
}: {
  location: FilePreview["file_location"];
}) {
  return location ? (
    <span className="file-preview-location" title={location.root}>
      {location.label}
      {location.branch ? ` · ${location.branch}` : ""}
    </span>
  ) : null;
}

export function FilePreviewError({
  error,
  entry,
}: {
  error: string;
  entry: FileExplorerEntry | null;
}) {
  const missing = /ENOENT|No such file|File not found/i.test(error);
  // "File not found: <path>" may carry further lines (the places looked,
  // #1875); only the first line's path is shown as the path and copied.
  const [first = "", ...details] = error.split("\n");
  const notFound = first.startsWith("File not found: ");
  const path = notFound ? first.slice("File not found: ".length) : entry?.path;
  return (
    <div
      className="file-preview-state file-preview-error is-error"
      role="alert"
    >
      <p>{missing ? "File not found" : error}</p>
      {path ? (
        <>
          <p>{path}</p>
          {notFound && details.length ? <p>{details.join(" ")}</p> : null}
          <button
            type="button"
            aria-label="Copy file path"
            onClick={() => void copyTextFromUserGesture(path)}
          >
            Copy
          </button>
        </>
      ) : null}
    </div>
  );
}

export function isMarkdownPath(path: string) {
  const lower = path.toLowerCase();
  return (
    lower.endsWith(".md") ||
    lower.endsWith(".markdown") ||
    lower.endsWith(".mdown") ||
    lower.endsWith(".mkdn")
  );
}

export function isMermaidPath(path: string) {
  const lower = path.toLowerCase();
  return lower.endsWith(".mmd") || lower.endsWith(".mermaid");
}

export function isPdfPath(path: string) {
  return path.toLowerCase().endsWith(".pdf");
}
