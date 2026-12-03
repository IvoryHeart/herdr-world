import { useEffect } from "react";
import { EllipsisVertical } from "lucide-react";
import { useMobileControls } from "../../components/MobileControls";
import "./stageControls.css";

/**
 * On the phone a spatial view's camera group carries the shell's More
 * button, so the view has one set of floating controls: while the group is
 * shown the shell's own floating controls stay hidden until More opens its
 * sheet (stageControls.css). Town's camera group and the World view's rail
 * both use it. Null off the phone, where the shell shows no such controls.
 */
export function useStageShellControls() {
  const shellControls = useMobileControls();
  const owns = shellControls !== null;
  useEffect(() => {
    if (!owns) return;
    document.documentElement.dataset.stageControls = "";
    return () => {
      delete document.documentElement.dataset.stageControls;
    };
  }, [owns]);
  return shellControls;
}

/** The shell's More button, in a spatial view's camera group. */
export function StageMoreButton({
  controls,
  className,
}: {
  controls: NonNullable<ReturnType<typeof useMobileControls>>;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={className}
      aria-label="More options"
      aria-haspopup="menu"
      aria-expanded={controls.moreOpen}
      onClick={controls.toggleMore}
    >
      <EllipsisVertical size={18} aria-hidden="true" />
    </button>
  );
}

let sheets = 0;

/**
 * While `open`, a card's bottom sheet stands over the stage (a peek, a
 * place's card): the page carries `data-stage-sheet`, so the bin's chip,
 * which floats where the sheet stands on a phone, steps aside
 * (stageControls.css).
 */
export function useStageSheet(open: boolean) {
  useEffect(() => {
    if (!open) return;
    sheets += 1;
    document.documentElement.dataset.stageSheet = "";
    return () => {
      sheets -= 1;
      if (sheets === 0) delete document.documentElement.dataset.stageSheet;
    };
  }, [open]);
}
