/**
 * Who drives a share's terminals (openspec share-world, D2, D9; task 5.1):
 * the drivers file the shared container owns beside its tasks file, and what
 * World derives from it and publishes in `world.snapshot` as
 * `share_drivers`. A terminal has at most one driver. The driver's World
 * renews its lock by raising `beat`; another World calls the lock lapsed once
 * it has itself seen the same beat stand too long, so no two clocks are ever
 * compared and the file holds no time. Both parsers refuse what they do not
 * recognise: the file plainly, with the reason, and a published value by
 * dropping it.
 *
 * The lock is coordination, not a security boundary: whoever holds the
 * share's account can type into its terminals, or write this file, without
 * any World (design D9).
 */

import { counter, fields, line, ShareFileError } from "./shareFields";
import {
  isShareReadState,
  parsePerson,
  type Person,
  SHARE_TASK_ID,
  samePerson,
  type ShareTasksAt,
} from "./shareTasks";
import type {
  ShareDriverOffer,
  SharedTerminalActions,
} from "./shareDriverRules";

/** Bounds of one drivers file: more is refused, never cut. */
export const SHARE_DRIVER_LIMITS = {
  terminals: 64,
  terminal: 256,
  /** A beat past this starts again from 0: only a change matters. */
  beat: 1_000_000_000,
  /** The whole file, in bytes, as World reads it. */
  fileBytes: 256 * 1024,
} as const;

const SHARE_DRIVERS_VERSION = 1;

/**
 * What a driver may do, each taken on its own: `drive:prompt` types into a
 * plain shell and sends an agent messages; `drive:approve` answers an
 * agent's questions and permission prompts.
 */
const DRIVE_SCOPES = ["drive:prompt", "drive:approve"] as const;
export type DriveScope = (typeof DRIVE_SCOPES)[number];

/** The task run an agent belongs to: the evidence of whose agent it is. */
export type ShareAgentRun = { owner: Person; task: string; startedAt: number };

/** A terminal's one driver. */
type ShareDriver = {
  by: Person;
  scopes: DriveScope[];
  /** Whose agent is driven; absent for a plain shell. */
  agent?: ShareAgentRun;
  /** This take's own id, random: a new take is a new lease. */
  lease: string;
  /** Raised by the driver's World while it still drives. */
  beat: number;
};

/** An agent's owner lets one person drive that run of it. */
type ShareDriveAgreement = {
  agent: ShareAgentRun;
  to: Person;
  scopes: DriveScope[];
};

/** One terminal of the share with a driver, an agreement or both. */
export type SharedTerminal = {
  terminal: string;
  /** Raised by every change but a renewal; a command names the one it saw. */
  revision: number;
  driver?: ShareDriver;
  agreement?: ShareDriveAgreement;
};

export type ShareDriversFile = {
  version: typeof SHARE_DRIVERS_VERSION;
  revision: number;
  terminals: SharedTerminal[];
};

/** A driver as published: `lapsed` when its World stopped renewing it. */
type PublishedDriver = Omit<ShareDriver, "lease" | "beat"> & {
  lapsed: boolean;
};

export type PublishedSharedTerminal = Omit<SharedTerminal, "driver"> & {
  driver?: PublishedDriver;
};

/** The published drivers of one shared container's connection. */
export type ShareDriversAt = Pick<
  ShareTasksAt,
  "connection_id" | "generation" | "state" | "as_of" | "reason"
> & {
  terminals: PublishedSharedTerminal[];
  /**
   * What this World's person may do in each terminal the service knows
   * (live or recorded), as the service decides it; empty unless ready.
   */
  actions: SharedTerminalActions[];
};

/** The most terminals one container's published actions name. */
export const SHARE_ACTION_TERMINALS = 128;

/** What World publishes as `share_drivers`; "you" is `share_tasks.me`. */
export type WorldShareDrivers = { hosts: ShareDriversAt[] };

const LEASE = /^[a-z0-9]{16}$/;

/** A core terminal's address, as a command or the file names it. */
export const isSharedTerminal = (value: unknown): value is string =>
  line(value, SHARE_DRIVER_LIMITS.terminal);

/** One or both scopes, each once, in their own order; else null. */
export function parseDriveScopes(value: unknown): DriveScope[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const scopes = DRIVE_SCOPES.filter((scope) => value.includes(scope));
  return scopes.length === value.length ? scopes : null;
}

function parseAgentRun(value: unknown): ShareAgentRun | null {
  const item = fields(value);
  const owner = parsePerson(item?.owner);
  return owner &&
    typeof item?.task === "string" &&
    SHARE_TASK_ID.test(item.task) &&
    counter(item.startedAt)
    ? { owner, task: item.task, startedAt: item.startedAt }
    : null;
}

/** The fields a driver has both in the file and as published. */
function parseDriverFacts(value: unknown) {
  const item = fields(value);
  const by = parsePerson(item?.by);
  const scopes = parseDriveScopes(item?.scopes);
  const agent =
    item?.agent === undefined ? undefined : parseAgentRun(item.agent);
  return item && by && scopes && agent !== null
    ? { item, facts: { by, scopes, ...(agent ? { agent } : {}) } }
    : null;
}

function parseDriver(value: unknown): ShareDriver | null {
  const read = parseDriverFacts(value);
  if (!read) return null;
  const { lease, beat } = read.item;
  return typeof lease === "string" &&
    LEASE.test(lease) &&
    counter(beat) &&
    beat <= SHARE_DRIVER_LIMITS.beat
    ? { ...read.facts, lease, beat }
    : null;
}

function parsePublishedDriver(value: unknown): PublishedDriver | null {
  const read = parseDriverFacts(value);
  return read && typeof read.item.lapsed === "boolean"
    ? { ...read.facts, lapsed: read.item.lapsed }
    : null;
}

function parseAgreement(value: unknown): ShareDriveAgreement | null {
  const item = fields(value);
  const agent = parseAgentRun(item?.agent);
  const to = parsePerson(item?.to);
  const scopes = parseDriveScopes(item?.scopes);
  return agent && to && scopes ? { agent, to, scopes } : null;
}

/** Why an entry is refused, or the entry, with its driver read by `driver`. */
function parseTerminal<D>(
  value: unknown,
  driver: (value: unknown) => D | null,
): (Omit<SharedTerminal, "driver"> & { driver?: D }) | string {
  const item = fields(value);
  if (!item || !isSharedTerminal(item.terminal))
    return "an entry names no terminal";
  if (!counter(item.revision)) return "an entry has no valid revision";
  const held = item.driver === undefined ? undefined : driver(item.driver);
  const agreed =
    item.agreement === undefined ? undefined : parseAgreement(item.agreement);
  if (held === null) return "an entry has no valid driver";
  if (agreed === null) return "an entry has no valid agreement";
  return {
    terminal: item.terminal,
    revision: item.revision,
    ...(held ? { driver: held } : {}),
    ...(agreed ? { agreement: agreed } : {}),
  };
}

/** Every entry, each terminal once and within the limit, or why not. */
function parseTerminals<D>(
  value: unknown,
  driver: (value: unknown) => D | null,
) {
  if (!Array.isArray(value)) return "it has no terminal list";
  if (value.length > SHARE_DRIVER_LIMITS.terminals)
    return `it holds more than ${SHARE_DRIVER_LIMITS.terminals} terminals`;
  const terminals = new Map<
    string,
    Omit<SharedTerminal, "driver"> & { driver?: D }
  >();
  for (const entry of value) {
    const terminal = parseTerminal(entry, driver);
    if (typeof terminal === "string") return terminal;
    if (terminals.has(terminal.terminal)) return "a terminal appears twice";
    terminals.set(terminal.terminal, terminal);
  }
  return [...terminals.values()];
}

/**
 * The drivers file read from the container, or a `ShareFileError` saying
 * plainly why World refuses it.
 */
export function parseShareDriversFile(text: string): ShareDriversFile {
  if (new TextEncoder().encode(text).length > SHARE_DRIVER_LIMITS.fileBytes)
    throw new ShareFileError("The share's drivers file is too large.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ShareFileError("The share's drivers file is not JSON.");
  }
  const item = fields(value);
  if (item?.version !== SHARE_DRIVERS_VERSION)
    throw new ShareFileError(
      "The share's drivers file is not a version World reads.",
    );
  if (!counter(item.revision))
    throw new ShareFileError("The share's drivers file has no revision.");
  const terminals = parseTerminals(item.terminals, parseDriver);
  if (typeof terminals === "string")
    throw new ShareFileError(
      `The share's drivers file is refused: ${terminals}.`,
    );
  return { version: SHARE_DRIVERS_VERSION, revision: item.revision, terminals };
}

/** The file World writes: the same form the parser reads back. */
export const serializeShareDriversFile = (file: ShareDriversFile): string =>
  `${JSON.stringify(file)}\n`;

/** What a share holds before anyone drives. */
export const emptyShareDriversFile = (): ShareDriversFile => ({
  version: SHARE_DRIVERS_VERSION,
  revision: 0,
  terminals: [],
});

const reasonOrNull = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && value.length <= 400);

function parseOffer(value: unknown): ShareDriverOffer | null {
  const item = fields(value);
  const kind = item?.kind;
  if (kind === "release" || kind === "agree" || kind === "withdraw")
    return { kind };
  const scopes = parseDriveScopes(item?.scopes);
  return kind === "take" && scopes ? { kind, scopes } : null;
}

function parseActions(value: unknown): SharedTerminalActions[] | null {
  if (!Array.isArray(value) || value.length > SHARE_ACTION_TERMINALS)
    return null;
  const actions: SharedTerminalActions[] = [];
  for (const each of value) {
    const item = fields(each);
    const input = fields(item?.input);
    const offers = Array.isArray(item?.offers)
      ? item.offers.map(parseOffer)
      : null;
    if (
      !item ||
      !isSharedTerminal(item.terminal) ||
      !offers ||
      offers.some((offer) => offer === null) ||
      !reasonOrNull(item.why_not) ||
      !input ||
      !reasonOrNull(input.prompt) ||
      !reasonOrNull(input.approve) ||
      !reasonOrNull(input.keys)
    )
      return null;
    actions.push({
      terminal: item.terminal,
      offers: offers as ShareDriverOffer[],
      why_not: item.why_not,
      input: {
        prompt: input.prompt,
        approve: input.approve,
        keys: input.keys,
      },
    });
  }
  return actions;
}

function parseDriversAt(value: unknown): ShareDriversAt | null {
  const item = fields(value);
  if (
    !item ||
    typeof item.connection_id !== "string" ||
    !counter(item.generation) ||
    !isShareReadState(item.state) ||
    !(item.as_of === null || counter(item.as_of))
  )
    return null;
  const terminals = parseTerminals(item.terminals, parsePublishedDriver);
  if (typeof terminals === "string") return null;
  const actions = parseActions(item.actions);
  if (!actions) return null;
  return {
    connection_id: item.connection_id,
    generation: item.generation,
    state: item.state,
    as_of: item.as_of,
    terminals,
    actions,
    ...(typeof item.reason === "string" ? { reason: item.reason } : {}),
  };
}

/**
 * The published `share_drivers`, or null when absent or malformed. The
 * browser replica holds the value as it arrived; a view of a shared host
 * reads it through this, so World's startup does not carry the parser.
 */
export function parseWorldShareDrivers(
  value: unknown,
): WorldShareDrivers | null {
  const item = fields(value);
  if (!Array.isArray(item?.hosts)) return null;
  const hosts: ShareDriversAt[] = [];
  for (const each of item.hosts) {
    const host = parseDriversAt(each);
    if (!host) return null;
    hosts.push(host);
  }
  return { hosts };
}

/** The drivers World published for one connection, if any. */
export const shareDriversOf = (
  published: WorldShareDrivers | null | undefined,
  connectionId: string,
): ShareDriversAt | undefined =>
  published?.hosts.find((host) => host.connection_id === connectionId);

/**
 * Who drives a terminal and what each person agreed, in words, for this
 * World's person; empty when nobody drives it and nothing is agreed.
 */
export function sharedTerminalDriving(
  entry: PublishedSharedTerminal,
  me: Person,
): string[] {
  const name = (person: Person) =>
    `${person.name}${samePerson(person, me) ? " (you)" : ""}`;
  const { driver, agreement } = entry;
  return [
    ...(driver
      ? [
          `${driver.agent ? `${driver.agent.owner.name}'s agent, ` : ""}driven by ${name(driver.by)} (${driveScopeWords(driver.scopes)})${driver.lapsed ? ", lapsed" : ""}`,
        ]
      : []),
    ...(agreement
      ? [
          `${agreement.agent.owner.name} agreed to ${name(agreement.to)} driving (${driveScopeWords(agreement.scopes)})`,
        ]
      : []),
  ];
}

/** One terminal's driving in one line, for this World's person. */
export const sharedTerminalLine = (
  entry: PublishedSharedTerminal,
  me: Person,
): string => [entry.terminal, ...sharedTerminalDriving(entry, me)].join(" · ");

/** Scopes in plain words: `prompts`, `approvals` or both. */
export const driveScopeWords = (scopes: readonly DriveScope[]): string =>
  scopes
    .map((scope) => (scope === "drive:prompt" ? "prompts" : "approvals"))
    .join(" and ");
