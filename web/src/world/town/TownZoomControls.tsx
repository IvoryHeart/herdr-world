import { useContext, useEffect, useSyncExternalStore } from "react";
import { EllipsisVertical } from "lucide-react";
import { useMobileControls } from "../../components/MobileControls";
import {
  TownInPlaceContext,
  type TownInPlaceController,
} from "./TownInPlaceLayer";
import { TownSkyControl } from "./TownSkyControl";

const NONE = () => () => {};
const CLOSED = () => false;

/**
 * Town's camera buttons. The zoom buttons step between whole town, one
 * building, one room and one desk, choosing whatever is nearest the centre
 * of the screen. The current step is read from the zoom, so pinching and
 * wheel zoom mix freely. Under them, the sky button opens the one place to
 * choose Town's time of day and weather (TownSkyControl). On the phone the
 * shell's More menu joins them. While a building is open in place
 * (`inPlace`, else the one in context), the group says so (`data-in-place`):
 * on a phone it tucks away to More alone (townInPlace.css, #1594, #1802).
 */
export function TownZoomControls({
  onStep,
  onAll,
  inPlace,
}: {
  onStep(direction: 1 | -1): void;
  onAll(): void;
  inPlace?: TownInPlaceController;
}) {
  const shellControls = useMobileControls();
  const controller = useContext(TownInPlaceContext) ?? inPlace ?? null;
  const state = controller?.state;
  // A building open in place, not a hall, which covers Town itself.
  const open = useSyncExternalStore(
    state?.subscribe ?? NONE,
    state
      ? () => {
          const key = state.open?.place.key;
          return !!key && !controller?.place(key)?.hall;
        }
      : CLOSED,
    CLOSED,
  );
  const ownsShellControls = shellControls !== null;
  useEffect(() => {
    if (!ownsShellControls) return;
    document.documentElement.dataset.townControls = "";
    return () => {
      delete document.documentElement.dataset.townControls;
    };
  }, [ownsShellControls]);
  return (
    <div
      className="town-zoom"
      role="group"
      aria-label="Camera"
      data-help="town.zoom"
      data-in-place={open ? "" : undefined}
      data-more={shellControls ? "" : undefined}
    >
      <button type="button" aria-label="Zoom in" onClick={() => onStep(1)}>
        +
      </button>
      <button type="button" aria-label="Zoom out" onClick={() => onStep(-1)}>
        −
      </button>
      <button
        type="button"
        className="town-zoom-all"
        aria-label="Show the whole town"
        onClick={onAll}
      >
        ALL
      </button>
      <TownSkyControl />
      {shellControls ? (
        // The shell's More menu joins the camera group on the phone, so
        // Town has one set of floating controls.
        <button
          type="button"
          className="town-zoom-more"
          aria-label="More options"
          aria-haspopup="menu"
          aria-expanded={shellControls.moreOpen}
          onClick={shellControls.toggleMore}
        >
          <EllipsisVertical size={18} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
