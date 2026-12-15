/**
 * World commands for driving a share's terminals (openspec share-world, D9;
 * task 5.1), sent as `world.command` like every other change, on a
 * `share_driver` entity (the shared container's connection and generation,
 * and the terminal):
 *
 * - `take`: this World's person drives it, for the scopes named;
 * - `release`: they stop;
 * - `agree`: an agent's owner lets one person drive that run of it, for the
 *   scopes named;
 * - `withdraw`: the owner takes that back; the driver's World stops and
 *   releases the terminal on its next read.
 *
 * Each carries the revision of the terminal's entry the view showed (`0`:
 * none). World refuses a container that reconnected, a terminal core does not
 * show live and an entry that changed since, unrecorded; otherwise it records
 * the command and writes it with compare-and-swap.
 */

import {
  type DriveScope,
  driveScopeWords,
  isSharedTerminal,
  parseDriveScopes,
  type ShareDriversFile,
  type SharedTerminal,
  SHARE_DRIVER_LIMITS,
} from "../../../../shared/shareDrivers";
import {
  applyShareDriverAction,
  type ShareDriverAction,
  type SharedOccupant,
  sharedTerminalIdle,
} from "../../../../shared/shareDriverRules";
import { sharedOccupant } from "../../../../shared/shareDriverRules";
import { counter, fields } from "../../../../shared/shareFields";
import { parsePerson, type Person } from "../../../../shared/shareTasks";
import {
  admitShareTarget,
  makeShareChange,
  plainError,
  type ShareChangeOutcome,
  type ShareChangePorts,
} from "../change";
import type { ShareFileChange, ShareHost } from "../state-file";
import { parseShareTarget, type ShareTarget } from "../target";
import { shareTasksFile } from "../tasks/file";
import { shareDriversFile } from "./file";
import type { ShareDriverWatch } from "./watch";

type DriverEntity = ShareTarget & { kind: "share_driver"; terminal: string };

/** A driver command, as `world.command` carries it. */
export type ShareDriverCommand = {
  id: string;
  entity: DriverEntity;
  /** The revision of the terminal's entry as the view showed it. */
  expected: string;
} & (
  | { field: "take"; value: { scopes: DriveScope[] } }
  | { field: "agree"; value: { to: Person; scopes: DriveScope[] } }
  | { field: "release" | "withdraw"; value: "" }
);

export type ShareDriverResult = ShareChangeOutcome & { id: string };

const INVALID = "That share driver command is not valid.";
const CHANGED =
  "Who drives this terminal changed since you looked; look again.";

/** A `world.command` for a share's driver, or null when it is another one. */
export function parseShareDriverCommand(
  params: unknown,
): ShareDriverCommand | null {
  const input = fields(params);
  const entity = fields(input?.entity);
  if (entity?.kind !== "share_driver") return null;
  const { id, expected, field } = input ?? {};
  const at = parseShareTarget(entity);
  if (
    typeof id !== "string" ||
    !id ||
    id.length > 64 ||
    !at ||
    !isSharedTerminal(entity.terminal) ||
    typeof expected !== "string" ||
    !counter(Number(expected || Number.NaN)) ||
    String(Number(expected)) !== expected
  )
    throw new Error(INVALID);
  const common = {
    id,
    entity: { kind: "share_driver", ...at, terminal: entity.terminal },
    expected,
  } as const;
  if (field === "release" || field === "withdraw")
    return { ...common, field, value: "" };
  const value = fields(input?.value);
  const scopes = parseDriveScopes(value?.scopes);
  if (field === "take" && scopes)
    return { ...common, field, value: { scopes } };
  const to = parsePerson(value?.to);
  if (field === "agree" && scopes && to)
    return { ...common, field, value: { to, scopes } };
  throw new Error(INVALID);
}

export type ShareDriverPorts = ShareChangePorts & {
  /** A fresh lease: 16 random lowercase letters or digits. */
  newLease(): string;
  watch: Pick<
    ShareDriverWatch,
    "current" | "remember" | "holds" | "lapsed" | "live" | "instant"
  >;
};

const entryOf = (file: ShareDriversFile, terminal: string): SharedTerminal =>
  file.terminals.find((each) => each.terminal === terminal) ?? {
    terminal,
    revision: 0,
  };

/** The file with the terminal's entry replaced, added or, idle, left out. */
function withEntry(
  file: ShareDriversFile,
  entry: SharedTerminal,
): ShareDriversFile | null {
  const others = file.terminals.filter(
    (each) => each.terminal !== entry.terminal,
  );
  if (sharedTerminalIdle(entry)) return { ...file, terminals: others };
  return others.length < SHARE_DRIVER_LIMITS.terminals
    ? { ...file, terminals: [...others, entry] }
    : null;
}

/** What the command does, in words that follow the person's name. */
function wordsFor(
  command: ShareDriverCommand,
  me: Person,
  occupant: SharedOccupant | null,
): string {
  const { terminal } = command.entity;
  const agent = occupant?.kind === "agent" ? occupant.run : null;
  switch (command.field) {
    case "take":
      return agent
        ? `took ${terminal}: ${agent.owner.name}'s agent, driven by ${me.name} (${driveScopeWords(command.value.scopes)})`
        : `took the plain shell ${terminal} to drive (${driveScopeWords(command.value.scopes)})`;
    case "agree":
      return `agreed to ${command.value.to.name} driving their agent in ${terminal} (${driveScopeWords(command.value.scopes)})`;
    case "release":
      return `stopped driving ${terminal}`;
    case "withdraw":
      return `withdrew the agreement to drive their agent in ${terminal}`;
  }
}

/** The driver commands over their ports; see the module note. */
export function createShareDriverCommands(ports: ShareDriverPorts) {
  /** The command as a change of the file it has just re-read. */
  const change =
    (
      command: ShareDriverCommand,
      me: Person,
      occupant: SharedOccupant,
      lease: string,
    ): ShareFileChange<ShareDriversFile, null> =>
    (file) => {
      const entry = entryOf(file, command.entity.terminal);
      if (String(entry.revision) !== command.expected)
        return { refused: CHANGED };
      const action = (): ShareDriverAction => {
        switch (command.field) {
          case "take":
            return {
              kind: "take",
              scopes: command.value.scopes,
              lease,
              occupant,
              lapsed: ports.watch.lapsed(
                command.entity,
                entry,
                ports.watch.instant(),
              ),
            };
          case "agree":
            return { kind: "agree", ...command.value, occupant };
          default:
            return { kind: command.field };
        }
      };
      const outcome = applyShareDriverAction(
        entry,
        me,
        action(),
        file.revision + 1,
      );
      if ("refused" in outcome) return outcome;
      const next = withEntry(file, outcome.entry);
      return next
        ? { file: next, result: null }
        : {
            refused: `A share records at most ${SHARE_DRIVER_LIMITS.terminals} driven terminals.`,
          };
    };

  async function submitOn(
    command: ShareDriverCommand,
    host: ShareHost,
    live: { agent: boolean },
  ): Promise<ShareChangeOutcome> {
    const at = command.entity;
    const { terminal } = at;
    const me = await ports.person();
    // Whose agent it is comes from the share's tasks as they are now.
    const tasks = await shareTasksFile.read(host);
    const occupant = sharedOccupant(tasks.file.tasks, terminal, live.agent);
    const lease = ports.newLease();
    const { holds } = ports.watch;
    return makeShareChange<ShareDriversFile>(ports, {
      at,
      person: me,
      command: `share.driver.${command.field}`,
      what: wordsFor(command, me, occupant),
      async write() {
        const send = () =>
          shareDriversFile.update(host, change(command, me, occupant, lease));
        // This World stops sending before it gives the terminal up.
        if (command.field === "release") holds.drop(at, terminal);
        if (command.field !== "take") return send();
        const undo = holds.begin(at, terminal, {
          lease,
          scopes: command.value.scopes,
          ...(occupant.kind === "agent" && occupant.run
            ? { agent: occupant.run }
            : {}),
        });
        // The lock counts from before its write was sent.
        const began = ports.watch.instant();
        let kept = false;
        try {
          const update = await send();
          kept = update.status === "written";
          if (kept) holds.confirm(at, terminal, lease, began);
          return update;
        } finally {
          // Refused, or no answer: should it have landed after all, the
          // next read finds a lock this World does not hold and releases it.
          if (!kept) undo();
        }
      },
      remember: (version) => ports.watch.remember(at, version),
    });
  }

  return {
    /** Check, record, write with compare-and-swap, publish. */
    async submit(command: ShareDriverCommand): Promise<ShareDriverResult> {
      const at = command.entity;
      const refuse = (detail: string): ShareDriverResult => ({
        id: command.id,
        state: "refused",
        detail,
      });
      const host = admitShareTarget(ports, at);
      if (typeof host === "string") return refuse(host);
      const live = ports.watch.live(at, at.terminal);
      if (!live)
        return refuse("That terminal is not running in the shared container.");
      const known = ports.watch.current(at);
      if (
        known &&
        String(entryOf(known.file, at.terminal).revision) !== command.expected
      )
        return refuse(CHANGED);
      try {
        return { id: command.id, ...(await submitOn(command, host, live)) };
      } catch (error) {
        return {
          id: command.id,
          state: "failed",
          detail: plainError(error),
        };
      }
    },
  };
}
