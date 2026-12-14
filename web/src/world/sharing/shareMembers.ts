import type { PublishedShare } from "../../../../shared/shareGrants";
import type { Person } from "../../../../shared/shareTasks";

/**
 * The person a share names, as a task's owner is named. The published share
 * does not carry them yet (it holds only their login), so nothing is named.
 *
 * AT MERGE, once `PublishedShare` has `member?: Person`, this is the one line
 * to change (`shareMembers` already passes each share):
 *   const memberOf = (share: PublishedShare): Person[] =>
 *     share.member ? [share.member] : [];
 */
const memberOf = (): Person[] => [];

/**
 * The people a shared container's live shares name, for a first handover
 * before any task names them: shares of this container, active and accepted.
 */
export const shareMembers = (
  shares: readonly PublishedShare[] | undefined,
  shareId: string,
): Person[] =>
  (shares ?? [])
    .filter(
      (share) =>
        share.share_id === shareId &&
        share.state === "active" &&
        share.grant === "accepted",
    )
    .flatMap(memberOf);
