import { townPinnedOrder, type TownPinned } from "./pinOrder";

/*
 * How a room's desks stand in rows, as Town lays every room out
 * (town/townLayout.ts) and the World view stands a tower's floors (owner
 * try 5): one rule for both. Pure.
 */

/**
 * How many desks wide a room may grow before it extends downward, by the
 * screen Town fits (town/townShape.ts `TOWN_SHAPES`).
 */
export const TOWN_DESK_COLUMNS = {
  phone: 4,
  portrait: 6,
  medium: 6,
  wide: 8,
} as const;

/** The screen a container of this size in CSS pixels is, as Town reads it. */
export function townScreenOf(
  width: number,
  height: number,
): keyof typeof TOWN_DESK_COLUMNS {
  return width < 640
    ? "phone"
    : height > width * 1.05
      ? "portrait"
      : width < 1200
        ? "medium"
        : "wide";
}

/**
 * @internal Exported for Town's layout tests.
 * The initial layout capacity. Town reveals native-order desk prefixes in
 * steps while layout grows to reserve action cells for each target.
 */
export const TOWN_DEFAULT_RENDERED_DESKS = 8 * 16 - 1;

/**
 * Capacity steps as [columns, rows] for rooms at most `maxCols` desks wide;
 * each step contains the previous one. A room grows square until it is that
 * wide, then extends downward, until it holds every drawn desk and its free
 * spot, so agents that spawn agents never run out of desks at real scale.
 */
export function townRoomTiers(
  maxCols: number,
  desks = TOWN_DEFAULT_RENDERED_DESKS,
  minimumTier = 0,
): readonly (readonly [number, number])[] {
  const tiers = tierCache.get(maxCols) ?? [[2, 1] as const];
  let [cols, rows] = tiers[tiers.length - 1]!;
  const need = Math.max(TOWN_DEFAULT_RENDERED_DESKS + 1, desks + 1);
  while (cols * rows < need || tiers.length <= minimumTier) {
    if (rows < cols || cols >= maxCols) rows += 1;
    else cols += 1;
    tiers.push([cols, rows]);
  }
  tierCache.set(maxCols, tiers);
  return tiers;
}
const tierCache = new Map<number, (readonly [number, number])[]>();

/** The wide shape's steps: eight desks wide, then downward. */
/** Cells desks keep by desk key: a team join's seats (townJoinSeats.ts). */
export type TownHeldCells = ReadonlyMap<string, { col: number; row: number }>;

/** @internal Exported for Town's layout tests: a room's tier for its desks. */
export function townTierFor(
  desks: number,
  minimumTier = 0,
  tiers = townRoomTiers(8, desks, minimumTier),
) {
  const need = desks + 1;
  let tier = Math.min(Math.max(0, minimumTier), tiers.length - 1);
  while (tier < tiers.length - 1 && tiers[tier]![0] * tiers[tier]![1] < need)
    tier += 1;
  return tier;
}

/**
 * Assign desks to grid coordinates. Desk slots follow Herdr's tab order: the
 * i-th tab takes the i-th cell in reading order, so a reorder in Herdr, Spaces
 * or Town moves desks, and a closed desk leaves no gap. Room size
 * follows the current desk count.
 *
 * Pinned desks go first, as pinned agents do in Herdr's apps: they take the
 * room's first cells and stand on its rug, in the order the user gave them
 * on the rug, else tab order (townPinnedOrder). A desk a team join
 * seated (`held`) keeps its cell unless a pinned desk needs it; the other
 * desks take the free cells in tab order.
 */
export function townPlaceRoomDesks(
  deskKeys: readonly string[],
  maxCols: number,
  held: TownHeldCells | undefined,
  pinned: TownPinned,
  reserveFoldActions: boolean,
): {
  cells: Map<string, { col: number; row: number }>;
  overflow: string[];
  cols: number;
  rows: number;
} {
  const lead = pinned.size ? townPinnedOrder(deskKeys, pinned) : [];
  const fixed = new Map<string, { col: number; row: number }>();
  if (held?.size)
    for (const key of deskKeys) {
      const cell = held.get(key);
      if (cell && !pinned.has(key) && cell.col < maxCols) fixed.set(key, cell);
    }
  const needed = Math.max(
    deskKeys.length + (reserveFoldActions ? 2 : 1),
    ...[...fixed.values()].map(
      ({ col, row }) => row * maxCols + col + (reserveFoldActions ? 3 : 1),
    ),
  );
  const tiers = townRoomTiers(maxCols, needed);
  let tier = townTierFor(
    deskKeys.length + (reserveFoldActions ? 1 : 0),
    0,
    tiers,
  );
  const outside = (tier: number) =>
    [...fixed.values()].some(
      ({ col, row }) => col >= tiers[tier]![0] || row >= tiers[tier]![1],
    );
  while (
    tier < tiers.length - 1 &&
    (outside(tier) ||
      (reserveFoldActions &&
        [...fixed.values()].some(
          ({ col, row }) =>
            row * tiers[tier]![0] + col >=
            tiers[tier]![0] * tiers[tier]![1] - 2,
        )))
  )
    tier += 1;
  const [cols, rows] = tiers[tier]!;
  const capacity = cols * rows - (reserveFoldActions ? 2 : 1);
  const cells = new Map<string, { col: number; row: number }>();
  const taken = new Set<number>();
  for (const key of lead) {
    if (cells.size >= capacity) break;
    const index = cells.size;
    cells.set(key, { col: index % cols, row: Math.floor(index / cols) });
    taken.add(index);
  }
  for (const [key, { col, row }] of fixed) {
    const index = row * cols + col;
    if (col >= cols || row >= rows || taken.has(index)) continue;
    if (cells.size >= capacity) break;
    cells.set(key, { col, row });
    taken.add(index);
  }
  const overflow: string[] = [];
  let index = 0;
  for (const key of deskKeys) {
    if (cells.has(key)) continue;
    if (cells.size >= capacity) {
      overflow.push(key);
      continue;
    }
    while (taken.has(index)) index += 1;
    cells.set(key, { col: index % cols, row: Math.floor(index / cols) });
    taken.add(index);
  }
  return { cells, overflow, cols, rows };
}

/**
 * A room's desks in Town's rows, as indices of `deskKeys`, top row first,
 * each left to right, as Town's layout places them in a room `maxCols` desks
 * wide; the World view's towers stand their floors so (owner try 5).
 */
export function townRoomRows(
  deskKeys: readonly string[],
  maxCols: number,
  pinned: TownPinned,
): number[][] {
  const { cells, overflow, cols } = townPlaceRoomDesks(
    deskKeys,
    maxCols,
    undefined,
    pinned,
    false,
  );
  const index = new Map(deskKeys.map((key, at) => [key, at]));
  const rows: number[][] = [];
  for (const [key, { col, row }] of cells)
    (rows[row] ??= [])[col] = index.get(key)!;
  const placed = rows.flatMap((row) => (row ? [row.filter(() => true)] : []));
  for (let at = 0; at < overflow.length; at += cols)
    placed.push(overflow.slice(at, at + cols).map((key) => index.get(key)!));
  return placed;
}
