import type { IslesWindow } from "./islesModel";

/** A room's marks one dot each up to this many; past it, a count per state. */
const DOTS_MOST = 5;

/**
 * A room's marks as its plate shows them: a dot each while they are few,
 * else one dot per state with its count, so a big room's name stays whole.
 */
export function islesDots(
  dots: readonly IslesWindow[],
): { dot: IslesWindow; count?: number }[] {
  if (dots.length <= DOTS_MOST) return dots.map((dot) => ({ dot }));
  const counts = new Map<IslesWindow, number>();
  for (const dot of dots) {
    // Blocked and a question share a dot: both need you.
    const state = dot === "ask" ? "blocked" : dot;
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  return DOT_ORDER.flatMap((dot) => {
    const count = counts.get(dot);
    return count ? [{ dot, count }] : [];
  });
}

/** What needs you first, then work done and under way, then quiet desks. */
const DOT_ORDER: readonly IslesWindow[] = [
  "blocked",
  "fuel",
  "done",
  "working",
  null,
];

/** The width of a plate's dots and their counts (isles.css). */
export const islesDotsWidth = (dots: readonly IslesWindow[]) =>
  islesDots(dots).reduce(
    (sum, { count }) => sum + 9 + (count ? 6 + String(count).length * 7 : 0),
    0,
  );
