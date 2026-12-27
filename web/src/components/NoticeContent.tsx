import { CheckCircle2, CircleAlert, Info, LoaderCircle } from "lucide-react";
import { lazy, Suspense } from "react";
import type { Notice } from "../store";

/**
 * A notice's detail: plain words with the raw text under Details (#1847),
 * which load with the first notice that has one; its own text shows meanwhile.
 */
export function NoticeDetail({ notice }: { notice: Notice }) {
  if (!notice.detail) return null;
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
  return (
    <Suspense fallback={<p>{notice.detail}</p>}>
      <NoticePlainDetail notice={notice} />
    </Suspense>
  );
}

const NoticePlainDetail = lazy(() => import("./NoticePlainDetail"));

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
