import { copyTextWithFeedback } from "../copyText";
import { plainError } from "../plainErrors";
import type { Notice } from "../store";

/**
 * A notice's detail in plain words. Codes and the host it ran on stay one
 * step away under Details, where Copy takes the raw text (#1847). Loaded on
 * the first notice with a detail, so first paint does not carry it.
 */
export default function NoticePlainDetail({ notice }: { notice: Notice }) {
  if (notice.detailMode === "output") {
    return (
      <div className="toast-output">
        {notice.detailTitle ? (
          <div className="toast-output-title">{notice.detailTitle}</div>
        ) : null}
        <pre>{notice.detail}</pre>
      </div>
    );
  }
  const plain = plainError(notice.detail ?? "");
  const original = notice.rawDetail ?? notice.detail ?? "";
  const raw = notice.hostLabel ? `${notice.hostLabel}: ${original}` : original;
  return (
    <>
      <p>{plain.text}</p>
      {plain.hidden || notice.hostLabel || notice.rawDetail ? (
        <details className="toast-raw">
          <summary>Details</summary>
          <code>{raw}</code>
          <button
            type="button"
            className="toast-raw-copy"
            onClick={() => void copyTextWithFeedback(raw)}
          >
            Copy
          </button>
        </details>
      ) : null}
    </>
  );
}
