/**
 * Which shared container a command or a read is for: its connection on the
 * exact runtime generation the view showed, never another.
 */

import { counter, fields } from "../../../shared/shareFields";
import { factKey } from "./first-seen";

/** One shared container's connection, on its own generation. */
export type ShareTarget = { connection_id: string; generation: number };

/** The target a command's entity names, or null when it names none. */
export function parseShareTarget(entity: unknown): ShareTarget | null {
  const item = fields(entity);
  const id = item?.connection_id;
  return typeof id === "string" &&
    id.length > 0 &&
    id.length <= 256 &&
    counter(item?.generation)
    ? { connection_id: id, generation: item.generation }
    : null;
}

/** The target as the scope of a fact's key (`first-seen.ts`). */
export const targetKey = (target: ShareTarget): string =>
  factKey(target.connection_id, target.generation);
