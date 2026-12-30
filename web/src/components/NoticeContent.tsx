import { CheckCircle2, CircleAlert, Info, LoaderCircle } from "lucide-react";
import { lazy, Suspense } from "react";
import { importWithReload } from "../lazyWithReload";
import type { Notice } from "../store";

/**
 * A notice's detail: plain words with the raw text under Details (#1847),
 * which load with the first notice that has one; its own text shows meanwhile.
 */
export function NoticeDetail({ notice }: { notice: Notice }) {
  if (!notice.detail) return null;
  return (
    <Suspense fallback={<RawDetail notice={notice} />}>
      <NoticePlainDetail notice={notice} />
    </Suspense>
  );
}

/** The detail as the notice carries it: stands in when its chunk can't load. */
function RawDetail({ notice }: { notice: Notice }) {
  return <p>{notice.detail}</p>;
}

const FALLBACK = { default: RawDetail };

type PlainDetailModule = { default: typeof RawDetail };

/**
 * Loads the plain-detail chunk. After an update an older open tab asks for a
 * chunk the server no longer has; that asks for a reload (the shared pattern,
 * lazyWithReload.ts) and shows the raw text meanwhile. Any failure ends in
 * the raw text, never in the root error boundary.
 * @internal Test seam: takes the import.
 */
export function loadNoticePlainDetail(
  factory: () => Promise<PlainDetailModule> = () =>
    import("./NoticePlainDetail"),
): Promise<PlainDetailModule> {
  return importWithReload("notice-plain-detail", factory, FALLBACK).catch(
    () => FALLBACK,
  );
}

const NoticePlainDetail = lazy(() => loadNoticePlainDetail());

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
