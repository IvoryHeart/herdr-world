/**
 * Who drives one shared container's terminal, as a view shows it (openspec
 * share-world, D9; task 5.1): read only from World's published
 * `share_drivers`, `share_tasks` and this World's published person, never
 * derived from anything else. What a person may do, the driver changes and
 * each kind of input alike, is the service's own published decision
 * (`share_drivers` actions); a view only shows it, and the service checks it
 * again at dispatch.
 */

import type {
  ShareDriverOffer,
  SharedInputDecisions,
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
  shareTasksOf,
  type WorldShareTasks,
} from "../../../../shared/shareTasks";
import { recipientsOf, shareMembers } from "./shareMembers";
import type { ShareReplica } from "./shareReplica";

/** The terminal a view shows, as World's snapshot names it. */
export type ShareDriveTarget = {
  connectionId: string;
  /** The core terminal's address; null until the view knows it (opening). */
  terminal: string | null;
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
  /** Raw keys may go now (the service's decision for `keys`). */
  typing: boolean;
  /** Why keys may not go, in words; empty while `typing`. */
  reason: string;
  /** The service's decision for each kind of input: null when it may go. */
  input: SharedInputDecisions;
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
const NOT_LIVE = "World doesn't show this terminal running in the container.";

const refuseAll = (reason: string): SharedInputDecisions => ({
  prompt: reason,
  approve: reason,
  keys: reason,
});

const unavailable = (at: ShareDriveAt, reason: string): ShareDrive => ({
  at,
  revision: 0,
  status: [],
  typing: false,
  reason,
  input: refuseAll(reason),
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
    terminal: target.terminal ?? "",
  };
  if (target.terminal === null)
    return unavailable(at, "The terminal is still opening.");
  const host = shareDriversOf(published.drivers, target.connectionId);
  if (!host) return unavailable(at, NOT_READ);
  if (host.state !== "ready" || host.generation !== at.generation)
    return unavailable(
      at,
      host.reason ?? "World can't read who drives this container just now.",
    );
  const terminal = target.terminal;
  const entry: PublishedSharedTerminal = host.terminals.find(
    (each) => each.terminal === terminal,
  ) ?? { terminal, revision: 0 };
  const actions = host.actions.find((each) => each.terminal === terminal);
  const input = actions?.input ?? refuseAll(NOT_LIVE);
  const offers = actions?.offers ?? [];
  // The keys' own refusal unless the service says why it can't be taken.
  const keys = input.keys;
  return {
    at,
    revision: entry.revision,
    status: sharedTerminalDriving(entry, me),
    typing: keys === null,
    reason:
      keys === null
        ? ""
        : offers.some((offer) => offer.kind === "take")
          ? keys
          : (actions?.why_not ?? keys),
    input,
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
