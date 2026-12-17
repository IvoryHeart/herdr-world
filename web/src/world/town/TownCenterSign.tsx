import { TOWN_TILE as T } from "./townLayout";
import { townCenterEmblem, type TownCenterLot } from "./townCenter";
import "./townCenterSign.css";

/**
 * The center's name plaque on its frieze: a button that opens the ring, so
 * the menu is one Tab and Enter away. Focus brings the center into view.
 */
export function TownCenterSign({
  center,
  open,
  onOpen,
  onFocus,
}: {
  center: TownCenterLot;
  open: boolean;
  onOpen?: () => void;
  onFocus?: () => void;
}) {
  const at = townCenterEmblem(center, T);
  return (
    <button
      type="button"
      className="town-center-sign"
      data-help-opens="town.center"
      style={{ left: at.x, top: at.y }}
      aria-haspopup="menu"
      aria-expanded={open}
      disabled={!onOpen}
      onFocus={onFocus}
      onClick={onOpen}
    >
      Town center
    </button>
  );
}
