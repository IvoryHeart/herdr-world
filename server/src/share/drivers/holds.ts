/**
 * The locks this World itself holds (openspec share-world, D9; task 5.1), in
 * memory only: the drivers file names the driver, and this says whether this
 * World may still act on it. A World may send input for `DRIVE_HOLD_MS` after
 * it began its last confirmed take or renewal; another World may take the
 * terminal only after it has itself seen that same beat for
 * `DRIVE_LAPSE_MS`. The first is the shorter and starts earlier, each is
 * measured on one World's own clock, and so a World cut off from the
 * container stops before anyone else can start. The difference also covers
 * input the core still holds when the lock runs out (15 s at most).
 */

import type {
  DriveScope,
  ShareAgentRun,
  ShareDriversFile,
} from "../../../../shared/shareDrivers";
import { factKey } from "../first-seen";
import { type ShareTarget, targetKey } from "../target";

/**
 * How long a confirmed take or renewal lets this World send input.
 * @internal exported for its tests and the model's replay
 */
export const DRIVE_HOLD_MS = 60_000;
/** How long one beat must stand, as this World sees it, to have lapsed. */
export const DRIVE_LAPSE_MS = 120_000;

export type DriveHold = {
  lease: string;
  scopes: readonly DriveScope[];
  /** Whose agent it was taken for; absent for a plain shell. */
  agent?: ShareAgentRun;
  /** When the last confirmed write began; null while the take is sent. */
  confirmedAt: number | null;
};

const holdKey = (target: ShareTarget, terminal: string) =>
  targetKey(target) + factKey(terminal);

/** See the module note. */
export class DriveHolds {
  private readonly holds = new Map<string, DriveHold>();

  /** A take is being sent under this lease; returns how to take it back. */
  begin(
    target: ShareTarget,
    terminal: string,
    hold: Omit<DriveHold, "confirmedAt">,
  ): () => void {
    const key = holdKey(target, terminal);
    const before = this.holds.get(key);
    this.holds.set(key, { ...hold, confirmedAt: null });
    return () => {
      if (this.holds.get(key)?.lease !== hold.lease) return;
      if (before) this.holds.set(key, before);
      else this.holds.delete(key);
    };
  }

  /** The container confirmed this lease in a write that began at `at`. */
  confirm(target: ShareTarget, terminal: string, lease: string, at: number) {
    const hold = this.holds.get(holdKey(target, terminal));
    if (hold?.lease === lease) hold.confirmedAt = at;
  }

  drop(target: ShareTarget, terminal: string): void {
    this.holds.delete(holdKey(target, terminal));
  }

  /** The lease this World took the terminal with, confirmed or not. */
  lease(target: ShareTarget, terminal: string): string | null {
    return this.holds.get(holdKey(target, terminal))?.lease ?? null;
  }

  /** A take of this terminal is being sent: its outcome is not known. */
  taking(target: ShareTarget, terminal: string): boolean {
    return this.holds.get(holdKey(target, terminal))?.confirmedAt === null;
  }

  /** The lock this World may send input under now, or null. */
  current(
    target: ShareTarget,
    terminal: string,
    now: number,
  ): DriveHold | null {
    const hold = this.holds.get(holdKey(target, terminal));
    if (!hold || hold.confirmedAt === null) return null;
    const age = now - hold.confirmedAt;
    // A clock set back can't say how long it has been: not held.
    return age >= 0 && age < DRIVE_HOLD_MS ? hold : null;
  }

  /** The target's confirmed leases: what a read starting now must show. */
  confirmed(target: ShareTarget): ReadonlySet<string> {
    const leases = new Set<string>();
    for (const [key, hold] of this.holds)
      if (key.startsWith(targetKey(target)) && hold.confirmedAt !== null)
        leases.add(hold.lease);
    return leases;
  }

  /**
   * Drop the locks in `expected` (confirmed before the file was read) that
   * the file no longer names; a take confirmed since then stays.
   */
  retain(
    target: ShareTarget,
    file: ShareDriversFile,
    expected: ReadonlySet<string>,
  ): void {
    const named = new Set(
      file.terminals.map(
        (entry) =>
          holdKey(target, entry.terminal) + (entry.driver?.lease ?? ""),
      ),
    );
    for (const [key, hold] of this.holds)
      if (
        key.startsWith(targetKey(target)) &&
        expected.has(hold.lease) &&
        !named.has(key + hold.lease)
      )
        this.holds.delete(key);
  }

  /** Forget every lock on a connection or generation no longer published. */
  retainTargets(targets: readonly ShareTarget[]): void {
    const scopes = targets.map(targetKey);
    for (const key of this.holds.keys())
      if (!scopes.some((scope) => key.startsWith(scope)))
        this.holds.delete(key);
  }
}
