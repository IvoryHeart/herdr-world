import { ProfileSprite } from "../../world/ProfileSprite";
import {
  sharedGreeting,
  TOWN_MASTER_LOOK,
  useGreeting,
  useGreetingAnchor,
} from "../../world/townMasterGreeting";
import "../../world/townMasterCard.css";

/**
 * The Town Master beside the town board: the greeting opens from it, and a
 * tap opens it again.
 */
export function TownMasterFigure() {
  const anchor = useGreetingAnchor();
  const { open } = useGreeting();
  return (
    <button
      ref={anchor}
      type="button"
      className="town-master-figure"
      data-help="town.master"
      aria-label="Town Master"
      title="Town Master"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => sharedGreeting().toggle()}
    >
      <ProfileSprite look={TOWN_MASTER_LOOK} scale={2} />
    </button>
  );
}
