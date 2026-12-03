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
  // The University's stands on its eave under the clock tower, centred on
  // its lot, wide or narrow: its lot is wider than its sign at a phone's
  // home zoom, so it reaches neither the center's plaque nor the library's.
  const university = townUniversityLot(layout);
  const universitySign = {
    x: (university.x + university.w / 2) * tile,
    y: university.y * tile + 34,
  };
  return {
    library: librarySign,
    observatory: observatorySign,
    university: universitySign,
  };
}
