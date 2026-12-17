/**
 * The civic places of the home island and their names, as every view shows
 * them: small, so Town's town-centre menu reads them without the World
 * view's island layout (islands.ts).
 */

/** @internal The civic places on the home island, in plot order (D5). */
export const ISLES_CIVIC_PLACES = [
  "town-centre",
  "library",
  "observatory",
  "apartments",
  "university",
  "post-office",
  "warehouse",
] as const;

/** Each civic place's name, as every view shows it. */
export const ISLES_CIVIC_LABELS: Record<
  (typeof ISLES_CIVIC_PLACES)[number],
  string
> = {
  "town-centre": "Town centre",
  library: "Library",
  apartments: "Apartments",
  warehouse: "Warehouse",
  observatory: "Observatory",
  university: "University",
  "post-office": "Post office",
};
