/**
 * Each agent's effective interest, derived once per publication on the
 * service (world-one-object task 8.1) and published as `interest` in
 * `world.snapshot`. Chimes, toasts, system notifications, the Inspector's
 * control and the groups window read it; no view derives it.
 *
 * An agent's own override wins; otherwise a stored Team or Pod intent applies
 * (group Focus beats Mute); otherwise the agent is watched. Focus narrows
 * chimes only while a focused agent is reachable: on a ready, current,
 * actionable host World lists now.
 */
import { deriveGroupInterest } from "./groupInterest";
import type { GroupView } from "./groupViews";
import {
  interestKey,
  STORED_INTERESTS,
  type GroupInterest,
  type Interest,
  type StoredInterest,
} from "./interest";

/** One terminal's interest, keyed by `interestKey`. */
export type TerminalInterest = {
  value: Interest;
  /** How the value was reached, for the control's label. */
  description: string;
  /** The agent's own choice, when it has one. */
  override?: StoredInterest;
};

export type WorldInterest = {
  /** Every terminal with an override or a group intent; others are watched. */
  terminals: Record<string, TerminalInterest>;
  /** Each stored Team or Pod intent, by group ID. */
  groups: Record<string, GroupInterest>;
  /** Whether a focused agent is reachable now, so only focused agents chime. */
  any_focused: boolean;
};

export const NO_INTEREST: WorldInterest = Object.freeze({
  terminals: Object.freeze({}) as Record<string, TerminalInterest>,
  groups: Object.freeze({}) as Record<string, GroupInterest>,
  any_focused: false,
});

export const DEFAULT_INTEREST_DESCRIPTION = "Watched · Default (from groups)";

/** A connection as `world.snapshot` lists it, as far as this reads it. */
export type InterestConnection = {
  connection_id: string;
  state?: string;
  stale?: boolean;
  actionable?: boolean;
  snapshot: { panes: readonly { terminal_id?: unknown }[] } | null;
};

/** Every terminal World shows now on a ready, current host. */
function liveTerminalKeys(connections: readonly InterestConnection[]) {
  const keys = new Set<string>();
  for (const connection of connections) {
    if (
      connection.state !== "ready" ||
      connection.actionable === false ||
      connection.stale
    )
      continue;
    for (const pane of connection.snapshot?.panes ?? [])
      if (typeof pane.terminal_id === "string")
        keys.add(interestKey(connection.connection_id, pane.terminal_id));
  }
  return keys;
}

/** World's interest from the stored choices, the groups and the listed hosts. */
export function publishedInterest(
  stored: {
    interest?: Readonly<Record<string, StoredInterest>>;
    group_interest?: Readonly<Record<string, GroupInterest>>;
  },
  /** The group views, needed only when a group intent is stored. */
  groups: () => readonly GroupView[],
  connections: readonly InterestConnection[],
): WorldInterest {
  const own = stored.interest ?? {};
  const intents = stored.group_interest ?? {};
  if (!Object.keys(own).length && !Object.keys(intents).length)
    return NO_INTEREST;
  const derived = deriveGroupInterest(
    own,
    intents,
    Object.keys(intents).length ? groups() : [],
  );
  let live: Set<string> | undefined;
  let anyFocused = false;
  const terminals: Record<string, TerminalInterest> = {};
  for (const [key, interest] of [...derived].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    terminals[key] = {
      ...interest,
      ...(own[key] ? { override: own[key] } : {}),
    };
    if (interest.value === "focused" && !anyFocused)
      anyFocused = (live ??= liveTerminalKeys(connections)).has(key);
  }
  return { terminals, groups: { ...intents }, any_focused: anyFocused };
}

const INTERESTS: readonly unknown[] = STORED_INTERESTS;

/** The published interest, or none when the reply carries none or a bad one. */
export function parseWorldInterest(value: unknown): WorldInterest | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const item = value as Record<string, unknown>;
  const raw = item.terminals;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const terminals: Record<string, TerminalInterest> = {};
  for (const [key, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object") continue;
    const { value, description, override } = entry as Record<string, unknown>;
    if (!INTERESTS.includes(value) || typeof description !== "string") continue;
    terminals[key] = {
      value: value as Interest,
      description,
      ...(INTERESTS.includes(override)
        ? { override: override as StoredInterest }
        : {}),
    };
  }
  const groups: Record<string, GroupInterest> = {};
  const rawGroups = item.groups;
  if (rawGroups && typeof rawGroups === "object" && !Array.isArray(rawGroups))
    for (const [id, intent] of Object.entries(rawGroups))
      if (intent === "muted" || intent === "focused") groups[id] = intent;
  return { terminals, groups, any_focused: item.any_focused === true };
}
