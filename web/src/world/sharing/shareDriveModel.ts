/**
 * Who drives one shared container's terminal, as a view shows it (openspec
 * share-world, D9; task 5.1): read only from World's published
 * `share_drivers`, `share_tasks` and this World's published person, never
 * derived from anything else. What a person may do comes from the same rules
 * the service applies (shared/shareDriverRules.ts); a view offers exactly
 * those, and the service checks them again.
 */

import {
  allowedShareDriverActions,
  type ShareDriverOffer,
  sharedOccupant,
} from "../../../../shared/shareDriverRules";
import {
  type PublishedSharedTerminal,
  sharedTerminalDriving,
  parseWorldShareDrivers,
  shareDriversOf,
  type WorldShareDrivers,
} from "../../../../shared/shareDrivers";
import { shareTaskPeople } from "../../../../shared/shareTaskRows";
import {
  type Person,
  samePerson,
  shareTasksOf,
  type WorldShareTasks,
} from "../../../../shared/shareTasks";
import { recipientsOf, shareMembers } from "./shareMembers";
import type { ShareReplica } from "./shareReplica";

/** The terminal a view shows, as World's snapshot names it. */
export type ShareDriveTarget = {
  connectionId: string;
  /** The core terminal's address. */
  terminal: string;
  /** Whether the view shows an agent there (not a plain shell). */
  agent: boolean;
};

/** The container, generation and terminal a driver command names. */
type ShareDriveAt = {
  connection_id: string;
  generation: number;
  terminal: string;
};

/** One shared terminal's driving, for this World's person. */
export type ShareDrive = {
  at: ShareDriveAt;
  /** The revision of the terminal's entry as shown (0: none yet). */
  revision: number;
  /** Who drives and what is agreed, in words. */
  status: string[];
  /** This person drives it now: only then may a view send input. */
  typing: boolean;
  /** Why a view may not send input, in words; empty while `typing`. */
  reason: string;
  /** The changes this person may make now. */
  offers: ShareDriverOffer[];
  /** The people an agent's owner can agree to: those the share names. */
  people: Person[];
};

/** What World has published of a share, as a view reads it. */
type PublishedShareDriving = {
  tasks: WorldShareTasks | undefined;
  drivers: WorldShareDrivers | null;
  /** The people the container's shares name (`shareMembers`). */
  members?: readonly Person[];
};

const NOT_READ = "World has not read who drives this shared container yet.";
const NOBODY = "Nobody is driving this terminal.";

const unavailable = (at: ShareDriveAt, reason: string): ShareDrive => ({
  at,
  revision: 0,
  status: [],
  typing: false,
  reason,
  offers: [],
  people: [],
});

/**
 * The driving of one terminal, or null when its connection is not a shared
 * container: an ordinary host has nothing here and is never affected.
 * @internal Tests give it what was published; views read the replica through
 * `shareDriveFromReplica`.
 */
export function shareDriveOf(
  published: PublishedShareDriving,
  target: ShareDriveTarget,
): ShareDrive | null {
  const list = shareTasksOf(published.tasks, target.connectionId);
  if (!published.tasks || !list) return null;
  const { me } = published.tasks;
  const at: ShareDriveAt = {
    connection_id: list.connection_id,
    generation: list.generation,
    terminal: target.terminal,
  };
  const host = shareDriversOf(published.drivers, target.connectionId);
  if (!host) return unavailable(at, NOT_READ);
  if (host.state !== "ready" || host.generation !== at.generation)
    return unavailable(
      at,
      host.reason ?? "World can't read who drives this container just now.",
    );
  const entry: PublishedSharedTerminal = host.terminals.find(
    (each) => each.terminal === target.terminal,
  ) ?? { terminal: target.terminal, revision: 0 };
  const { offers, whyNot } = allowedShareDriverActions(
    entry,
    me,
    sharedOccupant(list.tasks, target.terminal, target.agent),
  );
  const typing =
    entry.driver !== undefined &&
    !entry.driver.lapsed &&
    samePerson(entry.driver.by, me);
  const drive = offers.some((offer) => offer.kind === "take");
  return {
    at,
    revision: entry.revision,
    status: sharedTerminalDriving(entry, me),
    typing,
    reason: typing
      ? ""
      : (whyNot ??
        (drive
          ? "You are not driving this terminal. Drive it to type here."
          : NOBODY)),
    offers,
    people: recipientsOf(
      shareTaskPeople(list, me),
      published.members ?? [],
      me,
    ),
  };
}

/**
 * The driving of one terminal from what the browser replica holds: the
 * drivers as they arrived are read here, so only a view of a shared
 * container ever loads their parser.
 */
export const shareDriveFromReplica = (
  replica: ShareReplica,
  target: ShareDriveTarget,
): ShareDrive | null =>
  shareDriveOf(
    {
      tasks: replica.shareTasks,
      drivers: parseWorldShareDrivers(replica.shareDrivers),
      members: shareMembers(replica.shares, target.connectionId),
    },
    target,
  );
