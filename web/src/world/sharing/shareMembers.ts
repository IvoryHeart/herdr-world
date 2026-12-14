import type { PublishedShare } from "../../../../shared/shareGrants";
import { type Person, samePerson } from "../../../../shared/shareTasks";

/**
 * The people a shared container's live shares name, for a first handover or
 * agreement before any task names them. World publishes which connection
 * opens each share, so two containers of one name are never mixed up.
 */
export const shareMembers = (
  shares: readonly PublishedShare[] | undefined,
  connectionId: string,
): Person[] =>
  (shares ?? []).flatMap((share) =>
    share.connection_id === connectionId &&
    share.state === "active" &&
    share.grant === "accepted" &&
    share.member
      ? [share.member]
      : [],
  );

/**
 * People a handover or agreement can go to: those the tasks name, then the
 * share's own members, never this World's person and each once.
 */
export function recipientsOf(
  named: readonly Person[],
  members: readonly Person[],
  me: Person,
): Person[] {
  const others = [...named, ...members].filter(
    (person) => !samePerson(person, me),
  );
  return others.filter(
    (person, index) =>
      others.findIndex((each) => samePerson(each, person)) === index,
  );
}
