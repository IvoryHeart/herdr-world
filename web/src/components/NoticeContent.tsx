import { CheckCircle2, CircleAlert, Info, LoaderCircle } from "lucide-react";
import { copyTextWithFeedback } from "../copyText";
import { plainError } from "../plainErrors";
import type { Notice } from "../store";

/**
 * A notice's detail in plain words. Codes and the host it ran on stay one
 * step away under Details, where Copy takes the raw text (#1847).
 */
export function NoticeDetail({ notice }: { notice: Notice }) {
  if (!notice.detail) return null;
  if (notice.detailMode !== "output") {
    const plain = plainError(notice.detail);
    const raw = notice.hostLabel
      ? `${notice.hostLabel}: ${notice.detail}`
      : notice.detail;
    return (
      <>
        <p>{plain.text}</p>
        {plain.hidden || notice.hostLabel ? (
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
  return <p>{notice.detail}</p>;
}

export function ToastMark({
  kind,
  loading = false,
}: {
  kind: Notice["kind"];
  loading?: boolean;
}) {
  const Mark = loading
    ? LoaderCircle
    : kind === "success"
      ? CheckCircle2
      : kind === "error"
        ? CircleAlert
        : Info;

  return (
    <span className="toast-mark" aria-hidden="true">
      <Mark size={16} strokeWidth={2.1} />
    </span>
  );
}
