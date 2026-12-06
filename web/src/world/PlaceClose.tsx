import { CloseButton } from "../components/CloseButton";
import "./placeClose.css";

/**
 * The one Close of every Town building, open in place or in its window:
 * the place window's close button (PlaceWindow.tsx, the post office's Needs
 * you), reused as it is, at the top right of the expanded view. Its name is
 * "Close <building>"; it is 44 px on a phone. Escape and Back close the
 * building too, through its layer (layerStack.ts), which returns focus to
 * where it was.
 */
export function PlaceClose({
  name,
  label = `Close ${name}`,
  onClose,
}: {
  /** The building's name. */
  name: string;
  /** The accessible name and tooltip, when not "Close <name>". */
  label?: string;
  onClose(): void;
}) {
  return (
    <CloseButton
      className="place-close"
      label={label}
      data-place-close={name}
      onClick={onClose}
    />
  );
}
