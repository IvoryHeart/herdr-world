import { useContext, useSyncExternalStore } from "react";
import {
  StageMoreButton,
  useStageShellControls,
} from "../spatial/StageMoreButton";
import { usePlayKeyBadge } from "../spatial/play/playKeyBadge";
import { TownSkyControl } from "../spatial/TownSkyControl";
import {
  TownInPlaceContext,
  type TownInPlaceController,
} from "./TownInPlaceLayer";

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
  const badge = usePlayKeyBadge();
  const shellControls = useStageShellControls();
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
  return (
    <div
      className="town-zoom"
      role="group"
      aria-label="Camera"
      data-help="town.zoom"
      data-in-place={open ? "" : undefined}
      data-more={shellControls ? "" : undefined}
    >
      <button
        type="button"
        aria-label="Zoom in"
        data-play-key={badge("stage.zoomIn")}
        onClick={() => onStep(1)}
      >
        +
      </button>
      <button
        type="button"
        aria-label="Zoom out"
        data-play-key={badge("stage.zoomOut")}
        onClick={() => onStep(-1)}
      >
        −
      </button>
      <button
        type="button"
        className="town-zoom-all"
        aria-label="Show the whole town"
        data-play-key={badge("stage.all")}
        onClick={onAll}
      >
        ALL
      </button>
      <TownSkyControl />
      {shellControls ? (
        // The shell's More menu joins the camera group on the phone, so
        // Town has one set of floating controls.
        <StageMoreButton controls={shellControls} className="town-zoom-more" />
      ) : null}
    </div>
  );
}
