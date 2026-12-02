/**
 * World's groups, derived once per publication on the service
 * (world-one-object task 8.2) and published as `groups` in `world.snapshot`:
 * every Team, Pod, room and desk as the groups window lists it, and Town's
 * teams, the terminals each spawn or Team relation joins. No view derives
 * either.
 */
import { buildGroupViews, type GroupView } from "./groupViews";
import type { GroupConnectionObservation } from "./groupViews";
import type { Group } from "./groups";
import { terminalKey, type Relation, type TerminalRef } from "./relations";

/** Terminals that know each other, through any chain of relations. */
export type WorldTeam = {
  /** The first member's terminal key, stable while it stays a member. */
  key: string;
  terminals: TerminalRef[];
  /** Whether any of its relations is current evidence. */
  current: boolean;
};

export type WorldGroups = {
  views: GroupView[];
  teams: WorldTeam[];
};

export const NO_GROUPS: WorldGroups = Object.freeze({
  views: [] as GroupView[],
  teams: [] as WorldTeam[],
});

/**
 * @internal Exported for its unit test and fixtures.
 * Join every relation's terminals into teams, in key order.
 */
export function teamsOf(relations: readonly Relation[]): WorldTeam[] {
  const parent = new Map<string, string>();
  const refs = new Map<string, TerminalRef>();
  const find = (key: string): string => {
    let root = key;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(key, root);
    return root;
  };
  for (const relation of relations) {
    const [a, b] = [relation.a, relation.b].map((ref) => {
      const key = terminalKey(ref);
      refs.set(key, ref);
      if (!parent.has(key)) parent.set(key, key);
      return key;
    });
    const [x, y] = [find(a!), find(b!)].sort();
    parent.set(y!, x!);
  }
  const current = new Set<string>();
  for (const relation of relations)
    if (relation.strength > 0) current.add(find(terminalKey(relation.a)));
  const teams = new Map<string, WorldTeam>();
  for (const key of [...parent.keys()].sort()) {
    const root = find(key);
    const team = teams.get(root) ?? {
      key: root,
      terminals: [],
      current: current.has(root),
    };
    team.terminals.push(refs.get(key)!);
    teams.set(root, team);
  }
  return [...teams.values()];
}

/** World's groups from the stored Teams and Pods, the hosts and relations. */
export function publishedGroups(
  stored: readonly Group[],
  observations: readonly GroupConnectionObservation[],
  relations: readonly Relation[],
): WorldGroups {
  const views = buildGroupViews(stored, observations);
  const teams = teamsOf(relations);
  return views.length || teams.length ? { views, teams } : NO_GROUPS;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isRef = (value: unknown): value is TerminalRef =>
  isObject(value) &&
  typeof value.connection_id === "string" &&
  typeof value.terminal_id === "string";

/** A view as the service built it: the fields every reader relies on. */
function isView(value: unknown): value is GroupView {
  return (
    isObject(value) &&
    typeof value.key === "string" &&
    typeof value.id === "string" &&
    typeof value.kind === "string" &&
    typeof value.name === "string" &&
    (value.owner === "world" || value.owner === "herdr") &&
    Array.isArray(value.members) &&
    Array.isArray(value.terminals) &&
    isObject(value.counts) &&
    typeof value.status === "string" &&
    Array.isArray(value.now)
  );
}

/** The published groups, or none when the reply carries none or a bad one. */
export function parseWorldGroups(value: unknown): WorldGroups | undefined {
  if (!isObject(value)) return;
  if (!Array.isArray(value.views) || !Array.isArray(value.teams)) return;
  const views = value.views.filter(isView).map((view) => ({
    ...view,
    openPullRequests: [],
    workState: "unknown" as const,
    overLimit: false,
    openPrLimit: typeof view.openPrLimit === "number" ? view.openPrLimit : null,
  }));
  const teams = value.teams.flatMap((team): WorldTeam[] =>
    isObject(team) &&
    typeof team.key === "string" &&
    Array.isArray(team.terminals)
      ? [
          {
            key: team.key,
            terminals: team.terminals.filter(isRef),
            current: team.current === true,
          },
        ]
      : [],
  );
  return { views, teams };
}
