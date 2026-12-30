/**
 * The arrow keys (spatial/play/): the nearest thing on screen in a
 * direction, from what is selected, else from the middle.
 */

type Spot = { key: string; x: number; y: number };
const STEP = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
} as const;

/** Straight ahead beats sideways: a step aside counts double. */
export function playNearest(
  spots: readonly Spot[],
  from: { key?: string | null; x: number; y: number },
  direction: keyof typeof STEP,
): string | null {
  const step = STEP[direction];
  let best: { key: string; cost: number } | null = null;
  for (const spot of spots) {
    if (spot.key === from.key) continue;
    const dx = spot.x - from.x;
    const dy = spot.y - from.y;
    const ahead = dx * step.x + dy * step.y;
    const aside = Math.abs(dx * step.y) + Math.abs(dy * step.x);
    // Only what lies in that direction, within its quarter of the screen.
    if (ahead <= 1 || aside > ahead) continue;
    const cost = ahead + aside * 2;
    if (!best || cost < best.cost) best = { key: spot.key, cost };
  }
  return best?.key ?? null;
}
