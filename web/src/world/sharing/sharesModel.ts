/**
 * The shares as the Containers panel shows them (openspec share-world, D15):
 * read from World's published `shares` and host grouping, never derived from
 * anything else. Its status and what a person may do to it come from the
 * one derivation the CLI uses too (shared/shareGrants.ts), over its
 * published role and state, which the service checks again on every command.
 */
import { SHARE_NETWORK_WORDS } from "../../../../shared/containerShare";
import {
  otherWorldName,
  type PublishedShare,
  shareActions,
  shareStatus,
} from "../../../../shared/shareGrants";
import { scopeLabel } from "./shareScopeWords";

/** One share as a row. */
export type ShareRow = {
  share: PublishedShare;
  /** Who shares what with whom, in plain words. */
  headline: string;
  /** Where the share stands. */
  status: string;
  /** What the person invited may do, by name. */
  permissions: string;
  /** The container's outbound network, by name. */
  network: string;
  /** Only the person who shared an active share changes or ends it. */
  mayChange: boolean;
  /** The person invited gives their key, or leaves, while it is active. */
  mayAnswer: boolean;
  /** A share the sharer ended leaves its host here until it is removed. */
  mayRemove: boolean;
  /** The person invited gives up waiting to be let in. */
  mayWithdraw: boolean;
  /** A new invitation link while nobody was let in. */
  mayInviteAgain: boolean;
  /** Allow or deny the World that opened the invitation. */
  mayAnswerJoin: boolean;
};

/**
 * The other World as the views name it: its person's name and fingerprint,
 * or the fingerprint alone; the same words shareStatus uses.
 */
/** A share as a row for this World's own part in it. */
function shareRowOf(share: PublishedShare): ShareRow {
  const owner = share.role === "owner";
  const active = share.state === "active";
  const may = shareActions(share);
  const headline = owner
    ? `You ${active ? "share" : "shared"} ${share.share_id} with ${otherWorldName(share)}`
    : `${otherWorldName(share)} ${active ? "shares" : "shared"} ${share.share_id} with you`;
  return {
    share,
    headline,
    status: shareStatus(share),
    permissions: `${owner ? "They" : "You"} may: ${share.scopes.map(scopeLabel).join(", ")}`,
    network: SHARE_NETWORK_WORDS[share.network],
    mayChange: may.change,
    mayAnswer: may.answer,
    mayRemove: may.remove,
    mayWithdraw: may.withdraw,
    mayInviteAgain: may.inviteAgain,
    mayAnswerJoin: may.allow && may.deny,
  };
}

/** Active shares first, then the ones that ended; each in the order published. */
export const shareRows = (shares: readonly PublishedShare[] | undefined) =>
  [...(shares ?? [])]
    .sort(
      (left, right) =>
        Number(left.state === "revoked") - Number(right.state === "revoked"),
    )
    .map(shareRowOf);
