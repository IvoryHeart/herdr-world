import type { ReadyRuntimeLease } from "../connections/manager";
import type { MoveOutcome } from "../world/desk-move";
import type { CoreConnectionRuntime } from "./runtime";

type Lease = ReadyRuntimeLease<CoreConnectionRuntime>;

/**
 * Why World refuses a core move now: it can't edit Herdr's shared layout.
 * @internal exported for tests.
 */
export const CORE_MOVE_REFUSAL =
  "Moving agents between rooms or desks needs edits to Herdr's shared layout, which World can't make yet. Move it in the Herdr app, and World follows.";

/**
 * Moves a core desk or agent. A core's rooms and desks are Herdr's shared
 * app layout (`herdr-app`) or, for terminals it does not list, their working
 * folders. World can't write that layout yet, and relabelling a terminal
 * (`herdr.space`/`herdr.tab`) does not move it there, so every move is
 * refused with nothing sent; the write path lands with doc.set.
 */
export async function moveCore(lease: Lease): Promise<MoveOutcome> {
  if (!lease.isCurrent() || !lease.runtime.core.epoch?.coreId)
    return {
      status: "refused",
      reason: "stale",
      message: "The host's herdr-core is not connected.",
    };
  return {
    status: "refused",
    reason: "unsupported",
    message: CORE_MOVE_REFUSAL,
  };
}
