/**
 * Where the University's, the library's and the observatory's signs stand, in world pixels,
 * each centred on its lot. Both keep a readable screen size as the town
 * zooms (townLibrary.css, townObservatory.css), so how far apart they must
 * stand depends on the zoom and on what they say, not on the lawn between
 * the lots.
 *
 * The observatory's sign stands on its dome, its foot at `y`. A wide town
 * stands the library's on its eave the same way. A narrow (phone) town opens
 * zoomed out far enough that the signs are wider than the lawn between the
 * buildings, so there the library's hangs from its top-left corner at
 * (`x`, `y`) over its roof, just below the observatory sign's foot, and grows
 * only right and down: never up into the observatory's sign nor left over
 * the town center's plaque, at any zoom and whatever the signs say (#1351).
 * A phone's University sign stands right-anchored for the same reason.
 */

import type { TownLayout } from "./townLayout";
import { townLibraryLot } from "./townLibraryLot";
import { townObservatoryLot } from "./townObservatoryLot";
import { townUniversityLot } from "./townUniversityLot";

/**
 * World pixels between the observatory sign's foot and a hanging library sign.
 * @internal
 */
export const TOWN_CIVIC_SIGN_GAP = 4;

/**
 * Tiles between a phone's University sign and its lot's east end: room for
 * the observatory's sign, which reaches over the library's lot.
 * @internal
 */
export const TOWN_UNIVERSITY_SIGN_INSET = 4;

export function townCivicSigns(layout: TownLayout, tile: number) {
  const library = townLibraryLot(layout);
  const observatory = townObservatoryLot(layout);
  const observatorySign = {
    x: (observatory.x + observatory.w / 2) * tile,
    y: observatory.y * tile + 2,
  };
  const librarySign =
    layout.formFactor === "narrow"
      ? {
          x: library.x * tile,
          y: observatorySign.y + TOWN_CIVIC_SIGN_GAP,
          hangs: true,
        }
      : {
          x: (library.x + library.w / 2) * tile,
          y: library.y * tile + 30,
          hangs: false,
        };
  // The University's stands on its eave under the clock tower. A wide town
  // centres it on its lot. On a phone the observatory's filled-in sign is
  // wider than the library's lot and reaches left onto the University's
  // (agent-university D2), and hanging it lower would cover the whole
  // building when zoomed out. So there it stands by its bottom-right corner,
  // TOWN_UNIVERSITY_SIGN_INSET tiles short of the lot's east end, and grows
  // only left and up, over the lawn toward the town center.
  const university = townUniversityLot(layout);
  const universitySign =
    layout.formFactor === "narrow"
      ? {
          x: (university.x + university.w - TOWN_UNIVERSITY_SIGN_INSET) * tile,
          y: university.y * tile + 34,
          fromRight: true,
        }
      : {
          x: (university.x + university.w / 2) * tile,
          y: university.y * tile + 34,
          fromRight: false,
        };
  return {
    library: librarySign,
    observatory: observatorySign,
    university: universitySign,
  };
}
