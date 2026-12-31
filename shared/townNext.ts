/**
 * Next (town-agent-states): N steps to the next thing that needs you, in
 * Needs you's order, and Shift+N goes back, as strategy games step through
 * their units. The web Town (web/src/world/town/useTownEdgeNav.ts) and the
 * Herdr app's Town follow this one step.
 *
 * No imports: `bun run herdr-app:build` writes it into the app's mod as JS.
 */

/** The item Next showed last, and where it stood in the list then. */
export type TownNextCursor = { key: string; index: number } | null;

/**
 * The next (1) or previous (-1) item after the cursor, wrapping at the
 * ends; null when nothing waits. When the item shown last has left the list
 * (answered or reviewed), Next goes on from where it stood: the item that
 * followed it now stands at its place.
 */
export function townNextStep(
  keys: readonly string[],
  cursor: TownNextCursor,
  direction: 1 | -1,
): { key: string; index: number } | null {
  const n = keys.length;
  if (!n) return null;
  let index: number;
  if (!cursor) index = direction === 1 ? 0 : n - 1;
  else {
    const at = keys.indexOf(cursor.key);
    index =
      at >= 0
        ? at + direction
        : direction === 1
          ? cursor.index
          : cursor.index - 1;
  }
  index = ((index % n) + n) % n;
  return { key: keys[index]!, index };
}
