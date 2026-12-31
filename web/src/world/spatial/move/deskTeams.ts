import { terminalKey, type Relation } from "../../../../../shared/relations";
import type { WorldTeam } from "../../../../../shared/worldGroups";
import type { OfficeDesk } from "../../herdrOfficeProjection";
import type { TerminalPlace } from "../../relations";

const placeKey = (connectionId: string, tabId: string) =>
  `${connectionId}\u0000${tabId}`;

/**
 * Each desk's team and the desks in a manual group, from World's teams and
 * relations (shared/worldGroups.ts): Town's team walls (town/townTeams.ts)
 * and every view's drops (townDropRules.ts) read them.
 */
export function townDeskTeams(
  desks: Iterable<OfficeDesk>,
  relations: readonly Relation[],
  places: ReadonlyMap<string, TerminalPlace>,
  teams: readonly WorldTeam[],
) {
  const deskOfTab = new Map<string, string>();
  for (const desk of desks)
    deskOfTab.set(
      placeKey(desk.tabRef.connectionId, desk.tabRef.nativeId),
      desk.key,
    );
  const deskOf = (ref: Relation["a"]) => {
    const place = places.get(terminalKey(ref));
    return place
      ? deskOfTab.get(placeKey(place.connectionId, place.tabId))
      : undefined;
  };
  // World's teams (shared/worldGroups.ts); a team's label is its first desk.
  const deskTeams = new Map<string, string>();
  for (const team of teams) {
    const desks = [
      ...new Set(
        team.terminals.flatMap((ref) => {
          const desk = deskOf(ref);
          return desk && !deskTeams.has(desk) ? [desk] : [];
        }),
      ),
    ].sort();
    if (desks.length < 2) continue;
    for (const desk of desks) deskTeams.set(desk, desks[0]!);
  }
  const pairs: { a: string; b: string; relation: Relation }[] = [];
  const groupedDesks = new Set<string>();
  for (const relation of relations) {
    const a = deskOf(relation.a);
    const b = deskOf(relation.b);
    // A desk in a group can leave it even when its partner is gone.
    if (relation.evidence.some((entry) => entry.kind === "manual"))
      for (const desk of [a, b]) if (desk) groupedDesks.add(desk);
    if (a && b && a !== b) pairs.push({ a, b, relation });
  }

  return { deskTeams, groupedDesks, pairs };
}
