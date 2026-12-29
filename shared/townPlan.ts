import { stableNumber } from "./stableNumber";

/**
 * The arrangement of World's town: which places stand together and in what
 * order. Every view that draws the town reads it from here: the browser's Town
 * lays its civic row out by it (web/src/world/town/townCivicRow.ts) and is
 * tested against the rest, and `herdr-world ls --json` publishes it for views
 * outside the browser (the Herdr app). Sizes, distances and where a long row
 * wraps are each view's own; the order is not.
 */
export const TOWN_PLAN = {
  /**
   * The town's rows from the top down, each row's places left to right.
   * `hosts` stands for the hosts' buildings, in World's host order, in the
   * middle of their row. `right` stands at the row's right end.
   */
  rows: [
    {
      places: ["post", "center", "university", "library", "observatory"],
      right: ["warehouse"],
    },
    { places: ["hosts"], right: [] },
    { places: ["apartments"], right: [] },
  ],
  /** Right of every row, along the town's whole height. */
  edge: ["shipyard"],
} as const;

const CIVIC = TOWN_PLAN.rows[0].places;

/** The civic places right of the town center, in order. */
export const TOWN_CIVIC_EAST = CIVIC.slice(
  CIVIC.indexOf("center") + 1,
) as Exclude<(typeof CIVIC)[number], "post" | "center">[];

/** How many looks a host's building has (TOWN_HOST_THEMES). */
const TOWN_THEMES = 6;
/** A host's building keeps the look its connection gives it. */
export const townThemeIndex = (connectionId: string) =>
  stableNumber(JSON.stringify([connectionId, "host", connectionId])) %
  TOWN_THEMES;
