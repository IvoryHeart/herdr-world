import type { ApartmentResident } from "../../../../../shared/apartments";
import { townLookOf } from "../../agentProfiles";
import { type TownLook, townLookFor } from "../../spatial/look";
import { worldObjectId } from "../../worldObject";

/**
 * A resident's look: the one World resolved for it (its Town character,
 * else the nearest; residentShownLook, shared/worldAppearance.ts), or with
 * none the character Town drew from the live agent's key. Its avatar, its
 * card's portrait and its sleeper in Town all show it.
 */
export function residentLook(
  resident: Pick<
    ApartmentResident,
    "shown_look" | "connection_id" | "terminal_id"
  >,
): TownLook {
  return resident.shown_look?.look
    ? townLookOf(resident.shown_look.look)
    : townLookFor(
        worldObjectId(resident.connection_id, "terminal", resident.terminal_id),
      );
}
