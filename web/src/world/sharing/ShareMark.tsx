import {
  type HostShare,
  shareDetail,
  shareMarkText,
} from "../../../../shared/hostShare";
import "./ShareDialog.css";

/**
 * The small mark every host list shows beside a shared container's host:
 * that it is shared and its access mode, with the role and what the mode
 * means for the people in the share as its tooltip. World publishes the
 * share (`host_grouping`); this only displays it.
 */
export function ShareMark({ share }: { share: HostShare }) {
  return (
    <small
      className="world-share-mark"
      data-share-access={share.access}
      title={shareDetail(share)}
    >
      {shareMarkText(share)}
    </small>
  );
}
