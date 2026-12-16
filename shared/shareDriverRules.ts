/**
 * Who may drive a share's terminal, and how (openspec share-world, D9; tasks
 * 5.1 and 0.3): one driver at a time; a plain shell may be driven by anyone
 * in the share; an agent only by its owner, or by the person its owner
 * agreed to, within the scopes agreed and for that one run. World applies
 * these to the entry it has just re-read before each compare-and-swap write
 * (`server/src/share/drivers/`), and `quint/share-driver-lock.qnt` models
 * the same rules.
 */

import {
  type DriveScope,
  driveScopeWords,
  type PublishedSharedTerminal,
  type ShareAgentRun,
  type SharedTerminal,
  SHARE_DRIVER_LIMITS,
} from "./shareDrivers";
import { type Person, samePerson, type ShareTask } from "./shareTasks";

/**
 * What runs in a terminal now: a plain shell, or an agent with the task run
 * it belongs to (null: no task says whose agent it is).
 */
export type SharedOccupant =
  | { kind: "shell" }
  | { kind: "agent"; run: ShareAgentRun | null };

/** A change to one terminal's driving, by the person whose World asks. */
export type ShareDriverAction =
  | {
      kind: "take";
      scopes: DriveScope[];
      lease: string;
      occupant: SharedOccupant;
      /** This World has seen the present driver's lock lapse. */
      lapsed: boolean;
    }
  | { kind: "release" }
  | {
      kind: "agree";
      to: Person;
      scopes: DriveScope[];
      occupant: SharedOccupant;
    }
  | { kind: "withdraw" }
  /** The driver's own World still drives, under this lease. */
  | { kind: "renew"; lease: string; occupant: SharedOccupant };

/** The entry after the change, or why it is refused. */
export type ShareDriverOutcome =
  | { entry: SharedTerminal }
  | { refused: string };

/** Input World sends into a terminal, by what it can do there. */
export type SharedInputKind =
  /** A message, which the core refuses while the agent waits on a question. */
  | "message"
  /** An answer to the question an agent waits on. */
  | "answer"
  /** Keys as typed: they can do either. */
  | "typed";

const UNKNOWN_AGENT =
  "No task of this share says whose agent this is, so nobody can drive it.";

const sameRun = (a: ShareAgentRun, b: ShareAgentRun) =>
  a.task === b.task &&
  a.startedAt === b.startedAt &&
  samePerson(a.owner, b.owner);

/** Whether a driver took the terminal for what runs in it now. */
export function sameOccupant(
  taken: ShareAgentRun | undefined,
  occupant: SharedOccupant,
): boolean {
  if (occupant.kind === "shell") return taken === undefined;
  return Boolean(taken && occupant.run && sameRun(taken, occupant.run));
}

/** The scopes one input needs where it goes. */
export function scopesFor(
  kind: SharedInputKind,
  occupant: SharedOccupant,
): readonly DriveScope[] {
  if (occupant.kind === "shell" || kind === "message") return ["drive:prompt"];
  // World can't tell what keys will do in an agent, so they need both.
  return kind === "answer"
    ? ["drive:approve"]
    : ["drive:prompt", "drive:approve"];
}

/** Why `me` may not drive what runs there with these scopes, or null. */
export function driveRefusal(
  entry: Pick<SharedTerminal, "agreement">,
  me: Person,
  scopes: readonly DriveScope[],
  occupant: SharedOccupant,
): string | null {
  if (occupant.kind === "shell") return null;
  const { run } = occupant;
  if (!run) return UNKNOWN_AGENT;
  if (samePerson(run.owner, me)) return null;
  const { agreement } = entry;
  const { name } = run.owner;
  if (
    !agreement ||
    !sameRun(agreement.agent, run) ||
    !samePerson(agreement.to, me)
  )
    return `This is ${name}'s agent, and ${name} has not agreed to you driving it. Ask ${name}, or have the task handed over to your own agent.`;
  return scopes.every((scope) => agreement.scopes.includes(scope))
    ? null
    : `${name} agreed to you driving this agent for ${driveScopeWords(agreement.scopes)} only.`;
}

/** The entry without its driver: the key is gone, not undefined. */
function withoutDriver(entry: SharedTerminal): SharedTerminal {
  const next = { ...entry };
  delete next.driver;
  return next;
}

/** The entry without its agreement. */
function withoutAgreement(entry: SharedTerminal): SharedTerminal {
  const next = { ...entry };
  delete next.agreement;
  return next;
}

/** Whether nothing is recorded for the terminal any more. */
export const sharedTerminalIdle = (entry: SharedTerminal): boolean =>
  !entry.driver && !entry.agreement;

/**
 * Apply `action` by `me` to `entry`; a change other than a renewal takes
 * `revision`. Pure: the caller re-reads the entry first and writes the
 * outcome with compare-and-swap.
 */
export function applyShareDriverAction(
  entry: SharedTerminal,
  me: Person,
  action: ShareDriverAction,
  revision: number,
): ShareDriverOutcome {
  const { driver } = entry;
  switch (action.kind) {
    case "take": {
      if (driver && !samePerson(driver.by, me) && !action.lapsed)
        return {
          refused: `${driver.by.name} is driving this terminal; one driver at a time.`,
        };
      const { scopes, lease, occupant } = action;
      const refused = driveRefusal(entry, me, scopes, occupant);
      if (refused) return { refused };
      const agent = occupant.kind === "agent" ? occupant.run : null;
      return {
        entry: {
          ...entry,
          revision,
          driver: {
            by: me,
            scopes,
            ...(agent ? { agent } : {}),
            lease,
            beat: 0,
          },
        },
      };
    }
    case "release":
      if (!driver || !samePerson(driver.by, me))
        return { refused: "You are not driving this terminal." };
      return { entry: { ...withoutDriver(entry), revision } };
    case "agree": {
      const { to, scopes, occupant } = action;
      if (occupant.kind === "shell")
        return {
          refused: "Anyone in the share may drive a plain shell; take it.",
        };
      if (!occupant.run) return { refused: UNKNOWN_AGENT };
      if (!samePerson(occupant.run.owner, me))
        return { refused: "Only the agent's owner can agree to it." };
      if (samePerson(to, me))
        return { refused: "This is your own agent; you may drive it." };
      return {
        entry: {
          ...entry,
          revision,
          agreement: { agent: occupant.run, to, scopes },
        },
      };
    }
    case "withdraw":
      // The driver stays recorded: its own World stops and releases it on
      // its next read, or it lapses, so two never drive at once.
      if (!entry.agreement || !samePerson(entry.agreement.agent.owner, me))
        return { refused: "You have no agreement here to withdraw." };
      return { entry: { ...withoutAgreement(entry), revision } };
    case "renew": {
      if (!driver || driver.lease !== action.lease)
        return { refused: "You are not driving this terminal." };
      const refused = sameOccupant(driver.agent, action.occupant)
        ? driveRefusal(entry, me, driver.scopes, action.occupant)
        : "What runs in this terminal changed.";
      if (refused) return { refused };
      const beat = driver.beat < SHARE_DRIVER_LIMITS.beat ? driver.beat + 1 : 0;
      return { entry: { ...entry, driver: { ...driver, beat } } };
    }
  }
}

/**
 * What runs in a terminal, from the share's tasks and whether core shows an
 * agent there: a task's run names the terminal and so whose agent it is.
 */
export function sharedOccupant(
  tasks: readonly ShareTask[],
  terminal: string,
  agent: boolean,
): SharedOccupant {
  const task = tasks.find((each) => each.run?.terminal === terminal);
  if (task?.run)
    return {
      kind: "agent",
      run: { owner: task.run.by, task: task.id, startedAt: task.run.startedAt },
    };
  return agent ? { kind: "agent", run: null } : { kind: "shell" };
}

/** A change a view may offer: take names the scopes it would take. */
export type ShareDriverOffer =
  | { kind: "take"; scopes: DriveScope[] }
  | { kind: "release" }
  | { kind: "agree" }
  | { kind: "withdraw" };

/** What a view offers for one terminal, and why it cannot be taken. */
export type ShareDriverOffers = {
  offers: ShareDriverOffer[];
  /** The rules' own sentence for why `take` is not offered, else null. */
  whyNot: string | null;
};

/** Scopes a person may try to take, widest first. */
const TAKE_CHOICES: readonly (readonly DriveScope[])[] = [
  ["drive:prompt", "drive:approve"],
  ["drive:prompt"],
  ["drive:approve"],
];

const SOMEONE_ELSE: Person = { world: "someone-else", name: "Someone else" };

/** The published entry in the form the rules read (no lease or beat shown). */
function entryToProbe(entry: PublishedSharedTerminal): SharedTerminal {
  const { driver, ...rest } = entry;
  if (!driver) return rest;
  const { by, scopes, agent } = driver;
  return {
    ...rest,
    driver: { by, scopes, ...(agent ? { agent } : {}), lease: "", beat: 0 },
  };
}

/**
 * The changes `me` may make to one terminal's driving, found by asking the
 * same rules the service applies (`applyShareDriverAction`) with each
 * change, so a view offers exactly what the rules accept for the entry as
 * published. The service checks again against what it re-reads.
 */
export function allowedShareDriverActions(
  entry: PublishedSharedTerminal,
  me: Person,
  occupant: SharedOccupant,
  /** Why the share's grant doesn't cover taking these scopes, or null. */
  grant: (scopes: readonly DriveScope[]) => string | null = () => null,
): ShareDriverOffers {
  const probe = entryToProbe(entry);
  const accepts = (action: ShareDriverAction) =>
    !("refused" in applyShareDriverAction(probe, me, action, 1)) &&
    (action.kind !== "take" || grant(action.scopes) === null);
  const lapsed = entry.driver?.lapsed ?? false;
  const attempt = (scopes: readonly DriveScope[]): ShareDriverAction => ({
    kind: "take",
    scopes: [...scopes],
    lease: "",
    occupant,
    lapsed,
  });
  const driving =
    entry.driver !== undefined &&
    samePerson(entry.driver.by, me) &&
    !entry.driver.lapsed;
  const offers: ShareDriverOffer[] = [];
  let whyNot: string | null = null;
  if (driving) offers.push({ kind: "release" });
  else {
    const scopes = TAKE_CHOICES.find((each) => accepts(attempt(each)));
    if (scopes) offers.push({ kind: "take", scopes: [...scopes] });
    else {
      const [widest] = TAKE_CHOICES;
      const outcome = applyShareDriverAction(
        probe,
        me,
        attempt(widest ?? []),
        1,
      );
      whyNot =
        "refused" in outcome
          ? outcome.refused
          : (TAKE_CHOICES.map(grant).find((why) => why !== null) ?? null);
    }
  }
  if (
    accepts({
      kind: "agree",
      to: SOMEONE_ELSE,
      scopes: ["drive:prompt"],
      occupant,
    })
  )
    offers.push({ kind: "agree" });
  if (accepts({ kind: "withdraw" })) offers.push({ kind: "withdraw" });
  return { offers, whyNot };
}

/**
 * Whether each kind of input may go into one terminal now, for this World's
 * person: null when it may, else the service's own sentence why not. `prompt`
 * is a message (or typing into a plain shell), `approve` an answer to the
 * agent's question, `keys` raw keys, which can do either.
 */
export type SharedInputDecisions = {
  prompt: string | null;
  approve: string | null;
  keys: string | null;
};

/** The kind of input each published decision is about. */
export const SHARED_INPUT_ACTIONS: Record<
  keyof SharedInputDecisions,
  SharedInputKind
> = { prompt: "message", approve: "answer", keys: "typed" };

/**
 * What World publishes of one terminal for this World's person: the driver
 * changes it may make, why it may not take the terminal, and which input it
 * may send now. The service derives it from the same checks it applies at
 * dispatch; a view only shows it.
 */
export type SharedTerminalActions = {
  terminal: string;
  offers: ShareDriverOffer[];
  why_not: string | null;
  input: SharedInputDecisions;
};
