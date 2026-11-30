import { teamMembers } from "../../../shared/groups";
import { useRef, useSyncExternalStore } from "react";
import {
  terminalKey,
  type Relation,
  type RelationsDocument,
  type TerminalPlace,
  type TerminalRef,
} from "../../../shared/relations";
import {
  sharedBoardStore,
  type BoardDocumentStore,
} from "./board/boardDocument";
import type { WorldTeam } from "../../../shared/worldGroups";
import { worldRuntimeStore } from "./runtimeStore";
import type { WorldObject } from "./worldObject";

/**
 * The browser's side of relations (shared/relations.ts): World publishes which
 * terminals know each other in `world.snapshot` (world-one-object task 8.1),
 * and a view looks up where each related terminal is now, so it can draw
 * them together. The browser derives no relation.
 */

/** Where a terminal is in the latest snapshot (cached ones too). */
export type { TerminalPlace };

type Shown = {
  relations: readonly Relation[];
  places: Map<string, TerminalPlace>;
  /** World's teams over those relations (shared/worldGroups.ts). */
  teams: readonly WorldTeam[];
};

const NO_RELATIONS: readonly Relation[] = Object.freeze([]);
const NO_TEAMS: readonly WorldTeam[] = Object.freeze([]);
const NO_SHOWN: Shown = {
  relations: NO_RELATIONS,
  places: new Map(),
  teams: NO_TEAMS,
};

/**
 * @internal Exported for its unit test.
 * The published relations and the places of their terminals in a view's
 * World. The result is replaced only when a relation, its evidence or a
 * related terminal's place changes, so a snapshot that changes neither
 * re-renders nothing.
 */
export function relationsView() {
  let lastRelations: readonly Relation[] | undefined;
  let lastTeams: readonly WorldTeam[] | undefined;
  let lastHosts: WorldObject["hosts"] | undefined;
  let lastSignature = "";
  let last = NO_SHOWN;
  return (
    relations: readonly Relation[],
    world: Pick<WorldObject, "hosts">,
    teams: readonly WorldTeam[] = NO_TEAMS,
  ): Shown => {
    if (
      relations === lastRelations &&
      teams === lastTeams &&
      world.hosts === lastHosts
    )
      return last;
    lastRelations = relations;
    lastTeams = teams;
    lastHosts = world.hosts;
    if (!relations.length) {
      lastSignature = "";
      return (last = NO_SHOWN);
    }
    const wanted = new Set<string>();
    for (const relation of relations)
      for (const end of [relation.a, relation.b]) wanted.add(terminalKey(end));
    const places = new Map<string, TerminalPlace>();
    for (const host of world.hosts) {
      const workspaceIds = new Set(host.spaces.map((space) => space.nativeId));
      for (const space of host.spaces)
        for (const leaf of space.children) {
          const key = terminalKey({
            connection_id: host.connectionId,
            terminal_id: leaf.terminalId,
          });
          if (wanted.has(key))
            places.set(key, {
              connectionId: host.connectionId,
              workspaceId: leaf.workspaceId,
              tabId: leaf.tabId,
              paneId: leaf.nativeId,
              workspaceIds,
            });
        }
    }
    const signature = JSON.stringify([
      relations,
      teams,
      [...places].map(([key, place]) => [
        key,
        place.workspaceId,
        place.tabId,
        place.paneId,
        [...place.workspaceIds].includes(place.tabId),
      ]),
    ]);
    if (signature !== lastSignature) {
      lastSignature = signature;
      last = { relations, places, teams };
    }
    return last;
  };
}

const publishedRelations = () =>
  worldRuntimeStore.get().relations ?? NO_RELATIONS;
const publishedTeams = () => worldRuntimeStore.get().groups?.teams ?? NO_TEAMS;

/** World's published relations and teams for a view, with their terminals' places. */
export function useRelations(world: Pick<WorldObject, "hosts">): Shown {
  const relations = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedRelations,
    publishedRelations,
  );
  const teams = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedTeams,
    publishedTeams,
  );
  const show = useRef(relationsView()).current;
  return show(relations, world, teams);
}

/** Group the terminals of `members` with those of `target`. */
export function groupTerminals(
  members: readonly TerminalRef[],
  target: readonly TerminalRef[],
  store: BoardDocumentStore = sharedBoardStore(),
) {
  return store.patch([
    {
      op: "group.join",
      id: `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      members: [...members],
      target: [...target],
    },
  ]);
}

/** Take terminals out of their group. */
export function ungroupTerminals(
  members: readonly TerminalRef[],
  store: BoardDocumentStore = sharedBoardStore(),
) {
  return store.patch([{ op: "group.leave", members: [...members] }]);
}

/** Group menu state is Team membership; Pod roles never magnetize a card. */
export function terminalsAreGrouped(
  refs: readonly TerminalRef[],
  groups: RelationsDocument["groups"],
): boolean {
  const wanted = new Set(refs.map(terminalKey));
  return groups.some((group) =>
    teamMembers(group).some((ref) => wanted.has(terminalKey(ref))),
  );
}
