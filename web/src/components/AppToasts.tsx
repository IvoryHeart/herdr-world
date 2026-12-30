import { useEffect } from "react";
import { createPortal } from "react-dom";
import { clock } from "../clock";
import { store } from "../store";
import type { Notice, UpdateInfo } from "../store/types";
import { BinToastWhen } from "../world/bin/BinToastWhen";
import { CloseButton } from "./CloseButton";
import {
  NoticeDetail,
  loadNoticePlainDetail,
  ToastMark,
} from "./NoticeContent";
import { StaleBuildToast, useStaleBuild } from "./StaleBuildToast";
import { Toast } from "./Toast";
import { UpdateToast } from "./UpdateToast";

/** Long enough for the first frame, which loads nothing else on its account. */
const PRELOAD_DELAY_MS = 4000;

/** The application's toast stack: update, newer build and the current notice. */
export function AppToasts({
  status,
  updateInfo,
  dismissedUpdateVersion,
  updateInstalling,
  notice,
  onNoticeAction,
}: {
  status: string;
  updateInfo: UpdateInfo | null;
  dismissedUpdateVersion: string | null;
  updateInstalling: boolean;
  notice: Notice | null;
  onNoticeAction: (notice: Notice) => void;
}) {
  const staleBuild = useStaleBuild(status);
  // Fetched a little after start, once the first view has drawn, so a first
  // detailed notice shows its plain words at once instead of its raw text.
  useEffect(() => {
    const timer = clock.setTimeout(
      () => void loadNoticePlainDetail(),
      PRELOAD_DELAY_MS,
    );
    return () => clock.clearTimeout(timer);
  }, []);
  if (!updateInfo?.update_available && !notice && !staleBuild) return null;
  return createPortal(
    <div className="toast-viewport" aria-live="polite">
      <UpdateToast
        info={updateInfo}
        dismissedVersion={dismissedUpdateVersion}
        installing={updateInstalling}
        onDismiss={() => store.dismissUpdate()}
        onInstall={() => {
          void store.installUpdate();
        }}
      />
      {staleBuild ? <StaleBuildToast {...staleBuild} /> : null}
      {notice ? (
        <Toast
          className={`toast toast-${notice.kind} ${
            notice.loading ? "toast-loading" : ""
          }`}
          role={notice.kind === "error" ? "alert" : "status"}
          notificationKey={notice.id}
          onDismiss={() => {
            // Swipes dismiss after their exit animation; keep any
            // newer notice that replaced this one meanwhile.
            if (store.get().notice?.id === notice.id) store.clearNotice();
          }}
        >
          <ToastMark kind={notice.kind} loading={notice.loading} />
          <div className="toast-content">
            <strong>{notice.message}</strong>
            <NoticeDetail notice={notice} />
            {notice.actionBinEntryId ? (
              <BinToastWhen entryId={notice.actionBinEntryId} />
            ) : null}
            {notice.actionLabel &&
            (notice.actionPaneId ||
              notice.actionWorkspaceId ||
              notice.actionBinEntryId ||
              notice.actionClipboardText !== undefined) ? (
              <div className="toast-actions">
                <button
                  type="button"
                  className="toast-action primary"
                  onClick={() => onNoticeAction(notice)}
                >
                  {notice.actionLabel}
                </button>
              </div>
            ) : null}
          </div>
          <CloseButton
            variant="toast"
            label="Dismiss notification"
            onClick={() => store.clearNotice()}
          />
        </Toast>
      ) : null}
    </div>,
    document.body,
  );
}
