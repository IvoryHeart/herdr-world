import { townApartmentsLot } from "./townApartmentsLot";
import { townHarbourLot } from "./townHarbour";
import { TOWN_TILE as T, type TownLayout } from "./townLayout";
import { townLibraryLot } from "./townLibraryLot";
import { townObservatoryLot } from "./townObservatoryLot";
import { townPostLotBeside } from "./townPostLot";
import { townUniversityLot } from "./townUniversityLot";

/**
 * Town's places with a window (#1170): a press on the building itself, not
 * only on its sign, opens it. The town center keeps its own hit (its ring).
 * The harbour (`shipyard`) has no building: its sign, boards and ships open
 * it in place (TownShipyardPier.tsx), so it has no box here.
 */
export type TownPlaceKey =
  | "post"
  | "library"
  | "apartments"
  | "observatory"
  | "warehouse"
  | "shipyard"
  | "university";

type Box = { x0: number; y0: number; x1: number; y1: number };

/** Where in Town a place was opened: its building or the center's ring. */
export type TownPlaceFrom = "building" | "ring";

/** What opening a place in place does; told where it was opened from. */
export type TownPlaceOpener = (from: TownPlaceFrom) => void;

/** A tile of roof above a house's top row is still the building. */
const ROOF = T;

/**
 * Each place's building in world pixels: the house itself, never its yard,
 * whose letters, parcels and benches are their own targets. A narrow
 * (phone) town stands every one of them too (#1351).
 */
export function townPlaceBoxes(
  layout: TownLayout,
): readonly (readonly [TownPlaceKey, Box])[] {
  const boxes: [TownPlaceKey, Box][] = [];
  const house = (
    key: TownPlaceKey,
    lot: { x: number; y: number; w: number },
    bottom: number,
  ) =>
    boxes.push([
      key,
      {
        x0: lot.x * T,
        y0: lot.y * T - ROOF,
        x1: (lot.x + lot.w) * T,
        y1: bottom * T,
      },
    ]);
  const post = townPostLotBeside(layout.center);
  house("post", post, post.yardY);
  const university = townUniversityLot(layout);
  house("university", university, university.yardY);
  const library = townLibraryLot(layout);
  house("library", library, library.yardY);
  const observatory = townObservatoryLot(layout);
  house("observatory", observatory, observatory.y + observatory.h);
  const apartments = townApartmentsLot(layout);
  if (apartments) house("apartments", apartments, apartments.y + apartments.h);
  const warehouse = townHarbourLot(layout).warehouse;
  house("warehouse", warehouse, warehouse.yardY);
  return boxes;
}

/** The place whose building holds world point (x, y), if any. */
export function townPlaceAt(
  layout: TownLayout,
  x: number,
  y: number,
): TownPlaceKey | null {
  for (const [key, box] of townPlaceBoxes(layout))
    if (x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1) return key;
  return null;
}

/**
 * What each place opens, registered by the place's own component with the
 * same action its sign takes, so the building and the sign never differ.
 * A place without an opener (a town drawn alone, a Library no host serves)
 * is not a target. A place with no room for its building still registers: it has no box here, but the town center's
 * Buildings ring (townCenterBuildings.ts) opens it.
 *
 * A place that opens in place (spatial/inPlace.ts) registers that opener
 * with `registerInPlace`: from Town (its building, its sign, the ring) it opens in place
 * instead of in the place window, whatever else is registered for it.
 */
export class TownPlaces {
  private readonly openers = new Map<TownPlaceKey, () => void>();
  private readonly inPlace = new Map<TownPlaceKey, TownPlaceOpener>();
  private hovered: TownPlaceKey | null = null;

  register(key: TownPlaceKey, open: () => void) {
    return this.keep(this.openers, key, open);
  }

  /** Register what opening `key` in place does (spatial/inPlace.ts). */
  registerInPlace(key: TownPlaceKey, open: TownPlaceOpener) {
    return this.keep(this.inPlace, key, open);
  }

  private keep<F>(openers: Map<TownPlaceKey, F>, key: TownPlaceKey, open: F) {
    openers.set(key, open);
    return () => {
      if (openers.get(key) === open) openers.delete(key);
    };
  }

  opens(key: TownPlaceKey) {
    return this.inPlace.has(key) || this.openers.has(key);
  }

  /** Open `key` as a press on `from` does: its building or the ring. */
  open(key: TownPlaceKey, from: TownPlaceFrom = "building") {
    const inPlace = this.inPlace.get(key);
    if (inPlace) inPlace(from);
    else {
      const open = this.openers.get(key);
      if (!open) return false;
      open();
    }
    return true;
  }

  /** A mouse over a building lights its sign, as hovering the sign does. */
  hover(key: TownPlaceKey | null, root: ParentNode | null) {
    if (key === this.hovered) return;
    this.hovered = key;
    for (const sign of root?.querySelectorAll<HTMLElement>(
      "[data-town-place]",
    ) ?? [])
      sign.toggleAttribute(
        "data-place-hovered",
        sign.dataset.townPlace === key,
      );
  }

  /** The scene's place ports (townInteraction.ts) over `root`'s signs. */
  ports(root: ParentNode) {
    return {
      opensPlace: (key: TownPlaceKey) => this.opens(key),
      openPlace: (key: TownPlaceKey) => {
        this.hover(null, root);
        this.open(key);
      },
      hoverPlace: (key: TownPlaceKey | null) => this.hover(key, root),
    };
  }
}
